import type * as Models from "../../api/models";

type Code = (value: unknown) => string;

const text = (value: unknown): string => JSON.stringify(value);

function cageCode(cage: Models.OCCT.DesignSubdCage, code: Code): string {
    const fields = [
        `points: ${code(cage.points)}`,
        `faces: ${text(cage.faces)}`,
        ...(cage.pointIds === undefined ? [] : [`pointIds: ${text(cage.pointIds)}`]),
        ...(cage.faceIds === undefined ? [] : [`faceIds: ${text(cage.faceIds)}`]),
        ...(cage.creases === undefined ? [] : [`creases: [${cage.creases.map(crease => `{ a: ${text(crease.a)}, b: ${text(crease.b)}, sharpness: ${code(crease.sharpness)} }`).join(", ")}]`]),
        ...(cage.corners === undefined ? [] : [`corners: ${text(cage.corners)}`]),
        ...(cage.tags === undefined ? [] : [`tags: ${text(cage.tags)}`]),
        ...(cage.symmetry === undefined ? [] : [`symmetry: { origin: ${code(cage.symmetry.origin)}, normal: ${code(cage.symmetry.normal)} }`]),
    ];
    return `{ ${fields.join(", ")} }`;
}

/**
 * Writes the `shapes.solid.fromSubd` call a subd feature makes, or `shapes.shell.fromSubd` when its
 * cage has a border, with the cage's coordinates and sharpness as the document's expressions.
 */
export function subdCallCode(feature: Models.OCCT.DesignSubdFeature, closed: boolean, code: Code): string {
    const inputs = [
        `cage: ${cageCode(feature.cage, code)}`,
        ...(feature.continuity === undefined ? [] : [`continuity: Bit.Inputs.Base.patchContinuityEnum.${feature.continuity}`]),
        ...(feature.levels === undefined ? [] : [`levels: ${code(feature.levels)}`]),
    ];
    return `occt.shapes.${closed ? "solid" : "shell"}.fromSubd({ ${inputs.join(", ")} })`;
}
