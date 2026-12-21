import * as Inputs from "../inputs";
import type { Polyline } from "./polyline";
import type { Vector } from "./vector";
import { InputError, resolveDto } from "../kernel-calls";
import { signedVolumeOf } from "./helpers/mesh/mesh-measures";
import { closestOnTree, closestOnTriangle, pointInTree, treesNested, treesWithin, triangleTree } from "./helpers/mesh/mesh-proximity";
import type { MeshArrays, TriangleTree } from "./helpers/helper-types";
import { gridTriangles, triangulateFace } from "./helpers/geometry/triangulation";
import { filledLoopTriangles } from "./helpers/geometry/loop-fill";
import type { FillRule2 } from "./helpers/geometry/polygon-nesting";
import { frustum, icosphere } from "./helpers/mesh/mesh-primitives";
import { GROUND_AXES, GROUND_FRAME, axesAlong, isTriple, pointToWorld, squareFrame } from "./helpers/geometry/frame-axes";
import type { FrameAxes } from "./helpers/geometry/frame-axes";
import { add3, scale3 } from "./helpers/geometry/vectors";
import { computeVertexNormals, creasedVertices } from "./helpers/mesh/mesh-normals";
import { windingComponents, windingRepairs } from "./helpers/mesh/mesh-orientation";
import { uniqueVectors } from "./helpers/geometry/vector-grid";
import { cornerUvs, mappedUvs, placedUvs, rightHandedTwin, rightHandedTwinFrame, twinCornersBack } from "./helpers/mesh/mesh-uvs";
import { laidMesh } from "./helpers/mesh/mesh-laid";
import { vertexTangents } from "./helpers/mesh/mesh-tangents";
import { decalMeshOf } from "./helpers/mesh/mesh-decals";
import type { BitbybitSettings } from "../kernel-calls/settings";
import { checkedChoice, checkedFrame } from "./helpers/geometry/input-checks";
import type * as Resolved from "../resolved-inputs";

const TRIANGLE_CORNERS = 3;
const LOOP_FILL_RULES: Readonly<Partial<Record<string, FillRule2>>> = {
    [Inputs.Base.loopFillRuleEnum.evenOdd]: "evenOdd",
    [Inputs.Base.loopFillRuleEnum.nonZero]: "nonzero",
};
const MAX_ICOSPHERE_DETAIL = 6;
const MIN_FRUSTUM_SIDES = 3;
const POINT_SIZE = 3;
const MAX_CREASE_ANGLE = 180;
const UV_SIZE = 2;
const FACE_UV_MAPPINGS: ReadonlySet<string> = new Set([Inputs.Base.uvMappingEnum.surface, Inputs.Base.uvMappingEnum.uv]);
const UV_MAPPINGS: readonly Inputs.Base.uvMappingEnum[] = Object.values(Inputs.Base.uvMappingEnum);

function arraysOf(mesh: Inputs.Base.Mesh3): MeshArrays {
    const positions = mesh.flat(2);
    return { positions, indices: Array.from({ length: positions.length / TRIANGLE_CORNERS }, (_, at) => at) };
}

function trianglesOf({ positions, indices }: MeshArrays, place: (position: Inputs.Base.Point3) => Inputs.Base.Point3): Inputs.Base.Mesh3 {
    const corner = (index: number): Inputs.Base.Point3 =>
        place([positions[index * TRIANGLE_CORNERS]!, positions[index * TRIANGLE_CORNERS + 1]!, positions[index * TRIANGLE_CORNERS + 2]!]);
    return Array.from({ length: indices.length / TRIANGLE_CORNERS }, (_, at): Inputs.Base.Triangle3 =>
        [corner(indices[at * TRIANGLE_CORNERS]!), corner(indices[at * TRIANGLE_CORNERS + 1]!), corner(indices[at * TRIANGLE_CORNERS + 2]!)]);
}

function centerOf(center: unknown): Inputs.Base.Point3 {
    if (!isTriple(center)) {
        throw new InputError("`center` is not a point of three finite numbers.", "center");
    }
    return center;
}

function cornersOf(mesh: unknown, property: string): Inputs.Base.Point3[] {
    if (!Array.isArray(mesh) || !mesh.every(triangle => Array.isArray(triangle) && triangle.length === TRIANGLE_CORNERS && triangle.every(isTriple))) {
        throw new InputError(`\`${property}\` is not a list of triangles of three points each, every point three finite numbers.`, property);
    }
    return (mesh as Inputs.Base.Mesh3).flat();
}

function indexedOf(mesh: unknown): MeshArrays {
    const { positions, indices } = (typeof mesh === "object" && mesh !== null ? mesh : {}) as Partial<Record<"positions" | "indices", unknown>>;
    if (!Array.isArray(positions) || positions.length % POINT_SIZE !== 0 || !positions.every(Number.isFinite)) {
        throw new InputError("`mesh` does not hold `positions` as finite numbers, three for each point.", "mesh");
    }
    const pointCount = positions.length / POINT_SIZE;
    if (!Array.isArray(indices) || indices.length % TRIANGLE_CORNERS !== 0 || !indices.every(index => Number.isInteger(index) && index >= 0 && index < pointCount)) {
        throw new InputError("`mesh` does not hold `indices` as point numbers from 0 to one less than its point count, three for each triangle.", "mesh");
    }
    return { positions: positions as number[], indices: indices as number[] };
}

function placedAxesOf(frame: unknown, leftHanded: boolean): FrameAxes {
    const checked = checkedFrame(frame, "frame");
    const placed = leftHanded ? rightHandedTwinFrame(checked) : checked;
    return squareFrame(placed.origin, placed.normal, placed.direction) as FrameAxes;
}

function uvAxesOf(frame: Inputs.Base.Frame | undefined, leftHanded: boolean): FrameAxes {
    if (frame === undefined) {
        return leftHanded ? placedAxesOf(GROUND_FRAME, true) : GROUND_AXES;
    }
    return placedAxesOf(frame, leftHanded);
}

function checkedNormals(normals: unknown, positions: readonly number[]): number[] | undefined {
    if (normals !== undefined && (!Array.isArray(normals) || normals.length !== positions.length || !normals.every(Number.isFinite))) {
        throw new InputError("`mesh` holds `normals` that are not finite numbers, three for each point.", "mesh");
    }
    return normals as number[] | undefined;
}

