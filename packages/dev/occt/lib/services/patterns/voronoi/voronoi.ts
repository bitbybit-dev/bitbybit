import type { BitbybitOcctModule, TopoDS_CompSolid, TopoDS_Compound, TopoDS_Face, TopoDS_Shape, TopoDS_Solid } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type * as Resolved from "../../../api/resolved-inputs";
import { InputError, isRecord, resolveDto } from "@bitbybit-dev/base";
import { withKernelRefusals } from "../../base/kernel-refusals";
import { released, releasedOnError } from "../../base/release";
import { checkedNumberList, checkedPoints, checkedShape } from "../../base/input-checks";
import { coordinatesOf, pointsFromCoordinates } from "../../base/kernel-arrays";
import { voronoiRefusalNaming } from "./voronoi-refusals";
import { beamsSettings, cells2dSettings, cells3dSettings, compSolidSettings, delaunay2dSettings, fieldSettings, foamSettings, frames3dSettings, perforateSettings, seedsSettings } from "./voronoi-settings";
import type { SeedNumbers, SeedsGiven, SeedsRecord, ShapeAndReport, VoronoiMade } from "./voronoi-types";

/**
 * Voronoi cells of seed points, built as exact shapes in a face or a solid: cells, the edges and faces
 * between them, Delaunay joins, perforated faces, frames and hollow walls, beams and their graph,
 * closed-cell and open-cell foam and a compsolid; seeds placed at random, on a grid or evenly spaced;
 * and affectors whose field grades any of it.
 *
 * Each cell is the part of the face or solid nearer its seed than any other. Weights make power cells,
 * where a heavier seed's cell grows. Most methods have a twin that also reports what was built.
 * Lengths are in model units.
 *
 * Experimental: the methods and the report may still change.
 * @beta
 */
export class OCCTVoronoi {
    constructor(private readonly occ: BitbybitOcctModule) {
    }

    /**
     * Splits a planar face into the Voronoi cells of seeds, each the part nearer its seed than any other.
     *
     * `faces` gives one face a cell, `edges` each shared edge once. A convex face of straight edges is
     * cut exactly; any other takes a boolean per cell crossing its boundary, and a cell it splits keeps
     * several faces.
     * @param inputs - The face, the seeds and their weights, and what to build
     * @returns A compound of the cells' faces or edges
     * @group cells
     * @shortname voronoi cells 2d
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const seeds = [[-30, 0, -10], [10, 0, 15], [25, 0, -20], [-5, 0, 20]];
     * const cells = await bitbybit.occt.patterns.voronoi.cells2d({ face, seeds, output: Bit.Inputs.OCCT.voronoiCells2dOutputEnum.edges });
     * ```
     */
    cells2d(inputs: Inputs.OCCT.VoronoiCells2dDto<TopoDS_Face>): TopoDS_Compound {
        const resolved = resolveDto(Inputs.OCCT.VoronoiCells2dDto, inputs) as Resolved.OCCT.VoronoiCells2dDto<TopoDS_Face>;
        return this.compoundOf(this.cells2dMade("cells2d", resolved));
    }

