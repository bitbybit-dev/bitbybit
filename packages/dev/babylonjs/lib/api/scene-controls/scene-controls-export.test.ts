import * as BABYLON from "@babylonjs/core";
import * as SERIALIZERS from "@babylonjs/serializers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BabylonIO } from "../bitbybit/babylon/io";
import { Context } from "../context";
import { ScenePaints } from "./scene-materials";
import { SceneOwnMeshes } from "./scene-objects";
import { SceneStrokesMesh } from "./scene-strokes-mesh";

class PageTextEncoder extends TextEncoder {
    override encode(text?: string): Uint8Array<ArrayBuffer> {
        return Uint8Array.from(super.encode(text));
    }
}

describe("a file of a scene with controls", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;

    beforeEach(() => {
        vi.stubGlobal("TextEncoder", PageTextEncoder);
        engine = new BABYLON.NullEngine();
        scene = new BABYLON.Scene(engine);
        BABYLON.MeshBuilder.CreateBox("model", {}, scene);
        const strokes = new SceneStrokesMesh("front", new SceneOwnMeshes(scene), new ScenePaints(scene));
        strokes.show({ positions: new Float32Array(300), colors: new Float32Array(400), indices: new Uint32Array(300), vertexCount: 100, indexCount: 30 });
        strokes.show({ positions: new Float32Array(300), colors: new Float32Array(400), indices: new Uint32Array(300), vertexCount: 3, indexCount: 3 });
    });

    afterEach(() => {
        engine.dispose();
        vi.unstubAllGlobals();
    });

    it("holds the model without them when this library writes it", async () => {
        // Arrange
        const context = new Context();
        context.scene = scene;

        // Act
        const bytes = await new BabylonIO(context).exportGLBBytes({ discardSkyboxAndGrid: false, compressWithDraco: false });
        const text = new TextDecoder().decode(bytes);

        // Assert
        expect(text).toContain("model");
        expect(text).not.toContain("scene controls");
    });

    it("is written without an error by the exporter of Babylon.js itself", async () => {
        // Act
        const { files } = await SERIALIZERS.GLTF2Export.GLBAsync(scene, "scene");

        // Assert
        expect(Object.keys(files)).toEqual(["scene.glb"]);
    });
});
