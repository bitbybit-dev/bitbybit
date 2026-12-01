import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "./occ-service";

const TOP_LEVEL_BRANCHES = [
    "analysis", "assembly", "booleans", "brepGraph", "corners", "design", "dimensions", "draft", "fabrication", "features",
    "fillets", "geom", "io", "operations", "parts", "path", "patterns", "recipes", "select", "shapeFix", "shapes", "sketch",
    "svg", "transforms",
];

const WHERE_A_FAMILY_GOES = "A new feature family goes under parts (by discipline), fabrication (by process) or patterns (by family); "
    + "a new top-level branch is a decision for the maintainers, since every top-level path is kept in users' scripts.";

describe("the OCCT service's top-level branches", () => {
    let service: OCCTService;

    beforeAll(async () => {
        service = new OCCTService(await createBitbybitOcct());
    });

    it("should hold only the listed branches, so a new feature family lands under parts, fabrication or patterns", () => {
        // Act
        const branches = Object.entries(service)
            .filter(([, value]) => typeof value === "object" && value !== null && value.constructor.name.startsWith("OCCT"))
            .map(([name]) => name)
            .sort();

        // Assert
        expect(branches, WHERE_A_FAMILY_GOES).toEqual(TOP_LEVEL_BRANCHES);
    });

    it("should reach sheet metal under fabrication and Voronoi cells under patterns", () => {
        // Act
        const reached = [service.fabrication.sheetMetal.constructor.name, service.patterns.voronoi.constructor.name];

        // Assert
        expect(reached).toEqual(["OCCTSheetMetal", "OCCTVoronoi"]);
    });
});
