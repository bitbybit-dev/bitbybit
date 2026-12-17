import * as Inputs from "../../../api/inputs";
import type * as Resolved from "../../../api/resolved-inputs";
import { settingsJson } from "../../base/kernel-settings";
import { affectorEntries } from "../pattern-settings";
import type { PatternAffectors } from "../pattern-types";

function simulation(resolved: Resolved.OCCT.ReactionDiffusionSharedDto<unknown>, affectors: PatternAffectors): Record<string, unknown> {
    const isGraded = affectors.length > 0;
    return {
        preset: resolved.preset,
        ...(resolved.preset === Inputs.OCCT.reactionDiffusionPresetEnum.custom ? { feed: resolved.feed, kill: resolved.kill } : {}),
        ...(isGraded ? { gradePreset: resolved.gradePreset, affectors: affectorEntries(affectors), combine: resolved.combine } : {}),
        ...(isGraded && resolved.gradePreset === Inputs.OCCT.reactionDiffusionPresetEnum.custom ? { gradeFeed: resolved.gradeFeed, gradeKill: resolved.gradeKill } : {}),
        spacing: resolved.spacing,
        steps: resolved.steps,
        seed: resolved.seed,
        ...(resolved.level === undefined ? {} : { level: resolved.level }),
    };
}

function shaping(resolved: Pick<Resolved.OCCT.ReactionDiffusionContoursDto<unknown, unknown>, "curves" | "tolerance" | "margin" | "minimumArea">): Record<string, unknown> {
    return {
        curves: resolved.curves,
        ...(resolved.tolerance === undefined ? {} : { tolerance: resolved.tolerance }),
        margin: resolved.margin,
        minimumArea: resolved.minimumArea,
    };
}

export function fieldSettings(resolved: Resolved.OCCT.ReactionDiffusionFieldDto<unknown, unknown>, affectors: PatternAffectors): string {
    return settingsJson(simulation(resolved, affectors));
}

export function contoursSettings(resolved: Resolved.OCCT.ReactionDiffusionContoursDto<unknown, unknown>, affectors: PatternAffectors): string {
    return settingsJson({ ...simulation(resolved, affectors), ...shaping(resolved) });
}

export function regionsSettings(resolved: Resolved.OCCT.ReactionDiffusionRegionsDto<unknown, unknown>, affectors: PatternAffectors): string {
    return settingsJson({ ...simulation(resolved, affectors), ...shaping(resolved), phase: resolved.phase });
}

export function perforateSettings(resolved: Resolved.OCCT.ReactionDiffusionPerforateDto<unknown, unknown>, affectors: PatternAffectors): string {
    return settingsJson({
        ...simulation(resolved, affectors),
        ...shaping(resolved),
        phase: resolved.phase,
        minimumWeb: resolved.minimumWeb,
        circles: resolved.circles,
    });
}
