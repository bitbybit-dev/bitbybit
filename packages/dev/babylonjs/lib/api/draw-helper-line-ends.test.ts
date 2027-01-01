import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { createMockJSCADText, createMockWorkerManagers } from "./__mocks__/test-helpers";
import { Context } from "./context";
import { DrawHelper } from "./draw-helper";
import type * as Inputs from "./inputs";

const VERTICES_A_POINT = 2;
const VALUES_A_VERTEX = 4;

describe("which way the ends of a line run", () => {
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

    const directionsOf = (points: Inputs.Base.Point3[], isClosed: boolean): number[][] => {
        const line = drawHelper.drawPolylinesWithColours({ polylines: [{ points, isClosed }], polylinesMesh: undefined })!;
        const [previous, next] = ["grl_previousAndSide", "grl_nextAndCounters"].map(kind => line.getVerticesData(kind)!);
        const stride = VERTICES_A_POINT * VALUES_A_VERTEX;
        return Array.from({ length: next!.length / stride }, (_, point) => [0, 1, 2].map(axis => next![point * stride + axis]! - previous![point * stride + axis]!));
    };

    it("should run along the first and the last side of a closed line, like any other corner", () => {
        // Act
        const directions = directionsOf([[0, 0, 0], [4, 0, 0], [4, 3, 0]], true);

        // Assert
        expect(directions.slice(0, 6)).toEqual([[4, 0, 0], [4, 0, 0], [0, 3, 0], [0, 3, 0], [-4, -3, 0], [-4, -3, 0]]);
    });

    it("should keep the way out and the way back of a line that returns the way it came", () => {
        // Act
        const directions = directionsOf([[0, 0, 0], [5, 0, 0], [5, 2, 0], [5, 0, 0], [0, 0, 0]], false);

        // Assert
        expect(directions[0]).toEqual([5, 0, 0]);
        expect(directions[7]).toEqual([-5, 0, 0]);
        expect(directions.filter(direction => direction.every(part => part === 0))).toEqual([]);
    });

    it("should leave an open line as it is", () => {
        // Act
        const directions = directionsOf([[0, 0, 0], [4, 0, 0], [4, 3, 0]], false);

        // Assert
        expect(directions).toEqual([[4, 0, 0], [4, 0, 0], [0, 3, 0], [0, 3, 0]]);
    });
});
