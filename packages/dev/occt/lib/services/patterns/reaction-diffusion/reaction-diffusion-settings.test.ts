import { describe, it, expect } from "vitest";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type * as Resolved from "../../../api/resolved-inputs";
import { contoursSettings, fieldSettings, perforateSettings, regionsSettings } from "./reaction-diffusion-settings";

const NO_FACE: unknown = undefined;
const AFFECTOR: Models.OCCT.PatternAffector<unknown> = {
    shape: undefined,
    radius: 20,
    strength: 1,
    falloff: Inputs.OCCT.patternFalloffEnum.smooth,
    mode: Inputs.OCCT.patternAffectorModeEnum.auto,
};

describe("reaction-diffusion settings as the kernel reads them", () => {

    it("should write the field's defaults with no grade, rates or level, which the kernel reads only when given", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionFieldDto, { face: NO_FACE }) as Resolved.OCCT.ReactionDiffusionFieldDto<unknown, unknown>;

        // Act
        const settings = fieldSettings(resolved, []);

        // Assert
        expect(JSON.parse(settings)).toEqual({ preset: "spots", spacing: 10, steps: 6000, seed: 1 });
    });

    it("should write the feed and kill rates only with the custom preset, and a level only when one is given", () => {
        // Arrange
        const custom = resolveDto(Inputs.OCCT.ReactionDiffusionFieldDto, { face: NO_FACE, preset: Inputs.OCCT.reactionDiffusionPresetEnum.custom, feed: 0.03, kill: 0.06, level: 0.4 }) as Resolved.OCCT.ReactionDiffusionFieldDto<unknown, unknown>;
        const named = resolveDto(Inputs.OCCT.ReactionDiffusionFieldDto, { face: NO_FACE, preset: Inputs.OCCT.reactionDiffusionPresetEnum.maze, feed: 0.03, kill: 0.06 }) as Resolved.OCCT.ReactionDiffusionFieldDto<unknown, unknown>;

        // Act
        const settings = [fieldSettings(custom, []), fieldSettings(named, [])].map(text => JSON.parse(text) as object);

        // Assert
        expect(settings).toEqual([
            { preset: "custom", feed: 0.03, kill: 0.06, spacing: 10, steps: 6000, seed: 1, level: 0.4 },
            { preset: "maze", spacing: 10, steps: 6000, seed: 1 },
        ]);
    });

    it("should write the grade, its affectors and how they combine only when affectors are given, its rates only with a custom grade", () => {
        // Arrange
        const graded = resolveDto(Inputs.OCCT.ReactionDiffusionFieldDto, { face: NO_FACE, gradePreset: Inputs.OCCT.reactionDiffusionPresetEnum.coral, combine: Inputs.OCCT.patternCombineEnum.sum }) as Resolved.OCCT.ReactionDiffusionFieldDto<unknown, unknown>;
        const custom = resolveDto(Inputs.OCCT.ReactionDiffusionFieldDto, { face: NO_FACE, gradePreset: Inputs.OCCT.reactionDiffusionPresetEnum.custom, gradeFeed: 0.05, gradeKill: 0.061 }) as Resolved.OCCT.ReactionDiffusionFieldDto<unknown, unknown>;

        // Act
        const settings = [fieldSettings(graded, [AFFECTOR]), fieldSettings(custom, [AFFECTOR]), fieldSettings(custom, [])].map(text => JSON.parse(text) as object);

        // Assert
        const entry = { falloff: "smooth", radius: 20, strength: 1 };
        expect(settings).toEqual([
            { preset: "spots", gradePreset: "coral", affectors: [entry], combine: "sum", spacing: 10, steps: 6000, seed: 1 },
            { preset: "spots", gradePreset: "custom", affectors: [entry], combine: "max", gradeFeed: 0.05, gradeKill: 0.061, spacing: 10, steps: 6000, seed: 1 },
            { preset: "spots", spacing: 10, steps: 6000, seed: 1 },
        ]);
    });

    it("should grade toward the default holes preset when affectors are given and no grade preset is", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionFieldDto, { face: NO_FACE, preset: Inputs.OCCT.reactionDiffusionPresetEnum.maze }) as Resolved.OCCT.ReactionDiffusionFieldDto<unknown, unknown>;

        // Act
        const settings = fieldSettings(resolved, [AFFECTOR]);

        // Assert
        expect(JSON.parse(settings)).toEqual({ preset: "maze", gradePreset: "holes", affectors: [{ falloff: "smooth", radius: 20, strength: 1 }], combine: "max", spacing: 10, steps: 6000, seed: 1 });
    });

    it.each([
        { inputs: { steps: Number.NaN }, write: fieldSettings, property: "steps" },
        { inputs: { margin: Number.POSITIVE_INFINITY }, write: contoursSettings, property: "margin" },
        { inputs: { level: Number.NaN }, write: regionsSettings, property: "level" },
        { inputs: { minimumWeb: Number.POSITIVE_INFINITY }, write: perforateSettings, property: "minimumWeb" },
    ])("should refuse a $property that is not a finite number rather than let the kernel take its default", ({ inputs, write, property }) => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionPerforateDto, { face: NO_FACE, ...inputs }) as Resolved.OCCT.ReactionDiffusionPerforateDto<unknown, unknown>;

        // Act
        const act = (): string => write(resolved, []);

        // Assert
        expect(act).toThrow(InputError);
        expect(act).toThrow(`\`${property}\` is not a finite number.`);
    });

    it("should refuse an affector whose radius is not a finite number, naming its place in the list", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.ReactionDiffusionFieldDto, { face: NO_FACE }) as Resolved.OCCT.ReactionDiffusionFieldDto<unknown, unknown>;

        // Act
        const act = (): string => fieldSettings(resolved, [AFFECTOR, { ...AFFECTOR, radius: Number.NaN }]);

        // Assert
        expect(act).toThrow("`affectors[1].radius` is not a finite number.");
    });

    it("should add each output's own settings to the run's: the curves and margin, the phase, and the web and circles", () => {
        // Arrange
        const run = { face: NO_FACE, spacing: 6, steps: 300, seed: 4 };
        const contours = resolveDto(Inputs.OCCT.ReactionDiffusionContoursDto, { ...run, curves: Inputs.OCCT.patternCurvesEnum.polyline, margin: 2 }) as Resolved.OCCT.ReactionDiffusionContoursDto<unknown, unknown>;
        const regions = resolveDto(Inputs.OCCT.ReactionDiffusionRegionsDto, { ...run, phase: Inputs.OCCT.reactionDiffusionPhaseEnum.low }) as Resolved.OCCT.ReactionDiffusionRegionsDto<unknown, unknown>;
        const perforate = resolveDto(Inputs.OCCT.ReactionDiffusionPerforateDto, { ...run, margin: 3, minimumWeb: 1.5, circles: true }) as Resolved.OCCT.ReactionDiffusionPerforateDto<unknown, unknown>;

        // Act
        const settings = [contoursSettings(contours, []), regionsSettings(regions, []), perforateSettings(perforate, [])].map(text => JSON.parse(text) as object);

        // Assert
        const simulation = { preset: "spots", spacing: 6, steps: 300, seed: 4 };
        expect(settings).toEqual([
            { ...simulation, curves: "polyline", margin: 2, minimumArea: 0 },
            { ...simulation, curves: "bspline", margin: 0, minimumArea: 0, phase: "low" },
            { ...simulation, curves: "bspline", margin: 3, minimumArea: 0, phase: "high", minimumWeb: 1.5, circles: true },
        ]);
    });

    it("should write the curves' tolerance only when given, and the smallest area each output keeps", () => {
        // Arrange
        const run = { face: NO_FACE, tolerance: 0.25, minimumArea: 12 };
        const contours = resolveDto(Inputs.OCCT.ReactionDiffusionContoursDto, run) as Resolved.OCCT.ReactionDiffusionContoursDto<unknown, unknown>;
        const regions = resolveDto(Inputs.OCCT.ReactionDiffusionRegionsDto, run) as Resolved.OCCT.ReactionDiffusionRegionsDto<unknown, unknown>;
        const perforate = resolveDto(Inputs.OCCT.ReactionDiffusionPerforateDto, run) as Resolved.OCCT.ReactionDiffusionPerforateDto<unknown, unknown>;

        // Act
        const settings = [contoursSettings(contours, []), regionsSettings(regions, []), perforateSettings(perforate, [])].map(text => JSON.parse(text) as Record<string, unknown>);

        // Assert
        expect(settings.map(written => [written["tolerance"], written["minimumArea"]])).toEqual([[0.25, 12], [0.25, 12], [0.25, 12]]);
    });
});