    /**
     * Splits a planar face into Voronoi cells as `cells2d` does, and reports each seed's cell and each
     * piece of the compound.
     *
     * The report gives each cell's state, area, placement and centroid, the seeds and walls of each
     * piece, and how many booleans cutting the cells to the face took.
     * @param inputs - The face, the seeds and their weights, and what to build
     * @returns The compound of the cells' faces or edges, and the report
     * @group cells
     * @shortname voronoi cells 2d with report
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.voronoi.cells2dWithReport({ face, seeds: [[-30, 0, -10], [10, 0, 15], [25, 0, -20]] });
     * console.log(report.cells.map(cell => cell.area), report.booleans);
     * ```
     */
    cells2dWithReport(inputs: Inputs.OCCT.VoronoiCells2dDto<TopoDS_Face>): Models.OCCT.ShapeWithVoronoiReport2d<TopoDS_Compound> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiCells2dDto, inputs) as Resolved.OCCT.VoronoiCells2dDto<TopoDS_Face>;
        const made = this.cells2dMade("cells2dWithReport", resolved);
        return this.reported<TopoDS_Compound, Models.OCCT.VoronoiReport2d>(this.compoundOf(made), made.record);
    }

    /**
     * Splits a solid into the Voronoi cells of seeds, each the part nearer its seed than any other.
     *
     * `solids` gives one solid a cell, `faces` and `edges` each shared face or edge once. A convex solid
     * of planar faces is cut exactly; any other takes a boolean per cell crossing its boundary and
     * refuses `faces` and `edges`.
     * @param inputs - The solid, the seeds and their weights, and what to build
     * @returns A compound of the cells' solids, faces or edges
     * @group cells
     * @shortname voronoi cells 3d
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 40, length: 40, height: 40, center: [0, 0, 0] });
     * const seeds = [[-10, -10, -10], [12, -8, 5], [-6, 14, 9], [9, 11, -12]];
     * const cells = await bitbybit.occt.patterns.voronoi.cells3d({ shape: box, seeds, output: Bit.Inputs.OCCT.voronoiCells3dOutputEnum.solids });
     * ```
     */
    cells3d(inputs: Inputs.OCCT.VoronoiCells3dDto<TopoDS_Shape>): TopoDS_Compound {
        const resolved = resolveDto(Inputs.OCCT.VoronoiCells3dDto, inputs) as Resolved.OCCT.VoronoiCells3dDto<TopoDS_Shape>;
        return this.compoundOf(this.cells3dMade("cells3d", resolved));
    }

    /**
     * Splits a solid into Voronoi cells as `cells3d` does, and reports each seed's cell and each piece
     * of the compound.
     *
     * The report gives each cell's state, volume, placement and centroid, the seeds and walls of each
     * piece, and how many booleans cutting the cells to the solid took.
     * @param inputs - The solid, the seeds and their weights, and what to build
     * @returns The compound of the cells' solids, faces or edges, and the report
     * @group cells
     * @shortname voronoi cells 3d with report
     * @drawable false
     * @example
     * ```typescript
     * const sphere = await bitbybit.occt.shapes.solid.createSphere({ radius: 20, center: [0, 0, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.voronoi.cells3dWithReport({ shape: sphere, seeds: [[-8, 0, 0], [8, 2, 0], [0, 9, 5]] });
     * console.log(report.cells.map(cell => cell.volume), report.booleans);
     * ```
     */
    cells3dWithReport(inputs: Inputs.OCCT.VoronoiCells3dDto<TopoDS_Shape>): Models.OCCT.ShapeWithVoronoiReport3d<TopoDS_Compound> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiCells3dDto, inputs) as Resolved.OCCT.VoronoiCells3dDto<TopoDS_Shape>;
        const made = this.cells3dMade("cells3dWithReport", resolved);
        return this.reported<TopoDS_Compound, Models.OCCT.VoronoiReport3d>(this.compoundOf(made), made.record);
    }

    /**
     * Joins the seeds whose Voronoi cells meet inside a planar face, by the edges or triangles of their
     * Delaunay triangulation.
     *
     * `edges` joins every two seeds whose cells share an edge, `triangles` every three whose cells meet
     * at a point. In a face that is not convex, seeds whose cells meet only outside it stay apart.
     * @param inputs - The face, the seeds and their weights, and what to build
     * @returns A compound of the edges or triangles, on the face's plane
     * @group delaunay
     * @shortname delaunay 2d
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const seeds = [[-30, 0, -10], [10, 0, 15], [25, 0, -20], [-5, 0, 20]];
     * const triangles = await bitbybit.occt.patterns.voronoi.delaunay2d({ face, seeds, output: Bit.Inputs.OCCT.voronoiDelaunayOutputEnum.triangles });
     * ```
     */
    delaunay2d(inputs: Inputs.OCCT.VoronoiDelaunay2dDto<TopoDS_Face>): TopoDS_Compound {
        const resolved = resolveDto(Inputs.OCCT.VoronoiDelaunay2dDto, inputs) as Resolved.OCCT.VoronoiDelaunay2dDto<TopoDS_Face>;
        return this.compoundOf(this.delaunay2dMade("delaunay2d", resolved));
    }

    /**
     * Joins seeds as `delaunay2d` does, and reports each seed's cell and the seeds each edge or triangle
     * joins.
     *
     * The report gives each cell's state, area, placement and centroid, the seeds of each piece, and how
     * many booleans reading a face that is not convex took.
     * @param inputs - The face, the seeds and their weights, and what to build
     * @returns The compound of the edges or triangles, and the report
     * @group delaunay
     * @shortname delaunay 2d with report
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.voronoi.delaunay2dWithReport({ face, seeds: [[-30, 0, -10], [10, 0, 15], [25, 0, -20]] });
     * console.log(report.pieces.map(piece => piece.seeds));
     * ```
     */
    delaunay2dWithReport(inputs: Inputs.OCCT.VoronoiDelaunay2dDto<TopoDS_Face>): Models.OCCT.ShapeWithVoronoiReport2d<TopoDS_Compound> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiDelaunay2dDto, inputs) as Resolved.OCCT.VoronoiDelaunay2dDto<TopoDS_Face>;
        const made = this.delaunay2dMade("delaunay2dWithReport", resolved);
        return this.reported<TopoDS_Compound, Models.OCCT.VoronoiReport2d>(this.compoundOf(made), made.record);
    }

    /**
     * Perforates a planar face with one hole a seed's Voronoi cell, each cell shrunk by `scale` about its
     * centroid or by `inset` along its edges, its corners rounded by `radius`.
     *
     * The result is the same face with the holes as inner wires, made without a boolean. A hole closer
     * than `margin` to the face's boundary is left out.
     * @param inputs - The face, the seeds and their weights, and how to shrink and round each hole
     * @returns The face with its holes
     * @group perforate
     * @shortname voronoi perforate
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const seeds = [[-30, 0, -10], [10, 0, 15], [25, 0, -20], [-5, 0, 20]];
     * const panel = await bitbybit.occt.patterns.voronoi.perforate({ face, seeds, shrink: Bit.Inputs.OCCT.voronoiShrinkEnum.inset, inset: 2, radius: 3, margin: 4 });
     * const plate = await bitbybit.occt.operations.extrude({ shape: panel, direction: [0, 2, 0] });
     * ```
     */
    perforate(inputs: Inputs.OCCT.VoronoiPerforateDto<TopoDS_Face>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.VoronoiPerforateDto, inputs) as Resolved.OCCT.VoronoiPerforateDto<TopoDS_Face>;
        return this.faceOf(this.perforateMade("perforate", resolved));
    }

    /**
     * Perforates a planar face as `perforate` does, and reports what became of each seed's cell and hole.
     *
     * Each hole's fate says whether it was made, consumed by the shrink, too close to the boundary or
     * without a cell; a made hole gives its area and how many of its corners took a smaller radius.
     * @param inputs - The face, the seeds and their weights, and how to shrink and round each hole
     * @returns The face with its holes, and the report
     * @group perforate
     * @shortname voronoi perforate with report
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.voronoi.perforateWithReport({ face, seeds: [[-30, 0, -10], [10, 0, 15], [25, 0, -20]], scale: 0.7, margin: 3 });
     * console.log(report.cells.map(cell => cell.hole.fate));
     * ```
     */
    perforateWithReport(inputs: Inputs.OCCT.VoronoiPerforateDto<TopoDS_Face>): Models.OCCT.ShapeWithPerforationReport<TopoDS_Face> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiPerforateDto, inputs) as Resolved.OCCT.VoronoiPerforateDto<TopoDS_Face>;
        const made = this.perforateMade("perforateWithReport", resolved);
        return this.reported<TopoDS_Face, Models.OCCT.VoronoiPerforationReport>(this.faceOf(made), made.record);
    }

    /**
     * Builds every face between the Voronoi cells of seeds in a convex solid once, each with a window
     * scaled by `scale` or inset by `inset`, its corners rounded by `radius`.
     *
     * With a `wall`, each cell is a hollow solid instead, its windows tunnels to its inside, so
     * neighbours touch face to face and never overlap.
     * @param inputs - The solid, the seeds and their weights, and how to size, round and wall each window
     * @returns A compound of the frames as faces, or of the hollow cells as solids
     * @group frames
     * @shortname voronoi frames 3d
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 40, length: 40, height: 40, center: [0, 0, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds3d({ shape: box, count: 12, seed: 3 });
     * const frames = await bitbybit.occt.patterns.voronoi.frames3d({ shape: box, seeds, scale: 0.6, radius: 1 });
     * const cells = await bitbybit.occt.patterns.voronoi.frames3d({ shape: box, seeds, scale: 0.6, wall: Bit.Inputs.OCCT.voronoiWallEnum.scale, thickness: 0.15 });
     * ```
     */
    frames3d(inputs: Inputs.OCCT.VoronoiFrames3dDto<TopoDS_Shape>): TopoDS_Compound {
        const resolved = resolveDto(Inputs.OCCT.VoronoiFrames3dDto, inputs) as Resolved.OCCT.VoronoiFrames3dDto<TopoDS_Shape>;
        return this.compoundOf(this.frames3dMade("frames3d", resolved));
    }

    /**
     * Frames the faces between Voronoi cells as `frames3d` does, and reports each seed's cell and each
     * frame or hollow cell.
     *
     * Each frame gives the cells or wall it lies between, the scale or inset its window took, and
     * whether it has one; with a `wall`, each cell whether it is hollow and how many windows it opened
     * or closed.
     * @param inputs - The solid, the seeds and their weights, and how to size, round and wall each window
     * @returns The compound of the frames or hollow cells, and the report
     * @group frames
     * @shortname voronoi frames 3d with report
     * @drawable false
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 40, length: 40, height: 40, center: [0, 0, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.voronoi.frames3dWithReport({ shape: box, seeds: [[-10, -10, -10], [12, -8, 5], [-6, 14, 9]], shrink: Bit.Inputs.OCCT.voronoiShrinkEnum.inset, inset: 2 });
     * console.log(report.pieces.filter(piece => !piece.window).length);
     * ```
     */
    frames3dWithReport(inputs: Inputs.OCCT.VoronoiFrames3dDto<TopoDS_Shape>): Models.OCCT.ShapeWithVoronoiFramesReport<TopoDS_Compound> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiFrames3dDto, inputs) as Resolved.OCCT.VoronoiFrames3dDto<TopoDS_Shape>;
        const made = this.frames3dMade("frames3dWithReport", resolved);
        return this.reported<TopoDS_Compound, Models.OCCT.VoronoiFramesReport>(this.compoundOf(made), made.record);
    }

    /**
     * Puts a beam on every edge of the Voronoi cells of seeds in a planar face, each shared edge once,
     * with a sphere at each node.
     *
     * A beam is a cylinder, or a prism of `sides` flat sides; nothing is fused. `build` `graph` builds
     * only the edges. Curved pieces of the face's boundary get no beam.
     * @param inputs - The face, the seeds and their weights, and the beams' radius, sides and nodes
     * @returns A compound of the beams and spheres, or of the edges
     * @group beams
     * @shortname voronoi beams 2d
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds2d({ face, method: Bit.Inputs.OCCT.voronoiSeedMethodEnum.poisson, maxSpacing: 12, relax: 3 });
     * const beams = await bitbybit.occt.patterns.voronoi.beams2d({ face, seeds, radius: 1, sides: 6 });
     * ```
     */
    beams2d(inputs: Inputs.OCCT.VoronoiBeams2dDto<TopoDS_Face>): TopoDS_Compound {
        const resolved = resolveDto(Inputs.OCCT.VoronoiBeams2dDto, inputs) as Resolved.OCCT.VoronoiBeams2dDto<TopoDS_Face>;
        return this.compoundOf(this.beams2dMade("beams2d", resolved));
    }

    /**
     * Puts beams on the cells' edges in a planar face as `beams2d` does, and reports each cell, each
     * beam and sphere, and the beams as a graph.
     *
     * The graph gives the nodes, the struts between them and every radius, ready for analysis.
     * @param inputs - The face, the seeds and their weights, and the beams' radius, sides and nodes
     * @returns The compound of the beams and spheres, or of the edges, and the report
     * @group beams
     * @shortname voronoi beams 2d with report
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.voronoi.beams2dWithReport({ face, seeds: [[-30, 0, -10], [10, 0, 15], [25, 0, -20]], radius: 1, build: Bit.Inputs.OCCT.voronoiBeamBuildEnum.graph });
     * console.log(report.nodes.length, report.struts.length);
     * ```
     */
    beams2dWithReport(inputs: Inputs.OCCT.VoronoiBeams2dDto<TopoDS_Face>): Models.OCCT.ShapeWithVoronoiBeamsReport2d<TopoDS_Compound> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiBeams2dDto, inputs) as Resolved.OCCT.VoronoiBeams2dDto<TopoDS_Face>;
        const made = this.beams2dMade("beams2dWithReport", resolved);
        return this.reported<TopoDS_Compound, Models.OCCT.VoronoiBeamsReport2d>(this.compoundOf(made), made.record);
    }

    /**
     * Puts a beam on every edge of the Voronoi cells of seeds in a convex solid, each shared edge once,
     * with a sphere at each node: a strut lattice.
     *
     * A beam is a cylinder, or a prism of `sides` flat sides; nothing is fused. `build` `graph` builds
     * only the edges. `sizes` grade the radii one seed at a time.
     * @param inputs - The solid, the seeds and their weights, and the beams' radius, sides and nodes
     * @returns A compound of the beams and spheres, or of the edges
     * @group beams
     * @shortname voronoi beams 3d
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 40, length: 40, height: 40, center: [0, 0, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds3d({ shape: box, count: 20, relax: 2 });
     * const lattice = await bitbybit.occt.patterns.voronoi.beams3d({ shape: box, seeds, radius: 0.8 });
     * ```
     */
    beams3d(inputs: Inputs.OCCT.VoronoiBeams3dDto<TopoDS_Shape>): TopoDS_Compound {
        const resolved = resolveDto(Inputs.OCCT.VoronoiBeams3dDto, inputs) as Resolved.OCCT.VoronoiBeams3dDto<TopoDS_Shape>;
        return this.compoundOf(this.beams3dMade("beams3d", resolved));
    }

    /**
     * Puts beams on the cells' edges in a convex solid as `beams3d` does, and reports each cell, each
     * beam and sphere, and the beams as a graph.
     *
     * The graph gives the nodes, the struts between them and every radius, ready for analysis.
     * @param inputs - The solid, the seeds and their weights, and the beams' radius, sides and nodes
     * @returns The compound of the beams and spheres, or of the edges, and the report
     * @group beams
     * @shortname voronoi beams 3d with report
     * @drawable false
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 40, length: 40, height: 40, center: [0, 0, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.voronoi.beams3dWithReport({ shape: box, seeds: [[-10, -10, -10], [12, -8, 5], [-6, 14, 9]], build: Bit.Inputs.OCCT.voronoiBeamBuildEnum.graph });
     * console.log(report.nodes.length, report.struts.length);
     * ```
     */
    beams3dWithReport(inputs: Inputs.OCCT.VoronoiBeams3dDto<TopoDS_Shape>): Models.OCCT.ShapeWithVoronoiBeamsReport3d<TopoDS_Compound> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiBeams3dDto, inputs) as Resolved.OCCT.VoronoiBeams3dDto<TopoDS_Shape>;
        const made = this.beams3dMade("beams3dWithReport", resolved);
        return this.reported<TopoDS_Compound, Models.OCCT.VoronoiBeamsReport3d>(this.compoundOf(made), made.record);
    }

    /**
     * Makes a solid into foam: one solid holding a void in each seed's Voronoi cell, the cell scaled by
     * `scale` or inset by `inset`.
     *
     * Voids keep `skin` from the outside; `windows` joins them through a window in each face two voids
     * share, for open-cell foam. In a solid that is not convex only cells wholly inside get a void.
     * @param inputs - The solid, the seeds and their weights, and how to size the voids, the skin and the windows
     * @returns The one solid, its voids as inner shells
     * @group foam
     * @shortname voronoi foam
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 40, length: 40, height: 40, center: [0, 0, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds3d({ shape: box, count: 30, relax: 2 });
     * const foam = await bitbybit.occt.patterns.voronoi.foam({ shape: box, seeds, scale: 0.7, skin: 1 });
     * const open = await bitbybit.occt.patterns.voronoi.foam({ shape: box, seeds, scale: 0.7, skin: 1, windows: Bit.Inputs.OCCT.voronoiWindowsEnum.scale, windowScale: 0.5 });
     * ```
     */
    foam(inputs: Inputs.OCCT.VoronoiFoamDto<TopoDS_Shape>): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.VoronoiFoamDto, inputs) as Resolved.OCCT.VoronoiFoamDto<TopoDS_Shape>;
        return this.solidOf(this.foamMade("foam", resolved));
    }

    /**
     * Makes a solid into foam as `foam` does, and reports what became of each seed's cell and void.
     *
     * Each void's fate says whether it was made, kept closed, not wholly inside, too close to the
     * outside or without a cell; a made void gives its volume and the windows it opens.
     * @param inputs - The solid, the seeds and their weights, and how to size the voids, the skin and the windows
     * @returns The one solid, and the report
     * @group foam
     * @shortname voronoi foam with report
     * @drawable false
     * @example
     * ```typescript
     * const sphere = await bitbybit.occt.shapes.solid.createSphere({ radius: 20, center: [0, 0, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.voronoi.foamWithReport({ shape: sphere, seeds: [[-6, 0, 0], [6, 2, 0], [0, 7, 4], [0, -6, -5]], scale: 0.6, skin: 2 });
     * console.log(report.cells.map(cell => cell.voidFate));
     * ```
     */
    foamWithReport(inputs: Inputs.OCCT.VoronoiFoamDto<TopoDS_Shape>): Models.OCCT.ShapeWithVoronoiFoamReport<TopoDS_Solid> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiFoamDto, inputs) as Resolved.OCCT.VoronoiFoamDto<TopoDS_Shape>;
        const made = this.foamMade("foamWithReport", resolved);
        return this.reported<TopoDS_Solid, Models.OCCT.VoronoiFoamReport>(this.solidOf(made), made.record);
    }

    /**
     * Builds the Voronoi cells of seeds in a convex solid as one compsolid, whose cells share every
     * vertex, edge and face they meet along.
     *
     * Each face between two cells is one face of both, so the cells stay joined without a boolean, as
     * analysis and meshing across cells need.
     * @param inputs - The solid, the seeds and their weights
     * @returns The compsolid of the cells
     * @group compsolid
     * @shortname voronoi compsolid
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 40, length: 40, height: 40, center: [0, 0, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds3d({ shape: box, count: 10, seed: 7 });
     * const cells = await bitbybit.occt.patterns.voronoi.compSolid({ shape: box, seeds });
     * ```
     */
    compSolid(inputs: Inputs.OCCT.VoronoiCompSolidDto<TopoDS_Shape>): TopoDS_CompSolid {
        const resolved = resolveDto(Inputs.OCCT.VoronoiCompSolidDto, inputs) as Resolved.OCCT.VoronoiCompSolidDto<TopoDS_Shape>;
        const shape = checkedShape(resolved.shape, "shape");
        const { seeds, weights } = this.seedNumbers(resolved);
        const settings = compSolidSettings(resolved);
        const made = this.made("compSolid", resolved, () => this.occ.VoronoiCompSolid(shape, seeds, weights, settings));
        return released([made.shape], () => this.occ.CastToCompSolid(made.shape));
    }

    /**
     * Places seeds in a planar face: at random, on a jittered grid, or evenly spaced by Poisson
     * sampling, whose spacing `affectors` can grade; then evens them out by `relax` rounds.
     *
     * The same `seed` gives the same seeds, so a design stays put between runs.
     * @param inputs - The face, how to place the seeds, and the affectors that grade their spacing
     * @returns The seeds, on the face's plane
     * @group seeds
     * @shortname voronoi seeds 2d
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds2d({ face, method: Bit.Inputs.OCCT.voronoiSeedMethodEnum.poisson, maxSpacing: 10, relax: 3 });
     * const cells = await bitbybit.occt.patterns.voronoi.cells2d({ face, seeds, output: Bit.Inputs.OCCT.voronoiCells2dOutputEnum.edges });
     * ```
     */
    seeds2d(inputs: Inputs.OCCT.VoronoiSeeds2dDto<TopoDS_Face, TopoDS_Shape>): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.VoronoiSeeds2dDto, inputs) as Resolved.OCCT.VoronoiSeeds2dDto<TopoDS_Face, TopoDS_Shape>;
        const face = this.checkedFace(resolved.face);
        const affectors = this.checkedAffectors(resolved.affectors);
        const settings = seedsSettings(resolved, affectors);
        return this.seedsOf(this.made("seeds2d", resolved, () => this.occ.VoronoiSeeds2d(face, affectors.map(affector => affector.shape), settings)));
    }

    /**
     * Places seeds in a solid: at random, on a jittered grid, or evenly spaced by Poisson sampling,
     * whose spacing `affectors` can grade; then evens them out by `relax` rounds.
     *
     * The same `seed` gives the same seeds, so a design stays put between runs.
     * @param inputs - The solid, how to place the seeds, and the affectors that grade their spacing
     * @returns The seeds, inside the solid
     * @group seeds
     * @shortname voronoi seeds 3d
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 40, length: 40, height: 40, center: [0, 0, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds3d({ shape: box, method: Bit.Inputs.OCCT.voronoiSeedMethodEnum.grid, spacing: 8, jitter: 0.4 });
     * const cells = await bitbybit.occt.patterns.voronoi.cells3d({ shape: box, seeds });
     * ```
     */
    seeds3d(inputs: Inputs.OCCT.VoronoiSeeds3dDto<TopoDS_Shape>): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.VoronoiSeeds3dDto, inputs) as Resolved.OCCT.VoronoiSeeds3dDto<TopoDS_Shape>;
        const shape = checkedShape(resolved.shape, "shape");
        const affectors = this.checkedAffectors(resolved.affectors);
        const settings = seedsSettings(resolved, affectors);
        return this.seedsOf(this.made("seeds3d", resolved, () => this.occ.VoronoiSeeds3d(shape, affectors.map(affector => affector.shape), settings)));
    }

    /**
     * Makes a shape an affector: points, curves, faces, shells or solids whose nearness grades cells,
     * through `field` and the seed methods.
     *
     * Its influence is `strength` at the shape and falls to 0 at `radius`. A solid or closed shell gives
     * full influence everywhere inside it unless `mode` is `surface`.
     * @param inputs - The shape, its radius and strength, its falloff and how it is measured
     * @returns The affector, ready for `field`, `seeds2d` and `seeds3d`
     * @group field
     * @shortname voronoi affector
     * @drawable false
     * @example
     * ```typescript
     * const hole = await bitbybit.occt.shapes.edge.createCircleEdge({ radius: 10, center: [0, 0, 0], direction: [0, 1, 0] });
     * const near = await bitbybit.occt.patterns.voronoi.affector({ shape: hole, radius: 30, falloff: Bit.Inputs.OCCT.voronoiFalloffEnum.smooth });
     * const values = await bitbybit.occt.patterns.voronoi.field({ points: [[0, 0, 20], [0, 0, 40]], affectors: [near] });
     * ```
     */
    affector(inputs: Inputs.OCCT.VoronoiAffectorDto<TopoDS_Shape>): Models.OCCT.VoronoiAffector<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.VoronoiAffectorDto, inputs) as Resolved.OCCT.VoronoiAffectorDto<TopoDS_Shape>;
        return { shape: checkedShape(resolved.shape, "shape"), radius: resolved.radius, strength: resolved.strength, falloff: resolved.falloff, mode: resolved.mode };
    }

    /**
     * Gives the affectors' combined influence at each point, mapped linearly from 0 and 1 onto `from`
     * and `to`.
     *
     * This is how anything is graded: read the field at the seeds and pass the values on as `sizes`,
     * `weights` or perforation `factors`. For openings 0 keeps a cell solid and 1 opens it most.
     * @param inputs - The points, the affectors, how they combine and the range to map onto
     * @returns One value a point
     * @group field
     * @shortname voronoi field
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds2d({ face, count: 60, relax: 2 });
     * const hole = await bitbybit.occt.shapes.edge.createCircleEdge({ radius: 8, center: [0, 0, 0], direction: [0, 1, 0] });
     * const near = await bitbybit.occt.patterns.voronoi.affector({ shape: hole, radius: 30, falloff: Bit.Inputs.OCCT.voronoiFalloffEnum.smooth });
     * const factors = await bitbybit.occt.patterns.voronoi.field({ points: seeds, affectors: [near], from: 0.8, to: 0.2 });
     * const panel = await bitbybit.occt.patterns.voronoi.perforate({ face, seeds, factors });
     * ```
     */
    field(inputs: Inputs.OCCT.VoronoiFieldDto<TopoDS_Shape>): number[] {
        const resolved = resolveDto(Inputs.OCCT.VoronoiFieldDto, inputs) as Resolved.OCCT.VoronoiFieldDto<TopoDS_Shape>;
        const points = coordinatesOf(checkedPoints(resolved.points, "points"));
        const affectors = this.checkedAffectors(resolved.affectors);
        const settings = fieldSettings(resolved, affectors);
        return withKernelRefusals(this.occ, () => Array.from(this.occ.VoronoiField(points, affectors.map(affector => affector.shape), settings)), voronoiRefusalNaming("field", resolved));
    }

    private cells2dMade(method: string, resolved: Resolved.OCCT.VoronoiCells2dDto<TopoDS_Face>): VoronoiMade {
        const face = this.checkedFace(resolved.face);
        const { seeds, weights } = this.seedNumbers(resolved);
        const settings = cells2dSettings(resolved);
        return this.made(method, resolved, () => this.occ.VoronoiCells2d(face, seeds, weights, settings));
    }

    private cells3dMade(method: string, resolved: Resolved.OCCT.VoronoiCells3dDto<TopoDS_Shape>): VoronoiMade {
        const shape = checkedShape(resolved.shape, "shape");
        const { seeds, weights } = this.seedNumbers(resolved);
        const settings = cells3dSettings(resolved);
        return this.made(method, resolved, () => this.occ.VoronoiCells3d(shape, seeds, weights, settings));
    }

    private delaunay2dMade(method: string, resolved: Resolved.OCCT.VoronoiDelaunay2dDto<TopoDS_Face>): VoronoiMade {
        const face = this.checkedFace(resolved.face);
        const { seeds, weights } = this.seedNumbers(resolved);
        const settings = delaunay2dSettings(resolved);
        return this.made(method, resolved, () => this.occ.VoronoiDelaunay2d(face, seeds, weights, settings));
    }

    private perforateMade(method: string, resolved: Resolved.OCCT.VoronoiPerforateDto<TopoDS_Face>): VoronoiMade {
        const face = this.checkedFace(resolved.face);
        const { seeds, weights } = this.seedNumbers(resolved);
        const factors = checkedNumberList(resolved.factors, "factors");
        const settings = perforateSettings(resolved);
        return this.made(method, resolved, () => this.occ.VoronoiPerforate(face, seeds, weights, factors, settings));
    }

    private frames3dMade(method: string, resolved: Resolved.OCCT.VoronoiFrames3dDto<TopoDS_Shape>): VoronoiMade {
        const shape = checkedShape(resolved.shape, "shape");
        const { seeds, weights } = this.seedNumbers(resolved);
        const sizes = checkedNumberList(resolved.sizes, "sizes");
        const settings = frames3dSettings(resolved);
        return this.made(method, resolved, () => this.occ.VoronoiFrames3d(shape, seeds, weights, sizes, settings));
    }

    private beams2dMade(method: string, resolved: Resolved.OCCT.VoronoiBeams2dDto<TopoDS_Face>): VoronoiMade {
        const face = this.checkedFace(resolved.face);
        const { seeds, weights } = this.seedNumbers(resolved);
        const sizes = checkedNumberList(resolved.sizes, "sizes");
        const settings = beamsSettings(resolved);
        return this.made(method, resolved, () => this.occ.VoronoiBeams2d(face, seeds, weights, sizes, settings));
    }

    private beams3dMade(method: string, resolved: Resolved.OCCT.VoronoiBeams3dDto<TopoDS_Shape>): VoronoiMade {
        const shape = checkedShape(resolved.shape, "shape");
        const { seeds, weights } = this.seedNumbers(resolved);
        const sizes = checkedNumberList(resolved.sizes, "sizes");
        const settings = beamsSettings(resolved);
        return this.made(method, resolved, () => this.occ.VoronoiBeams3d(shape, seeds, weights, sizes, settings));
    }

    private foamMade(method: string, resolved: Resolved.OCCT.VoronoiFoamDto<TopoDS_Shape>): VoronoiMade {
        const shape = checkedShape(resolved.shape, "shape");
        const { seeds, weights } = this.seedNumbers(resolved);
        const sizes = checkedNumberList(resolved.sizes, "sizes");
        const settings = foamSettings(resolved);
        return this.made(method, resolved, () => this.occ.VoronoiFoam(shape, seeds, weights, sizes, settings));
    }

    private checkedAffectors(value: unknown): Models.OCCT.VoronoiAffector<TopoDS_Shape>[] {
        if (!Array.isArray(value)) {
            throw new InputError("`affectors` is not a list of affectors made by `patterns.voronoi.affector`.", "affectors");
        }
        return value.map((affector: unknown, index) => {
            const property = `affectors[${index}]`;
            if (!isRecord(affector)) {
                throw new InputError(`\`${property}\` is not an affector made by \`patterns.voronoi.affector\`.`, property);
            }
            return {
                shape: checkedShape(affector["shape"], `${property}.shape`),
                radius: affector["radius"] as number,
                strength: affector["strength"] as number,
                falloff: affector["falloff"] as Inputs.OCCT.voronoiFalloffEnum,
                mode: affector["mode"] as Inputs.OCCT.voronoiAffectorModeEnum,
            };
        });
    }

    private checkedFace(value: unknown): TopoDS_Face {
        const shape = checkedShape(value, "face");
        if (shape.ShapeType() !== this.occ.TopAbs_ShapeEnum.FACE) {
            throw new InputError("`face` is not a face.", "face");
        }
        return shape;
    }

    private seedNumbers(given: SeedsGiven): SeedNumbers {
        return {
            seeds: checkedPoints(given.seeds, "seeds").flat(),
            weights: checkedNumberList(given.weights, "weights"),
        };
    }

    private made(method: string, resolved: unknown, call: () => VoronoiMade): VoronoiMade {
        return withKernelRefusals(this.occ, call, voronoiRefusalNaming(method, resolved));
    }

    private compoundOf(made: VoronoiMade): TopoDS_Compound {
        return released([made.shape], () => this.occ.CastToCompound(made.shape));
    }

    private faceOf(made: VoronoiMade): TopoDS_Face {
        return released([made.shape], () => this.occ.CastToFace(made.shape));
    }

    private solidOf(made: VoronoiMade): TopoDS_Solid {
        return released([made.shape], () => this.occ.CastToSolid(made.shape));
    }

    private seedsOf(made: VoronoiMade): Inputs.Base.Point3[] {
        return released([made.shape], () => pointsFromCoordinates((JSON.parse(made.record) as SeedsRecord).seeds));
    }

    private reported<S extends TopoDS_Shape, R>(shape: S, record: string): ShapeAndReport<S, R> {
        return releasedOnError([shape], () => ({ shape, report: JSON.parse(record) as R }));
    }
}