function checkedUvs(uvs: unknown, positions: readonly number[]): number[] | undefined {
    if (uvs !== undefined && (!Array.isArray(uvs) || uvs.length !== positions.length / POINT_SIZE * UV_SIZE || !uvs.every(Number.isFinite))) {
        throw new InputError("`mesh` holds `uvs` that are not finite numbers, two for each point.", "mesh");
    }
    return uvs as number[] | undefined;
}

function checkedPair(value: unknown, property: string, positive: boolean): [number, number] {
    if (!Array.isArray(value) || value.length !== UV_SIZE || !value.every(item => typeof item === "number" && Number.isFinite(item) && (!positive || item > 0))) {
        throw new InputError(`\`${property}\` is not two ${positive ? "positive" : "finite"} numbers.`, property);
    }
    return [value[0] as number, value[1] as number];
}

function treeOf(mesh: unknown, property: string): TriangleTree {
    const corners = cornersOf(mesh, property);
    return triangleTree(corners.flat(), Array.from({ length: corners.length }, (_, at) => at));
}

/**
 * Geometry on plain triangle meshes: a mesh is a list of triangles, each three points. The methods
 * here work out the plane of a triangle, the distance from a point to a plane, and where two meshes
 * cut through each other, as segments, as polylines or as point lists, measure the volume a closed
 * mesh holds, and build simple meshes (an icosphere, a frustum). Indexed meshes, which store each
 * point once, convert to and from triangle lists and take smooth or creased normals and consistent
 * winding. They need no CAD kernel, so they run on any triangulated data.
 */
export class MeshBitByBit {
    constructor(private readonly vector: Vector, private readonly polyline: Polyline, private readonly settings: () => BitbybitSettings = () => ({})) { }

    /**
     * Measures how far a point is from a plane, with a sign: positive on the side the normal points
     * to, negative on the other.
     *
     * Example: point [0,5,0] and the XZ plane with normal [0,1,0] -> 5
     * @param inputs - The point and the plane
     * @returns The signed distance in model units
     * @group base
     * @shortname signed dist to plane
     * @drawable false
     * @example
     * ```typescript
     * const above = bitbybit.mesh.signedDistanceToPlane({ point: [0, 5, 0], plane: { normal: [0, 1, 0], d: 0 } });
     * ```
     */
    signedDistanceToPlane(inputs: Inputs.Mesh.SignedDistanceFromPlaneToPointDto): number {
        return this.vector.dot({ first: inputs.plane.normal, second: inputs.point }) - inputs.plane.d;
    }

    /**
     * Finds the point of a triangle nearest to another point, with the weight of each corner in it.
     *
     * Each corner times its weight, added up, gives the point; the weights add up to 1. Corners on one
     * line act as the segment they span.
     * Example: point [0.25,0.25,2] and triangle [[0,0,0], [1,0,0], [0,1,0]] -> { point: [0.25,0.25,0], weights: [0.5,0.25,0.25] }
     * @param inputs - The point and the triangle
     * @returns The nearest point and the weight of each corner in it
     * @group traingle
     * @shortname closest point on triangle
     * @drawable false
     * @example
     * ```typescript
     * const nearest = bitbybit.mesh.closestPointOnTriangle({ point: [0.25, 0.25, 2], triangle: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] });
     * ```
     */
    closestPointOnTriangle(inputs: Inputs.Mesh.PointTriangleDto): Inputs.Base.TrianglePoint3 {
        if (!isTriple(inputs.point)) {
            throw new InputError("`point` has to be three finite numbers.", "point");
        }
        if (!Array.isArray(inputs.triangle) || inputs.triangle.length !== TRIANGLE_CORNERS || !inputs.triangle.every(isTriple)) {
            throw new InputError("`triangle` has to be three corners of three finite numbers each.", "triangle");
        }
        const [a, b, c] = inputs.triangle;
        return closestOnTriangle(inputs.point, a, b, c);
    }

    /**
     * Finds the plane a triangle lies in: its unit normal and its distance from the origin along
     * that normal.
     *
     * The normal follows the right-hand rule around the triangle's points. A triangle with no area,
     * whose points are on one line, has no plane and gives undefined.
     * Example: [[0,0,0], [1,0,0], [0,1,0]] -> { normal: [0,0,1], d: 0 }
     * @param inputs - The triangle and the tolerance below which its area counts as zero
     * @returns The plane, or undefined for a flat triangle
     * @group traingle
     * @shortname triangle plane
     * @drawable false
     * @example
     * ```typescript
     * const plane = bitbybit.mesh.calculateTrianglePlane({ triangle: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], tolerance: 1e-7 });
     * ```
     */
    calculateTrianglePlane(inputs: Inputs.Mesh.TriangleToleranceDto): Inputs.Base.TrianglePlane3 | undefined {
        const resolved = resolveDto(Inputs.Mesh.TriangleToleranceDto, inputs) as Resolved.Mesh.TriangleToleranceDto;
        const EPSILON_SQ = (resolved.tolerance || 1e-7) ** 2;

        const edge1 = this.vector.sub({ first: resolved.triangle[1], second: resolved.triangle[0] });
        const edge2 = this.vector.sub({ first: resolved.triangle[2], second: resolved.triangle[0] });
        const normal = this.vector.cross({ first: edge1, second: edge2 });

        if (this.vector.lengthSq({ vector: normal as Inputs.Base.Vector3 }) < EPSILON_SQ) {
            return undefined;
        }

        const normalizedNormal = this.vector.normalized({ vector: normal }) as Inputs.Base.Vector3;
        const d = this.vector.dot({ first: normalizedNormal, second: resolved.triangle[0] });
        return { normal: normalizedNormal, d: d };
    }

