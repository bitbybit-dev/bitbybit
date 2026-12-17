import type * as Models from "../../api/models";
import { FREEFORM_DEGREE } from "./constants";
import { heldSides } from "./freeform-sides";
import type { SheetCodeWriting } from "./sheet-types";

type CodeWriting = Pick<SheetCodeWriting, "code" | "variable" | "fresh" | "line">;

const SURFACE = "bitbybit.nurbs.surface";

/**
 * Writes a freeform face feature as the `nurbs.surface` calls that read, raise and refine its control
 * net through each net it was refined through and then its own, move its points, and the
 * `face.replaceSurface` call that puts the reshaped surface on the body.
 */
export function writeFreeformFace(writing: CodeWriting, feature: Models.OCCT.DesignFreeformFaceFeature, index: number, periodic: readonly [boolean, boolean]): void {
    const body = writing.variable(feature.body);
    const net = writing.fresh(feature.id, "Net");
    writing.line(`let ${net} = (await occt.shapes.face.nurbsSurfaceOf({ shape: await occt.shapes.face.getFace({ shape: ${body}, index: ${index} }), convert: true })).surface;`);
    const steps: Models.OCCT.DesignFreeformRefinement[] = [...(feature.refinedThrough ?? []), { degree: feature.degree ?? [FREEFORM_DEGREE, FREEFORM_DEGREE], ...(feature.counts === undefined ? {} : { counts: feature.counts }) }];
    steps.forEach(step => {
        if (step.degree !== undefined) {
            writing.line(`${net} = ${SURFACE}.elevateDegree({ surface: ${net}, degreeU: ${writing.code(step.degree[0])}, degreeV: ${writing.code(step.degree[1])} });`);
        }
        if (step.counts !== undefined) {
            writing.line(`${net} = ${SURFACE}.refine({ surface: ${net}, poleCountU: ${writing.code(step.counts[0])}, poleCountV: ${writing.code(step.counts[1])} });`);
        }
    });
    const moves = feature.moves ?? [];
    if (moves.length > 0) {
        const sides = heldSides(feature, periodic).map(([side, continuity]) => `, ${side}: Bit.Inputs.Base.surfaceContinuityEnum.${continuity}`).join("");
        const held = writing.fresh(feature.id, "Held");
        writing.line(`const ${held} = ${SURFACE}.lockedPoles({ surface: ${net}${sides} });`);
        writing.line(`${net} = ${SURFACE}.movePoles({ surface: ${net}, poleIndexes: ${writing.code(moves.map(move => move.at))}, translations: ${writing.code(moves.map(move => move.by))}, locked: ${held}, refuseLocked: true });`);
    }
    writing.line(`${body} = await occt.shapes.face.replaceSurface({ shape: ${body}, index: ${index}, surface: ${net} });`);
}
