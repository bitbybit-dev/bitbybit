import type * as Resolved from "../../../api/resolved-inputs";
import { settingsJson } from "../../base/kernel-settings";
import { affectorEntries } from "../pattern-settings";
import type { PatternAffectors } from "../pattern-types";

export function fieldSettings(resolved: Resolved.OCCT.PatternFieldDto<unknown>, affectors: PatternAffectors): string {
    return settingsJson({ affectors: affectorEntries(affectors), combine: resolved.combine, from: resolved.from, to: resolved.to });
}