    /**
     * Finds the segment where two triangles cut through each other.
     *
     * Triangles that do not touch, are parallel, or lie in the same plane give undefined.
     * Example: a triangle in the XY plane and one standing across it -> the segment where they
     * cross
     * @param inputs - The two triangles and the tolerance
     * @returns The crossing segment, or undefined when there is none
     * @group traingle
     * @shortname triangle-triangle int
     * @drawable false
     * @example
     * ```typescript
     * const cut = bitbybit.mesh.triangleTriangleIntersection({
     *     triangle1: [[0, 0, 0], [2, 0, 0], [1, 2, 0]],
     *     triangle2: [[1, -1, 1], [1, 1, 1], [1, 1, -1]],
     *     tolerance: 1e-7,
     * });
     * ```
     */
    triangleTriangleIntersection(inputs: Inputs.Mesh.TriangleTriangleToleranceDto): Inputs.Base.Segment3 | undefined {
        const resolved = resolveDto(Inputs.Mesh.TriangleTriangleToleranceDto, inputs) as Resolved.Mesh.TriangleTriangleToleranceDto;
        const t1 = resolved.triangle1;
        const t2 = resolved.triangle2;
        const EPSILON = resolved.tolerance || 1e-7;
        const p1 = t1[0], p2 = t1[1], p3 = t1[2];
        const q1 = t2[0], q2 = t2[1], q3 = t2[2];

        const plane1 = this.calculateTrianglePlane({ triangle: t1, tolerance: EPSILON });
        const plane2 = this.calculateTrianglePlane({ triangle: t2, tolerance: EPSILON });

        if (!plane1 || !plane2) {
            return undefined;
        }

        const distQ_Plane1: [number, number, number] = [
            this.signedDistanceToPlane({ point: q1, plane: plane1 }),
            this.signedDistanceToPlane({ point: q2, plane: plane1 }),
            this.signedDistanceToPlane({ point: q3, plane: plane1 }),
        ];

        if ((distQ_Plane1[0] > EPSILON && distQ_Plane1[1] > EPSILON && distQ_Plane1[2] > EPSILON) ||
            (distQ_Plane1[0] < -EPSILON && distQ_Plane1[1] < -EPSILON && distQ_Plane1[2] < -EPSILON)) {
            return undefined;
        }

        const distP_Plane2: [number, number, number] = [
            this.signedDistanceToPlane({ point: p1, plane: plane2 }),
            this.signedDistanceToPlane({ point: p2, plane: plane2 }),
            this.signedDistanceToPlane({ point: p3, plane: plane2 }),
        ];

        if ((distP_Plane2[0] > EPSILON && distP_Plane2[1] > EPSILON && distP_Plane2[2] > EPSILON) ||
            (distP_Plane2[0] < -EPSILON && distP_Plane2[1] < -EPSILON && distP_Plane2[2] < -EPSILON)) {
            return undefined;
        }

        const allDistPZero = distP_Plane2.every(d => Math.abs(d) < EPSILON);
        const allDistQZero = distQ_Plane1.every(d => Math.abs(d) < EPSILON);

        if (allDistPZero && allDistQZero) {
            return undefined;
        }

        const lineDir = this.vector.cross({ first: plane1.normal, second: plane2.normal }) as Inputs.Base.Vector3;
        const det = this.vector.dot({ first: lineDir, second: lineDir });

        if (det < EPSILON * EPSILON) {
            return undefined;
        }

        const t1_intersection_points_3d: Inputs.Base.Point3[] = [];
        const t2_intersection_points_3d: Inputs.Base.Point3[] = [];

        const edges1: Inputs.Base.Segment3[] = [[p1, p2], [p2, p3], [p3, p1]];
        const dists1 = distP_Plane2;
        for (let i = 0; i < 3; ++i) {
            const u = edges1[i]![0];
            const v = edges1[i]![1];
            const du = dists1[i]!;
            const dv = dists1[(i + 1) % 3]!;

            if (Math.abs(du) < EPSILON) {
                t1_intersection_points_3d.push(u);
            }

            if ((du * dv) < 0 && Math.abs(du - dv) > EPSILON) {
                const t = du / (du - dv);
                t1_intersection_points_3d.push(this.computeIntersectionPoint(u, v, t));
            }
        }

        const edges2: Inputs.Base.Segment3[] = [[q1, q2], [q2, q3], [q3, q1]];
        const dists2 = distQ_Plane1;
        for (let i = 0; i < 3; ++i) {
            const u = edges2[i]![0];
            const v = edges2[i]![1];
            const du = dists2[i]!;
            const dv = dists2[(i + 1) % 3]!;

            if (Math.abs(du) < EPSILON) {
                t2_intersection_points_3d.push(u);
            }

            if ((du * dv) < 0 && Math.abs(du - dv) > EPSILON) {
                const t = du / (du - dv);
                t2_intersection_points_3d.push(this.computeIntersectionPoint(u, v, t));
            }
        }

        if (t1_intersection_points_3d.length < 2 || t2_intersection_points_3d.length < 2) {
            return undefined;
        }

        const n1 = plane1.normal;
        const n2 = plane2.normal;
        const d1 = plane1.d;
        const d2 = plane2.d;
        const term1 = this.vector.mul({ vector: n2, scalar: d1 });
        const term2 = this.vector.mul({ vector: n1, scalar: d2 });
        const termSub = this.vector.sub({ first: term1, second: term2 });
        const crossTerm = this.vector.cross({ first: termSub, second: lineDir });
        const lineOrigin = this.vector.mul({ vector: crossTerm, scalar: 1.0 / det }) as Inputs.Base.Point3;


        const t1_params = t1_intersection_points_3d.map(p =>
            this.vector.dot({ first: this.vector.sub({ first: p, second: lineOrigin }), second: lineDir })
        );
        const t2_params = t2_intersection_points_3d.map(p =>
            this.vector.dot({ first: this.vector.sub({ first: p, second: lineOrigin }), second: lineDir })
        );

        const t1Interval: [number, number] = [Math.min(...t1_params), Math.max(...t1_params)];
        const t2Interval: [number, number] = [Math.min(...t2_params), Math.max(...t2_params)];

        const intersectionMinParam = Math.max(t1Interval[0], t2Interval[0]);
        const intersectionMaxParam = Math.min(t1Interval[1], t2Interval[1]);

        if (intersectionMinParam < intersectionMaxParam - (EPSILON * det)) {
            const point1 = this.vector.add({ first: lineOrigin, second: this.vector.mul({ vector: lineDir, scalar: intersectionMinParam / det }) }) as Inputs.Base.Point3;
            const point2 = this.vector.add({ first: lineOrigin, second: this.vector.mul({ vector: lineDir, scalar: intersectionMaxParam / det }) }) as Inputs.Base.Point3;

            const segVec = this.vector.sub({ first: point1, second: point2 });
            if (this.vector.lengthSq({ vector: segVec as Inputs.Base.Vector3 }) > EPSILON * EPSILON) {
                return [point1, point2];
            } else {
                return undefined;
            }
        } else {
            return undefined;
        }
    }

