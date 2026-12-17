import type { BitbybitOcctModule, TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type * as Resolved from "../../../api/resolved-inputs";
import { resolveDto } from "@bitbybit-dev/base";
import { checkedPoints } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedShape } from "../../base/input-checks";
import { coordinatesOf } from "../../base/kernel-arrays";
import { bindingsOfFamily, refusalNamingWithRange, withKernelRefusals } from "../../base/kernel-refusals";
import { checkedAffectorsAndShapes } from "../pattern-inputs";
import { fieldSettings } from "./fields-settings";

const FIELD_BINDINGS = bindingsOfFamily("Voronoi");

/**
 * Fields that grade patterns: an affector is a shape whose influence reaches out to a radius and
 * falls off as chosen, and a field reads the combined influence of affectors at points.
 *
 * The Voronoi seed methods, `patterns.reactionDiffusion` and `patterns.differentialGrowth` take
 * affectors directly; `field` gives the values that grade anything else, such as Voronoi cell sizes,
 * weights or perforation factors. Lengths are in model units.
 *
 * Experimental: the methods may still change.
 * @beta
 */
export class OCCTPatternFields {
    constructor(private readonly occ: BitbybitOcctModule) {
    }

    /**
     * Makes a shape an affector: points, curves, faces, shells or solids whose nearness grades
     * `field`, the Voronoi seed methods, `patterns.reactionDiffusion` and `patterns.differentialGrowth`.
     *
     * Its influence is `strength` at the shape and falls to 0 at `radius`. A solid or closed shell gives
     * full influence everywhere inside it unless `mode` is `surface`.
     * @param inputs - The shape, its radius and strength, its falloff and how it is measured
     * @returns The affector, ready for `field`, the Voronoi seed methods and the reaction-diffusion and growth patterns
     * @group create
     * @shortname affector
     * @drawable false
     * @example
     * ```typescript
     * const hole = await bitbybit.occt.shapes.edge.createCircleEdge({ radius: 10, center: [0, 0, 0], direction: [0, 1, 0] });
     * const near = await bitbybit.occt.patterns.fields.affector({ shape: hole, radius: 30, falloff: Bit.Inputs.OCCT.patternFalloffEnum.smooth });
     * const values = await bitbybit.occt.patterns.fields.field({ points: [[0, 0, 20], [0, 0, 40]], affectors: [near] });
     * ```
     */
    affector(inputs: Inputs.OCCT.PatternAffectorDto<TopoDS_Shape>): Models.OCCT.PatternAffector<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.PatternAffectorDto, inputs) as Resolved.OCCT.PatternAffectorDto<TopoDS_Shape>;
        return { shape: checkedShape(resolved.shape, "shape"), radius: resolved.radius, strength: resolved.strength, falloff: resolved.falloff, mode: resolved.mode };
    }

    /**
     * Gives the affectors' combined influence at each point, mapped linearly from 0 and 1 onto `from`
     * and `to`.
     *
     * This is how anything is graded: read the field at the Voronoi seeds and pass the values on as
     * `sizes`, `weights` or perforation `factors`. For openings 0 keeps a cell solid and 1 opens it most.
     * @param inputs - The points, the affectors, how they combine and the range to map onto
     * @returns One value a point
     * @group sample
     * @shortname field
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const seeds = await bitbybit.occt.patterns.voronoi.seeds2d({ face, count: 60, relax: 2 });
     * const hole = await bitbybit.occt.shapes.edge.createCircleEdge({ radius: 8, center: [0, 0, 0], direction: [0, 1, 0] });
     * const near = await bitbybit.occt.patterns.fields.affector({ shape: hole, radius: 30, falloff: Bit.Inputs.OCCT.patternFalloffEnum.smooth });
     * const factors = await bitbybit.occt.patterns.fields.field({ points: seeds, affectors: [near], from: 0.8, to: 0.2 });
     * const panel = await bitbybit.occt.patterns.voronoi.perforate({ face, seeds, factors });
     * ```
     */
    field(inputs: Inputs.OCCT.PatternFieldDto<TopoDS_Shape>): number[] {
        const resolved = resolveDto(Inputs.OCCT.PatternFieldDto, inputs) as Resolved.OCCT.PatternFieldDto<TopoDS_Shape>;
        const points = coordinatesOf(checkedPoints(resolved.points, "points"));
        const { affectors, affectorShapes } = checkedAffectorsAndShapes(resolved.affectors);
        const settings = fieldSettings(resolved, affectors);
        return withKernelRefusals(this.occ, () => Array.from(this.occ.VoronoiField(points, affectorShapes, settings)), refusalNamingWithRange(FIELD_BINDINGS, "patterns.fields.field", resolved));
    }
}
