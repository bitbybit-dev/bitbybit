import type * as Resolved from "../../../api/resolved-inputs";
import { settingsJson } from "../../base/kernel-settings";
import { affectorEntries } from "../pattern-settings";
import type { PatternAffectors } from "../pattern-types";

export function curveSettings(resolved: Resolved.OCCT.DifferentialGrowthCurveDto<unknown, unknown>, affectors: PatternAffectors): string {
    return settingsJson({
        spacing: resolved.spacing,
        steps: resolved.steps,
        ...(resolved.length === undefined ? {} : { length: resolved.length }),
        seed: resolved.seed,
        curves: resolved.curves,
        ...(resolved.tolerance === undefined ? {} : { tolerance: resolved.tolerance }),
        ...(resolved.startRadius === undefined ? {} : { startRadius: resolved.startRadius }),
        ...(affectors.length > 0 ? { affectors: affectorEntries(affectors), combine: resolved.combine, from: resolved.from, to: resolved.to } : {}),
    });
}
