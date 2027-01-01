import * as Inputs from "../inputs";
import type { Polyline } from "./polyline";
import type { Vector } from "./vector";
import { InputError, isFiniteNumber, resolveDto } from "../kernel-calls";
import { signedVolumeOf, surfaceAreaOf } from "./helpers/mesh/mesh-measures";
import { joinedMassProperties, massPropertiesOf, movedMassProperties } from "./helpers/mesh/mesh-mass";
import { convexHullOf } from "./helpers/mesh/convex-hull";
import { treesCrossing } from "./helpers/mesh/mesh-clearance";
import { clearanceOf, closestOnTree, closestOnTriangle, piecesOf, pointInTree, treesNested, treesWithin, triangleTree } from "./helpers/mesh/mesh-proximity";
import type { CreasedVertices, MeshArrays, OutlinesToCheck, TriangleTree, UvLaying } from "./helpers/helper-types";
import { gridTriangles, triangulateFace } from "./helpers/geometry/triangulation";
import { filledLoopTriangles } from "./helpers/geometry/loop-fill";
import type { FillRule2 } from "./helpers/geometry/polygon-nesting";
import { outlineIssues2 } from "./helpers/geometry/outline-checks";
import { roundedOutline2, wound2 } from "./helpers/geometry/polygons";
import { frustum, icosphere, placedMesh } from "./helpers/mesh/mesh-primitives";
import { extrudedSolid, revolvedSolid } from "./helpers/mesh/mesh-solids";
import { GROUND_FRAME, axesAlong, isTriple, pointToWorld, unitOf } from "./helpers/geometry/frame-axes";
import type { FrameAxes } from "./helpers/geometry/frame-axes";
import { add3, dot3, length3, scale3 } from "./helpers/geometry/vectors";
import { composed, followedBy, isRigidMatrix, movedPoint, rigidInverse } from "./helpers/geometry/matrices";
import { IDENTITY_MATRIX } from "./helpers/geometry/matrices.constants";
import { flatFaceWeights } from "./helpers/mesh/flat-face-weights";
import { computeVertexNormals, creasedVertices } from "./helpers/mesh/mesh-normals";
import { joinedMesh, movedMesh } from "./helpers/mesh/mesh-moved";
import { windingComponents, windingRepairs } from "./helpers/mesh/mesh-orientation";
import { uniqueVectors } from "./helpers/geometry/vector-grid";
import { cornerUvs, layingAxesOf, mappedUvs, placedUvs } from "./helpers/mesh/mesh-uvs";
import { checkedIndexed, checkedMass, checkedMasses, checkedNormals, checkedPrepared, checkedUvs, cornersOf, indexedOf } from "./helpers/mesh/mesh-checks";
import { laidMesh } from "./helpers/mesh/mesh-laid";
import { crossPlane, PlaneCrossings } from "./helpers/mesh/mesh-plane-section";
import { firstAlongRay } from "./helpers/mesh/mesh-ray";
import { triangleUvStretch } from "./helpers/mesh/mesh-stretch";
import { vertexTangents } from "./helpers/mesh/mesh-tangents";
import { decalMeshOf } from "./helpers/mesh/mesh-decals";
import type { BitbybitSettings } from "../kernel-calls/settings";
import { checkedChoice, checkedFrame, checkedNumber, checkedPoints, checkedTransformation, checkedWhole, checkedWithin } from "./helpers/geometry/input-checks";
import type * as Resolved from "../resolved-inputs";

const TRIANGLE_CORNERS = 3;
const DEFAULT_TOLERANCE = 1e-7;
const FEWEST_HULL_CORNERS = 4;
const LOOP_FILL_RULES: Readonly<Partial<Record<string, FillRule2>>> = {
    [Inputs.Base.loopFillRuleEnum.evenOdd]: "evenOdd",
    [Inputs.Base.loopFillRuleEnum.nonZero]: "nonzero",
};
const MAX_ICOSPHERE_DETAIL = 6;
const MIN_FRUSTUM_SIDES = 3;
const POINT_SIZE = 3;
const MAX_CREASE_ANGLE = 180;
const SOLID_SHARP_ANGLE = 35;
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

function placedAxesOf(frame: unknown, leftHanded: boolean): FrameAxes {
    return layingAxesOf(checkedFrame(frame, "frame"), leftHanded) as FrameAxes;
}

