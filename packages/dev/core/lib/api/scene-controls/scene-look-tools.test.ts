import { srgbToLinear } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-space";
import * as fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeCanvas } from "./__test__/fake-host";
import { SceneBackdrop } from "./scene-backdrop";
import { labelPicture } from "./scene-label-painters";
import type { LabelKind } from "./scene-label-types";
import { alphaInLight, SceneLightMixing } from "./scene-light-mixing";
import { rimDirectionsOf, rimPositionsOf } from "./scene-rim";
import { sceneStyleOf, sceneThemeOf } from "./scene-style";

describe("the accent", () => {
    it.each(["#3CF", "3cf", "#33ccff", "33CCFF"])("%s is handed on written out in full", (accent) => {
        // Act
        const { css } = sceneThemeOf(sceneStyleOf({ accent }), true, "srgb");

        // Assert
        expect(css.accent).toBe("#33ccff");
    });
});

describe("what is behind the scene", () => {
    afterEach(() => {
        document.body.innerHTML = "";
        document.body.style.backgroundColor = "";
        vi.restoreAllMocks();
    });

    it("is dark or light by its color, and dark when it cannot be told", () => {
        // Arrange
        const backdrop = new SceneBackdrop(document.createElement("canvas"));

        // Act
        const light = ["#ffffff", "#e3e7eb", "#ffd400", "#0b0e12", "#1d3bff", "#5a5a5a", undefined].map((color) => backdrop.isLight(color, 0));

        // Assert
        expect(light).toEqual([true, true, true, false, false, false, false]);
    });

    it("is the page where the scene is see-through, read now and then", () => {
        // Arrange
        document.body.innerHTML = "<section><div style='background-color: rgba(255, 255, 255, 0.1)'><canvas></canvas></div></section>";
        const backdrop = new SceneBackdrop(document.querySelector("canvas")!);
        document.body.style.backgroundColor = "rgb(20, 20, 30)";

        // Act
        const first = backdrop.isLight("transparent", 0);
        document.body.style.backgroundColor = "rgb(250, 250, 250)";
        const soon = backdrop.isLight("transparent", 0.2);
        const later = backdrop.isLight("transparent", 0.6);

        // Assert
        expect([first, soon, later]).toEqual([false, false, true]);
    });

    it("is white paper when the page has no color, and is found through a shadow root", () => {
        // Arrange
        const holder = document.createElement("div");
        const canvas = document.createElement("canvas");
        holder.attachShadow({ mode: "open" }).append(canvas);
        document.body.append(holder);

        // Act
        const bare = new SceneBackdrop(canvas).isLight("transparent", 0);
        holder.style.backgroundColor = "rgb(0, 0, 0)";
        const held = new SceneBackdrop(canvas).isLight("transparent", 0);

        // Assert
        expect([bare, held]).toEqual([true, false]);
    });

    it("is read by painting it when the browser writes the color in another way", () => {
        // Arrange
        const canvas = document.createElement("canvas");
        document.body.append(canvas);
        vi.spyOn(window, "getComputedStyle").mockReturnValue({ backgroundColor: "oklch(0.2 0.02 260)" } as CSSStyleDeclaration);
        const paint = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect: vi.fn(), getImageData: () => ({ data: [16, 20, 28, 255] }) } as never);
        const backdrop = new SceneBackdrop(canvas);

        // Act
        const light = [0, 1, 2].map((time) => backdrop.isLight("transparent", time));

        // Assert
        expect(light).toEqual([false, false, false]);
        expect(paint).toHaveBeenCalledTimes(1);
    });
});

describe("the rim of a part", () => {
    const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
    const facets = corners.flatMap((corner) => [0, 1, 2].map((axis) => ({ corner, normal: [0, 1, 2].map((each) => (each === axis ? corner[axis]! : 0)) })));

    it("of a box with sharp edges is a larger box, closed at its corners", () => {
        // Arrange
        const positions = facets.flatMap(({ corner }) => corner);

        // Act
        const directions = rimDirectionsOf(positions, facets.flatMap(({ normal }) => normal));
        const larger = [...rimPositionsOf(positions, directions, 0.5)];

        // Assert
        larger.forEach((value, index) => { expect(value).toBeCloseTo(positions[index]! * 1.5, 5); });
    });

    it("counts a direction once, however many points share it", () => {
        // Arrange
        const positions = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 5, 5];

        // Act
        const directions = rimDirectionsOf(positions, [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);

        // Assert
        expect([...directions.subarray(0, 3)].map((value) => Math.round(value * 1000) / 1000)).toEqual([1, 1, 0]);
        expect([...directions.subarray(12)]).toEqual([0, 0, 1]);
    });

    it("stays near a sharp point and gives real numbers for faces back to back", () => {
        // Act
        const thin = rimDirectionsOf([0, 0, 0, 0, 0, 0], [0, 0, 1, 0, 0, -1]);
        const sharp = rimDirectionsOf([0, 0, 0, 0, 0, 0], [0.1, 0, 1, 0.1, 0, -1]);

        // Assert
        expect([...thin].every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...sharp.subarray(0, 3))).toBeLessThan(3);
    });
});

describe("colors that are mixed as light", () => {
    const light = fc.double({ min: 0.6, max: 1, noNaN: true });
    const dark = fc.double({ min: 0, max: 0.4, noNaN: true });
    const share = fc.double({ min: 0, max: 1, noNaN: true });
    const mixed = (alpha: number, front: number, back: number): number => front * alpha + back * (1 - alpha);

    it("look like colors of the screen over the usual background: light ones over dark, dark ones over light", () => {
        fc.assert(fc.property(fc.oneof(light.map((front) => [front, 0.25]), dark.map((front) => [front, 0.8])), share, ([front, back], alpha) => {
            // Act
            const amount = mixed(alphaInLight(alpha, front!), srgbToLinear(front!), srgbToLinear(back!));

            // Assert
            expect(amount).toBeCloseTo(srgbToLinear(mixed(alpha, front!, back!)), 6);
        }));
    });

    it("stay between nothing and solid", () => {
        // Act & Assert
        expect([-1, 0, 1, 2].map((alpha) => alphaInLight(alpha, 0.1))).toEqual([0, 0, 1, 1]);
        expect(alphaInLight(0.62, 0.08)).toBeGreaterThan(0.8);
        expect(alphaInLight(0.5, 1)).toBeLessThan(0.4);
    });

    it("give labels a plate that is more solid, so a number stays readable over something bright", () => {
        // Arrange
        const theme = sceneThemeOf(sceneStyleOf(undefined), true, "linear");
        const solidity = (mixesLight: boolean, kind: LabelKind): number => {
            const canvas = new FakeCanvas();
            labelPicture({ ...theme, mixesLight }, kind, { main: "180", unit: "cm" }).draw(canvas.context);
            return Number(/,([\d.]+)\)$/.exec(canvas.fills[0]!)?.[1]);
        };

        for (const kind of ["plate", "tag", "grip", "size"] as const) {
            // Act
            const [screen, light] = [solidity(false, kind), solidity(true, kind)];

            // Assert
            expect(screen).toBeGreaterThan(0.4);
            expect(1 - light).toBeLessThan((1 - screen) / 2);
        }
    });

    it("are told light from dark in the space the scene writes them in", () => {
        // Arrange
        const middle = 0.3;

        // Act
        const [linear, screen] = (["linear", "srgb"] as const).map((space) => new SceneLightMixing(space).alphaOf([middle, 0, 0], 0.5));

        // Assert
        expect(linear).toBeLessThan(0.5);
        expect(screen).toBeGreaterThan(0.5);
    });
});
