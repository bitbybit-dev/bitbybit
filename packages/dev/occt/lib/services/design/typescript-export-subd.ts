import type * as Models from "../../api/models";
import type { SheetCodeWriting } from "./sheet-types";
import { isConstruction } from "./subd-features";
import type { CageFeature } from "./subd-types";

type Code = (value: unknown) => string;

type CageWriting = Pick<SheetCodeWriting, "code" | "fresh" | "line">;

const text = (value: unknown): string => JSON.stringify(value);

/** A subd feature's cage written out, with its coordinates and sharpness as the document's expressions. */
export function cageCode(cage: Models.OCCT.DesignSubdCage, code: Code): string {
    const fields = [
        `points: ${code(cage.points)}`,
        `faces: ${text(cage.faces)}`,
        ...(cage.pointIds === undefined ? [] : [`pointIds: ${text(cage.pointIds)}`]),
        ...(cage.faceIds === undefined ? [] : [`faceIds: ${text(cage.faceIds)}`]),
        ...(cage.creases === undefined ? [] : [`creases: [${cage.creases.map(crease => `{ a: ${text(crease.a)}, b: ${text(crease.b)}, sharpness: ${code(crease.sharpness)} }`).join(", ")}]`]),
        ...(cage.corners === undefined ? [] : [`corners: ${text(cage.corners)}`]),
        ...(cage.tags === undefined ? [] : [`tags: ${text(cage.tags)}`]),
        ...(cage.symmetry === undefined ? [] : [`symmetry: { origin: ${code(cage.symmetry.origin)}, normal: ${code(cage.symmetry.normal)} }`]),
        ...(cage.uvs === undefined ? [] : [`uvs: ${text(cage.uvs)}`]),
    ];
    return `{ ${fields.join(", ")} }`;
}

/** The `subd.edit.thicken` call a subdThicken feature makes on `source`, the variable holding its source's cage. */
export function thickenCode(feature: Models.OCCT.DesignSubdThickenFeature, source: string, code: Code): string {
    const inputs = [
        `cage: ${source}`,
        `thickness: ${code(feature.thickness)}`,
        ...(feature.side === undefined ? [] : [`side: Bit.Inputs.Base.thickenSideEnum.${feature.side}`]),
        ...(feature.rimSharpness === undefined ? [] : [`rimSharpness: ${code(feature.rimSharpness)}`]),
        ...(feature.rimLoop === undefined ? [] : [`rimLoop: ${code(feature.rimLoop)}`]),
    ];
    return `bitbybit.subd.edit.thicken({ ${inputs.join(", ")} })`;
}

/**
 * Writes the `shapes.solid.fromSubd` call a feature that makes a cage makes of `cage`, or
 * `shapes.shell.fromSubd` when the cage has a border.
 */
export function subdCallCode(feature: CageFeature, cage: string, closed: boolean, code: Code): string {
    const inputs = [
        `cage: ${cage}`,
        ...(feature.continuity === undefined ? [] : [`continuity: Bit.Inputs.Base.patchContinuityEnum.${feature.continuity}`]),
        ...(feature.levels === undefined ? [] : [`levels: ${code(feature.levels)}`]),
    ];
    return `occt.shapes.${closed ? "solid" : "shell"}.fromSubd({ ${inputs.join(", ")} })`;
}

/**
 * Writes the cage a feature that makes one makes, held in a variable recorded in `cages` when it makes
 * no body or a later feature takes it, and returns the call that makes its body, or undefined when it
 * makes none.
 */
export function writtenCage(writing: CageWriting, cages: Map<string, string>, document: Models.OCCT.DesignPartDocument, feature: CageFeature, closed: boolean): string | undefined {
    const made = feature.type === "subd" ? cageCode(feature.cage, writing.code) : thickenCode(feature, cages.get(feature.source)!, writing.code);
    if (feature.type === "subdThicken" && feature.evenThickness === true) {
        writing.line(`// "${feature.id}" fits its second skin to an even thickness when the document is built; here the second skin copies the first.`);
    }
    let cage = made;
    if (feature.type === "subdThicken" || isConstruction(feature) || document.features.some(later => later.type === "subdThicken" && later.source === feature.id)) {
        cage = writing.fresh(feature.id, "Cage");
        cages.set(feature.id, cage);
        writing.line(`const ${cage} = ${made};`);
    }
    return isConstruction(feature) ? undefined : subdCallCode(feature, cage, closed, writing.code);
}