function checkedPair(value: unknown, property: string, positive: boolean): [number, number] {
    if (!Array.isArray(value) || value.length !== UV_SIZE || !value.every(item => isFiniteNumber(item) && (!positive || item > 0))) {
        throw new InputError(`\`${property}\` is not two ${positive ? "positive" : "finite"} numbers.`, property);
    }
    return [value[0] as number, value[1] as number];
}

function checkedLaying({ mesh, mapping, frame, size, rotation, offset }: Resolved.Mesh.MappedUvsDto, leftHanded: boolean): UvLaying {
    const chosen = checkedChoice(mapping, UV_MAPPINGS, "mapping");
    const { positions, indices } = indexedOf(mesh);
    const uvs = checkedUvs(mesh.uvs, positions);
    if (uvs === undefined && FACE_UV_MAPPINGS.has(chosen)) {
        throw new InputError(`The \`${chosen}\` mapping reads the mesh's own \`uvs\`, and \`mesh\` holds none.`, "mesh");
    }
    const turn = checkedNumber(rotation, "rotation");
    const moved = checkedPair(offset, "offset", false);
    const axes = placedAxesOf(frame === undefined ? GROUND_FRAME : frame, leftHanded);
    return { mapping: chosen, axes, positions, indices, uvs, placement: size === undefined ? undefined : { size: checkedPair(size, "size", true), rotation: turn, offset: moved } };
}

