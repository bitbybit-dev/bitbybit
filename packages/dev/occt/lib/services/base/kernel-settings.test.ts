import { describe, it, expect } from "vitest";
import { InputError } from "@bitbybit-dev/base";
import { settingsJson } from "./kernel-settings";

const refusalOf = (act: () => unknown): InputError => {
    try {
        act();
    } catch (thrown) {
        expect(thrown).toBeInstanceOf(InputError);
        return thrown as InputError;
    }
    throw new Error("expected an InputError, but nothing was thrown");
};

describe("settingsJson", () => {

    it("should write the settings as one JSON object, nested lists and records included", () => {
        // Arrange
        const settings = { preset: "maze", steps: 600, smooth: true, affectors: [{ radius: 2.5, mode: "region" }] };

        // Act
        const written = settingsJson(settings);

        // Assert
        expect(JSON.parse(written)).toEqual(settings);
    });

    it.each([
        { value: Number.NaN, reason: "not a number" },
        { value: Number.POSITIVE_INFINITY, reason: "infinite" },
        { value: Number.NEGATIVE_INFINITY, reason: "infinite below" },
    ])("should refuse a setting that is $reason, which JSON would write as null and the kernel read as left out", ({ value }) => {
        // Act
        const refusal = refusalOf(() => settingsJson({ spacing: 4, steps: value }));

        // Assert
        expect(refusal).toEqual(expect.objectContaining({ message: "`steps` is not a finite number.", property: "steps" }));
    });

    it("should name the place of a number that is not finite inside a list of records", () => {
        // Act
        const refusal = refusalOf(() => settingsJson({ affectors: [{ radius: 3 }, { radius: Number.NaN }] }));

        // Assert
        expect(refusal).toEqual(expect.objectContaining({ message: "`affectors[1].radius` is not a finite number.", property: "affectors[1].radius" }));
    });
});
