import { describe, expect, it } from "vitest";
import { Base as BaseTypes } from "@bitbybit-dev/base";
import { Base } from "./base-inputs";

describe("Base inputs unit tests", () => {
    it("should carry every enumeration of the base package, so a script can name its values", () => {
        // Arrange
        const carried: Readonly<Record<string, unknown>> = { ...Base };

        // Act
        const missing = Object.entries(BaseTypes).filter(([name, value]) => carried[name] !== value).map(([name]) => name);

        // Assert
        expect(missing).toEqual([]);
    });
});