function refuseOutlineIssues(outlines: OutlinesToCheck, outlineName: string): void {
    const [issue] = outlineIssues2(outlines);
    if (issue !== undefined) {
        const [property, ...place] = issue.path === "outline" ? [outlineName] : issue.path.split(/(?=\[)/);
        throw new InputError(`\`${property}${place.join("")}\` ${issue.message}.`, property);
    }
}

function splitAtCreases(positions: readonly number[], creased: CreasedVertices): Inputs.Base.IndexedMesh {
    return {
        positions: Array.from(creased.sources).flatMap(source => positions.slice(source * POINT_SIZE, source * POINT_SIZE + POINT_SIZE)),
        indices: Array.from(creased.indices),
        normals: Array.from(creased.normals),
    };
}

function shadedSolid(solid: MeshArrays, frame: unknown): Inputs.Base.IndexedMesh {
    const { positions, indices } = placedMesh(solid, placedAxesOf(frame === undefined ? GROUND_FRAME : frame, false));
    return splitAtCreases(positions, creasedVertices(positions, indices, SOLID_SHARP_ANGLE, flatFaceWeights(positions, indices)));
}

function treeOf(mesh: unknown, property: string): TriangleTree {
    const corners = cornersOf(mesh, property);
    return triangleTree(corners.flat(), Array.from({ length: corners.length }, (_, at) => at));
}

function checkedPlace(transformation: unknown, property: string): Inputs.Base.TransformMatrix {
    const matrix = transformation === undefined ? [...IDENTITY_MATRIX] as Inputs.Base.TransformMatrix : composed(checkedTransformation(transformation, property));
    if (!isRigidMatrix(matrix)) {
        throw new InputError(`\`${property}\` scales, stretches or mirrors; a prepared mesh is only moved and turned.`, property);
    }
    return matrix;
}

const relativeTo = (place: Inputs.Base.TransformMatrix, other: Inputs.Base.TransformMatrix): Inputs.Base.TransformMatrix => followedBy(other, rigidInverse(place));

/**
 * Geometry on plain triangle meshes: a mesh is a list of triangles, each three points. The methods
 * here work out the plane of a triangle, the distance from a point to a plane, and where two meshes
 * cut through each other, as segments, as polylines or as point lists, measure the volume a closed
 * mesh holds, find how near two moving meshes come, and build simple meshes (an icosphere, a frustum). Indexed meshes, which store each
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
        const EPSILON_SQ = (resolved.tolerance || DEFAULT_TOLERANCE) ** 2;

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
        const EPSILON = resolved.tolerance || DEFAULT_TOLERANCE;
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
        for (let i = 0; i < TRIANGLE_CORNERS; ++i) {
            const u = edges1[i]![0];
            const v = edges1[i]![1];
            const du = dists1[i]!;
            const dv = dists1[(i + 1) % TRIANGLE_CORNERS]!;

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
        for (let i = 0; i < TRIANGLE_CORNERS; ++i) {
            const u = edges2[i]![0];
            const v = edges2[i]![1];
            const du = dists2[i]!;
            const dv = dists2[(i + 1) % TRIANGLE_CORNERS]!;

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

    private computeIntersectionPoint(u: Inputs.Base.Point3, v: Inputs.Base.Point3, t: number): Inputs.Base.Point3 {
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
     * Tells whether a mesh is closed all round, so that it has an inside, a volume and a weight.
     *
     * Every edge must lie between two triangles; points at the same place count as one. A mesh of
     * several pieces is closed when each of them is.
     * Example: a cube -> true, a cube without its lid -> false
     * @param inputs - The indexed mesh
     * @returns Whether it is closed
     * @group measure
     * @shortname is mesh closed
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const isSolid = bitbybit.mesh.isClosed({ mesh: bitbybit.mesh.extrude({ outline: [[0, 0], [2, 0], [0, 2]], depth: 1 }) });
     * ```
     */
    isClosed(inputs: Inputs.Mesh.IndexedMeshDto): boolean {
        const { positions, indices } = indexedOf(inputs.mesh);
        return indices.length > 0 && piecesOf(triangleTree(positions, indices)).closed.every(isClosed => isClosed === 1);
    }

    /**
     * Works out what a closed mesh weighs, where its middle is, and its inertia about that.
     *
     * It counts as one even material; a piece inside it that faces inwards is a hollow. An open mesh gives
     * numbers that mean nothing.
     * Example: a box of 2 x 3 x 5 with the density 4 -> mass 120, in the middle
     * @param inputs - The mesh and its density
     * @returns The volume, the mass, its middle and its inertia
     * @group measure
     * @shortname mass properties
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const bar = bitbybit.mesh.extrude({ outline: [[0, 0], [0.04, 0], [0.04, 0.02], [0, 0.02]], depth: 0.5 });
     * const { mass, center } = bitbybit.mesh.massProperties({ mesh: bar, density: 7850 });
     * ```
     */
    massProperties(inputs: Inputs.Mesh.MassPropertiesDto): Inputs.Base.MassProperties {
        const resolved = resolveDto(Inputs.Mesh.MassPropertiesDto, inputs) as Resolved.Mesh.MassPropertiesDto;
        const { positions, indices } = indexedOf(resolved.mesh);
        return massPropertiesOf(positions, indices, checkedWithin(resolved.density, "density", { above: 0 }));
    }

    /**
     * Takes mass properties to where their body is turned and moved, without weighing it again.
     *
     * Example: a box weighed at the origin, moved by [10, 0, 0] -> the same mass, its middle 10 further along X
     * @param inputs - The mass properties and the matrix, or the matrices in order
     * @returns The mass properties there
     * @group measure
     * @shortname transform mass properties
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const weight = bitbybit.mesh.massProperties({ mesh: bar, density: 7850 });
     * const there = bitbybit.mesh.transformMassProperties({ properties: weight, transformation: bitbybit.transforms.translationXYZ({ translation: [1, 0, 0] }) });
     * ```
     */
    transformMassProperties(inputs: Inputs.Mesh.TransformMassPropertiesDto): Inputs.Base.MassProperties {
        const matrix = composed(checkedTransformation(inputs.transformation, "transformation", true));
        if (!isRigidMatrix(matrix)) {
            throw new InputError("`transformation` must only turn and move: a body of another size has to be weighed again.", "transformation");
        }
        return movedMassProperties(checkedMass(inputs.properties, "properties"), matrix);
    }

    /**
     * Adds up the mass properties of bodies that are fastened together, such as the parts of an assembly.
     *
     * Example: 2 balls of 1 kg, 2 apart -> 2 kg, the middle halfway between them
     * @param inputs - The mass properties of each body
     * @returns Their mass, the middle of it and the inertia about that
     * @group measure
     * @shortname join mass properties
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const together = bitbybit.mesh.joinMassProperties({ properties: [frame, motor, cover] });
     * ```
     */
    joinMassProperties(inputs: Inputs.Mesh.JoinMassPropertiesDto): Inputs.Base.MassProperties {
        return joinedMassProperties(checkedMasses(inputs.properties, "properties"));
    }

    /**
     * Wraps points in the tightest mesh without hollows, as if in a stretched skin.
     *
     * Simple shapes like that stand in for parts where things collide. Points that span no volume, such as
     * those of a flat sheet, give an empty mesh.
     * Example: the corners of a cube and points inside it -> the cube
     * @param inputs - The points and the most corners
     * @returns The hull as an indexed mesh, closed and facing outwards
     * @group indexed
     * @shortname convex hull
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const hull = bitbybit.mesh.convexHull({ points: [[0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 2], [0.2, 0.2, 0.2]] });
     * ```
     */
    convexHull(inputs: Inputs.Mesh.ConvexHullDto): Inputs.Base.IndexedMesh {
        const { points, mostCorners } = resolveDto(Inputs.Mesh.ConvexHullDto, inputs);
        return convexHullOf(checkedPoints(points, "points"), mostCorners === undefined ? undefined : checkedWhole(mostCorners, "mostCorners", FEWEST_HULL_CORNERS));
    }

    /**
     * Measures the area of a triangle mesh, the areas of all its triangles added up.
     *
     * The mesh does not have to be closed, and which way its triangles face makes no difference. A
     * triangle that is in the mesh twice counts twice.
     * Example: a closed unit cube -> 6
     * @param inputs - The mesh
     * @returns The area in square model units
     * @group measure
     * @shortname surface area
     * @drawable false
     * @example
     * ```typescript
     * const area = bitbybit.mesh.surfaceArea({ mesh: bitbybit.mesh.icosphere({ center: [0, 0, 0], radius: 5, detail: 3 }) });
     * ```
     */
    surfaceArea(inputs: Inputs.Mesh.MeshDto): number {
        const { positions, indices } = arraysOf(inputs.mesh);
        return surfaceAreaOf(positions, indices);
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
     * Makes a mesh ready for many distance questions: `mesh.clearance` and `mesh.crossingLines` take
     * what it returns.
     *
     * Make it once; a part that moves is moved by its transformation, not prepared again. A piece
     * facing inwards is a hollow.
     * Example: a gripper finger of 5000 triangles -> the same triangles, ready to be asked about many times
     * @param inputs - The indexed mesh
     * @returns The prepared mesh
     * @group measure
     * @shortname prepare mesh
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const finger = bitbybit.mesh.prepare({ mesh: bitbybit.mesh.extrude({ outline: [[0, 0], [20, 0], [20, 8], [0, 8]], depth: 60 }) });
     * ```
     */
    prepare(inputs: Inputs.Mesh.IndexedMeshDto): Inputs.Base.PreparedMesh {
        const { positions, indices } = indexedOf(inputs.mesh);
        const tree = triangleTree(positions, indices);
        piecesOf(tree);
        return tree;
    }

    /**
     * Measures how near two prepared meshes come: the distance and the nearest points.
     *
     * It is 0 where they touch or cross, or a closed one holds a piece of the other. For moving parts,
     * pass the last answer as `before`.
     * Example: two unit cubes half a unit apart -> distance 0.5; with `within` 0.4 -> undefined
     * @param inputs - The prepared meshes, where they stand and how far to look
     * @returns The distance, the two nearest points and their triangles, or undefined when the meshes are farther apart than `within` or one holds no triangles
     * @group measure
     * @shortname mesh clearance
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const near = bitbybit.mesh.clearance({ mesh1: finger, mesh2: table, transformation1: fingerPlace, within: 10 });
     * ```
     */
    clearance(inputs: Inputs.Mesh.MeshClearanceDto): Inputs.Base.MeshClearance3 | undefined {
        const { mesh1, mesh2, transformation1, transformation2, within, before } = resolveDto(Inputs.Mesh.MeshClearanceDto, inputs);
        if (within !== undefined && !(within >= 0)) {
            throw new InputError(`\`within\` is ${within}; it must be a number from 0.`, "within");
        }
        const place = checkedPlace(transformation1, "transformation1");
        return clearanceOf({
            first: checkedPrepared(mesh1, "mesh1"), second: checkedPrepared(mesh2, "mesh2"),
            place, matrix: relativeTo(place, checkedPlace(transformation2, "transformation2")), within, before,
        });
    }

    /**
     * Finds the lines along which the surfaces of two prepared meshes cut through each other, one short
     * line for each pair of triangles.
     *
     * Together they outline a collision; meshes that only touch give none.
     * Example: a bar pushed through a plate -> the outline of the bar on both faces of the plate
     * @param inputs - The prepared meshes and where they stand
     * @returns The lines, in no particular order
     * @group measure
     * @shortname mesh crossing lines
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const outline = bitbybit.mesh.crossingLines({ mesh1: finger, mesh2: table, transformation1: fingerPlace });
     * ```
     */
    crossingLines(inputs: Inputs.Mesh.CrossingLinesDto): Inputs.Base.Line3[] {
        const { mesh1, mesh2, transformation1, transformation2 } = resolveDto(Inputs.Mesh.CrossingLinesDto, inputs);
        const place = checkedPlace(transformation1, "transformation1");
        return treesCrossing(checkedPrepared(mesh1, "mesh1"), checkedPrepared(mesh2, "mesh2"), relativeTo(place, checkedPlace(transformation2, "transformation2")))
            .map(([start, end]) => ({ start: movedPoint(place, start), end: movedPoint(place, end) }));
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
        const points = checkedPoints(inputs.points, "points");
        const tree = treeOf(inputs.mesh, "mesh");
        if (tree.starts.length === 0) {
            throw new InputError("`mesh` holds no triangles, so no point lies on it.", "mesh");
        }
        return points.map(point => closestOnTree(tree, point)!.point);
    }

    /**
     * Finds where a ray first meets a triangle mesh, as a click on a model does.
     *
     * Triangles count from both sides, and a ray that starts on the mesh meets it at once.
     * A direction without a length throws an error.
     * Example: from [0.5, 0.5, 5] straight down to a unit cube -> the point [0.5, 0.5, 1], 4 away
     * @param inputs - The mesh, and the start and the direction of the ray
     * @returns The first point the ray meets, its triangle, how much each corner of that triangle counts towards it, and its distance in model units, or undefined when it misses
     * @group measure
     * @shortname ray hit
     * @drawable false
     * @example
     * ```typescript
     * const hit = bitbybit.mesh.rayHit({ mesh: housing, origin: [0, 0, 50], direction: [0, 0, -1] });
     * ```
     */
    rayHit(inputs: Inputs.Mesh.MeshRayDto): Inputs.Base.MeshRayHit3 | undefined {
        const origin: unknown = inputs.origin;
        const direction: unknown = inputs.direction;
        if (!isTriple(origin)) {
            throw new InputError("`origin` is not a point of three finite numbers.", "origin");
        }
        if (!isTriple(direction) || length3(direction) === 0) {
            throw new InputError("`direction` is not a vector of three finite numbers with a length.", "direction");
        }
        const corners = cornersOf(inputs.mesh, "mesh");
        const hit = firstAlongRay({ positions: corners.flat(), indices: Array.from({ length: corners.length }, (_, at) => at) }, origin, direction);
        return hit && { point: add3(origin, scale3(direction, hit.reach)), triangle: hit.triangle, weights: hit.weights, distance: hit.reach * length3(direction) };
    }

    /**
     * Finds the outlines a plane cuts out of a triangle mesh, as slicing a model does.
     *
     * A closed mesh gives closed outlines, holes among them, which `mesh.triangulateLoops` fills.
     * A face lying in the plane counts when the mesh goes on along `normal`.
     * Example: a unit cube at half its height -> one square of area 1
     * @param inputs - The mesh, and a point and the normal of the plane
     * @returns The outlines, closed ones marked `isClosed`
     * @group sections
     * @shortname plane section
     * @drawable true
     * @example
     * ```typescript
     * const sphere = bitbybit.mesh.icosphere({ center: [0, 0, 0], radius: 5, detail: 3 });
     * const outlines = bitbybit.mesh.planeSection({ mesh: sphere, origin: [0, 1, 0], normal: [0, 1, 0] });
     * const face = bitbybit.mesh.triangulateLoops({ loops: outlines.map((outline) => outline.points) });
     * ```
     */
    planeSection(inputs: Inputs.Mesh.MeshPlaneDto): Inputs.Base.Polyline3[] {
        const origin: unknown = inputs.origin;
        const normal: unknown = inputs.normal;
        if (!isTriple(origin)) {
            throw new InputError("`origin` is not a point of three finite numbers.", "origin");
        }
        const unit = isTriple(normal) ? unitOf(normal) : undefined;
        if (unit === undefined) {
            throw new InputError("`normal` is not a vector of three finite numbers with a length.", "normal");
        }
        const corners = cornersOf(inputs.mesh, "mesh");
        const crossings = new PlaneCrossings();
        crossPlane({ positions: corners.flat(), indices: Array.from({ length: corners.length }, (_, at) => at) }, unit, dot3(unit, origin), crossings);
        return crossings.chains().map(({ points, isClosed }) => ({ points: points.map((point): Inputs.Base.Point3 => [...crossings.points[point]!]), isClosed }));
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
     * Turns a flat half section once about an axis into a closed solid, shaded ready to draw.
     *
     * The section may stand beside the axis, which leaves a hole through the middle. Edges of more
     * than 35 degrees stay sharp.
     * Example: [[0, 0], [3, 0], [3, 5], [0, 5]] -> a cylinder of radius 3, 5 tall
     * @param inputs - The half section, its rounding, where it stands and the pieces around
     * @returns The solid as an indexed mesh with normals
     * @group primitives
     * @shortname revolve
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const knob = bitbybit.mesh.revolve({ profile: [[0, 0], [2, 0], [2, 1], [1, 1.5], [1, 4], [0, 4]], rounding: 0.2 });
     * ```
     */
    revolve(inputs: Inputs.Mesh.RevolveDto): Inputs.Base.IndexedMesh {
        const resolved = resolveDto(Inputs.Mesh.RevolveDto, inputs) as Resolved.Mesh.RevolveDto;
        const { profile, frame } = resolved;
        refuseOutlineIssues({ outline: profile, cornerRadius: 0, segments: 1 }, "profile");
        if (profile.some(([distance]) => distance < 0)) {
            throw new InputError("`profile` holds a point with a distance from the axis below 0.", "profile");
        }
        const rounding = checkedNumber(resolved.rounding, "rounding", 0);
        const segments = checkedWhole(resolved.segments, "segments", MIN_FRUSTUM_SIDES);
        return shadedSolid(revolvedSolid(profile, rounding, segments), frame);
    }

    /**
     * Raises a flat outline into a closed solid with roundings, holes, a twist and a taper, shaded to
     * draw.
     *
     * The outline must not cross itself; holes lie inside it, apart. Edges of more than 35 degrees stay
     * sharp. `scales` work from the frame's origin.
     * Example: a 4 by 2 rectangle, depth 1, cornerRadius 1 -> a plate with round ends
     * @param inputs - The outline, its holes, the depth, the radii, the twist, the scales and where it lies
     * @returns The solid as an indexed mesh with normals
     * @group primitives
     * @shortname extrude
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const plate = bitbybit.mesh.extrude({ outline: [[0, 0], [8, 0], [8, 4], [0, 4]], holes: [[[3, 1], [5, 1], [5, 3], [3, 3]]], depth: 1, cornerRadius: 0.5, rounding: 0.1 });
     * ```
     */
    extrude(inputs: Inputs.Mesh.ExtrudeDto): Inputs.Base.IndexedMesh {
        const resolved = resolveDto(Inputs.Mesh.ExtrudeDto, inputs) as Resolved.Mesh.ExtrudeDto;
        const { outline, holes = [], scales, frame } = resolved;
        const depth = checkedWithin(resolved.depth, "depth", { above: 0 });
        const cornerRadius = checkedNumber(resolved.cornerRadius, "cornerRadius", 0);
        const rounding = checkedNumber(resolved.rounding, "rounding", 0);
        const twist = checkedNumber(resolved.twist, "twist");
        const segments = checkedWhole(resolved.segments, "segments", 1);
        refuseOutlineIssues({ outline, holes, scales, cornerRadius, segments }, "outline");
        const loops = [wound2(outline, true), ...holes.map(hole => wound2(hole, false))].map(loop => roundedOutline2(loop, segments, () => cornerRadius));
        return shadedSolid(extrudedSolid({ loops, depth, rounding, twist, segments, scales }), frame);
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
     * Moves, turns, scales or mirrors an indexed mesh. The given mesh stays as it is.
     *
     * Its normals turn along. A mirrored mesh keeps its outside: the corners of its triangles are
     * written the other way round. Texture coordinates stay.
     * Example: a cube at the origin moved by [10, 0, 0] -> the same cube around [10, 0, 0]
     * @param inputs - The indexed mesh and the matrix, or the matrices in order
     * @returns The moved mesh
     * @group indexed
     * @shortname transform mesh
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const moved = bitbybit.mesh.transformMesh({ mesh: indexed, transformation: bitbybit.transforms.translationXYZ({ translation: [10, 0, 0] }) });
     * ```
     */
    transformMesh(inputs: Inputs.Mesh.TransformMeshDto): Inputs.Base.IndexedMesh {
        checkedIndexed(inputs.mesh, "mesh");
        return movedMesh(composed(checkedTransformation(inputs.transformation, "transformation", true)), inputs.mesh);
    }

    /**
     * Puts several indexed meshes into one, each with its own points: nothing is welded or cut.
     *
     * Normals and texture coordinates are kept when every mesh has them, and left out otherwise.
     * Example: 2 cubes of 24 points -> one mesh of 48 points and 24 triangles
     * @param inputs - The indexed meshes
     * @returns One mesh with all their points and triangles, in the given order
     * @group indexed
     * @shortname join meshes
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const both = bitbybit.mesh.joinMeshes({ meshes: [post, bitbybit.mesh.transformMesh({ mesh: post, transformation: across })] });
     * ```
     */
    joinMeshes(inputs: Inputs.Mesh.JoinMeshesDto): Inputs.Base.IndexedMesh {
        const { meshes } = inputs;
        if (!Array.isArray(meshes)) {
            throw new InputError("`meshes` is not a list of indexed meshes.", "meshes");
        }
        meshes.forEach((mesh, at) => { checkedIndexed(mesh, "meshes", `meshes[${at}]`); });
        return joinedMesh(meshes);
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
     * @param inputs - The indexed mesh, the angle of its sharp edges and whether flat faces stay flat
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
        const angle = checkedNumber(resolved.angle, "angle", 0, MAX_CREASE_ANGLE);
        return splitAtCreases(positions, creasedVertices(positions, indices, angle, resolved.keepFlat ? flatFaceWeights(positions, indices) : undefined));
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
        const leftHanded = this.settings().coordinateSystem === Inputs.Base.coordinateSystemEnum.leftHanded;
        const { mapping, axes, positions, indices, uvs, placement } = checkedLaying(resolved, leftHanded);
        const normals = checkedNormals(resolved.mesh.normals, positions);
        const mapped = mappedUvs({ positions, indices, normals, uvs }, mapping, axes, leftHanded);
        return placement === undefined ? mapped : placedUvs(mapped, placement);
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
        const angle = checkedNumber(resolved.angle, "angle", 0, MAX_CREASE_ANGLE);
        const leftHanded = this.settings().coordinateSystem === Inputs.Base.coordinateSystemEnum.leftHanded;
        const { mapping, axes, positions, indices, uvs, placement } = checkedLaying(resolved, leftHanded);
        const corners = cornerUvs({ positions, indices, uvs }, mapping, axes, leftHanded);
        const laid = laidMesh(positions, indices, placement === undefined ? corners : placedUvs(corners, placement), angle);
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
     * Measures how much texture coordinates stretch each triangle of an indexed mesh.
     *
     * Gives each triangle the shortest and longest length on it that one texture unit covers: 1 and 1
     * where nothing stretches, 0 and 0 where it covers no texture.
     * Example: a 40 by 20 wall one image covers -> 20 and 40 for each triangle
     * @param inputs - The indexed mesh, with its texture coordinates
     * @returns Two numbers per triangle, in the mesh's order: the shortest length, then the longest
     * @group indexed
     * @shortname uv stretch
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const sphere = bitbybit.mesh.toIndexed({ mesh: bitbybit.mesh.icosphere({ radius: 100, detail: 3 }) });
     * const uvs = bitbybit.mesh.mappedUvs({ mesh: sphere, mapping: Bit.Inputs.Base.uvMappingEnum.box, size: [1, 1] });
     * const stretch = bitbybit.mesh.uvStretch({ mesh: { ...sphere, uvs } });
     * ```
     */
    uvStretch(inputs: Inputs.Mesh.IndexedMeshDto): number[] {
        const { positions, indices } = indexedOf(inputs.mesh);
        const uvs = checkedUvs(inputs.mesh.uvs, positions);
        if (uvs === undefined) {
            throw new InputError("`mesh` holds no `uvs`, and their stretch is measured from them.", "mesh");
        }
        return triangleUvStretch(positions, uvs, indices);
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
        const depth = checkedWithin(resolved.depth ?? Math.max(...size), "depth", { above: 0 });
        const rotation = checkedNumber(resolved.rotation, "rotation");
        const lift = checkedNumber(resolved.lift, "lift", 0);
        const leftHanded = this.settings().coordinateSystem === Inputs.Base.coordinateSystemEnum.leftHanded;
        return decalMeshOf({ positions, indices, normals }, placedAxesOf(resolved.frame, leftHanded), { size, depth, rotation, lift }, leftHanded);
    }
}
