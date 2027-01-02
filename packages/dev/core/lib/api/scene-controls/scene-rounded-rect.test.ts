import { describe, expect, it } from "vitest";
import { roundedRect } from "./scene-rounded-rect";

type Call = [name: string, ...numbers: number[]];

const pathOf = (x: number, y: number, width: number, height: number, radius: number): Call[] => {
    const calls: Call[] = [];
    const canvas = new Proxy(Object.create(null) as CanvasRenderingContext2D, { get: (_, name) => (...numbers: number[]): void => { calls.push([String(name), ...numbers]); } });
    roundedRect(canvas, x, y, width, height, radius);
    return calls;
};

describe("a rectangle with round corners", () => {
    it("is one closed path round its four corners, in every browser", () => {
        // Act
        const calls = pathOf(10, 20, 100, 40, 8);

        // Assert
        expect(calls).toEqual([
            ["beginPath"], ["moveTo", 18, 20], ["arcTo", 110, 20, 110, 60, 8], ["arcTo", 110, 60, 10, 60, 8], ["arcTo", 10, 60, 10, 20, 8], ["arcTo", 10, 20, 110, 20, 8], ["closePath"],
        ]);
    });

    it.each([[50, 20], [-3, 0]])("turns a radius of %d into one that fits", (asked, drawn) => {
        // Act
        const radii = pathOf(0, 0, 100, 40, asked).filter(([name]) => name === "arcTo").map((call) => call.at(-1));

        // Assert
        expect(radii).toEqual([drawn, drawn, drawn, drawn]);
    });
});