    /**
     * Finds every segment where the surfaces of two meshes cut through each other, testing each
     * triangle of one against each triangle of the other.
     *
     * Example: a cube mesh and a sphere mesh -> the segments that together trace their intersection
     * curve
     * @param inputs - The two meshes and the tolerance
     * @returns The crossing segments, in no particular order
     * @group mesh
     * @shortname mesh-mesh int segments
     * @drawable false
     * @example
     * ```typescript
     * const segments = bitbybit.mesh.meshMeshIntersectionSegments({ mesh1: cubeTriangles, mesh2: sphereTriangles, tolerance: 1e-7 });
     * ```
     */
    meshMeshIntersectionSegments(inputs: Inputs.Mesh.MeshMeshToleranceDto): Inputs.Base.Segment3[] {
        const resolved = resolveDto(Inputs.Mesh.MeshMeshToleranceDto, inputs) as Resolved.Mesh.MeshMeshToleranceDto;
        const mesh1 = resolved.mesh1;
        const mesh2 = resolved.mesh2;
        const intersectionSegments: Inputs.Base.Segment3[] = [];

        for (let i = 0; i < mesh1.length; ++i) {
            for (let j = 0; j < mesh2.length; ++j) {
                const triangle1 = mesh1[i]!;
                const triangle2 = mesh2[j]!;

                const segment = this.triangleTriangleIntersection({ triangle1, triangle2, tolerance: resolved.tolerance });

                if (segment) {
                    intersectionSegments.push(segment);
                }
            }
        }

        return intersectionSegments;
    }

    /**
     * Finds where the surfaces of two meshes cut through each other and joins the pieces into
     * polylines, closed where the curve loops.
     *
     * Example: a cube mesh and a sphere mesh -> closed polylines where the two surfaces meet
     * @param inputs - The two meshes and the tolerance
     * @returns The intersection curves as polylines
     * @group mesh
     * @shortname mesh-mesh int polylines
     * @drawable true
     * @example
     * ```typescript
     * const curves = bitbybit.mesh.meshMeshIntersectionPolylines({ mesh1: cubeTriangles, mesh2: sphereTriangles, tolerance: 1e-7 });
     * ```
     */
    meshMeshIntersectionPolylines(inputs: Inputs.Mesh.MeshMeshToleranceDto): Inputs.Base.Polyline3[] {
        const resolved = resolveDto(Inputs.Mesh.MeshMeshToleranceDto, inputs) as Resolved.Mesh.MeshMeshToleranceDto;
        const segments = this.meshMeshIntersectionSegments(resolved);
        return this.polyline.sortSegmentsIntoPolylines({ segments, tolerance: resolved.tolerance });
    }

    /**
     * Finds where the surfaces of two meshes cut through each other, as one list of points per
     * curve.
     *
     * A closed curve repeats its first point at the end so the loop is explicit.
     * Example: a cube mesh and a sphere mesh -> point lists tracing where the two surfaces meet
     * @param inputs - The two meshes and the tolerance
     * @returns One point list per intersection curve
     * @group mesh
     * @shortname mesh-mesh int points
     * @drawable false
     * @example
     * ```typescript
     * const curves = bitbybit.mesh.meshMeshIntersectionPoints({ mesh1: cubeTriangles, mesh2: sphereTriangles, tolerance: 1e-7 });
     * ```
     */
    meshMeshIntersectionPoints(inputs: Inputs.Mesh.MeshMeshToleranceDto): Inputs.Base.Point3[][] {
        const resolved = resolveDto(Inputs.Mesh.MeshMeshToleranceDto, inputs) as Resolved.Mesh.MeshMeshToleranceDto;
        const polylines = this.meshMeshIntersectionPolylines(resolved);
        return polylines.map(polyline => {
            if(polyline.isClosed){
                return [...polyline.points, polyline.points[0]!];
            } else {
                return polyline.points;
            }
        });
    }

    private computeIntersectionPoint(u: Inputs.Base.Point3, v: Inputs.Base.Point3, t: number) {
        return this.vector.add(
            {
                first: u,
                second: this.vector.mul({
                    vector: this.vector.sub({
                        first: v,
                        second: u
                    }),
                    scalar: t
                })
            }) as Inputs.Base.Point3;
    }

    /**
     * Cuts a flat polygon, with any holes through it, into triangles.
     *
     * Every corner stays a corner of a triangle, so neighbouring polygons give a mesh closed along
     * the edges they share. The triangles face the way the outline turns, by the right-hand rule;
     * holes may run either way.
     * Example: a 4 by 4 square -> two triangles
     * @param inputs - The outline and its holes
     * @returns The triangles, each three points
     * @group polygon
     * @shortname triangulate polygon
     * @drawable false
     * @example
     * ```typescript
     * const triangles = bitbybit.mesh.triangulatePolygon({ points: [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]], holes: [[[1, 1, 0], [3, 1, 0], [3, 3, 0], [1, 3, 0]]] });
     * ```
     */
    triangulatePolygon(inputs: Inputs.Mesh.PolygonWithHolesDto): Inputs.Base.Mesh3 {
        const loops = [inputs.points, ...(inputs.holes ?? [])];
        const corners = loops.flat();
        const positions = corners.flat();
        let next = 0;
        const indices = loops.map((loop) => loop.map(() => next++));
        const triangles = triangulateFace(positions, indices);
        const mesh: Inputs.Base.Mesh3 = [];
        for (let at = 0; at + 2 < triangles.length; at += TRIANGLE_CORNERS) {
            mesh.push([[...corners[triangles[at]!]!], [...corners[triangles[at + 1]!]!], [...corners[triangles[at + 2]!]!]]);
        }
        return mesh;
    }

    /**
     * Fills closed loops lying in one plane with triangles, as letters are filled.
     *
     * Outlines and holes come from how the loops nest, in any order or direction; under the default
     * even-odd rule the middle of an `O` stays open.
     * Example: a 4 by 4 square around a 2 by 2 square -> a ring of area 12
     * @param inputs - The loops and the fill rule
     * @returns The triangles, each three points
     * @group polygon
     * @shortname triangulate loops
     * @drawable false
     * @example
     * ```typescript
     * const outer = [[-2, -2, 0], [2, -2, 0], [2, 2, 0], [-2, 2, 0]];
     * const inner = [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]];
     * const ring = bitbybit.mesh.triangulateLoops({ loops: [outer, inner], fillRule: Bit.Inputs.Base.loopFillRuleEnum.evenOdd });
     * ```
     */
    triangulateLoops(inputs: Inputs.Mesh.TriangulateLoopsDto): Inputs.Base.Mesh3 {
        const resolved = resolveDto(Inputs.Mesh.TriangulateLoopsDto, inputs) as Resolved.Mesh.TriangulateLoopsDto;
        const corners = resolved.loops.flat();
        const positions = corners.flat();
        let next = 0;
        const loops = resolved.loops.map((loop) => loop.map(() => next++));
        const rule = LOOP_FILL_RULES[resolved.fillRule];
        if (rule === undefined) {
            throw new InputError(`\`fillRule\` is ${String(resolved.fillRule)}, which is none of ${Object.keys(LOOP_FILL_RULES).join(", ")}.`, "fillRule");
        }
        const triangles = filledLoopTriangles(positions, loops, rule);
        const mesh: Inputs.Base.Mesh3 = [];
        for (let at = 0; at + 2 < triangles.length; at += TRIANGLE_CORNERS) {
            mesh.push([[...corners[triangles[at]!]!], [...corners[triangles[at + 1]!]!], [...corners[triangles[at + 2]!]!]]);
        }
        return mesh;
    }

