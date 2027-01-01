import * as Shared from "@bitbybit-dev/core/lib/api/inputs";
import { describe, expect, it } from "vitest";
import * as Inputs from ".";

describe("the namespaces of the inputs", () => {
    it("should hold every one of the core package, so that a script can make its inputs", () => {
        // Arrange
        const carried = Object.keys(Inputs);

        // Act
        const missing = Object.keys(Shared).filter(name => !carried.includes(name));

        // Assert
        expect(missing).toEqual([]);
    });
});
