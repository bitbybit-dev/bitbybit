import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";

export const SURFACE_TYPES: readonly Inputs.OCCT.surfaceTypeEnum[] = [
    Inputs.OCCT.surfaceTypeEnum.plane,
    Inputs.OCCT.surfaceTypeEnum.cylinder,
    Inputs.OCCT.surfaceTypeEnum.cone,
    Inputs.OCCT.surfaceTypeEnum.sphere,
    Inputs.OCCT.surfaceTypeEnum.torus,
    Inputs.OCCT.surfaceTypeEnum.bezier,
    Inputs.OCCT.surfaceTypeEnum.bspline,
    Inputs.OCCT.surfaceTypeEnum.revolution,
    Inputs.OCCT.surfaceTypeEnum.extrusion,
    Inputs.OCCT.surfaceTypeEnum.offset,
    Inputs.OCCT.surfaceTypeEnum.other,
];

export function facesOfType(occ: BitbybitOcctModule, shape: TopoDS_Shape, type: Inputs.OCCT.surfaceTypeEnum): number[] {
    return Array.from(occ.SelectFacesOfType(shape, [], [SURFACE_TYPES.indexOf(type)]));
}

export function isOfType(occ: BitbybitOcctModule, face: TopoDS_Shape, type: Inputs.OCCT.surfaceTypeEnum): boolean {
    return facesOfType(occ, face, type).length > 0;
}
