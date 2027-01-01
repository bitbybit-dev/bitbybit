import { describe, expect, it } from "vitest";

import { rampPixels } from "./color-ramps";

const pixelsOf = (colors: readonly string[], width: number): number[][] => {
    const pixels = rampPixels(colors, width);
    return Array.from({ length: width }, (_, pixel) => [...pixels.subarray(pixel * 4, pixel * 4 + 4)]);
};

describe("the pixels of a color ramp", () => {
    it("should blend evenly from the first color to the last, all of them opaque", () => {
        // Arrange & Act
        const pixels = pixelsOf(["#000000", "#ff0000"], 3);

        // Assert
        expect(pixels).toEqual([[0, 0, 0, 255], [128, 0, 0, 255], [255, 0, 0, 255]]);
    });

    it("should pass through every color between, each at its even share", () => {
        // Arrange & Act
        const pixels = pixelsOf(["#000000", "#00ff00", "#0000ff"], 5);

        // Assert
        expect([pixels[0], pixels[2], pixels[4]]).toEqual([[0, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]]);
    });

    it("should fill the ramp with one color, and with white where a color cannot be read or none is given", () => {
        // Arrange & Act
        const [single, unread, none] = [["#102030"], ["blue-ish"], []].map(colors => pixelsOf(colors, 2));

        // Assert
        expect([single, unread, none]).toEqual([[[16, 32, 48, 255], [16, 32, 48, 255]], [[255, 255, 255, 255], [255, 255, 255, 255]], [[255, 255, 255, 255], [255, 255, 255, 255]]]);
    });
});