    /**
     * Measures the volume a closed triangle mesh encloses, with a sign: positive when its triangles
     * face outwards by the right-hand rule, negative when they all face inwards.
     *
     * A mesh that is not closed has no inside, and the number it gives means nothing.
     * Example: a unit cube facing outwards -> 1
     * @param inputs - The mesh
     * @returns The enclosed volume in cubic model units
     * @group measure
     * @shortname signed volume
     * @drawable false
     * @example
     * ```typescript
     * const volume = bitbybit.mesh.signedVolume({ mesh: [[[0, 0, 0], [0, 1, 0], [1, 0, 0]], [[0, 0, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]] });
     * ```
     */
    signedVolume(inputs: Inputs.Mesh.MeshDto): number {
        const { positions, indices } = arraysOf(inputs.mesh);
        return signedVolumeOf(positions, indices);
    }

    /**
     * Tells whether two triangle meshes come within a distance of each other, touching and
     * crossing included, as a quick collision test.
     *
     * It stops at the first triangles close enough; a mesh, or any separate piece of one, wholly
     * inside a closed one counts too.
     * Example: two unit cubes half a unit apart, distance 0.6 -> true; distance 0.4 -> false
     * @param inputs - The two meshes and the distance
     * @returns True when the meshes come within the distance
     * @group measure
     * @shortname meshes within
     * @drawable false
     * @example
     * ```typescript
     * const close = bitbybit.mesh.meshesWithin({ mesh1: bracket, mesh2: bolt, distance: 0.5 });
     * ```
     */
    meshesWithin(inputs: Inputs.Mesh.MeshesWithinDto): boolean {
        const resolved = resolveDto(Inputs.Mesh.MeshesWithinDto, inputs) as Resolved.Mesh.MeshesWithinDto;
        if (!(resolved.distance >= 0)) {
            throw new InputError(`\`distance\` is ${resolved.distance}; it must be a number from 0.`, "distance");
        }
        const first = treeOf(resolved.mesh1, "mesh1");
        const second = treeOf(resolved.mesh2, "mesh2");
        return treesWithin(first, second, resolved.distance) || treesNested(first, second);
    }

    /**
     * Tells whether a point lies inside a closed triangle mesh.
     *
     * Rays from the point in three directions count the triangles they cross; an odd count for
     * most of them means inside. A mesh that is not closed has no inside, and the answer means
     * nothing. Example: [0.5, 0.5, 0.5] in a unit cube -> true
     * @param inputs - The closed mesh and the point
     * @returns True when the point is inside the mesh
     * @group measure
     * @shortname is point inside
     * @drawable false
     * @example
     * ```typescript
     * const inside = bitbybit.mesh.isPointInside({ mesh: housing, point: [0, 0, 5] });
     * ```
     */
    isPointInside(inputs: Inputs.Mesh.MeshPointDto): boolean {
        const point: unknown = inputs.point;
        if (!isTriple(point)) {
            throw new InputError("`point` is not a point of three finite numbers.", "point");
        }
        return pointInTree(treeOf(inputs.mesh, "mesh"), point);
    }

    /**
     * Finds the nearest point on a triangle mesh to each point: on a face, an edge or a corner.
     *
     * The mesh may be open; a point inside a closed mesh gets the nearest point on its surface.
     * Pass all the points in one call: it is much quicker. Example: [0.5, 0.5, 3] over a unit
     * cube -> [0.5, 0.5, 1]
     * @param inputs - The mesh and the points
     * @returns The nearest point on the mesh for each point, in the same order
     * @group measure
     * @shortname closest points on mesh
     * @drawable true
     * @example
     * ```typescript
     * const onShell = bitbybit.mesh.closestPointsOnMesh({ mesh: shell, points: [[0, 0, 50], [20, 0, 40]] });
     * ```
     */
    closestPointsOnMesh(inputs: Inputs.Mesh.MeshPointsDto): Inputs.Base.Point3[] {
        const points: unknown = inputs.points;
        if (!Array.isArray(points) || !points.every(isTriple)) {
            throw new InputError("`points` is not a list of points of three finite numbers each.", "points");
        }
        const tree = treeOf(inputs.mesh, "mesh");
        if (tree.starts.length === 0) {
            throw new InputError("`mesh` holds no triangles, so no point lies on it.", "mesh");
        }
        return (points as Inputs.Base.Point3[]).map(point => closestOnTree(tree, point)!.point);
    }

    /**
     * Makes a sphere as an evenly triangulated mesh, the icosahedron split `detail` times.
     *
     * Its triangles are close to equal in size everywhere, unlike a sphere made of latitude and
     * longitude bands, and each faces outward. Each level of detail has four times the triangles.
     * Example: detail 0 -> 20 triangles, detail 2 -> 320
     * @param inputs - The center, the radius and the detail
     * @returns The sphere's triangles
     * @group primitives
     * @shortname icosphere
     * @drawable true
     * @example
     * ```typescript
     * const sphere = bitbybit.mesh.icosphere({ center: [0, 0, 0], radius: 5, detail: 3 });
     * ```
     */
    icosphere(inputs: Inputs.Mesh.IcosphereDto): Inputs.Base.Mesh3 {
        const resolved = resolveDto(Inputs.Mesh.IcosphereDto, inputs) as Resolved.Mesh.IcosphereDto;
        if (!(resolved.radius > 0 && resolved.radius < Infinity)) {
            throw new InputError("`radius` is not a number above 0.", "radius");
        }
        if (!Number.isInteger(resolved.detail) || resolved.detail < 0 || resolved.detail > MAX_ICOSPHERE_DETAIL) {
            throw new InputError(`\`detail\` is not a whole number from 0 to ${MAX_ICOSPHERE_DETAIL}.`, "detail");
        }
        const center = centerOf(resolved.center);
        return trianglesOf(icosphere(resolved.detail), position => add3(center, scale3(position, resolved.radius)));
    }

