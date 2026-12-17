import type { BitbybitOcctModule, TopoDS_Compound, TopoDS_Face, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type * as Resolved from "../../../api/resolved-inputs";
import { resolveDto } from "@bitbybit-dev/base";
import { bindingsOfFamily, refusalNamingWithRange, withKernelRefusals } from "../../base/kernel-refusals";
import { checkedFaceAndAffectors } from "../pattern-inputs";
import { compoundMade, faceMade, reported } from "../pattern-outputs";
import type { PatternMade } from "../pattern-types";
import { contoursSettings, fieldSettings, perforateSettings, regionsSettings } from "./reaction-diffusion-settings";

const REACTION_DIFFUSION_BINDINGS = bindingsOfFamily("ReactionDiffusion");

/**
 * Reaction-diffusion patterns on a planar face: spots, holes, mazes and coral of the Gray-Scott
 * model, as values on a grid, as outlines, as the faces of one side, or as holes cut in the face.
 *
 * The pattern's features lie about `spacing` apart, and its outlines are traced where it crosses a
 * level. Affectors made by `patterns.fields.affector` grade the pattern from one preset to another.
 * Lengths are in model units.
 *
 * Experimental: the methods and the reports may still change.
 * @beta
 */
export class OCCTReactionDiffusion {
    constructor(private readonly occ: BitbybitOcctModule) {
    }

    /**
     * Runs a reaction-diffusion pattern on a planar face and gives its values on the grid laid over it.
     *
     * One value from 0 to 1 a grid point, row by row; points outside the face are 0. The report places
     * the grid in space, so the values can drive heights, colors or anything else. The same seed gives
     * the same values.
     * @param inputs - The face, the pattern and its run, and the affectors that grade it
     * @returns The values, which grid points lie inside the face, and the report of the run
     * @group field
     * @shortname reaction diffusion field
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const grid = await bitbybit.occt.patterns.reactionDiffusion.field({ face, preset: Bit.Inputs.OCCT.reactionDiffusionPresetEnum.maze, spacing: 8 });
     * const onFace = grid.values.filter((value, index) => grid.inside[index]);
     * console.log(grid.report.columns, grid.report.rows, onFace.length);
     * ```
     */
    field(inputs: Inputs.OCCT.ReactionDiffusionFieldDto<TopoDS_Face, TopoDS_Shape>): Models.OCCT.ReactionDiffusionGrid {
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionFieldDto, inputs) as Resolved.OCCT.ReactionDiffusionFieldDto<TopoDS_Face, TopoDS_Shape>;
        const { face, affectors, affectorShapes } = checkedFaceAndAffectors(this.occ, resolved);
        const settings = fieldSettings(resolved, affectors);
        const made = this.made("field", resolved, () => this.occ.ReactionDiffusionField(face, affectorShapes, settings));
        return {
            values: Array.from(made.values),
            inside: Array.from(made.inside, isInside => isInside === 1),
            report: JSON.parse(made.record) as Models.OCCT.ReactionDiffusionFieldReport,
        };
    }

    /**
     * Traces the outlines of a reaction-diffusion pattern on a planar face as closed wires.
     *
     * Each outline is a closed wire on the face's plane, turning counter-clockwise as seen from the
     * face's front, and keeps `margin` from the face's edges and holes.
     * @param inputs - The face, the pattern and its run, how the outlines are drawn and the margin
     * @returns A compound of closed wires
     * @group outlines
     * @shortname reaction diffusion contours
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const outlines = await bitbybit.occt.patterns.reactionDiffusion.contours({ face, preset: Bit.Inputs.OCCT.reactionDiffusionPresetEnum.maze, spacing: 8, margin: 2 });
     * const wires = await bitbybit.occt.shapes.wire.getWires({ shape: outlines });
     * ```
     */
    contours(inputs: Inputs.OCCT.ReactionDiffusionContoursDto<TopoDS_Face, TopoDS_Shape>): TopoDS_Compound {
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionContoursDto, inputs) as Resolved.OCCT.ReactionDiffusionContoursDto<TopoDS_Face, TopoDS_Shape>;
        return compoundMade(this.occ, this.contoursMade("contours", resolved));
    }

    /**
     * Traces a reaction-diffusion pattern's outlines as `contours` does, and reports the run and how
     * the outlines came out.
     *
     * The report gives the level, the grid, the outlines traced and left out, and the smallest gap
     * between two of them.
     * @param inputs - The face, the pattern and its run, how the outlines are drawn and the margin
     * @returns The compound of closed wires, and the report
     * @group outlines
     * @shortname reaction diffusion contours with report
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.reactionDiffusion.contoursWithReport({ face, spacing: 8 });
     * console.log(report.loops, report.level, report.smallestGap);
     * ```
     */
    contoursWithReport(inputs: Inputs.OCCT.ReactionDiffusionContoursDto<TopoDS_Face, TopoDS_Shape>): Models.OCCT.ShapeWithReactionDiffusionContoursReport<TopoDS_Compound> {
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionContoursDto, inputs) as Resolved.OCCT.ReactionDiffusionContoursDto<TopoDS_Face, TopoDS_Shape>;
        const made = this.contoursMade("contoursWithReport", resolved);
        return reported<TopoDS_Compound, Models.OCCT.ReactionDiffusionContoursReport>(compoundMade(this.occ, made), made.record);
    }

    /**
     * Makes one face of every region on one side of a reaction-diffusion pattern's outlines.
     *
     * The `high` and the `low` regions of one run tile the face, the band along its edges belonging
     * to `low`. Each region is a new face on the face's surface, with its own holes; the face passed
     * in stays as it was.
     * @param inputs - The face, the pattern and its run, the side to keep, how the outlines are drawn and the margin
     * @returns A compound of faces
     * @group regions
     * @shortname reaction diffusion regions
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const islands = await bitbybit.occt.patterns.reactionDiffusion.regions({ face, preset: Bit.Inputs.OCCT.reactionDiffusionPresetEnum.coral, spacing: 8 });
     * const raised = await bitbybit.occt.operations.extrude({ shape: islands, direction: [0, 2, 0] });
     * ```
     */
    regions(inputs: Inputs.OCCT.ReactionDiffusionRegionsDto<TopoDS_Face, TopoDS_Shape>): TopoDS_Compound {
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionRegionsDto, inputs) as Resolved.OCCT.ReactionDiffusionRegionsDto<TopoDS_Face, TopoDS_Shape>;
        return compoundMade(this.occ, this.regionsMade("regions", resolved));
    }

    /**
     * Makes the faces of one side of a reaction-diffusion pattern as `regions` does, and reports the
     * run and how many regions came out.
     *
     * The report gives the level, the grid, the outlines traced and left out, and the regions made.
     * @param inputs - The face, the pattern and its run, the side to keep, how the outlines are drawn and the margin
     * @returns The compound of faces, and the report
     * @group regions
     * @shortname reaction diffusion regions with report
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.reactionDiffusion.regionsWithReport({ face, spacing: 8, phase: Bit.Inputs.OCCT.reactionDiffusionPhaseEnum.low });
     * console.log(report.regions, report.failed);
     * ```
     */
    regionsWithReport(inputs: Inputs.OCCT.ReactionDiffusionRegionsDto<TopoDS_Face, TopoDS_Shape>): Models.OCCT.ShapeWithReactionDiffusionRegionsReport<TopoDS_Compound> {
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionRegionsDto, inputs) as Resolved.OCCT.ReactionDiffusionRegionsDto<TopoDS_Face, TopoDS_Shape>;
        const made = this.regionsMade("regionsWithReport", resolved);
        return reported<TopoDS_Compound, Models.OCCT.ReactionDiffusionRegionsReport>(compoundMade(this.occ, made), made.record);
    }

    /**
     * Cuts one side of a reaction-diffusion pattern out of a planar face as holes.
     *
     * Holes are kept largest first, each at least `minimumWeb` from the holes kept before it and
     * `margin` from the face's edges; the face's own holes stay as they were. A new face comes back
     * and the face passed in is not changed.
     * @param inputs - The face, the pattern and its run, the side to cut, and the margin and web the holes keep
     * @returns A new face with the holes
     * @group perforate
     * @shortname reaction diffusion perforate
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const panel = await bitbybit.occt.patterns.reactionDiffusion.perforate({ face, spacing: 8, margin: 3, minimumWeb: 1.5 });
     * const plate = await bitbybit.occt.operations.extrude({ shape: panel, direction: [0, 2, 0] });
     * ```
     */
    perforate(inputs: Inputs.OCCT.ReactionDiffusionPerforateDto<TopoDS_Face, TopoDS_Shape>): TopoDS_Face {
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionPerforateDto, inputs) as Resolved.OCCT.ReactionDiffusionPerforateDto<TopoDS_Face, TopoDS_Shape>;
        return faceMade(this.occ, this.perforateMade("perforate", resolved));
    }

    /**
     * Perforates a planar face with a reaction-diffusion pattern as `perforate` does, and reports the
     * run and what became of the holes.
     *
     * The report gives the holes cut, those left out for the web or the margin, the regions lost
     * inside the holes, and the smallest hole, margin and web.
     * @param inputs - The face, the pattern and its run, the side to cut, and the margin and web the holes keep
     * @returns The new face with the holes, and the report
     * @group perforate
     * @shortname reaction diffusion perforate with report
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.reactionDiffusion.perforateWithReport({ face, spacing: 8, margin: 3, circles: true });
     * console.log(report.holes, report.droppedForWeb, report.narrowestWeb);
     * ```
     */
    perforateWithReport(inputs: Inputs.OCCT.ReactionDiffusionPerforateDto<TopoDS_Face, TopoDS_Shape>): Models.OCCT.ShapeWithReactionDiffusionPerforationReport<TopoDS_Face> {
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionPerforateDto, inputs) as Resolved.OCCT.ReactionDiffusionPerforateDto<TopoDS_Face, TopoDS_Shape>;
        const made = this.perforateMade("perforateWithReport", resolved);
        return reported<TopoDS_Face, Models.OCCT.ReactionDiffusionPerforationReport>(faceMade(this.occ, made), made.record);
    }

    private contoursMade(method: string, resolved: Resolved.OCCT.ReactionDiffusionContoursDto<TopoDS_Face, TopoDS_Shape>): PatternMade {
        const { face, affectors, affectorShapes } = checkedFaceAndAffectors(this.occ, resolved);
        const settings = contoursSettings(resolved, affectors);
        return this.made(method, resolved, () => this.occ.ReactionDiffusionContours(face, affectorShapes, settings));
    }

    private regionsMade(method: string, resolved: Resolved.OCCT.ReactionDiffusionRegionsDto<TopoDS_Face, TopoDS_Shape>): PatternMade {
        const { face, affectors, affectorShapes } = checkedFaceAndAffectors(this.occ, resolved);
        const settings = regionsSettings(resolved, affectors);
        return this.made(method, resolved, () => this.occ.ReactionDiffusionRegions(face, affectorShapes, settings));
    }

    private perforateMade(method: string, resolved: Resolved.OCCT.ReactionDiffusionPerforateDto<TopoDS_Face, TopoDS_Shape>): PatternMade {
        const { face, affectors, affectorShapes } = checkedFaceAndAffectors(this.occ, resolved);
        const settings = perforateSettings(resolved, affectors);
        return this.made(method, resolved, () => this.occ.ReactionDiffusionPerforate(face, affectorShapes, settings));
    }

    private made<T>(method: string, resolved: unknown, call: () => T): T {
        return withKernelRefusals(this.occ, call, refusalNamingWithRange(REACTION_DIFFUSION_BINDINGS, `patterns.reactionDiffusion.${method}`, resolved));
    }
}
