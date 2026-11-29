import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { createMockJSCADText, createMockWorkerManagers } from "./__mocks__/test-helpers";
import { Context } from "./context";
import { DrawHelper } from "./draw-helper";
import { LINE_LEAST_WIDTH_PIXELS } from "./constants";
import { LINE_LEAST_WIDTH_PLUGIN, LINE_LEAST_WIDTH_UNIFORM, keepLineAPixelWide } from "./line-least-width";

const GREASED_LINE_PLUGIN = "GreasedLinePluginMaterial";
const ORANGE = "#ff6a00";
const HAIRLINE_WIDTH = 1;
const TARGET_WIDTH = 1280;
const TARGET_HEIGHT = 800;
const HALF_SCALING = 0.5;

describe("a line drawn thinner than a pixel", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;
    let drawHelper: DrawHelper;

    beforeEach(() => {
        engine = new BABYLON.NullEngine({ renderWidth: TARGET_WIDTH, renderHeight: TARGET_HEIGHT, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 1 });
        scene = new BABYLON.Scene(engine);
        scene.metadata = { shadowGenerators: [] };
        new BABYLON.ArcRotateCamera("Camera", 0, 1, 200, BABYLON.Vector3.Zero(), scene);
        const context = new Context();
        context.scene = scene;
        const workers = createMockWorkerManagers();
        drawHelper = new DrawHelper(context, createMockJSCADText(vi.fn().mockResolvedValue([])), new Vector(new MathBitByBit(), new GeometryHelper()), workers.mockJscadWorkerManager, workers.mockManifoldWorkerManager, workers.mockOccWorkerManager);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        scene.dispose();
        engine.dispose();
    });

    const hairline = (): BABYLON.GreasedLineMesh => drawHelper.drawPolylines(undefined, [[[0, 0, 0], [60, 0, 0], [60, 0, 40]]], true, HAIRLINE_WIDTH, 1, ORANGE)!;
    const pluginsOf = (line: BABYLON.Mesh): BABYLON.MaterialPluginBase[] => [GREASED_LINE_PLUGIN, LINE_LEAST_WIDTH_PLUGIN]
        .map(name => line.material!.pluginManager?.getPlugin(name))
        .filter((plugin): plugin is BABYLON.MaterialPluginBase => plugin !== null && plugin !== undefined);

    it("should wear a plugin that runs after the greased line's and keeps it at least a pixel wide", () => {
        // Act
        const line = hairline();

        // Assert
        const [greased, leastWidth] = pluginsOf(line);
        expect(leastWidth?.name).toBe(LINE_LEAST_WIDTH_PLUGIN);
        expect(leastWidth!.priority).toBeGreaterThan(greased!.priority);
    });

    it("should bind the size of the target it is drawn into and a screen pixel in render pixels as the least width", () => {
        // Arrange
        vi.spyOn(engine, "getHardwareScalingLevel").mockReturnValue(HALF_SCALING);
        const line = hairline();
        const leastWidth = line.material!.pluginManager!.getPlugin<BABYLON.MaterialPluginBase>(LINE_LEAST_WIDTH_PLUGIN)!;
        const uniformBuffer = new BABYLON.UniformBuffer(engine);
        const updateFloat3 = vi.spyOn(uniformBuffer, "updateFloat3").mockImplementation(() => undefined);

        // Act
        leastWidth.bindForSubMesh(uniformBuffer, scene, engine, line.subMeshes[0]!);

        // Assert
        expect(updateFloat3).toHaveBeenCalledWith(LINE_LEAST_WIDTH_UNIFORM, engine.getRenderWidth(), engine.getRenderHeight(), LINE_LEAST_WIDTH_PIXELS / HALF_SCALING);
    });

    it("should still wear one such plugin after the line is restyled in place", () => {
        // Arrange
        const line = hairline();

        // Act
        const restyled = drawHelper.drawPolylines(line, [[[0, 0, 0], [30, 0, 0], [30, 0, 20]]], true, HAIRLINE_WIDTH, 1, "#00ff00")!;

        // Assert
        expect(restyled).toBe(line);
        expect(pluginsOf(restyled).map(plugin => plugin.name)).toEqual([GREASED_LINE_PLUGIN, LINE_LEAST_WIDTH_PLUGIN]);
    });

    it("should not add a second such plugin to a line already kept a pixel wide", () => {
        // Arrange
        const line = hairline();

        // Act
        keepLineAPixelWide(line.material!);

        // Assert
        expect(pluginsOf(line).map(plugin => plugin.name)).toEqual([GREASED_LINE_PLUGIN, LINE_LEAST_WIDTH_PLUGIN]);
    });

    it("should leave the plugin out of the material when it is saved or cloned, so nothing warns that it cannot make it again", () => {
        // Arrange
        const line = hairline();
        const warn = vi.spyOn(BABYLON.Logger, "Warn");

        // Act
        const saved = line.material!.serialize() as { plugins: Record<string, unknown> };
        const copy = line.material!.clone("copy")!;

        // Assert
        expect(Object.keys(saved.plugins)).toContain(GREASED_LINE_PLUGIN);
        expect(Object.keys(saved.plugins)).not.toContain(LINE_LEAST_WIDTH_PLUGIN);
        expect(copy.pluginManager?.getPlugin(GREASED_LINE_PLUGIN)).toBeTruthy();
        expect(warn).not.toHaveBeenCalled();
    });

    it.each([
        ["GLSL", BABYLON.ShaderLanguage.GLSL, /vec4 grlNormal\b/, /float grlSide\b/],
        ["WGSL", BABYLON.ShaderLanguage.WGSL, /var grlNormal\b/, /let grlSide\b/],
    ])("should widen the line in %s only through names the greased line's own vertex code declares before it", (_language, shaderLanguage, normalDeclared, sideDeclared) => {
        // Arrange
        const line = hairline();
        const [greased, leastWidth] = pluginsOf(line);

        // Act
        const placing = greased!.getCustomCode("vertex", shaderLanguage)?.["CUSTOM_VERTEX_MAIN_END"] ?? "";
        const widening = leastWidth!.getCustomCode("vertex", shaderLanguage)?.["CUSTOM_VERTEX_MAIN_END"] ?? "";

        // Assert
        expect(placing).toMatch(normalDeclared);
        expect(placing).toMatch(sideDeclared);
        expect(widening).toContain("grlNormal.xy * grlSide");
        expect(widening).toContain(LINE_LEAST_WIDTH_UNIFORM);
    });
});