    /**
     * Makes a cone, a cylinder or a cone with its tip cut off, as a closed triangulated mesh.
     *
     * It stands on `center` and rises along `direction` by `height`, with flat ends and `sides`
     * flat faces around. Equal radii make a cylinder.
     * Example: top radius 0, height 2 -> a cone 2 units tall
     * @param inputs - The bottom center, the direction, the radii, the height and the sides
     * @returns The shape's triangles
     * @group primitives
     * @shortname frustum
     * @drawable true
     * @example
     * ```typescript
     * const cone = bitbybit.mesh.frustum({ center: [0, 0, 0], bottomRadius: 2, topRadius: 0, height: 4, sides: 32 });
     * ```
     */
    frustum(inputs: Inputs.Mesh.FrustumDto): Inputs.Base.Mesh3 {
        const resolved = resolveDto(Inputs.Mesh.FrustumDto, inputs) as Resolved.Mesh.FrustumDto;
        if (!(resolved.bottomRadius >= 0 && resolved.topRadius >= 0 && resolved.bottomRadius + resolved.topRadius > 0)) {
            throw new InputError("`bottomRadius` and `topRadius` are not numbers of 0 or more with at least one above 0.", resolved.bottomRadius >= 0 ? "topRadius" : "bottomRadius");
        }
        if (!(resolved.height > 0 && resolved.height < Infinity)) {
            throw new InputError("`height` is not a number above 0.", "height");
        }
        if (!Number.isInteger(resolved.sides) || resolved.sides < MIN_FRUSTUM_SIDES) {
            throw new InputError(`\`sides\` is not a whole number of at least ${MIN_FRUSTUM_SIDES}.`, "sides");
        }
        const center = centerOf(resolved.center);
        const axes = isTriple(resolved.direction) ? axesAlong(center, resolved.direction) : undefined;
        if (axes === undefined) {
            throw new InputError("`direction` is not a vector of three finite numbers with a length.", "direction");
        }
        return trianglesOf(frustum(resolved.sides, resolved.bottomRadius, resolved.topRadius, resolved.height), position => pointToWorld(axes, position));
    }
    /**
     * Turns a list of triangles into an indexed mesh, which stores each point once.
     *
     * Corners that agree within `tolerance` in every coordinate become one point, kept where it first
     * appears, so triangles that meet share their corners and the mesh knows its neighbours.
     * Example: two triangles that share an edge -> 4 points and 6 indices
     * @param inputs - The triangles and the tolerance
     * @returns The indexed mesh
     * @group indexed
     * @shortname to indexed
     * @drawable false
     * @example
     * ```typescript
     * const indexed = bitbybit.mesh.toIndexed({ mesh: bitbybit.mesh.icosphere({ radius: 1, detail: 1 }) });
     * ```
     */
    toIndexed(inputs: Inputs.Mesh.MeshToIndexedDto): Inputs.Base.IndexedMesh {
        const resolved = resolveDto(Inputs.Mesh.MeshToIndexedDto, inputs) as Resolved.Mesh.MeshToIndexedDto;
        if (!(resolved.tolerance >= 0)) {
            throw new InputError("`tolerance` is not a number of 0 or more.", "tolerance");
        }
        const { kept, indexes } = uniqueVectors(cornersOf(resolved.mesh, "mesh"), resolved.tolerance);
        return { positions: kept.flat(), indices: indexes };
    }

    /**
     * Turns an indexed mesh back into a list of triangles, each written out as its three points.
     *
     * Normals the mesh carries are left out, since a triangle list has no place for them.
     * Example: 4 points and indices [0, 1, 2, 1, 3, 2] -> 2 triangles
     * @param inputs - The indexed mesh
     * @returns The triangles
     * @group indexed
     * @shortname from indexed
     * @drawable true
     * @example
     * ```typescript
     * const triangles = bitbybit.mesh.fromIndexed({ mesh: { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] } });
     * ```
     */
    fromIndexed(inputs: Inputs.Mesh.IndexedMeshDto): Inputs.Base.Mesh3 {
        return trianglesOf(indexedOf(inputs.mesh), position => position);
    }

    /**
     * Turns a grid of points, row by row, into an indexed mesh, two triangles to each cell between
     * four neighbouring points.
     *
     * The triangles face along the cross product of the step to the next row and the step along a row.
     * Example: 3 rows of 4 points -> 12 points and 12 triangles
     * @param inputs - The points row by row
     * @returns The indexed mesh
     * @group indexed
     * @shortname from point grid
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const grid = [0, 1, 2].map(i => [0, 1, 2, 3].map(j => [i, j, (i * j) / 4] as [number, number, number]));
     * const mesh = bitbybit.mesh.fromPointGrid({ points: grid });
     * ```
     */
    fromPointGrid(inputs: Inputs.Mesh.PointGridDto): Inputs.Base.IndexedMesh {
        const { points } = inputs;
        const columns = Array.isArray(points) && Array.isArray(points[0]) ? points[0].length : 0;
        if (!Array.isArray(points) || points.length < 2 || columns < 2 || points.some(row => !Array.isArray(row) || row.length !== columns)) {
            throw new InputError("`points` is not a grid of at least two rows of at least two points, every row as long as the first.", "points");
        }
        const notPoint = points.findIndex(row => !row.every(isTriple));
        if (notPoint >= 0) {
            throw new InputError(`\`points[${notPoint}]\` holds something other than points of three finite numbers.`, "points");
        }
        return { positions: points.flat(2), indices: gridTriangles(points.length, columns) };
    }

    /**
     * Gives an indexed mesh smooth normals, one per point, so it shades without visible facets.
     *
     * Each point's normal sums those of the triangles around it, a large triangle counting for more
     * than a sliver. The points and triangles stay as they are.
     * Example: a welded cube -> 2 corner normals on diagonals, 6 tipped 19.47 degrees
     * @param inputs - The indexed mesh
     * @returns The mesh with `normals` filled in
     * @group indexed
     * @shortname smooth normals
     * @drawable false
     * @example
     * ```typescript
     * const smooth = bitbybit.mesh.smoothNormals({ mesh: bitbybit.mesh.toIndexed({ mesh: bitbybit.mesh.icosphere({ radius: 1, detail: 2 }) }) });
     * ```
     */
    smoothNormals(inputs: Inputs.Mesh.IndexedMeshDto): Inputs.Base.IndexedMesh {
        const { positions, indices } = indexedOf(inputs.mesh);
        return { positions: positions.slice(), indices: indices.slice(), normals: computeVertexNormals(positions, indices) };
    }

