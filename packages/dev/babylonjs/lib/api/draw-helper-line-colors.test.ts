import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { createMockJSCADText, createMockWorkerManagers } from "./__mocks__/test-helpers";
import { Context } from "./context";
import { DrawHelper } from "./draw-helper";
import type * as Inputs from "./inputs";

const RED = "#FF0000";
const GREEN = "#00FF00";
const BLUE = "#0000FF";
const LINES_IN_AN_ARROW = 4;

const line = (...points: Inputs.Base.Point3[]): Inputs.Base.Polyline3 => ({ points });
const LONG = line([0, 0, 0], [4, 0, 0]);
const TOO_SHORT = line([1, 1, 1], [1, 1, 1 + 1e-9]);
const LAST = line([0, 2, 0], [4, 2, 0]);

describe("the colors of lines when some are too short to be drawn", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;
    let drawHelper: DrawHelper;

    beforeEach(() => {
        engine = new BABYLON.NullEngine();
        scene = new BABYLON.Scene(engine);
        scene.metadata = { shadowGenerators: [] };
        const context = new Context();
        context.scene = scene;
        const workers = createMockWorkerManagers();
        drawHelper = new DrawHelper(context, createMockJSCADText(), new Vector(new MathBitByBit(), new GeometryHelper()), workers.mockJscadWorkerManager, workers.mockManifoldWorkerManager, workers.mockOccWorkerManager);
    });

    afterEach(() => {
        scene.dispose();
        engine.dispose();
    });

    const colorsOf = (polylines: Inputs.Base.Polyline3[], arrowSize = 0): (string | undefined)[] => {
        const drawn = drawHelper.drawPolylinesWithColours({ polylines, colours: [RED, GREEN, BLUE], polylinesMesh: undefined, arrowSize, arrowAngle: 20 })!;
        const { colors } = drawn.greasedLineMaterial!;
        return colors?.filter((_, at) => at % 2 === 0).map(color => color.toHexString()) ?? [];
    };

    it("should be those of the lines that are left", () => {
        // Act
        const [first, middle] = [colorsOf([TOO_SHORT, LONG, LAST]), colorsOf([LONG, TOO_SHORT, LAST])];

        // Assert
        expect(first).toEqual([GREEN, BLUE]);
        expect(middle).toEqual([RED, BLUE]);
    });

    it("should be on the arrow of each line as well", () => {
        // Act
        const colors = colorsOf([LONG, TOO_SHORT, LAST], 0.2);

        // Assert
        const arrow = (color: string): string[] => Array.from({ length: LINES_IN_AN_ARROW }, () => color);
        expect(colors.slice(0, 2)).toEqual([RED, BLUE]);
        expect(colors.slice(2)).toEqual([...arrow(RED), ...arrow(GREEN), ...arrow(BLUE)]);
    });
});
