import type { Geom_Surface, BitbybitOcctModule, GeomFill_FillingStyle, TopoDS_Edge, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../occ-helper";
import * as Inputs from "../../api/inputs";
import type { Base } from "../../api/inputs";
import type * as Models from "../../api/models";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../../api/resolved-inputs";
import { framesFromNumbers } from "../base/frames";
import { checkedChoice, checkedDirection, checkedNumber, checkedNumberList, checkedPoint, checkedPoints, checkedWhole, checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedShape, checkedShapes } from "../base/input-checks";
import { checkedPointGrid } from "../base/surface-analysis";
import { released, releasedOnError } from "../base/release";
import { readKernelException } from "../../kernel-exception";
import { KERNEL_MAX_SPLINE_DEGREE } from "../base/dxf-loader.constants";
import { coordinatesOf } from "../base/kernel-arrays";
import { historiesFromKernel } from "../base/history";
import { bindingNamed, refusalNaming, withKernelRefusals } from "../base/kernel-refusals";
import { checkedNurbsSurface, faceNurbsSurfaceOf, netArguments } from "../base/nurbs-nets";

const FILLING_STYLES: readonly Inputs.OCCT.fillingStyleEnum[] = [
    Inputs.OCCT.fillingStyleEnum.stretch,
    Inputs.OCCT.fillingStyleEnum.coons,
    Inputs.OCCT.fillingStyleEnum.curved,
];

const MAX_REFIT_SAMPLES = 100;
const MOST_PATCH_EDGES = 4;
const MOST_FILL_DEGREE = 9;

const CONTINUITIES: readonly Inputs.OCCT.continuityEnum[] = [
    Inputs.OCCT.continuityEnum.position,
    Inputs.OCCT.continuityEnum.tangent,
    Inputs.OCCT.continuityEnum.curvature,
];

/**
 * Faces in OpenCascade: bounded pieces of a surface, flat or curved, with an outer boundary wire
 * and optional inner wires that make holes. Build them from wires or surfaces, through point grids,
 * between or inside edges, or as ready-made flat shapes (circles, rectangles, stars, beam profiles)
 * that lie on the ground plane unless `direction` says otherwise; walk their surface through UV
 * parameters to get points, normals, iso curves and grids of wires; cut hole patterns into them, lay
 * them flat, and measure area and center of mass. U and V are the two directions of a surface, given
 * here as fractions from 0 to 1 of the face's own range. Faces join edge to edge into shells, which
 * `shapes.shell` handles.
 */
export class OCCTFace {

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly och: OccHelper
    ) {
    }

    /**
     * Rebuilds the surface of a face as a B-spline of the given U and V degrees.
     *
     * Lowering a degree smooths the surface into a simpler approximation within `tolerance`;
     * raising it is exact. `keepTrim` keeps the original boundary wires, which is reliable when
     * raising; otherwise the face covers the whole new surface. A rebuild that fails gives a null
     * face.
     * @param inputs - The face, the target U and V degrees, the tolerance and whether to keep the boundary
     * @returns The rebuilt face
     * @group rebuild
     * @shortname rebuild face degree
     * @drawable true
     * @example
     * ```typescript
     * const smoother = await bitbybit.occt.shapes.face.rebuildFaceDegree({ shape: face, uDegree: 2, vDegree: 2, tolerance: 0.01, keepTrim: true });
     * ```
     */
    rebuildFaceDegree(inputs: Inputs.OCCT.RebuildFaceDegreeDto<TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.RebuildFaceDegreeDto, inputs) as Resolved.OCCT.RebuildFaceDegreeDto<TopoDS_Face>;
        return this.occ.RebuildFaceDegree(resolved.shape, resolved.uDegree, resolved.vDegree, resolved.tolerance, resolved.keepTrim);
    }

    /**
     * Changes how the UV parameters run over a face: swap U and V, reverse U, reverse V, or any
     * combination.
     *
     * The geometry stays the same; only the parameter directions change, which matters for every
     * method here that works in UV, such as `subdivideToPoints` or `wireAlongParam`. The face is
     * rebuilt over the surface's natural bounds.
     * @param inputs - The face and which flips to apply
     * @returns The face with the changed parametrization
     * @group rebuild
     * @shortname flip face uv
     * @drawable true
     * @example
     * ```typescript
     * const flipped = await bitbybit.occt.shapes.face.flipFaceUV({ shape: face, swapUV: true, reverseU: false, reverseV: false });
     * ```
     */
    flipFaceUV(inputs: Inputs.OCCT.FlipFaceUVDto<TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FlipFaceUVDto, inputs) as Resolved.OCCT.FlipFaceUVDto<TopoDS_Face>;
        return this.occ.FlipFaceUV(resolved.shape, resolved.swapUV, resolved.reverseU, resolved.reverseV);
    }

    /**
     * Reparametrizes a face so equal steps in U or V give roughly equal distances on the surface.
     *
     * Many surfaces bunch their parameters up in places, so a UV grid over them looks uneven; this
     * resamples the surface at `samples` points per direction and refits it, which evens out
     * `subdivideToPoints` and its siblings. The face is rebuilt over the new bounds.
     * @param inputs - The face, which directions to normalize, the sample count and the fit tolerance
     * @returns The reparametrized face
     * @group rebuild
     * @shortname normalize face uv
     * @drawable true
     * @example
     * ```typescript
     * const even = await bitbybit.occt.shapes.face.normalizeFaceParametrization({ shape: face, normalizeU: true, normalizeV: true, samples: 50, tolerance: 0.001 });
     * ```
     */
    normalizeFaceParametrization(inputs: Inputs.OCCT.NormalizeFaceParametrizationDto<TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.NormalizeFaceParametrizationDto, inputs) as Resolved.OCCT.NormalizeFaceParametrizationDto<TopoDS_Face>;
        return this.occ.NormalizeFaceParametrization(resolved.shape, resolved.normalizeU, resolved.normalizeV, resolved.samples, resolved.tolerance);
    }

    /**
     * Rebuilds a face as a NURBS surface through a grid of points sampled on it, and measures how
     * far the result strays.
     *
     * The grid spans the face's parameter rectangle, so a trimmed face is rebuilt over all of it.
     * `deviation` is the largest gap on a grid twice as fine. Experimental: the inputs and the result
     * may still change.
     * @param inputs - The face, the sample counts and the fit settings, as `fromPointGrid` takes them
     * @returns The new face and how far it strays from the original
     * @group rebuild
     * @shortname refit nurbs
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cylinder = await bitbybit.occt.shapes.solid.createCylinder({ radius: 5, height: 10 });
     * const wall = await bitbybit.occt.shapes.face.getFace({ shape: cylinder, index: 0 });
     * const { face, deviation } = await bitbybit.occt.shapes.face.refitNurbs({ shape: wall, samplesU: 16, samplesV: 4 });
     * ```
     */
    refitNurbs(inputs: Inputs.OCCT.RefitNurbsDto<TopoDS_Face>): Models.OCCT.RefittedFace<TopoDS_Face> {
        const resolved = resolveDto(Inputs.OCCT.RefitNurbsDto, inputs) as Resolved.OCCT.RefitNurbsDto<TopoDS_Face>;
        const original = this.faceOf(resolved.shape);
        return released([original], () => {
            const samplesU = checkedWhole(resolved.samplesU, "samplesU", 2, MAX_REFIT_SAMPLES);
            const samplesV = checkedWhole(resolved.samplesV, "samplesV", 2, MAX_REFIT_SAMPLES);
            const sampled = (countU: number, countV: number): Base.Point3[] => this.subdivideToPoints({ shape: original, nrDivisionsU: countU, nrDivisionsV: countV });
            const points = this.och.base.lists.groupNth({ list: sampled(samplesU, samplesV), nrElements: samplesV, keepRemainder: false });
            const face = withKernelRefusals(this.occ, () => this.fromPointGrid({ points, interpolate: resolved.interpolate, periodic: false, degreeMin: resolved.degreeMin, degreeMax: resolved.degreeMax, tolerance: resolved.tolerance }), refusalNaming(bindingNamed("FaceThroughPointGrid"), "shapes.face.refitNurbs"));
            return releasedOnError([face], () => {
                const between = this.occ.ClosestPointsOnFace(face, coordinatesOf(sampled(2 * samplesU - 1, 2 * samplesV - 1)));
                const deviation = this.och.base.vector.max({ vector: between.map(closest => closest.distance) });
                return { face, deviation };
            });
        });
    }

    /**
     * Collects diagnostic facts about a face: its surface type, U and V degrees, control point and
     * knot counts, whether U or V are closed, periodic or rational, the UV bounds, area, planarity,
     * orientation and the number of wires and edges.
     *
     * An empty or null face gives a report marked invalid.
     * @param inputs - The face to inspect
     * @returns The report
     * @group debug
     * @shortname face debug info
     * @drawable false
     * @example
     * ```typescript
     * const info = await bitbybit.occt.shapes.face.debugInfo({ shape: face });
     * console.log(info.type, info.isPlanar, info.area);
     * ```
     */
    debugInfo(inputs: Inputs.OCCT.ShapeDto<TopoDS_Face>): Models.OCCT.FaceDebugInfo {
        return JSON.parse(this.occ.FaceDebugInfoJson(inputs.shape)) as Models.OCCT.FaceDebugInfo;
    }

    /**
     * Creates a flat triangular face from three points.
     * @param inputs - The triangle as three points
     * @returns The face
     * @group from base
     * @shortname face from triangle
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.fromBaseTriangle({ triangle: [[0, 0, 0], [10, 0, 0], [0, 0, 10]] });
     * ```
     */
    fromBaseTriangle(inputs: Inputs.OCCT.TriangleBaseDto): TopoDS_Face {
        return this.faceOfOutline(this.och.wiresService.createPolygonWire({ points: inputs.triangle }));
    }

    /**
     * Creates one flat triangular face per triangle of a mesh.
     *
     * A triangle that cannot form a face, for instance one with repeated points, is skipped with a
     * warning in the console.
     * @param inputs - The mesh as a list of triangles
     * @returns One face per triangle that could be built
     * @group from base
     * @shortname faces from mesh
     * @drawable true
     * @example
     * ```typescript
     * const faces = await bitbybit.occt.shapes.face.fromBaseMesh({
     *     mesh: [[[0, 0, 0], [10, 0, 0], [0, 0, 10]], [[10, 0, 0], [10, 0, 10], [0, 0, 10]]],
     * });
     * ```
     */
    fromBaseMesh(inputs: Inputs.OCCT.MeshBaseDto): TopoDS_Face[] {
        const faces: TopoDS_Face[] = [];
        inputs.mesh.forEach((triangle) => {
            try {
                faces.push(this.fromBaseTriangle({ triangle }));
            } catch (error) {
                readKernelException(this.occ, error);
                console.warn("Failed to make face for triangle", triangle);
            }
        });
        return faces.flat();
    }

    /**
     * Creates one face per wire, each cut from the surface of a guiding face so it takes that
     * surface's curvature.
     *
     * The wires must lie on the surface. With `inside` true each wire is turned so its face is the
     * region it encloses; with false the wire's own direction decides, and a wire running the other
     * way gives the outside region.
     * @param inputs - The wires, the guiding face and which side to keep
     * @returns One face per wire, in the same order
     * @group from
     * @shortname faces from wires on face
     * @drawable true
     * @example
     * ```typescript
     * const patches = await bitbybit.occt.shapes.face.createFacesFromWiresOnFace({ wires: circlesOnSphere, face: sphereFace, inside: true });
     * ```
     */
    createFacesFromWiresOnFace(inputs: Inputs.OCCT.FacesFromWiresOnFaceDto<TopoDS_Wire, TopoDS_Face>): TopoDS_Face[] {
        const resolved = resolveDto(Inputs.OCCT.FacesFromWiresOnFaceDto, inputs) as Resolved.OCCT.FacesFromWiresOnFaceDto<TopoDS_Wire, TopoDS_Face>;
        return this.och.facesService.createFacesFromWiresOnFace(resolved);
    }

    /**
     * Creates a face from a wire that lies on the surface of a guiding face, so the new face takes
     * the curvature of that surface.
     *
     * With `inside` true the wire is turned so the face is the region it encloses; with false the
     * wire's own direction decides, and a wire running the other way gives the region outside it.
     * @param inputs - The wire, the guiding face and which side to keep
     * @returns The new face
     * @group from
     * @shortname face from wire on face
     * @drawable true
     * @example
     * ```typescript
     * const patch = await bitbybit.occt.shapes.face.createFaceFromWireOnFace({ wire: circleOnCylinder, face: cylinderFace, inside: true });
     * ```
     */
    createFaceFromWireOnFace(inputs: Inputs.OCCT.FaceFromWireOnFaceDto<TopoDS_Wire, TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FaceFromWireOnFaceDto, inputs) as Resolved.OCCT.FaceFromWireOnFaceDto<TopoDS_Wire, TopoDS_Face>;
        return this.och.facesService.createFaceFromWireOnFace(resolved);
    }

    /**
     * Creates a face bounded by a closed wire.
     *
     * With `planar` true the wire must lie in one plane and the face is flat; with false a smooth
     * surface is fitted through the wire's edges, which fills a wire that is not flat. A shape that
     * is not a wire throws an error.
     * @param inputs - The wire and whether the face must be flat
     * @returns The new face
     * @group from
     * @shortname face from wire
     * @drawable true
     * @example
     * ```typescript
     * const wire = await bitbybit.occt.shapes.wire.createCircleWire({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });
     * const disc = await bitbybit.occt.shapes.face.createFaceFromWire({ shape: wire, planar: true });
     * ```
     */
    createFaceFromWire(inputs: Inputs.OCCT.FaceFromWireDto<TopoDS_Wire>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FaceFromWireDto, inputs) as Resolved.OCCT.FaceFromWireDto<TopoDS_Wire>;
        return this.och.facesService.createFaceFromWire(resolved);
    }

    /**
     * Creates one face from several wires: the first is the outer boundary and every further one a
     * hole, whichever way it runs.
     *
     * The outer wire's direction sets which way the face faces; `planar` keeps it flat. Holes must
     * lie inside it, apart from it and from each other.
     * @param inputs - The wires, outer boundary first, and whether the face must be flat
     * @returns The face with holes
     * @group from
     * @shortname face from wires
     * @drawable true
     * @example
     * ```typescript
     * const outer = await bitbybit.occt.shapes.wire.createRectangleWire({ width: 20, length: 10, center: [0, 0, 0], direction: [0, 1, 0] });
     * const hole = await bitbybit.occt.shapes.wire.createCircleWire({ radius: 2, center: [0, 0, 0], direction: [0, 1, 0] });
     * const plate = await bitbybit.occt.shapes.face.createFaceFromWires({ shapes: [outer, hole], planar: true });
     * ```
     */
    createFaceFromWires(inputs: Inputs.OCCT.FaceFromWiresDto<TopoDS_Wire>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FaceFromWiresDto, inputs) as Resolved.OCCT.FaceFromWiresDto<TopoDS_Wire>;
        return this.och.facesService.createFaceFromWires(resolved);
    }

    /**
     * Creates one face on the surface of a guiding face: the first wire is the outer boundary and
     * every further one a hole, whichever way it runs.
     *
     * The face takes the curvature of the guiding surface. `inside` applies to the first wire: true
     * turns it so the face is the region it encloses; false lets its own direction decide.
     * @param inputs - The wires, outer boundary first, the guiding face and which side to keep
     * @returns The face with holes
     * @group from
     * @shortname face from wires on face
     * @drawable true
     * @example
     * ```typescript
     * const perforated = await bitbybit.occt.shapes.face.createFaceFromWiresOnFace({ wires: [outerOnCylinder, holeOnCylinder], face: cylinderFace, inside: true });
     * ```
     */
    createFaceFromWiresOnFace(inputs: Inputs.OCCT.FaceFromWiresOnFaceDto<TopoDS_Wire, TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FaceFromWiresOnFaceDto, inputs) as Resolved.OCCT.FaceFromWiresOnFaceDto<TopoDS_Wire, TopoDS_Face>;
        return this.och.facesService.createFaceFromWiresOnFace(resolved);
    }

    /**
     * Creates the one face of a guiding face's surface that wires lying on it bound, given in 3D in
     * any order: the outer boundary and holes, or two loops round a closed surface such as a cone.
     *
     * The edges get their curves on the surface, so wires built anywhere work if they lie on it.
     * @param inputs - The wires and the guiding face
     * @returns The bounded face
     * @group from
     * @shortname face bounded by wires on face
     * @drawable true
     * @example
     * ```typescript
     * const band = await bitbybit.occt.shapes.face.createFaceBoundedByWiresOnFace({ wires: [lowerCircle, upperCircle], face: coneFace });
     * ```
     */
    createFaceBoundedByWiresOnFace(inputs: Inputs.OCCT.FaceBoundedByWiresOnFaceDto<TopoDS_Wire, TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FaceBoundedByWiresOnFaceDto, inputs) as Resolved.OCCT.FaceBoundedByWiresOnFaceDto<TopoDS_Wire, TopoDS_Face>;
        return this.och.facesService.createFaceBoundedByWiresOnFace(resolved);
    }

    /**
     * Creates one face per closed wire, each as `createFaceFromWire` would.
     *
     * With `planar` true every wire must lie in a plane; with false a smooth surface is fitted
     * through each.
     * @param inputs - The wires and whether the faces must be flat
     * @returns One face per wire, in the same order
     * @group from
     * @shortname faces from wires
     * @drawable true
     * @example
     * ```typescript
     * const faces = await bitbybit.occt.shapes.face.createFacesFromWires({ shapes: wires, planar: true });
     * ```
     */
    createFacesFromWires(inputs: Inputs.OCCT.FacesFromWiresDto<TopoDS_Wire>): TopoDS_Face[] {
        const resolved = resolveDto(Inputs.OCCT.FacesFromWiresDto, inputs) as Resolved.OCCT.FacesFromWiresDto<TopoDS_Wire>;
        return this.och.facesService.createFacesFromWires(resolved);
    }

    /**
     * Joins circles with tangent belts: for each pair it draws the two outer tangent lines and the
     * outer arcs between them and fills that outline with a flat face.
     *
     * `combination` picks the pairs: `allWithAll` every circle with every other, `inOrder`
     * neighbors in the list, `inOrderClosed` also the last with the first. `unify` fuses the faces;
     * otherwise they form a compound.
     * @param inputs - The circle wires, how to pair them, whether to fuse the result and the tolerance
     * @returns The fused shape, or the compound of belt faces
     * @group from
     * @shortname face from circles tan
     * @drawable true
     * @example
     * ```typescript
     * const a = await bitbybit.occt.shapes.wire.createCircleWire({ radius: 3, center: [0, 0, 0], direction: [0, 1, 0] });
     * const b = await bitbybit.occt.shapes.wire.createCircleWire({ radius: 1, center: [10, 0, 0], direction: [0, 1, 0] });
     * const c = await bitbybit.occt.shapes.wire.createCircleWire({ radius: 2, center: [5, 0, 8], direction: [0, 1, 0] });
     * const belt = await bitbybit.occt.shapes.face.createFaceFromMultipleCircleTanWires({
     *     circles: [a, b, c],
     *     combination: Bit.Inputs.OCCT.combinationCirclesForFaceEnum.inOrderClosed,
     *     unify: true,
     *     tolerance: 1e-7,
     * });
     * ```
     */
    createFaceFromMultipleCircleTanWires(inputs: Inputs.OCCT.FaceFromMultipleCircleTanWiresDto<TopoDS_Wire>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.FaceFromMultipleCircleTanWiresDto, inputs) as Resolved.OCCT.FaceFromMultipleCircleTanWiresDto<TopoDS_Wire>;
        return this.och.facesService.createFaceFromMultipleCircleTanWires(resolved);
    }

    /**
     * Joins circles from consecutive lists with tangent belts, the way
     * `createFaceFromMultipleCircleTanWires` joins single circles.
     *
     * `allWithAll` joins every circle of a list with every circle of the next; `inOrder` joins
     * circles at the same position in neighboring lists, which need equal lengths; `inOrderClosed`
     * also closes each list into a ring. `unify` fuses the faces; otherwise they form a compound.
     * @param inputs - The lists of circle wires, how to pair them, whether to fuse the result and the tolerance
     * @returns The fused shape, or the compound of belt faces
     * @group from
     * @shortname face from multiple circle tan collections
     * @drawable true
     * @example
     * ```typescript
     * const mesh = await bitbybit.occt.shapes.face.createFaceFromMultipleCircleTanWireCollections({
     *     listsOfCircles: [bottomRow, middleRow, topRow],
     *     combination: Bit.Inputs.OCCT.combinationCirclesForFaceEnum.inOrderClosed,
     *     unify: true,
     *     tolerance: 1e-7,
     * });
     * ```
     */
    createFaceFromMultipleCircleTanWireCollections(inputs: Inputs.OCCT.FaceFromMultipleCircleTanWireCollectionsDto<TopoDS_Wire>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.FaceFromMultipleCircleTanWireCollectionsDto, inputs) as Resolved.OCCT.FaceFromMultipleCircleTanWireCollectionsDto<TopoDS_Wire>;
        return this.och.facesService.createFaceFromMultipleCircleTanWireCollections(resolved);
    }


    /**
     * Creates a face that covers a whole surface, out to the surface's natural bounds.
     *
     * `tolerance` is used to detect degenerate edges, such as the pole of a sphere. Surfaces come
     * from `geom.surfaces`.
     * @param inputs - The surface and the tolerance for degenerate edges
     * @returns The face
     * @group from
     * @shortname surface
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.faceFromSurface({ shape: surface, tolerance: 1e-7 });
     * ```
     */
    faceFromSurface(inputs: Inputs.OCCT.ShapeWithToleranceDto<Geom_Surface>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.ShapeWithToleranceDto, inputs) as Resolved.OCCT.ShapeWithToleranceDto<Geom_Surface>;
        return this.och.facesService.faceFromSurface(resolved);
    }

    /**
     * Creates a face by cutting a surface with a wire that lies on it.
     *
     * With `inside` true the wire is turned so the face is the region it encloses; with false the
     * wire's own direction decides, and a wire running the other way gives the region outside it.
     * Surfaces come from `geom.surfaces`.
     * @param inputs - The surface, the wire on it and which side to keep
     * @returns The face
     * @group from
     * @shortname surface and wire
     * @drawable true
     * @example
     * ```typescript
     * const patch = await bitbybit.occt.shapes.face.faceFromSurfaceAndWire({ surface, wire: wireOnSurface, inside: true });
     * ```
     */
    faceFromSurfaceAndWire(inputs: Inputs.OCCT.FaceFromSurfaceAndWireDto<Geom_Surface, TopoDS_Wire>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FaceFromSurfaceAndWireDto, inputs) as Resolved.OCCT.FaceFromSurfaceAndWireDto<Geom_Surface, TopoDS_Wire>;
        return this.och.facesService.faceFromSurfaceAndWire(resolved);
    }

    /**
     * Creates a B-spline face through a grid of points, or near them.
     *
     * The rows step along u and each row runs along v. Interpolating passes through every point at
     * degree 3, closed in u when `periodic`; approximating keeps within `tolerance` at a degree from
     * `degreeMin` to `degreeMax`. Neighbouring rows or columns holding the same points are refused.
     * @param inputs - The rows of points, whether to interpolate, and the degrees and tolerance of an approximation
     * @returns The face
     * @group from
     * @shortname face from point grid
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.fromPointGrid({
     *     points: [
     *         [[0, 0, 0], [0, 1, 5], [0, 0, 10]],
     *         [[5, 2, 0], [5, 3, 5], [5, 2, 10]],
     *         [[10, 0, 0], [10, 1, 5], [10, 0, 10]],
     *     ],
     *     interpolate: true,
     * });
     * ```
     */
    fromPointGrid(inputs: Inputs.OCCT.FaceFromPointGridDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FaceFromPointGridDto, inputs) as Resolved.OCCT.FaceFromPointGridDto;
        const rows = checkedPointGrid(resolved.points, "points");
        const interpolate = resolved.interpolate;
        let degreeMin = 3;
        let degreeMax = 8;
        let tolerance = 1e-3;
        if (!interpolate) {
            degreeMin = checkedWhole(resolved.degreeMin, "degreeMin", 1, KERNEL_MAX_SPLINE_DEGREE);
            degreeMax = checkedWhole(resolved.degreeMax, "degreeMax", 1, KERNEL_MAX_SPLINE_DEGREE);
            if (degreeMax < degreeMin) {
                throw new InputError(`\`degreeMax\` is ${degreeMax}, below \`degreeMin\`, which is ${degreeMin}.`, "degreeMax");
            }
            tolerance = checkedWithin(resolved.tolerance, "tolerance", { above: 0 });
        }
        return this.occ.FaceThroughPointGrid(rows.flat(2), rows.length, rows[0]!.length, interpolate, resolved.periodic, degreeMin, degreeMax, tolerance);
    }

    /**
     * Creates the face that covers the whole of a NURBS surface.
     *
     * The surface comes as the `nurbs.surface` methods make and edit it, so a net shaped there
     * becomes a face to sew, thicken or cut. A surface that closes on itself gets a seam edge.
     * Experimental: the inputs may still change.
     * @param inputs - The NURBS surface
     * @returns The face
     * @group from
     * @shortname face from nurbs surface
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const poles = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i * 3, j * 3, (i - 1.5) * (j - 1.5)] as Bit.Inputs.Base.Point3));
     * const surface = bitbybit.nurbs.surface.create({ degreeU: 3, degreeV: 3, poles });
     * const face = await bitbybit.occt.shapes.face.fromNurbsSurface({ surface });
     * ```
     */
    fromNurbsSurface(inputs: Inputs.OCCT.FaceFromNurbsSurfaceDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FaceFromNurbsSurfaceDto, inputs);
        const surface = checkedNurbsSurface(resolved.surface, "surface");
        return withKernelRefusals(this.occ, () => this.occ.FaceFromNet(...netArguments(surface)), refusalNaming(bindingNamed("FaceFromNet"), "shapes.face.fromNurbsSurface"));
    }

    /**
     * Reads the surface of a face as a NURBS surface, to shape with the `nurbs.surface` methods.
     *
     * A face on another kind of surface is converted over the part it covers when `convert` is set,
     * and refused otherwise. `untrimmed` tells whether the face covers the whole surface, which
     * `replaceSurface` needs. Experimental: the result may still change.
     * @param inputs - The face and whether to convert a surface of another kind
     * @returns The surface, the kind it was read from and whether the face covers all of it
     * @group nurbs
     * @shortname nurbs surface of
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 10, length: 10, height: 10 });
     * const top = await bitbybit.occt.shapes.face.getFace({ shape: box, index: 5 });
     * const { surface, kind, untrimmed } = await bitbybit.occt.shapes.face.nurbsSurfaceOf({ shape: top, convert: true });
     * ```
     */
    nurbsSurfaceOf(inputs: Inputs.OCCT.NurbsSurfaceOfFaceDto<TopoDS_Face>): Models.OCCT.FaceNurbsSurface {
        const resolved = resolveDto(Inputs.OCCT.NurbsSurfaceOfFaceDto, inputs) as Resolved.OCCT.NurbsSurfaceOfFaceDto<TopoDS_Face>;
        const face = this.faceOf(resolved.shape);
        const json = released([face], () => withKernelRefusals(this.occ, () => this.occ.FaceNetJson(face, resolved.convert), refusalNaming(bindingNamed("FaceNetJson"), "shapes.face.nurbsSurfaceOf")));
        return faceNurbsSurfaceOf(json, this.och.base.lists);
    }

    /**
     * Moves one face of a shape onto a new NURBS surface, keeping its edges and every other face.
     *
     * The face must cover its whole surface, and the new surface's sides must keep to its edges
     * within `tolerance`: move the inner control points of the net `nurbsSurfaceOf` reads. The shape
     * given is left unchanged. Experimental: the inputs may still change.
     * @param inputs - The shape, the face's index, the new surface and the tolerance
     * @returns A new shape with the face on the new surface
     * @group nurbs
     * @shortname replace surface
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 10, length: 10, height: 10 });
     * const { surface } = await bitbybit.occt.shapes.face.nurbsSurfaceOf({ shape: await bitbybit.occt.shapes.face.getFace({ shape: box, index: 5 }), convert: true });
     * const finer = bitbybit.nurbs.surface.refine({ surface: bitbybit.nurbs.surface.elevateDegree({ surface, degreeU: 3, degreeV: 3 }), poleCountU: 6, poleCountV: 6 });
     * const domed = bitbybit.nurbs.surface.movePoles({ surface: finer, poleIndexes: [[2, 2], [2, 3], [3, 2], [3, 3]], translations: [[0, 3, 0], [0, 3, 0], [0, 3, 0], [0, 3, 0]] });
     * const shape = await bitbybit.occt.shapes.face.replaceSurface({ shape: box, index: 5, surface: domed });
     * ```
     */
    replaceSurface(inputs: Inputs.OCCT.ReplaceFaceSurfaceDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.ReplaceFaceSurfaceDto, inputs) as Resolved.OCCT.ReplaceFaceSurfaceDto<TopoDS_Shape>;
        const [shape, index, surface, tolerance] = this.replacementOf(resolved);
        const made = withKernelRefusals(this.occ, () => this.occ.ReplaceSurface(shape, index, ...netArguments(surface), tolerance), refusalNaming(bindingNamed("ReplaceSurface"), "shapes.face.replaceSurface"));
        return this.och.converterService.castAndRelease(made);
    }

    /**
     * Moves one face of a shape onto a new NURBS surface as `replaceSurface` does, and reports one
     * history, the shape's.
     *
     * Every face, edge and vertex lists the one it became; the face on the new surface lists its
     * new face. Experimental: the inputs and the history may still change.
     * @param inputs - The shape, the face's index, the new surface and the tolerance
     * @returns A new shape with the face on the new surface, and the history of the shape as the one entry of `histories`
     * @group nurbs
     * @shortname replace surface with history
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 10, length: 10, height: 10 });
     * const { surface } = await bitbybit.occt.shapes.face.nurbsSurfaceOf({ shape: await bitbybit.occt.shapes.face.getFace({ shape: box, index: 5 }), convert: true });
     * const finer = bitbybit.nurbs.surface.refine({ surface: bitbybit.nurbs.surface.elevateDegree({ surface, degreeU: 3, degreeV: 3 }), poleCountU: 6, poleCountV: 6 });
     * const domed = bitbybit.nurbs.surface.movePoles({ surface: finer, poleIndexes: [[2, 2], [2, 3], [3, 2], [3, 3]], translations: [[0, 3, 0], [0, 3, 0], [0, 3, 0], [0, 3, 0]] });
     * const { shape, histories: [history] } = await bitbybit.occt.shapes.face.replaceSurfaceWithHistory({ shape: box, index: 5, surface: domed });
     * const domedFace = history.faces[5];
     * ```
     */
    replaceSurfaceWithHistory(inputs: Inputs.OCCT.ReplaceFaceSurfaceDto<TopoDS_Shape>): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.ReplaceFaceSurfaceDto, inputs) as Resolved.OCCT.ReplaceFaceSurfaceDto<TopoDS_Shape>;
        const [shape, index, surface, tolerance] = this.replacementOf(resolved);
        const made = withKernelRefusals(this.occ, () => this.occ.ReplaceSurfaceWithHistory(shape, index, ...netArguments(surface), tolerance), refusalNaming(bindingNamed("ReplaceSurfaceWithHistory"), "shapes.face.replaceSurfaceWithHistory"));
        return { shape: this.och.converterService.castAndRelease(made.shape), histories: historiesFromKernel(made.histories) };
    }

    /**
     * Creates the ruled surface between two edges, or two wires edge by edge: straight lines from one
     * to the other.
     *
     * Each line joins the points at the same share of the two curves, so reversing one twists the
     * surface. Wires need as many edges each, paired as each wire runs. The shapes given are left
     * unchanged.
     * @param inputs - Two edges or two wires
     * @returns A face for two edges, a shell of one face per pair of edges for two wires
     * @group from
     * @shortname ruled between
     * @drawable true
     * @example
     * ```typescript
     * const bottom = await bitbybit.occt.shapes.edge.line({ start: [0, 0, 0], end: [10, 0, 0] });
     * const top = await bitbybit.occt.shapes.edge.arcThroughThreePoints({ start: [0, 5, 0], middle: [5, 5, 3], end: [10, 5, 0] });
     * const face = await bitbybit.occt.shapes.face.ruledBetween({ shapeA: bottom, shapeB: top });
     * ```
     */
    ruledBetween(inputs: Inputs.OCCT.TwoShapesDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.TwoShapesDto, inputs) as Resolved.OCCT.TwoShapesDto<TopoDS_Shape>;
        const ruled = this.occ.RuledBetween(checkedShape(resolved.shapeA, "shapeA"), checkedShape(resolved.shapeB, "shapeB"));
        const result = this.och.converterService.castAndRelease(ruled);
        return result;
    }

    /**
     * Creates a B-spline face bounded by two, three or four edges.
     *
     * Four edges, in any order and direction, must close up. Of three, one must meet the other two,
     * and a straight side closes their free ends. Two are opposite sides joined start to start; the
     * curved style instead sweeps one along the other from a shared corner.
     * @param inputs - The boundary edges and the filling style
     * @returns The face
     * @group from
     * @shortname boundary patch
     * @drawable true
     * @example
     * ```typescript
     * const edges = await bitbybit.occt.shapes.edge.fromPoints({ points: [[0, 0, 0], [10, 0, 2], [10, 10, 0], [0, 10, 2], [0, 0, 0]] });
     * const patch = await bitbybit.occt.shapes.face.boundaryPatch({ edges, style: Bit.Inputs.OCCT.fillingStyleEnum.coons });
     * ```
     */
    boundaryPatch(inputs: Inputs.OCCT.BoundaryPatchDto<TopoDS_Edge>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.BoundaryPatchDto, inputs) as Resolved.OCCT.BoundaryPatchDto<TopoDS_Edge>;
        const edges = checkedShapes(resolved.edges, "edges");
        if (edges.length < 2 || edges.length > MOST_PATCH_EDGES) {
            throw new InputError(`\`edges\` holds ${edges.length} edges, and a patch is bounded by two, three or four.`, "edges");
        }
        const style = checkedChoice(resolved.style, FILLING_STYLES, "style");
        return this.occ.BoundaryPatch(edges, this.fillingStyle(style));
    }

    /**
     * Creates a face that fills a closed loop of edges and passes near given points.
     *
     * The edges may come in any order and direction. Each continuity says whether the patch passes
     * through its edge, meets the face beside it at a tangent, or also bends as it does; an edge that
     * stores no face takes that face in `supports`.
     * @param inputs - The boundary edges, their continuities and support faces, the points and the fit's settings
     * @returns The face
     * @group from
     * @shortname fill patch
     * @drawable true
     * @example
     * ```typescript
     * const cylinder = await bitbybit.occt.shapes.solid.createCylinder({ radius: 2, height: 5, center: [0, 0, 0], direction: [0, 1, 0] });
     * const side = await bitbybit.occt.shapes.face.getFace({ shape: cylinder, index: 0 });
     * const rim = await bitbybit.occt.shapes.edge.getEdge({ shape: cylinder, index: 0 });
     * const dome = await bitbybit.occt.shapes.face.fillPatch({
     *     edges: [rim],
     *     continuities: [Bit.Inputs.OCCT.continuityEnum.tangent],
     *     supports: [side],
     *     points: [[0, 7, 0]],
     * });
     * ```
     */
    fillPatch(inputs: Inputs.OCCT.FillPatchDto<TopoDS_Edge, TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.FillPatchDto, inputs) as Resolved.OCCT.FillPatchDto<TopoDS_Edge, TopoDS_Face>;
        const edges = checkedShapes(resolved.edges, "edges");
        const continuities = this.oneEach(resolved.continuities, edges.length, "continuities")
            .map(continuity => CONTINUITIES.indexOf(checkedChoice(continuity, CONTINUITIES, "continuities")));
        const supports = this.oneEach(resolved.supports, edges.length, "supports").map((support, position) => this.checkedSupport(support, position));
        const points = resolved.points === undefined ? [] : checkedPoints(resolved.points, "points");
        const degree = checkedWhole(resolved.degree, "degree", 2, MOST_FILL_DEGREE);
        const pointsOnCurves = checkedWhole(resolved.pointsOnCurves, "pointsOnCurves", 2);
        const iterations = checkedWhole(resolved.iterations, "iterations", 1);
        const tolerance = checkedWithin(resolved.tolerance, "tolerance", { above: 0 });
        const none = supports.map(support => support === undefined ? new this.occ.TopoDS_Shape() : undefined);
        try {
            return this.occ.FillPatch(edges, continuities, supports.map((support, position) => support ?? none[position]!), points.flat(), degree, pointsOnCurves, iterations, tolerance);
        } finally {
            none.forEach(empty => empty?.delete());
        }
    }

    /**
     * Lays a plane, cylinder or cone face out flat without stretching it, as the pattern a sheet is
     * cut from.
     *
     * Lengths and areas are kept, holes and notches included, and a closed face opens along its seam.
     * The flat face lies on the ground plane facing +Y, as the other flat shapes do, ready for a DXF
     * export.
     * @param inputs - The face and the tolerance of the flat edges
     * @returns The flat face on the XZ plane
     * @group develop
     * @shortname unroll
     * @drawable true
     * @example
     * ```typescript
     * const cylinder = await bitbybit.occt.shapes.solid.createCylinder({ radius: 2, height: 5, center: [0, 0, 0], direction: [0, 1, 0] });
     * const wall = await bitbybit.occt.shapes.face.getFace({ shape: cylinder, index: 0 });
     * const pattern = await bitbybit.occt.shapes.face.unroll({ shape: wall, tolerance: 1e-4 });
     * ```
     */
    unroll(inputs: Inputs.OCCT.UnrollFaceDto<TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.UnrollFaceDto, inputs) as Resolved.OCCT.UnrollFaceDto<TopoDS_Face>;
        const face = checkedShape(resolved.shape);
        const flat = this.occ.UnrollFace(face, checkedWithin(resolved.tolerance, "tolerance", { above: 0 }));
        const grounded = this.och.transformsService.rotate({ shape: flat, angle: 90, axis: [1, 0, 0] });
        flat.delete();
        const facingUp = grounded.Reversed();
        grounded.delete();
        const result = this.occ.CastToFace(facingUp);
        facingUp.delete();
        return result;
    }

    /**
     * Creates a flat face from a list of corner points, closing the outline from the last point
     * back to the first.
     *
     * The points must lie in one plane.
     * @param inputs - The corner points in order
     * @returns The face
     * @group primitives
     * @shortname polygon
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createPolygonFace({ points: [[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10]] });
     * ```
     */
    createPolygonFace(inputs: Inputs.OCCT.PolygonDto): TopoDS_Face {
        return this.och.facesService.createPolygonFace(inputs);
    }

    /**
     * Creates a flat circular face, a disc.
     *
     * `direction` is the normal of its plane: the default `[0, 1, 0]` lays it flat on the ground.
     * @param inputs - The radius, the center and the plane normal
     * @returns The disc face
     * @group primitives
     * @shortname circle
     * @drawable true
     * @example
     * ```typescript
     * const disc = await bitbybit.occt.shapes.face.createCircleFace({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    createCircleFace(inputs: Inputs.OCCT.CircleDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.CircleDto, inputs) as Resolved.OCCT.CircleDto;
        return this.och.entitiesService.createCircle(resolved.radius, resolved.center, checkedDirection(resolved.direction, "direction"), Inputs.OCCT.typeSpecificityEnum.face);
    }

    /**
     * Fills a rectangle on the ground plane with a grid of flat hexagonal faces, centered on the
     * origin.
     *
     * The hexagons are scaled so `nrHexagonsInWidth` fit across `width` and `nrHexagonsInHeight`
     * across `height`. The scale, fillet and inclusion patterns are read hexagon by hexagon and
     * repeat; the extend flags stretch the outer rows past the edges to cover the rectangle.
     * @param inputs - The rectangle size, the hexagon counts, the extend flags and the optional patterns
     * @returns One face per hexagon, row by row
     * @group primitives
     * @shortname hexagons in grid
     * @drawable true
     * @example
     * ```typescript
     * const cells = await bitbybit.occt.shapes.face.hexagonsInGrid({
     *     width: 20,
     *     height: 10,
     *     nrHexagonsInWidth: 8,
     *     nrHexagonsInHeight: 4,
     *     flatTop: false,
     *     scalePatternWidth: [0.9],
     *     scalePatternHeight: [0.9],
     * });
     * ```
     */
    hexagonsInGrid(inputs: Inputs.OCCT.HexagonsInGridDto): TopoDS_Face[] {
        const resolved = resolveDto(Inputs.OCCT.HexagonsInGridDto, inputs) as Resolved.OCCT.HexagonsInGridDto;
        const hexagonWires = this.och.wiresService.hexagonsInGrid(resolved);
        return released(hexagonWires, () => this.och.facesService.createFacesFromWires({ shapes: hexagonWires, planar: true }));
    }

    /**
     * Creates a flat elliptical face.
     *
     * `direction` is the normal of its plane: the default `[0, 1, 0]` lays it flat on the ground.
     * Both radii must be above 0, and `radiusMajor` must be at least `radiusMinor`.
     * @param inputs - The two radii, the center and the plane normal
     * @returns The ellipse face
     * @group primitives
     * @shortname ellipse
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createEllipseFace({ radiusMinor: 3, radiusMajor: 6, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    createEllipseFace(inputs: Inputs.OCCT.EllipseDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.EllipseDto, inputs) as Resolved.OCCT.EllipseDto;
        return this.och.entitiesService.createEllipse(resolved.radiusMinor, resolved.radiusMajor, resolved.center, checkedDirection(resolved.direction, "direction"), Inputs.OCCT.typeSpecificityEnum.face);
    }

    /**
     * Creates a flat square face centered on `center`.
     *
     * `direction` is the normal of its plane: the default `[0, 1, 0]` lays it flat on the ground.
     * @param inputs - The side length, the center and the plane normal
     * @returns The square face
     * @group primitives
     * @shortname square
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createSquareFace({ size: 10, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    createSquareFace(inputs: Inputs.OCCT.SquareDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.SquareDto, inputs) as Resolved.OCCT.SquareDto;
        return this.och.facesService.createSquareFace(resolved);
    }

    /**
     * Creates a flat rectangular face centered on `center`.
     *
     * On the ground plane `width` runs along X and `length` along Z; `direction` is the normal of
     * the plane, and the default `[0, 1, 0]` keeps the face flat on the ground.
     * @param inputs - The width, the length, the center and the plane normal
     * @returns The rectangle face
     * @group primitives
     * @shortname rectangle
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 20, length: 10, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    createRectangleFace(inputs: Inputs.OCCT.RectangleDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.RectangleDto, inputs) as Resolved.OCCT.RectangleDto;
        return this.och.facesService.createRectangleFace(resolved);
    }

    /**
     * Creates a flat L-shaped face: two rectangular legs joined at a corner.
     *
     * The first leg has `widthFirst` and `lengthFirst`, the second `widthSecond` and
     * `lengthSecond`; `align` puts the corner on the outside, inside or middle of the legs, and
     * `rotation` turns the shape in its plane, in degrees. It lies flat on the ground unless
     * `direction` says otherwise.
     * @param inputs - The two leg sizes, the alignment, the rotation, the center and the plane normal
     * @returns The L-shaped face
     * @group primitives
     * @shortname L-polygon
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createLPolygonFace({
     *     widthFirst: 2,
     *     lengthFirst: 10,
     *     widthSecond: 2,
     *     lengthSecond: 6,
     *     align: Bit.Inputs.OCCT.directionEnum.outside,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     * });
     * ```
     */
    createLPolygonFace(inputs: Inputs.OCCT.LPolygonDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.LPolygonDto, inputs) as Resolved.OCCT.LPolygonDto;
        return this.faceOfOutline(this.och.wiresService.createLPolygonWire(resolved));
    }

    /**
     * Creates a flat star-shaped face with `numRays` points.
     *
     * The points reach `outerRadius` and the notches between them `innerRadius`; `half` keeps only
     * the first half of the rays. `offsetOuterEdges` lifts the ray tips out of the plane and is
     * meant for the wire; a flat face needs it at 0. It lies flat on the ground unless `direction`
     * says otherwise.
     * @param inputs - The two radii, the number of rays, the center, the plane normal and the options
     * @returns The star face
     * @group primitives
     * @shortname star
     * @drawable true
     * @example
     * ```typescript
     * const star = await bitbybit.occt.shapes.face.createStarFace({ outerRadius: 5, innerRadius: 2, numRays: 5, center: [0, 0, 0], direction: [0, 1, 0], offsetOuterEdges: 0, half: false });
     * ```
     */
    createStarFace(inputs: Inputs.OCCT.StarDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.StarDto, inputs) as Resolved.OCCT.StarDto;
        return this.faceOfOutline(this.och.wiresService.createStarWire(resolved));
    }

    /**
     * Creates a flat face shaped like a stylized Christmas tree: `nrSkirts` layers of branches,
     * narrowing from `outerDist` to `innerDist` off the trunk line, on a trunk of `trunkHeight` and
     * `trunkWidth`.
     *
     * Unlike the other flat shapes here it stands upright in the XY plane, tip along Y; `direction`
     * is the trunk-to-tip direction, `rotation` spins it about that axis, in degrees.
     * @param inputs - The tree proportions, the trunk size, the options, the origin and the trunk-to-tip direction
     * @returns The tree face
     * @group primitives
     * @shortname christmas tree
     * @drawable true
     * @example
     * ```typescript
     * const tree = await bitbybit.occt.shapes.face.createChristmasTreeFace({
     *     height: 10,
     *     innerDist: 1.5,
     *     outerDist: 4,
     *     nrSkirts: 4,
     *     trunkHeight: 1.5,
     *     trunkWidth: 1,
     *     half: false,
     *     rotation: 0,
     *     origin: [0, 0, 0],
     *     direction: [0, 1, 0],
     * });
     * ```
     */
    createChristmasTreeFace(inputs: Inputs.OCCT.ChristmasTreeDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.ChristmasTreeDto, inputs) as Resolved.OCCT.ChristmasTreeDto;
        return this.faceOfOutline(this.och.wiresService.createChristmasTreeWire(resolved));
    }

    /**
     * Creates a flat parallelogram face: a rectangle of `width` and `height` whose sides lean over
     * by `angle` degrees.
     *
     * With `aroundCenter` true the shape is centered on `center`; otherwise it starts there and
     * extends in the positive directions. `direction` is the normal of the plane; the default `[0,
     * 1, 0]` lays it flat on the ground.
     * @param inputs - The width, the height, the lean angle, whether to center it, the center and the plane normal
     * @returns The parallelogram face
     * @group primitives
     * @shortname parallelogram
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createParallelogramFace({ width: 10, height: 5, angle: 30, aroundCenter: true, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    createParallelogramFace(inputs: Inputs.OCCT.ParallelogramDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.ParallelogramDto, inputs) as Resolved.OCCT.ParallelogramDto;
        return this.faceOfOutline(this.och.wiresService.createParallelogramWire(resolved));
    }

    /**
     * Creates a flat heart-shaped face that fits roughly into a square of `sizeApprox`.
     *
     * `rotation` turns it in its plane, in degrees. `direction` is the normal of the plane; the
     * default `[0, 1, 0]` lays it flat on the ground.
     * @param inputs - The approximate size, the rotation, the center and the plane normal
     * @returns The heart face
     * @group primitives
     * @shortname heart
     * @drawable true
     * @example
     * ```typescript
     * const heart = await bitbybit.occt.shapes.face.createHeartFace({ sizeApprox: 10, rotation: 0, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    createHeartFace(inputs: Inputs.OCCT.Heart2DDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.Heart2DDto, inputs) as Resolved.OCCT.Heart2DDto;
        return this.faceOfOutline(this.och.wiresService.createHeartWire(resolved));
    }

    /**
     * Creates a flat regular polygon face with `nrCorners` corners, all on a circle of `radius`.
     *
     * `direction` is the normal of the plane; the default `[0, 1, 0]` lays it flat on the ground.
     * @param inputs - The number of corners, the radius, the center and the plane normal
     * @returns The polygon face
     * @group primitives
     * @shortname n-gon
     * @drawable true
     * @example
     * ```typescript
     * const hexagon = await bitbybit.occt.shapes.face.createNGonFace({ nrCorners: 6, radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });
     * ```
     */
    createNGonFace(inputs: Inputs.OCCT.NGonWireDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.NGonWireDto, inputs) as Resolved.OCCT.NGonWireDto;
        return this.faceOfOutline(this.och.wiresService.createNGonWire(resolved));
    }

    /**
     * Creates the flat cross-section of an I-beam: two horizontal flanges joined by a vertical web.
     *
     * `width` is the flange width, `height` the total height, `webThickness` and `flangeThickness`
     * the wall thicknesses; `alignment` says which point of the profile's box sits on `center`,
     * `rotation` turns it in its plane, in degrees. It lies on the ground, ready to extrude along
     * Y.
     * @param inputs - The profile size, the two thicknesses, the alignment, the rotation, the center and the plane normal
     * @returns The I-beam profile face
     * @group beam profiles
     * @shortname I-beam profile
     * @drawable true
     * @example
     * ```typescript
     * const profile = await bitbybit.occt.shapes.face.createIBeamProfileFace({
     *     width: 10,
     *     height: 20,
     *     webThickness: 2,
     *     flangeThickness: 3,
     *     alignment: Bit.Inputs.Base.basicAlignmentEnum.midMid,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     * });
     * const beam = await bitbybit.occt.operations.extrude({ shape: profile, direction: [0, 100, 0] });
     * ```
     */
    createIBeamProfileFace(inputs: Inputs.OCCT.IBeamProfileDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.IBeamProfileDto, inputs) as Resolved.OCCT.IBeamProfileDto;
        return this.faceOfOutline(this.och.wiresService.createIBeamProfileWire(resolved));
    }

    /**
     * Lists UV parameter pairs along one straight line across a face, the positions
     * `subdivideToPointsOnParam` turns into points.
     *
     * With `isU` true the line sits at `param` (a fraction from 0 to 1 of the U range) and
     * `nrPoints` positions spread over the whole V range; with false the roles swap. The pairs are
     * in the face's real UV values, not fractions.
     * @param inputs - The face, the direction, the fraction along it, the number of points and the options
     * @returns The UV pairs along the line, in order
     */
    subdivideToUVOnParam(inputs: Inputs.OCCT.FaceLinearSubdivisionDto<TopoDS_Face>): Base.Point2[] {
        const resolved = resolveDto(Inputs.OCCT.FaceLinearSubdivisionDto, inputs) as Resolved.OCCT.FaceLinearSubdivisionDto<TopoDS_Face>;
        return this.och.facesService.subdivideToUVOnParam(resolved);
    }

    /**
     * Creates the flat cross-section of an H-beam: two vertical flanges joined by a horizontal web,
     * an I-beam on its side.
     *
     * `width` is the total width, `height` the flange height, `webThickness` and `flangeThickness`
     * the wall thicknesses; `alignment` says which point of the profile's box sits on `center`,
     * `rotation` turns it in its plane, in degrees. It lies on the ground.
     * @param inputs - The profile size, the two thicknesses, the alignment, the rotation, the center and the plane normal
     * @returns The H-beam profile face
     * @group beam profiles
     * @shortname H-beam profile
     * @drawable true
     * @example
     * ```typescript
     * const profile = await bitbybit.occt.shapes.face.createHBeamProfileFace({
     *     width: 20,
     *     height: 10,
     *     webThickness: 2,
     *     flangeThickness: 3,
     *     alignment: Bit.Inputs.Base.basicAlignmentEnum.midMid,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     * });
     * ```
     */
    createHBeamProfileFace(inputs: Inputs.OCCT.HBeamProfileDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.HBeamProfileDto, inputs) as Resolved.OCCT.HBeamProfileDto;
        return this.faceOfOutline(this.och.wiresService.createHBeamProfileWire(resolved));
    }

    /**
     * Converts UV fractions into the face's real UV parameter values.
     *
     * `paramU` and `paramV` run from 0 to 1 over the face's U and V range; the result is the pair
     * in the surface's own units, as `getUMinBound` and its siblings report them.
     * @param inputs - The face and the U and V fractions
     * @returns The real U and V values
     */
    uvOnFace(inputs: Inputs.OCCT.DataOnUVDto<TopoDS_Face>): Base.Point2 {
        const resolved = resolveDto(Inputs.OCCT.DataOnUVDto, inputs) as Resolved.OCCT.DataOnUVDto<TopoDS_Face>;
        return this.och.facesService.uvOnFace(resolved);
    }

    /**
     * Creates the flat cross-section of a T-beam: a horizontal flange with a vertical web hanging
     * from its middle.
     *
     * `width` is the flange width, `height` the total height, `webThickness` and `flangeThickness`
     * the wall thicknesses; `alignment` says which point of the profile's box sits on `center`, and
     * `rotation` turns it in its plane, in degrees. It lies flat on the ground.
     * @param inputs - The profile size, the two thicknesses, the alignment, the rotation, the center and the plane normal
     * @returns The T-beam profile face
     * @group beam profiles
     * @shortname T-beam profile
     * @drawable true
     * @example
     * ```typescript
     * const profile = await bitbybit.occt.shapes.face.createTBeamProfileFace({
     *     width: 10,
     *     height: 12,
     *     webThickness: 2,
     *     flangeThickness: 2,
     *     alignment: Bit.Inputs.Base.basicAlignmentEnum.midMid,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     * });
     * ```
     */
    createTBeamProfileFace(inputs: Inputs.OCCT.TBeamProfileDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.TBeamProfileDto, inputs) as Resolved.OCCT.TBeamProfileDto;
        return this.faceOfOutline(this.och.wiresService.createTBeamProfileWire(resolved));
    }

    /**
     * Creates the flat cross-section of a U-beam, a channel: a web with two flanges of
     * `flangeWidth` standing up from its ends.
     *
     * `width` and `height` are the total size, `webThickness` and `flangeThickness` the wall
     * thicknesses; `alignment` says which point of the profile's box sits on `center`, `rotation`
     * turns it in its plane, in degrees. It lies flat on the ground.
     * @param inputs - The profile size, the thicknesses, the flange width, the alignment, the rotation, the center and the plane normal
     * @returns The U-beam profile face
     * @group beam profiles
     * @shortname U-beam profile
     * @drawable true
     * @example
     * ```typescript
     * const profile = await bitbybit.occt.shapes.face.createUBeamProfileFace({
     *     width: 10,
     *     height: 6,
     *     webThickness: 1,
     *     flangeThickness: 1,
     *     flangeWidth: 3,
     *     alignment: Bit.Inputs.Base.basicAlignmentEnum.midMid,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     * });
     * ```
     */
    createUBeamProfileFace(inputs: Inputs.OCCT.UBeamProfileDto): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.UBeamProfileDto, inputs) as Resolved.OCCT.UBeamProfileDto;
        return this.faceOfOutline(this.och.wiresService.createUBeamProfileWire(resolved));
    }

    /**
     * Picks one face out of a shape by its position, counting from 0, in the order the kernel walks
     * the shape.
     *
     * The shape must be a face or something built from faces; an index beyond the last face throws
     * an error.
     * @param inputs - The shape and the 0-based index
     * @returns The face at that index
     * @group get
     * @shortname face
     * @drawable true
     * @example
     * ```typescript
     * const first = await bitbybit.occt.shapes.face.getFace({ shape: box, index: 0 });
     * ```
     */
    getFace(inputs: Inputs.OCCT.ShapeIndexDto<TopoDS_Shape>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.ShapeIndexDto, inputs) as Resolved.OCCT.ShapeIndexDto<TopoDS_Shape>;
        return this.och.shapeGettersService.getFace(resolved);
    }

    /**
     * Lists every face of a shape in the order the kernel walks it.
     * @param inputs - The shape
     * @returns The faces found in the shape
     * @group get
     * @shortname faces
     * @drawable true
     * @example
     * ```typescript
     * const faces = await bitbybit.occt.shapes.face.getFaces({ shape: box });
     * ```
     */
    getFaces(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): TopoDS_Face[] {
        return this.och.shapeGettersService.getFaces(inputs);
    }

    /**
     * Flips a face so its normal points the other way.
     *
     * The geometry stays the same; only the orientation changes, which decides the outside of a
     * shell and the direction `normalOnUV` reports.
     * @param inputs - The face
     * @returns The flipped face
     * @group get
     * @shortname reversed
     * @drawable true
     * @example
     * ```typescript
     * const flipped = await bitbybit.occt.shapes.face.reversedFace({ shape: face });
     * ```
     */
    reversedFace(inputs: Inputs.OCCT.ShapeDto<TopoDS_Face>): TopoDS_Face {
        const face = inputs.shape;
        const reversed = face.Reversed();
        const result = this.och.converterService.castAndRelease(reversed);
        return result;
    }

    /**
     * Lays a grid of points over a face by stepping evenly through its U and V ranges.
     *
     * `nrDivisionsU` by `nrDivisionsV` points cover the face edge to edge, listed row by row: all V
     * values for the first U, then the next U. The removal flags drop the first or last row; the
     * shift flags push every point half a step.
     * @param inputs - The face, the number of points in U and V, and the shift and removal options
     * @returns The points, row by row
     * @group extract
     * @shortname points
     * @drawable true
     * @example
     * ```typescript
     * const points = await bitbybit.occt.shapes.face.subdivideToPoints({
     *     shape: face,
     *     nrDivisionsU: 10,
     *     nrDivisionsV: 5,
     *     shiftHalfStepU: false,
     *     removeStartEdgeU: false,
     *     removeEndEdgeU: false,
     *     shiftHalfStepV: false,
     *     removeStartEdgeV: false,
     *     removeEndEdgeV: false,
     * });
     * ```
     */
    subdivideToPoints(inputs: Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>): Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivisionDto, inputs) as Resolved.OCCT.FaceSubdivisionDto<TopoDS_Face>;
        return this.och.facesService.subdivideToPoints(resolved);
    }

    /**
     * Draws evenly spaced wires across a face along one parameter direction, like the lines of a
     * ruled sheet.
     *
     * `nrDivisions` steps give one more wire than that, the boundary lines included; `removeStart`
     * and `removeEnd` drop those, `shiftHalfStep` moves every wire half a step. With `isU` true
     * each wire sits at a fixed U and runs across V; false swaps the roles.
     * @param inputs - The face, the number of divisions, the direction and the options
     * @returns The wires, in order along the chosen direction
     * @group extract
     * @shortname wires
     * @drawable true
     * @example
     * ```typescript
     * const lines = await bitbybit.occt.shapes.face.subdivideToWires({ shape: face, nrDivisions: 10, isU: true, shiftHalfStep: false, removeStart: false, removeEnd: false });
     * ```
     */
    subdivideToWires(inputs: Inputs.OCCT.FaceSubdivisionToWiresDto<TopoDS_Face>): TopoDS_Wire[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivisionToWiresDto, inputs) as Resolved.OCCT.FaceSubdivisionToWiresDto<TopoDS_Face>;
        return this.och.facesService.subdivideToWires(resolved);
    }

    /**
     * Lays rectangular wires over a face, one per cell of an `nrRectanglesU` by `nrRectanglesV`
     * division of its UV range, following the surface.
     *
     * Border offsets trim the range; each rectangle is centered in its cell, sized by the scale
     * patterns, rounded by the fillet pattern, skipped by the inclusion pattern. One crossing a trim
     * or hole is left out.
     * @param inputs - The face, the cell counts, the border offsets and the optional patterns
     * @returns The rectangle wires, cell by cell
     * @group patterns
     * @shortname rectangle wires on face
     * @drawable true
     * @example
     * ```typescript
     * const cells = await bitbybit.occt.shapes.face.subdivideToRectangleWires({
     *     shape: face,
     *     nrRectanglesU: 6,
     *     nrRectanglesV: 4,
     *     scalePatternU: [0.8, 0.5],
     *     scalePatternV: [0.8],
     *     filletPattern: [0.3],
     *     inclusionPattern: [true, true, false],
     *     offsetFromBorderU: 0.05,
     *     offsetFromBorderV: 0.05,
     * });
     * ```
     */
    subdivideToRectangleWires(inputs: Inputs.OCCT.FaceSubdivideToRectangleWiresDto<TopoDS_Face>): TopoDS_Wire[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivideToRectangleWiresDto, inputs) as Resolved.OCCT.FaceSubdivideToRectangleWiresDto<TopoDS_Face>;
        return this.och.facesService.subdivideToRectangleWires(resolved);
    }

    /**
     * Cuts a grid of rectangular holes into a face and returns the perforated face.
     *
     * The holes follow the cells and patterns of `subdivideToRectangleWires`; with no scale pattern
     * each covers half its cell, and existing holes stay. With `holesToFaces` true one face per hole
     * follows the perforated face.
     * @param inputs - The face, the cell counts, the border offsets, the optional patterns and whether to return the hole faces
     * @returns The perforated face, followed by the hole faces when asked for
     * @group patterns
     * @shortname rectangle holes on face
     * @drawable true
     * @example
     * ```typescript
     * const [perforated] = await bitbybit.occt.shapes.face.subdivideToRectangleHoles({
     *     shape: face,
     *     nrRectanglesU: 6,
     *     nrRectanglesV: 4,
     *     scalePatternU: [0.6],
     *     scalePatternV: [0.6],
     *     filletPattern: [0.5],
     *     inclusionPattern: [true],
     *     holesToFaces: false,
     *     offsetFromBorderU: 0.05,
     *     offsetFromBorderV: 0.05,
     * });
     * ```
     */
    subdivideToRectangleHoles(inputs: Inputs.OCCT.FaceSubdivideToRectangleHolesDto<TopoDS_Face>): TopoDS_Face[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivideToRectangleHolesDto, inputs) as Resolved.OCCT.FaceSubdivideToRectangleHolesDto<TopoDS_Face>;
        return this.och.facesService.subdivideToRectangleHoles(resolved);
    }

    /**
     * Lays a honeycomb of hexagonal wires over a face, `nrHexagonsU` by `nrHexagonsV` of them
     * fitted into its UV range, each following the surface.
     *
     * Border offsets trim the range; `flatU` turns a flat side toward U, the extend flags stretch
     * the outer rows past the edges, and patterns repeat per hexagon. One crossing a trim or hole is
     * left out.
     * @param inputs - The face, the hexagon counts, the orientation, the border offsets, the extend flags and the optional patterns
     * @returns The hexagon wires, row by row
     * @group patterns
     * @shortname hexagon wires on face
     * @drawable true
     * @example
     * ```typescript
     * const cells = await bitbybit.occt.shapes.face.subdivideToHexagonWires({
     *     shape: face,
     *     nrHexagonsU: 8,
     *     nrHexagonsV: 6,
     *     flatU: false,
     *     scalePatternU: [0.9],
     *     scalePatternV: [0.9],
     *     filletPattern: [0.2],
     *     inclusionPattern: [true],
     *     offsetFromBorderU: 0,
     *     offsetFromBorderV: 0,
     * });
     * ```
     */
    subdivideToHexagonWires(inputs: Inputs.OCCT.FaceSubdivideToHexagonWiresDto<TopoDS_Face>): TopoDS_Wire[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivideToHexagonWiresDto, inputs) as Resolved.OCCT.FaceSubdivideToHexagonWiresDto<TopoDS_Face>;
        return this.och.facesService.subdivideToHexagonWires(resolved);
    }

    /**
     * Cuts a honeycomb of hexagonal holes into a face and returns the perforated face.
     *
     * The holes follow the layout and patterns of `subdivideToHexagonWires`; with no scale pattern
     * each is half its hexagon, and existing holes stay. With `holesToFaces` true one face per hole
     * follows the perforated face.
     * @param inputs - The face, the hexagon counts, the orientation, the border offsets, the optional patterns and whether to return the hole faces
     * @returns The perforated face, followed by the hole faces when asked for
     * @group patterns
     * @shortname hexagon holes on face
     * @drawable true
     * @example
     * ```typescript
     * const [perforated] = await bitbybit.occt.shapes.face.subdivideToHexagonHoles({
     *     shape: face,
     *     nrHexagonsU: 8,
     *     nrHexagonsV: 6,
     *     flatU: false,
     *     holesToFaces: false,
     *     scalePatternU: [0.7],
     *     scalePatternV: [0.7],
     *     filletPattern: [0],
     *     inclusionPattern: [true],
     *     offsetFromBorderU: 0.05,
     *     offsetFromBorderV: 0.05,
     * });
     * ```
     */
    subdivideToHexagonHoles(inputs: Inputs.OCCT.FaceSubdivideToHexagonHolesDto<TopoDS_Face>): TopoDS_Face[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivideToHexagonHolesDto, inputs) as Resolved.OCCT.FaceSubdivideToHexagonHolesDto<TopoDS_Face>;
        return this.och.facesService.subdivideToHexagonHoles(resolved);
    }

    /**
     * Lays a grid of points over a face like `subdivideToPoints`, but shifts and removes points on
     * every nth row or column, for brick-like and staggered patterns.
     *
     * Each rule is a pair: `shiftHalfStepNthU` says every how-manyth V row moves half a step in U,
     * `shiftHalfStepUOffsetN` where counting starts; the removal rules drop every nth point of an
     * edge row.
     * @param inputs - The face, the number of points in U and V, and the nth-row shift and removal rules
     * @returns The points, row by row
     * @group extract
     * @shortname points nth
     * @drawable true
     * @example
     * ```typescript
     * const staggered = await bitbybit.occt.shapes.face.subdivideToPointsControlled({
     *     shape: face,
     *     nrDivisionsU: 10,
     *     nrDivisionsV: 10,
     *     shiftHalfStepNthU: 2,
     *     shiftHalfStepUOffsetN: 0,
     *     removeStartEdgeNthU: 0,
     *     removeStartEdgeUOffsetN: 0,
     *     removeEndEdgeNthU: 0,
     *     removeEndEdgeUOffsetN: 0,
     *     shiftHalfStepNthV: 0,
     *     shiftHalfStepVOffsetN: 0,
     *     removeStartEdgeNthV: 0,
     *     removeStartEdgeVOffsetN: 0,
     *     removeEndEdgeNthV: 0,
     *     removeEndEdgeVOffsetN: 0,
     * });
     * ```
     */
    subdivideToPointsControlled(inputs: Inputs.OCCT.FaceSubdivisionControlledDto<TopoDS_Face>): Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivisionControlledDto, inputs) as Resolved.OCCT.FaceSubdivisionControlledDto<TopoDS_Face>;
        return this.och.facesService.subdivideToPointsControlled(resolved);
    }

    /**
     * Computes the surface normal at every point of the grid `subdivideToPoints` would lay over a
     * face, with the same options and the same order.
     *
     * The normals are unit vectors and follow the face's orientation, so a reversed face gives them
     * flipped. Pair the list with `subdivideToPoints` to place things standing on the surface.
     * @param inputs - The face, the number of points in U and V, and the shift and removal options
     * @returns The unit normals, row by row
     * @group extract
     * @shortname normals
     * @drawable true
     * @example
     * ```typescript
     * const normals = await bitbybit.occt.shapes.face.subdivideToNormals({
     *     shape: face,
     *     nrDivisionsU: 10,
     *     nrDivisionsV: 5,
     *     shiftHalfStepU: false,
     *     removeStartEdgeU: false,
     *     removeEndEdgeU: false,
     *     shiftHalfStepV: false,
     *     removeStartEdgeV: false,
     *     removeEndEdgeV: false,
     * });
     * ```
     */
    subdivideToNormals(inputs: Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>): Base.Vector3[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivisionDto, inputs) as Resolved.OCCT.FaceSubdivisionDto<TopoDS_Face>;
        return this.och.facesService.subdivideToNormals(resolved);
    }

    /**
     * Lists the UV parameter pairs of the grid `subdivideToPoints` would lay over a face, with the
     * same options and the same order.
     *
     * The pairs are in the face's real UV values, not fractions.
     * @param inputs - The face, the number of points in U and V, and the shift and removal options
     * @returns The UV pairs, row by row
     * @group extract
     * @shortname uvs
     * @drawable true
     * @example
     * ```typescript
     * const uvs = await bitbybit.occt.shapes.face.subdivideToUV({
     *     shape: face,
     *     nrDivisionsU: 10,
     *     nrDivisionsV: 5,
     *     shiftHalfStepU: false,
     *     removeStartEdgeU: false,
     *     removeEndEdgeU: false,
     *     shiftHalfStepV: false,
     *     removeStartEdgeV: false,
     *     removeEndEdgeV: false,
     * });
     * ```
     */
    subdivideToUV(inputs: Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>): Base.Point2[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivisionDto, inputs) as Resolved.OCCT.FaceSubdivisionDto<TopoDS_Face>;
        return this.och.facesService.subdivideToUV(resolved);
    }

    /**
     * Finds the point on a face at the given UV fractions.
     *
     * `paramU` and `paramV` run from 0 to 1 over the face's U and V range, so `0.5, 0.5` is the
     * middle of the range, which on a trimmed face is not always inside the face.
     * @param inputs - The face and the U and V fractions
     * @returns The point on the surface
     * @group extract
     * @shortname point on uv
     * @drawable true
     * @example
     * ```typescript
     * const middle = await bitbybit.occt.shapes.face.pointOnUV({ shape: face, paramU: 0.5, paramV: 0.5 });
     * ```
     */
    pointOnUV(inputs: Inputs.OCCT.DataOnUVDto<TopoDS_Face>): Base.Point3 {
        const resolved = resolveDto(Inputs.OCCT.DataOnUVDto, inputs) as Resolved.OCCT.DataOnUVDto<TopoDS_Face>;
        return this.och.facesService.pointOnUV(resolved);
    }

    /**
     * Finds the surface normal of a face at the given UV fractions.
     *
     * `paramU` and `paramV` run from 0 to 1 over the face's U and V range. The normal is a unit
     * vector and follows the face's orientation, so a reversed face gives it flipped.
     * @param inputs - The face and the U and V fractions
     * @returns The unit normal
     * @group extract
     * @shortname normal on uv
     * @drawable true
     * @example
     * ```typescript
     * const normal = await bitbybit.occt.shapes.face.normalOnUV({ shape: face, paramU: 0.5, paramV: 0.5 });
     * ```
     */
    normalOnUV(inputs: Inputs.OCCT.DataOnUVDto<TopoDS_Face>): Base.Vector3 {
        const resolved = resolveDto(Inputs.OCCT.DataOnUVDto, inputs) as Resolved.OCCT.DataOnUVDto<TopoDS_Face>;
        return this.och.facesService.faceNormalOnUV(resolved);
    }

    /**
     * Finds the points on a face at several UV fraction pairs at once.
     *
     * Each pair holds U then V, both from 0 to 1 over the face's range.
     * @param inputs - The face and the list of U and V fraction pairs
     * @returns One point per pair, in the same order
     * @group extract
     * @shortname points on uvs
     * @drawable true
     * @example
     * ```typescript
     * const points = await bitbybit.occt.shapes.face.pointsOnUVs({ shape: face, paramsUV: [[0, 0], [0.5, 0.5], [1, 1]] });
     * ```
     */
    pointsOnUVs(inputs: Inputs.OCCT.DataOnUVsDto<TopoDS_Face>): Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnUVsDto, inputs) as Resolved.OCCT.DataOnUVsDto<TopoDS_Face>;
        return this.och.facesService.pointsOnUVs(resolved);
    }

    /**
     * Finds the surface normals of a face at several UV fraction pairs at once.
     *
     * Each pair holds U then V, both from 0 to 1 over the face's range. The normals are unit
     * vectors and follow the face's orientation, as `normalOnUV` does, so a reversed face gives them
     * flipped.
     * @param inputs - The face and the list of U and V fraction pairs
     * @returns One unit normal per pair, in the same order
     * @group extract
     * @shortname normals on uvs
     * @drawable true
     * @example
     * ```typescript
     * const normals = await bitbybit.occt.shapes.face.normalsOnUVs({ shape: face, paramsUV: [[0, 0], [0.5, 0.5], [1, 1]] });
     * ```
     */
    normalsOnUVs(inputs: Inputs.OCCT.DataOnUVsDto<TopoDS_Face>): Base.Vector3[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnUVsDto, inputs) as Resolved.OCCT.DataOnUVsDto<TopoDS_Face>;
        return this.och.facesService.normalsOnUVs(resolved);
    }

    /**
     * Finds the frame of a face at a UV fraction pair, where a profile or a copy would sit: at the
     * surface point, normal as `normalOnUV` gives it, direction along U.
     *
     * U and V run from 0 to 1 over the face's range. Where the surface has no normal, as at a cone's
     * point, it is read inside the face.
     * @param inputs - The face and the U and V fractions
     * @returns The frame at that place
     * @group frames
     * @shortname frame on uv
     * @drawable true
     * @example
     * ```typescript
     * const frame = await bitbybit.occt.shapes.face.frameOnUV({ shape: face, paramU: 0.5, paramV: 0.5 });
     * ```
     */
    frameOnUV(inputs: Inputs.OCCT.DataOnUVDto<TopoDS_Face>): Base.Frame {
        const resolved = resolveDto(Inputs.OCCT.DataOnUVDto, inputs) as Resolved.OCCT.DataOnUVDto<TopoDS_Face>;
        const face = checkedShape(resolved.shape);
        return framesFromNumbers(this.occ.FramesOnFace(face, [checkedNumber(resolved.paramU, "paramU"), checkedNumber(resolved.paramV, "paramV")]))[0]!;
    }

    /**
     * Finds the frames of a face at several UV fraction pairs at once, each as `frameOnUV` finds it.
     * @param inputs - The face and the list of U and V fraction pairs
     * @returns One frame per pair, in the same order
     * @group frames
     * @shortname frames on uvs
     * @drawable true
     * @example
     * ```typescript
     * const frames = await bitbybit.occt.shapes.face.framesOnUVs({ shape: face, paramsUV: [[0.25, 0.5], [0.75, 0.5]] });
     * ```
     */
    framesOnUVs(inputs: Inputs.OCCT.DataOnUVsDto<TopoDS_Face>): Base.Frame[] {
        const resolved = resolveDto(Inputs.OCCT.DataOnUVsDto, inputs) as Resolved.OCCT.DataOnUVsDto<TopoDS_Face>;
        const face = checkedShape(resolved.shape);
        if (!Array.isArray(resolved.paramsUV)) {
            throw new InputError("`paramsUV` is not a list of U and V pairs.", "paramsUV");
        }
        const faulty = resolved.paramsUV.findIndex(pair => !(Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite)));
        if (faulty !== -1) {
            throw new InputError(`\`paramsUV\` holds something other than a U and V pair at position ${faulty}; each is two finite numbers.`, "paramsUV");
        }
        return framesFromNumbers(this.occ.FramesOnFace(face, resolved.paramsUV.flat()));
    }

    /**
     * Places frames on a face in a grid, one at each point `subdivideToPoints` gives for the same
     * inputs, each turned as `frameOnUV` turns it.
     *
     * The frames come in the order of the points, their normals match `subdivideToNormals` and
     * their X axes run along the face's U direction.
     * @param inputs - The face, the number of points in U and V, and the shift and removal options
     * @returns One frame per point of the grid, in order
     * @group frames
     * @shortname subdivide to frames
     * @drawable true
     * @example
     * ```typescript
     * const frames = await bitbybit.occt.shapes.face.subdivideToFrames({
     *     shape: face,
     *     nrDivisionsU: 5,
     *     nrDivisionsV: 5,
     *     shiftHalfStepU: false,
     *     removeStartEdgeU: false,
     *     removeEndEdgeU: false,
     *     shiftHalfStepV: false,
     *     removeStartEdgeV: false,
     *     removeEndEdgeV: false,
     * });
     * const studs = await bitbybit.occt.transforms.placeOnFrames({ shape: stud, frames });
     * ```
     */
    subdivideToFrames(inputs: Inputs.OCCT.FaceSubdivisionDto<TopoDS_Face>): Base.Frame[] {
        const resolved = resolveDto(Inputs.OCCT.FaceSubdivisionDto, inputs) as Resolved.OCCT.FaceSubdivisionDto<TopoDS_Face>;
        checkedShape(resolved.shape);
        const { uMin, uMax, vMin, vMax } = this.och.facesService.getUVBounds(resolved.shape);
        const fractions = this.och.facesService.subdivideToUV(resolved).flatMap(([u, v]) => [(u - uMin) / (uMax - uMin), (v - vMin) / (vMax - vMin)]);
        return framesFromNumbers(this.occ.FramesOnFace(resolved.shape, fractions));
    }

    /**
     * Finds the frame of a face at the place nearest a point, as `frameOnUV` finds it there; a point
     * beyond the face's edge comes to the edge.
     * @param inputs - The face and the point
     * @returns The frame at the nearest place
     * @group frames
     * @shortname frame nearest point
     * @drawable true
     * @example
     * ```typescript
     * const frame = await bitbybit.occt.shapes.face.frameNearestPoint({ shape: face, point: [1, 2, 10] });
     * ```
     */
    frameNearestPoint(inputs: Inputs.OCCT.FrameNearestPointDto<TopoDS_Face>): Base.Frame {
        const resolved = resolveDto(Inputs.OCCT.FrameNearestPointDto, inputs) as Resolved.OCCT.FrameNearestPointDto<TopoDS_Face>;
        const face = checkedShape(resolved.shape);
        return framesFromNumbers(this.occ.FramesOnFaceNearest(face, checkedPoint(resolved.point, "point")))[0]!;
    }

    /**
     * Finds the frames of a face at the places nearest several points at once, each as
     * `frameNearestPoint` finds it.
     * @param inputs - The face and the points
     * @returns One frame per point, in the same order
     * @group frames
     * @shortname frames nearest points
     * @drawable true
     * @example
     * ```typescript
     * const frames = await bitbybit.occt.shapes.face.framesNearestPoints({ shape: face, points: [[1, 2, 10], [4, 5, 10]] });
     * ```
     */
    framesNearestPoints(inputs: Inputs.OCCT.FramesNearestPointsDto<TopoDS_Face>): Base.Frame[] {
        const resolved = resolveDto(Inputs.OCCT.FramesNearestPointsDto, inputs) as Resolved.OCCT.FramesNearestPointsDto<TopoDS_Face>;
        const face = checkedShape(resolved.shape);
        const points = checkedPoints(resolved.points, "points");
        return framesFromNumbers(this.occ.FramesOnFaceNearest(face, points.flat()));
    }

    /**
     * Places evenly spaced points along one straight line across a face's UV range.
     *
     * With `isU` true the line sits at `param` (a fraction from 0 to 1 of the U range) and
     * `nrPoints` points spread over the whole V range; with false the roles swap.
     * `removeStartPoint` and `removeEndPoint` drop the ends, and `shiftHalfStep` moves every point
     * half a step.
     * @param inputs - The face, the direction, the fraction along it, the number of points and the options
     * @returns The points along the line, in order
     * @group extract
     * @shortname points on param
     * @drawable true
     * @example
     * ```typescript
     * const midline = await bitbybit.occt.shapes.face.subdivideToPointsOnParam({ shape: face, isU: true, param: 0.5, nrPoints: 10, shiftHalfStep: false, removeStartPoint: false, removeEndPoint: false });
     * ```
     */
    subdivideToPointsOnParam(inputs: Inputs.OCCT.FaceLinearSubdivisionDto<TopoDS_Face>): Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.FaceLinearSubdivisionDto, inputs) as Resolved.OCCT.FaceLinearSubdivisionDto<TopoDS_Face>;
        return this.och.facesService.subdivideToPointsOnParam(resolved);
    }

    /**
     * Draws one wire across a face along a parameter line, following the surface.
     *
     * With `isU` true the wire sits at `param` (a fraction from 0 to 1 of the U range) and runs
     * over the whole V range; with false the roles swap.
     * @param inputs - The face, the direction and the fraction along it
     * @returns The wire on the surface
     * @group extract
     * @shortname wire along param
     * @drawable true
     * @example
     * ```typescript
     * const middle = await bitbybit.occt.shapes.face.wireAlongParam({ shape: face, isU: true, param: 0.5 });
     * ```
     */
    wireAlongParam(inputs: Inputs.OCCT.WireAlongParamDto<TopoDS_Face>): TopoDS_Wire {
        const resolved = resolveDto(Inputs.OCCT.WireAlongParamDto, inputs) as Resolved.OCCT.WireAlongParamDto<TopoDS_Face>;
        return this.och.facesService.wireAlongParam(resolved);
    }

    /**
     * Draws several wires across a face, one per parameter value, following the surface.
     *
     * With `isU` true each wire sits at its fraction of the U range and runs over the whole V
     * range; with false the roles swap. The wires ignore the face's trims; `isoCurves` gives the
     * exact curves trimmed to the face.
     * @param inputs - The face, the direction and the fractions along it
     * @returns One wire per fraction, in the same order
     * @group extract
     * @shortname wires along params
     * @drawable true
     * @example
     * ```typescript
     * const wires = await bitbybit.occt.shapes.face.wiresAlongParams({ shape: face, isU: false, params: [0.25, 0.5, 0.75] });
     * ```
     */
    wiresAlongParams(inputs: Inputs.OCCT.WiresAlongParamsDto<TopoDS_Face>): TopoDS_Wire[] {
        const resolved = resolveDto(Inputs.OCCT.WiresAlongParamsDto, inputs) as Resolved.OCCT.WiresAlongParamsDto<TopoDS_Face>;
        return this.och.facesService.wiresAlongParams(resolved);
    }

    /**
     * Finds a face's exact iso curves at fractions of its UV range, trimmed to the face.
     *
     * With `isU` true each curve holds u at its fraction and runs along v; false swaps them. A curve
     * stops at a hole and goes on past it; 0 and 1 give the boundary, and values outside give none.
     * @param inputs - The face, the direction and the fractions
     * @returns The edges, value after value, each value's pieces in order along the curve
     * @group extract
     * @shortname iso curves
     * @drawable true
     * @example
     * ```typescript
     * const curves = await bitbybit.occt.shapes.face.isoCurves({ shape: face, isU: true, params: [0.25, 0.5, 0.75] });
     * ```
     */
    isoCurves(inputs: Inputs.OCCT.WiresAlongParamsDto<TopoDS_Face>): TopoDS_Edge[] {
        const resolved = resolveDto(Inputs.OCCT.WiresAlongParamsDto, inputs) as Resolved.OCCT.WiresAlongParamsDto<TopoDS_Face>;
        const face = checkedShape(resolved.shape);
        return this.occ.IsoCurvesOnFace(face, resolved.isU, checkedNumberList(resolved.params, "params"));
    }

    /**
     * Reads the smallest U parameter value of a face, in the surface's own units.
     *
     * Together with `getUMaxBound`, `getVMinBound` and `getVMaxBound` it gives the range that the
     * UV fractions used elsewhere in this class map onto.
     * @param inputs - The face
     * @returns The lower U bound
     * @group get
     * @shortname u min
     * @drawable false
     * @example
     * ```typescript
     * const uMin = await bitbybit.occt.shapes.face.getUMinBound({ shape: face });
     * ```
     */
    getUMinBound(inputs: Inputs.OCCT.ShapeDto<TopoDS_Face>): number {
        return this.och.facesService.getUMinBound(inputs);
    }

    /**
     * Reads the largest U parameter value of a face, in the surface's own units.
     * @param inputs - The face
     * @returns The upper U bound
     * @group get
     * @shortname u max
     * @drawable false
     * @example
     * ```typescript
     * const uMax = await bitbybit.occt.shapes.face.getUMaxBound({ shape: face });
     * ```
     */
    getUMaxBound(inputs: Inputs.OCCT.ShapeDto<TopoDS_Face>): number {
        return this.och.facesService.getUMaxBound(inputs);
    }

    /**
     * Reads the smallest V parameter value of a face, in the surface's own units.
     * @param inputs - The face
     * @returns The lower V bound
     * @group get
     * @shortname v min
     * @drawable false
     * @example
     * ```typescript
     * const vMin = await bitbybit.occt.shapes.face.getVMinBound({ shape: face });
     * ```
     */
    getVMinBound(inputs: Inputs.OCCT.ShapeDto<TopoDS_Face>): number {
        return this.och.facesService.getVMinBound(inputs);
    }

    /**
     * Reads the largest V parameter value of a face, in the surface's own units.
     * @param inputs - The face
     * @returns The upper V bound
     * @group get
     * @shortname v max
     * @drawable false
     * @example
     * ```typescript
     * const vMax = await bitbybit.occt.shapes.face.getVMaxBound({ shape: face });
     * ```
     */
    getVMaxBound(inputs: Inputs.OCCT.ShapeDto<TopoDS_Face>): number {
        return this.och.facesService.getVMaxBound(inputs);
    }

    /**
     * Measures the surface area of a face, in square model units.
     * @param inputs - The face
     * @returns The area
     * @group get
     * @shortname face area
     * @drawable false
     * @example
     * ```typescript
     * const area = await bitbybit.occt.shapes.face.getFaceArea({ shape: face });
     * ```
     */
    getFaceArea(inputs: Inputs.OCCT.ShapeDto<TopoDS_Face>): number {
        return this.och.facesService.getFaceArea(inputs);
    }

    /**
     * Measures the surface area of each face in a list, in square model units.
     * @param inputs - The faces
     * @returns One area per face, in the same order
     * @group get
     * @shortname areas of faces
     * @drawable false
     * @example
     * ```typescript
     * const areas = await bitbybit.occt.shapes.face.getFacesAreas({ shapes: faces });
     * ```
     */
    getFacesAreas(inputs: Inputs.OCCT.ShapesDto<TopoDS_Face>): number[] {
        return this.och.facesService.getFacesAreas(inputs);
    }

    /**
     * Finds the center of mass of a face, the point its area balances on.
     *
     * On a curved or ring-shaped face this point can lie off the surface.
     * @param inputs - The face
     * @returns The center of mass
     * @group get
     * @shortname center of mass
     * @drawable true
     * @example
     * ```typescript
     * const center = await bitbybit.occt.shapes.face.getFaceCenterOfMass({ shape: face });
     * ```
     */
    getFaceCenterOfMass(inputs: Inputs.OCCT.ShapeDto<TopoDS_Face>): Base.Point3 {
        return this.och.facesService.getFaceCenterOfMass(inputs);
    }

    /**
     * Finds the center of mass of each face in a list.
     * @param inputs - The faces
     * @returns One point per face, in the same order
     * @group get
     * @shortname centers of mass
     * @drawable true
     * @example
     * ```typescript
     * const centers = await bitbybit.occt.shapes.face.getFacesCentersOfMass({ shapes: faces });
     * ```
     */
    getFacesCentersOfMass(inputs: Inputs.OCCT.ShapesDto<TopoDS_Face>): Base.Point3[] {
        return this.och.facesService.getFacesCentersOfMass(inputs);
    }

    /**
     * Sorts points as inside a face, on its boundary or outside it, and keeps the chosen groups.
     *
     * `keepIn`, `keepOn`, `keepOut` and `keepUnknown` choose the groups; `tolerance` decides how
     * close to the boundary counts as on it. With `useBndBox`, a point outside the bounding box
     * grown by `gapTolerance` is outside.
     * @param inputs - The face, the points, the tolerance, the bounding-box shortcut and which groups to keep
     * @returns The points that passed, in their original order
     * @group filter
     * @shortname filter face points
     * @drawable true
     * @example
     * ```typescript
     * const onFace = await bitbybit.occt.shapes.face.filterFacePoints({
     *     shape: face,
     *     points: grid,
     *     tolerance: 1e-4,
     *     useBndBox: false,
     *     gapTolerance: 0.1,
     *     keepIn: true,
     *     keepOn: true,
     *     keepOut: false,
     *     keepUnknown: false,
     * });
     * ```
     */
    filterFacePoints(inputs: Inputs.OCCT.FilterFacePointsDto<TopoDS_Face>): Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.FilterFacePointsDto, inputs) as Resolved.OCCT.FilterFacePointsDto<TopoDS_Face>;
        return this.och.facesService.filterFacePoints(resolved);
    }

    /**
     * Runs `filterFacePoints` against several faces with the same points and options.
     *
     * By default the result holds one list per face; with `flatPointsArray` true the lists are
     * joined into one, so a point on two faces appears twice.
     * @param inputs - The faces, the points, the tolerance, which groups to keep and whether to flatten the result
     * @returns One list of points per face, or a single joined list
     * @group filter
     * @shortname filter points on faces
     * @drawable true
     * @example
     * ```typescript
     * const perFace = await bitbybit.occt.shapes.face.filterFacesPoints({
     *     shapes: faces,
     *     points: grid,
     *     tolerance: 1e-4,
     *     useBndBox: false,
     *     gapTolerance: 0.1,
     *     keepIn: true,
     *     keepOn: true,
     *     keepOut: false,
     *     keepUnknown: false,
     *     flatPointsArray: false,
     * });
     * ```
     */
    filterFacesPoints(inputs: Inputs.OCCT.FilterFacesPointsDto<TopoDS_Face>): Base.Point3[] | Base.Point3[][] {
        const resolved = resolveDto(Inputs.OCCT.FilterFacesPointsDto, inputs) as Resolved.OCCT.FilterFacesPointsDto<TopoDS_Face>;
        checkedShapes(resolved.shapes);
        let res: Base.Point3[] | Base.Point3[][] = resolved.shapes.map(s => this.och.facesService.filterFacePoints({ ...resolved, shape: s }));
        if (resolved.flatPointsArray) {
            res = res.flat();
        }
        return res;
    }

    private faceOf(shape: TopoDS_Face): TopoDS_Face {
        const checked = checkedShape(shape);
        const kind = this.och.enumService.getShapeTypeEnum(checked);
        if (kind !== Inputs.OCCT.shapeTypeEnum.face) {
            throw new InputError(`\`shape\` is a ${kind}, not a face.`, "shape");
        }
        return this.occ.CastToFace(checked);
    }

    private replacementOf(inputs: Resolved.OCCT.ReplaceFaceSurfaceDto<TopoDS_Shape>): [TopoDS_Shape, number, Base.NurbsSurface, number] {
        return [
            checkedShape(inputs.shape),
            checkedWhole(inputs.index, "index", 0),
            checkedNurbsSurface(inputs.surface, "surface"),
            checkedWithin(inputs.tolerance, "tolerance", { above: 0 }),
        ];
    }

    private fillingStyle(style: Inputs.OCCT.fillingStyleEnum): GeomFill_FillingStyle {
        switch (style) {
            case Inputs.OCCT.fillingStyleEnum.stretch:
                return this.occ.GeomFill_FillingStyle.StretchStyle;
            case Inputs.OCCT.fillingStyleEnum.curved:
                return this.occ.GeomFill_FillingStyle.CurvedStyle;
            default:
                return this.occ.GeomFill_FillingStyle.CoonsStyle;
        }
    }

    private oneEach<T>(list: T[] | undefined, count: number, property: string): T[] {
        if (list === undefined) {
            return [];
        }
        if (!Array.isArray(list)) {
            throw new InputError(`\`${property}\` is not a list.`, property);
        }
        if (list.length !== 0 && list.length !== count) {
            throw new InputError(`\`${property}\` holds ${list.length} entries for ${count} edges; give one per edge, or leave it out.`, property);
        }
        return list;
    }

    private checkedSupport(support: TopoDS_Face | undefined | null, position: number): TopoDS_Shape | undefined {
        if (support === undefined || support === null) {
            return undefined;
        }
        try {
            return checkedShape(support, "supports");
        } catch {
            throw new InputError(`\`supports\` holds an empty shape or something other than a shape at position ${position}; an edge without a face beside it takes an undefined entry.`, "supports");
        }
    }

    private faceOfOutline(outline: TopoDS_Wire): TopoDS_Face {
        return released([outline], () => this.createFaceFromWire({ shape: outline, planar: true }));
    }
}