    /**
     * Gives an indexed mesh normals that keep its sharp edges sharp and smooth the rest.
     *
     * Where triangles turn from each other by more than `angle`, the point between them is split,
     * one copy per side, so a cube keeps hard edges while a cylinder's side shades smoothly.
     * Example: a welded cube, angle 30 -> 24 points, 4 per face
     * @param inputs - The indexed mesh and the angle of its sharp edges
     * @returns The mesh with its points split at sharp edges and `normals` filled in
     * @group indexed
     * @shortname creased normals
     * @drawable false
     * @example
     * ```typescript
     * const shaded = bitbybit.mesh.creasedNormals({ mesh: indexed, angle: 30 });
     * ```
     */
    creasedNormals(inputs: Inputs.Mesh.CreasedNormalsDto): Inputs.Base.IndexedMesh {
        const resolved = resolveDto(Inputs.Mesh.CreasedNormalsDto, inputs) as Resolved.Mesh.CreasedNormalsDto;
        const { positions, indices } = indexedOf(resolved.mesh);
        if (!(resolved.angle >= 0 && resolved.angle <= MAX_CREASE_ANGLE)) {
            throw new InputError(`\`angle\` is not a number of degrees from 0 to ${MAX_CREASE_ANGLE}.`, "angle");
        }
        const creased = creasedVertices(positions, indices, resolved.angle);
        return {
            positions: Array.from(creased.sources).flatMap(source => positions.slice(source * POINT_SIZE, source * POINT_SIZE + POINT_SIZE)),
            indices: Array.from(creased.indices),
            normals: Array.from(creased.normals),
        };
    }

    /**
     * Splits an indexed mesh into its connected pieces and finds the triangles that wind against
     * the first triangle of their piece.
     *
     * Triangles that share an edge belong to one piece; an edge more than two share is not followed.
     * Example: two separate triangles -> count 2, nothing to turn over
     * @param inputs - The indexed mesh
     * @returns Per triangle, whether to turn it over and its piece, and the number of pieces
     * @group indexed
     * @shortname winding pieces
     * @drawable false
     * @example
     * ```typescript
     * const { count, pieces } = bitbybit.mesh.windingPieces({ mesh: indexed });
     * ```
     */
    windingPieces(inputs: Inputs.Mesh.IndexedMeshDto): Inputs.Base.MeshWindingPieces {
        const { indices } = indexedOf(inputs.mesh);
        const { flips, component, count } = windingComponents(indices);
        return { turnOver: Array.from(flips, flip => flip === 1), pieces: Array.from(component), count };
    }

    /**
     * Turns over the triangles of an indexed mesh that wind against the rest of their piece.
     *
     * Each connected piece keeps the winding most of its area has, so a few triangles written inside
     * out are mended and a piece wound inward on purpose stays.
     * Example: a cube with one face inside out -> every face outward
     * @param inputs - The indexed mesh
     * @returns The mesh with those triangles turned over; normals are left out
     * @group indexed
     * @shortname orient consistently
     * @drawable false
     * @example
     * ```typescript
     * const mended = bitbybit.mesh.orientConsistently({ mesh: indexed });
     * ```
     */
    orientConsistently(inputs: Inputs.Mesh.IndexedMeshDto): Inputs.Base.IndexedMesh {
        const { positions, indices } = indexedOf(inputs.mesh);
        const repairs = windingRepairs(positions, indices);
        const turned = indices.slice();
        repairs.forEach((repair, triangle) => {
            if (repair === 1) {
                turned[triangle * TRIANGLE_CORNERS + 1] = indices[triangle * TRIANGLE_CORNERS + 2]!;
                turned[triangle * TRIANGLE_CORNERS + 2] = indices[triangle * TRIANGLE_CORNERS + 1]!;
            }
        });
        return { positions: positions.slice(), indices: turned };
    }

    /**
     * Lays texture coordinates on a mesh, as one face, in model units.
     *
     * `auto` treats a flat mesh as `box` and a curved one as `surface`. v runs down the image.
     * Left-handed systems mirror the mesh and the frame first, like files.
     * Example: a 600 mm floor square, box, size [600, 600] -> u from 0 to 1
     * @param inputs - The mesh, the mapping, its frame and where the image goes
     * @returns Two texture coordinates per point, in the mesh's order
     * @group indexed
     * @shortname mapped uvs
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const uvs = bitbybit.mesh.mappedUvs({ mesh: indexed, mapping: Bit.Inputs.Base.uvMappingEnum.box, size: [600, 600] });
     * ```
     */
    mappedUvs(inputs: Inputs.Mesh.MappedUvsDto): number[] {
        const resolved = resolveDto(Inputs.Mesh.MappedUvsDto, inputs) as Resolved.Mesh.MappedUvsDto;
        const mapping = checkedChoice(resolved.mapping, UV_MAPPINGS, "mapping");
        const { positions, indices } = indexedOf(resolved.mesh);
        const normals = checkedNormals(resolved.mesh.normals, positions);
        const uvs = checkedUvs(resolved.mesh.uvs, positions);
        if (uvs === undefined && FACE_UV_MAPPINGS.has(mapping)) {
            throw new InputError(`The \`${mapping}\` mapping reads the mesh's own \`uvs\`, and \`mesh\` holds none.`, "mesh");
        }
        if (!Number.isFinite(resolved.rotation)) {
            throw new InputError("`rotation` is not a finite number of degrees.", "rotation");
        }
        const offset = checkedPair(resolved.offset, "offset", false);
        const leftHanded = this.settings().coordinateSystem === Inputs.Base.coordinateSystemEnum.leftHanded;
        const face = { positions, indices, normals, uvs };
        const mapped = mappedUvs(leftHanded ? rightHandedTwin(face) : face, mapping, uvAxesOf(resolved.frame, leftHanded));
        return resolved.size === undefined ? mapped : placedUvs(mapped, { size: checkedPair(resolved.size, "size", true), rotation: resolved.rotation, offset });
    }

