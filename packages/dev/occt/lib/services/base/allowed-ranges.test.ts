import { describe, it, expect } from "vitest";
import { withAllowedRange } from "./allowed-ranges";

const OUT_OF_RANGE = "is not a number in its allowed range";

describe("the allowed range of a setting the kernel refuses", () => {

    it("should name the whole range a setting breaks, read from the DTO of the method", () => {
        // Act
        const named = withAllowedRange(`patterns.voronoi.seeds2d: relax ${OUT_OF_RANGE}`, "patterns.voronoi.seeds2d", { relax: 101 });

        // Assert
        expect(named).toBe("patterns.voronoi.seeds2d: relax must be from 0 to 100");
    });

    it("should name a bound on one side as the DTO declares it, exclusive or not", () => {
        // Act
        const exclusive = withAllowedRange(`fabrication.sheetMetal.plate: thickness ${OUT_OF_RANGE}`, "fabrication.sheetMetal.plate", { thickness: 0 });
        const inclusive = withAllowedRange(`patterns.voronoi.beams2d: radius ${OUT_OF_RANGE}`, "patterns.voronoi.beams2d", { radius: 0 });

        // Assert
        expect(exclusive).toBe("fabrication.sheetMetal.plate: thickness must be above 0");
        expect(inclusive).toBe("patterns.voronoi.beams2d: radius must be at least 1e-7");
    });

    it("should keep the kernel's words when the value lies inside the DTO's bounds", () => {
        // Arrange
        const refused = `patterns.voronoi.perforate: inset ${OUT_OF_RANGE}`;

        // Act
        const kept = withAllowedRange(refused, "patterns.voronoi.perforate", { inset: 2e9 });

        // Assert
        expect(kept).toBe(refused);
    });

    it("should keep the kernel's words for a setting the DTO has no bounds for, does not have, or holds in a list entry", () => {
        // Arrange
        const refused = [
            [`patterns.voronoi.field: from ${OUT_OF_RANGE}`, "patterns.voronoi.field", { from: 2e9 }],
            [`patterns.voronoi.perforate: depth ${OUT_OF_RANGE}`, "patterns.voronoi.perforate", { depth: -1 }],
            [`patterns.voronoi.field: affectors[0]: radius ${OUT_OF_RANGE}`, "patterns.voronoi.field", { radius: 0 }],
        ] as const;

        // Act
        const kept = refused.map(([message, path, inputs]) => withAllowedRange(message, path, inputs));

        // Assert
        expect(kept).toEqual(refused.map(([message]) => message));
    });

    it("should keep a refusal of another kind, another method or an operation no DTO describes as it is", () => {
        // Arrange
        const refused = [
            ["patterns.voronoi.perforate: there must be one factor a seed, or none", "patterns.voronoi.perforate"],
            [`patterns.voronoi.perforateWithReport: scale ${OUT_OF_RANGE}`, "patterns.voronoi.perforate"],
            [`patterns.voronoi.unknown: scale ${OUT_OF_RANGE}`, "patterns.voronoi.unknown"],
        ] as const;

        // Act
        const kept = refused.map(([message, path]) => withAllowedRange(message, path, { scale: 1 }));

        // Assert
        expect(kept).toEqual(refused.map(([message]) => message));
    });
});
