import * as Inputs from "../../api/inputs";
import type { AffectorEntry, PatternAffectors } from "./pattern-types";

export function affectorEntries(affectors: PatternAffectors): AffectorEntry[] {
    return affectors.map(affector => ({
        falloff: affector.falloff,
        radius: affector.radius,
        strength: affector.strength,
        ...(affector.mode === Inputs.OCCT.patternAffectorModeEnum.auto ? {} : { mode: affector.mode }),
    }));
}
