import { describe, it, expect } from "vitest";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type * as Resolved from "../../../api/resolved-inputs";
import { curveSettings } from "./differential-growth-settings";

const NO_SHAPE: unknown = undefined;
const AFFECTOR: Models.OCCT.PatternAffector<unknown> = {
    shape: undefined,
    radius: 15,
    strength: 0.5,
    falloff: Inputs.OCCT.patternFalloffEnum.linear,
    mode: Inputs.OCCT.patternAffectorModeEnum.region,
};

describe("differential growth settings as the kernel reads them", () => {

    it("should write the defaults with no length, start radius or rates, which the kernel reads only when given", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.DifferentialGrowthCurveDto, { face: NO_SHAPE, start: NO_SHAPE }) as Resolved.OCCT.DifferentialGrowthCurveDto<unknown, unknown>;

        // Act
        const settings = curveSettings(resolved, []);

        // Assert
        expect(JSON.parse(settings)).toEqual({ spacing: 2, steps: 2000, seed: 1, curves: "bspline" });
    });

    it("should write the length, start radius and tolerance when given, and the rates and combination only with affectors", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.DifferentialGrowthCurveDto, { face: NO_SHAPE, start: NO_SHAPE, length: 300, startRadius: 4, tolerance: 0.4, from: 0.2, to: 0.9, combine: Inputs.OCCT.patternCombineEnum.mean, curves: Inputs.OCCT.patternCurvesEnum.polyline }) as Resolved.OCCT.DifferentialGrowthCurveDto<unknown, unknown>;

        // Act
        const settings = [curveSettings(resolved, []), curveSettings(resolved, [AFFECTOR])].map(text => JSON.parse(text) as object);

        // Assert
        const growing = { spacing: 2, steps: 2000, length: 300, seed: 1, curves: "polyline", tolerance: 0.4, startRadius: 4 };
        expect(settings).toEqual([
            growing,
            { ...growing, affectors: [{ falloff: "linear", radius: 15, strength: 0.5, mode: "region" }], combine: "mean", from: 0.2, to: 0.9 },
        ]);
    });

    it.each([
        { inputs: { spacing: Number.POSITIVE_INFINITY }, property: "spacing" },
        { inputs: { length: Number.NaN }, property: "length" },
        { inputs: { startRadius: Number.NEGATIVE_INFINITY }, property: "startRadius" },
    ])("should refuse a $property that is not a finite number rather than let the kernel take its default", ({ inputs, property }) => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.DifferentialGrowthCurveDto, { face: NO_SHAPE, start: NO_SHAPE, ...inputs }) as Resolved.OCCT.DifferentialGrowthCurveDto<unknown, unknown>;

        // Act
        const act = (): string => curveSettings(resolved, []);

        // Assert
        expect(act).toThrow(InputError);
        expect(act).toThrow(`\`${property}\` is not a finite number.`);
    });
});
