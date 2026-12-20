import { describe, expect, it } from "vitest";
import { pngOf } from "../files/png";
import { textImage } from "./text-image";
import { TEXT_IMAGE_MATCH_CHAIN } from "./text-image.constants";
import { textImagePngOf } from "./text-image-png";
import type { TextImageSpec, TextImageValues } from "./text-image-types";

const SPEC: TextImageSpec = {
    text: "Oak 42\nWalnut 17",
    font: undefined,
    width: 256,
    height: 128,
    color: [26, 26, 26],
    background: [255, 255, 255],
    backgroundOpacity: 0,
    align: "center",
    lineSpacing: 1.2,
    letterSpacing: 0,
    padding: 0.05,
    letterHeight: undefined,
    strokeWidth: 0.1,
};

const VALUES: TextImageValues = { ...SPEC, color: "#1a1a1a", background: "#ffffff" };

describe("textImagePngOf", () => {
    it("should compress the drawn text with the short match search kept for text images", () => {
        // Arrange
        const image = textImage(SPEC);

        // Act
        const png = textImagePngOf(VALUES);

        // Assert
        expect(png).toEqual(pngOf(image, TEXT_IMAGE_MATCH_CHAIN));
        expect(png).not.toEqual(pngOf(image));
    });
});