    /**
     * Lays texture coordinates on a whole mesh, such as a solid's, splitting its points at seams and
     * sharp edges.
     *
     * `box` picks each triangle's side; `cylindrical` and `spherical` cut the image behind the
     * frame's X axis.
     * Example: a welded 600 mm cube, box, size [600, 600] -> 24 points, one image a face
     * @param inputs - The mesh, the mapping, its frame, where the image goes and the sharp angle
     * @returns The mesh with `normals` and `uvs`, its points split at seams and sharp edges
     * @group indexed
     * @shortname mapped mesh
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const laid = bitbybit.mesh.mappedMesh({ mesh: indexed, mapping: Bit.Inputs.Base.uvMappingEnum.box, size: [600, 600] });
     * ```
     */
    mappedMesh(inputs: Inputs.Mesh.MappedMeshDto): Inputs.Base.IndexedMesh {
        const resolved = resolveDto(Inputs.Mesh.MappedMeshDto, inputs) as Resolved.Mesh.MappedMeshDto;
        const mapping = checkedChoice(resolved.mapping, UV_MAPPINGS, "mapping");
        const { positions, indices } = indexedOf(resolved.mesh);
        const uvs = checkedUvs(resolved.mesh.uvs, positions);
        if (uvs === undefined && FACE_UV_MAPPINGS.has(mapping)) {
            throw new InputError(`The \`${mapping}\` mapping reads the mesh's own \`uvs\`, and \`mesh\` holds none.`, "mesh");
        }
        if (!Number.isFinite(resolved.rotation)) {
            throw new InputError("`rotation` is not a finite number of degrees.", "rotation");
        }
        if (!(resolved.angle >= 0 && resolved.angle <= MAX_CREASE_ANGLE)) {
            throw new InputError(`\`angle\` is not a number of degrees from 0 to ${MAX_CREASE_ANGLE}.`, "angle");
        }
        const offset = checkedPair(resolved.offset, "offset", false);
        const leftHanded = this.settings().coordinateSystem === Inputs.Base.coordinateSystemEnum.leftHanded;
        const face = { positions, indices, uvs };
        const axes = uvAxesOf(resolved.frame, leftHanded);
        const corners = leftHanded ? twinCornersBack(cornerUvs(rightHandedTwin(face), mapping, axes)) : cornerUvs(face, mapping, axes);
        const placed = resolved.size === undefined ? corners : placedUvs(corners, { size: checkedPair(resolved.size, "size", true), rotation: resolved.rotation, offset });
        const laid = laidMesh(positions, indices, placed, resolved.angle);
        return { positions: Array.from(laid.positions), indices: Array.from(laid.indices), normals: Array.from(laid.normals), uvs: Array.from(laid.uvs) };
    }

    /**
     * Works out the tangents normal maps are shaded by, from an indexed mesh's normals and texture coordinates.
     *
     * Each point gets the direction u grows in, square to its normal, then a sign, -1 where the
     * image is mirrored, as glTF reads tangents.
     * Example: a square facing +Z, u along X, v down Y -> every tangent [1, 0, 0, 1]
     * @param inputs - The indexed mesh, with its normals and texture coordinates
     * @returns Four numbers per point, in the mesh's order: the direction, then the sign
     * @group indexed
     * @shortname tangents
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const smooth = bitbybit.mesh.smoothNormals({ mesh: bitbybit.mesh.toIndexed({ mesh: bitbybit.mesh.icosphere({ radius: 100, detail: 2 }) }) });
     * const uvs = bitbybit.mesh.mappedUvs({ mesh: smooth, mapping: Bit.Inputs.Base.uvMappingEnum.box, size: [50, 50] });
     * const tangents = bitbybit.mesh.tangents({ mesh: { ...smooth, uvs } });
     * ```
     */
    tangents(inputs: Inputs.Mesh.IndexedMeshDto): number[] {
        const { positions, indices } = indexedOf(inputs.mesh);
        const normals = checkedNormals(inputs.mesh.normals, positions);
        const uvs = checkedUvs(inputs.mesh.uvs, positions);
        if (normals === undefined || uvs === undefined) {
            throw new InputError("`mesh` holds no `normals` or no `uvs`, and tangents are worked out from both.", "mesh");
        }
        return vertexTangents(positions, normals, uvs, indices);
    }

    /**
     * Makes a decal: the part of a mesh inside a box round a frame, with an image laid across it.
     *
     * Like a sticker, it leaves out the triangles facing away. Left-handed systems mirror the mesh
     * first.
     * Example: a 2 by 2 plate, a decal of size [1, 1] at its middle -> a 1 by 1 square
     * @param inputs - The mesh, and the decal's frame, size, turn, depth and lift
     * @returns The decal as an indexed mesh with normals and texture coordinates
     * @group indexed
     * @shortname decal mesh
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const decal = bitbybit.mesh.decalMesh({ mesh: indexed, frame: { origin: [0, 0, 10], normal: [0, 0, 1], direction: [1, 0, 0] }, size: [40, 20] });
     * ```
     */
    decalMesh(inputs: Inputs.Mesh.DecalMeshDto): Inputs.Base.IndexedMesh {
        const resolved = resolveDto(Inputs.Mesh.DecalMeshDto, inputs) as Resolved.Mesh.DecalMeshDto;
        const { positions, indices } = indexedOf(resolved.mesh);
        const normals = checkedNormals(resolved.mesh.normals, positions);
        const size = checkedPair(resolved.size, "size", true);
        const depth = resolved.depth ?? Math.max(...size);
        if (!Number.isFinite(depth) || depth <= 0) {
            throw new InputError("`depth` is not a positive number.", "depth");
        }
        if (!Number.isFinite(resolved.rotation)) {
            throw new InputError("`rotation` is not a finite number of degrees.", "rotation");
        }
        if (!Number.isFinite(resolved.lift) || resolved.lift < 0) {
            throw new InputError("`lift` is not a number of at least 0.", "lift");
        }
        const leftHanded = this.settings().coordinateSystem === Inputs.Base.coordinateSystemEnum.leftHanded;
        const face = { positions, indices, normals };
        const decal = decalMeshOf(leftHanded ? rightHandedTwin(face) : face, placedAxesOf(resolved.frame, leftHanded), { size, depth, rotation: resolved.rotation, lift: resolved.lift });
        if (!leftHanded) {
            return { positions: decal.positions, indices: decal.indices, normals: decal.normals, uvs: decal.uvs };
        }
        const back = rightHandedTwin(decal);
        return { positions: Array.from(back.positions), indices: Array.from(back.indices), normals: Array.from(back.normals ?? []), uvs: decal.uvs };
    }
}
