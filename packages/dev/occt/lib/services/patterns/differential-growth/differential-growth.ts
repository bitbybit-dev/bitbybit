import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type * as Resolved from "../../../api/resolved-inputs";
import { resolveDto } from "@bitbybit-dev/base";
import { checkedShape } from "../../base/input-checks";
import { bindingsOfFamily, refusalNamingWithRange, withKernelRefusals } from "../../base/kernel-refusals";
import { checkedFaceAndAffectors } from "../pattern-inputs";
import { reported, wireMade } from "../pattern-outputs";
import type { PatternMade } from "../pattern-types";
import { curveSettings } from "./differential-growth-settings";

const DIFFERENTIAL_GROWTH_BINDINGS = bindingsOfFamily("DifferentialGrowth");

/**
 * Differential growth on a planar face: a curve that lengthens and folds inside the face while keeping
 * about `spacing` from itself, like a meandering line or a coral's edge.
 *
 * The curve starts from a vertex, an edge or a wire on the face and fills the face without crossing
 * itself or leaving it. Affectors made by `patterns.fields.affector` set where it grows faster.
 * Lengths are in model units.
 *
 * Experimental: the methods and the report may still change.
 * @beta
 */
export class OCCTDifferentialGrowth {
    constructor(private readonly occ: BitbybitOcctModule) {
    }

    /**
     * Grows a start into one long curve that folds inside a planar face without crossing itself.
     *
     * A vertex starts a circle about it; an edge or a wire grows from itself, an open one keeping its
     * ends. The same seed gives the same curve. A start off the face's plane, outside the face or
     * crossing itself is refused.
     * @param inputs - The face, the start, the spacing and run, and the affectors that set the growth rate
     * @returns The grown curve as one wire
     * @group growth
     * @shortname differential growth curve
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const start = await bitbybit.occt.shapes.vertex.vertexFromPoint({ point: [0, 0, 0] });
     * const curve = await bitbybit.occt.patterns.differentialGrowth.curve({ face, start, spacing: 2, steps: 600 });
     * const wall = await bitbybit.occt.operations.extrude({ shape: curve, direction: [0, 5, 0] });
     * ```
     */
    curve(inputs: Inputs.OCCT.DifferentialGrowthCurveDto<TopoDS_Face, TopoDS_Shape>): TopoDS_Wire {
        const resolved = resolveDto(Inputs.OCCT.DifferentialGrowthCurveDto, inputs) as Resolved.OCCT.DifferentialGrowthCurveDto<TopoDS_Face, TopoDS_Shape>;
        return wireMade(this.occ, this.curveMade("curve", resolved));
    }

    /**
     * Grows a start into a folded curve as `curve` does, and reports how the growth went.
     *
     * The report gives the steps run and why the growth ended, the curve's points and length, whether
     * it is closed, and the least gap between two of its pieces far apart along it.
     * @param inputs - The face, the start, the spacing and run, and the affectors that set the growth rate
     * @returns The grown curve as one wire, and the report
     * @group growth
     * @shortname differential growth curve with report
     * @drawable false
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const start = await bitbybit.occt.shapes.vertex.vertexFromPoint({ point: [0, 0, 0] });
     * const { shape, report } = await bitbybit.occt.patterns.differentialGrowth.curveWithReport({ face, start, spacing: 2, length: 400 });
     * console.log(report.stopped, report.length, report.smallestGap);
     * ```
     */
    curveWithReport(inputs: Inputs.OCCT.DifferentialGrowthCurveDto<TopoDS_Face, TopoDS_Shape>): Models.OCCT.ShapeWithDifferentialGrowthReport<TopoDS_Wire> {
        const resolved = resolveDto(Inputs.OCCT.DifferentialGrowthCurveDto, inputs) as Resolved.OCCT.DifferentialGrowthCurveDto<TopoDS_Face, TopoDS_Shape>;
        const made = this.curveMade("curveWithReport", resolved);
        return reported<TopoDS_Wire, Models.OCCT.DifferentialGrowthReport>(wireMade(this.occ, made), made.record);
    }

    private curveMade(method: string, resolved: Resolved.OCCT.DifferentialGrowthCurveDto<TopoDS_Face, TopoDS_Shape>): PatternMade {
        const { face, affectors, affectorShapes } = checkedFaceAndAffectors(this.occ, resolved);
        const start = checkedShape(resolved.start, "start");
        const settings = curveSettings(resolved, affectors);
        const naming = refusalNamingWithRange(DIFFERENTIAL_GROWTH_BINDINGS, `patterns.differentialGrowth.${method}`, resolved);
        return withKernelRefusals(this.occ, () => this.occ.DifferentialGrowthCurve(face, start, affectorShapes, settings), naming);
    }
}
