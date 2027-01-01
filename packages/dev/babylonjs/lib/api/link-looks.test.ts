import { describe, expect, it } from "vitest";
import type { LinkMeshOptions } from "@bitbybit-dev/core";
import { withColorsAsWritten } from "./link-looks";

const PLAIN: LinkMeshOptions = { faceColour: "#808080", backFaceColour: "#808080", backFaceOpacity: 1, drawTwoSided: true };

describe("the colors of a link's shape in Babylon.js", () => {
    it("should hand on a file's colors as the light a material reflects, so they look as the file writes them", () => {
        // Act
        const drawn = withColorsAsWritten({ ...PLAIN, look: { color: "#808080", metallic: 0.5, roughness: 0.4, opacity: 1, faces: [] } });

        // Assert
        expect(drawn).toEqual({ ...PLAIN, faceColour: "#383838", backFaceColour: "#383838", look: { color: "#383838", metallic: 0.5, roughness: 0.4, opacity: 1, faces: [] } });
    });

    it("should leave the color of a shape without a look of its own to the drawing options", () => {
        // Act
        const drawn = withColorsAsWritten(PLAIN);

        // Assert
        expect(drawn).toBe(PLAIN);
    });
});
