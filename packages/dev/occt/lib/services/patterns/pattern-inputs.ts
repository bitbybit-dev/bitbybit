import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { InputError, isRecord } from "@bitbybit-dev/base";
import { checkedFace, checkedShape } from "../base/input-checks";
import type { CheckedAffectors, FaceAndAffectors, FaceAndAffectorsGiven } from "./pattern-types";

function checkedAffectors(value: unknown): Models.OCCT.VoronoiAffector<TopoDS_Shape>[] {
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

export function checkedAffectorsAndShapes(value: unknown): CheckedAffectors {
    const affectors = checkedAffectors(value);
    return { affectors, affectorShapes: affectors.map(affector => affector.shape) };
}

export function checkedFaceAndAffectors(occ: BitbybitOcctModule, given: FaceAndAffectorsGiven): FaceAndAffectors {
    return { face: checkedFace(occ, given.face), ...checkedAffectorsAndShapes(given.affectors) };
}
