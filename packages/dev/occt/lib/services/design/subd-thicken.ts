import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { checkedCage } from "@bitbybit-dev/base/lib/api/services/helpers/subd/cage";
import { THICKENED_ROLES } from "./constants";
import { pointer } from "./problems";
import type { DesignRun } from "./state";
import { cageProblemsAt } from "./subd-features";
import { evenSkin } from "./subd-thicken-even";
import { thickenRolesOf, withEveryFaceAs } from "./subd-roles";
import { numberOf } from "./values";

type Feature = Models.OCCT.DesignSubdThickenFeature;
type Cage = Inputs.Base.SubdCage;

const SIDES: Readonly<Record<Models.OCCT.DesignThickenSide, Inputs.Base.thickenSideEnum>> = {
    inside: Inputs.Base.thickenSideEnum.inside,
    outside: Inputs.Base.thickenSideEnum.outside,
    both: Inputs.Base.thickenSideEnum.both,
};

/** The cage of a subdThicken feature: its source's cage thickened into a closed one, with `rimLoop` after a loop is run that far in from its border, the faces it kept tagged by their skin's role, the new skin and the rim by theirs; with `evenThickness`, its new skin smooth and fitted to the thickness. */
export function thickenedCage(feature: Feature, source: Cage, path: string, run: DesignRun): Cage {
    const thickness = numberOf(feature.thickness, run.parameters, pointer(path, "thickness"));
    const rimSharpness = feature.rimSharpness === undefined ? undefined : numberOf(feature.rimSharpness, run.parameters, pointer(path, "rimSharpness"));
    const rimLoop = feature.rimLoop === undefined ? undefined : numberOf(feature.rimLoop, run.parameters, pointer(path, "rimLoop"));
    const roles = thickenRolesOf(feature.side);
    const side = feature.side ?? "inside";
    return cageProblemsAt(feature, path, () => {
        const tagged = withEveryFaceAs(source, checkedCage(source, "cage.").faceIds, roles.kept);
        const thick = run.base.subd.edit.thicken({
            cage: tagged,
            thickness,
            side: SIDES[side],
            skinTag: roles.added,
            rimTag: THICKENED_ROLES.rim,
            ...(rimSharpness === undefined ? {} : { rimSharpness }),
            ...(rimLoop === undefined ? {} : { rimLoop }),
        });
        return feature.evenThickness === true ? evenSkin(run, thick, thickness) : thick;
    });
}
