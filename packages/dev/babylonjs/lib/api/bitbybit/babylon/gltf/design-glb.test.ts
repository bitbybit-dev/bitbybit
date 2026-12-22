import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { designGlbOf, lookUvsOf } from "@bitbybit-dev/core";
import type { GlbDesign, GlbDesignComponent, GlbDesignPart, GlbDesignVariant, LookMeshSource } from "@bitbybit-dev/core";
import type { HeadlessScene } from "../../../__test__/headless";
import { createHeadlessScene } from "../../../__test__/headless";
import { BabylonGltf } from "./gltf";
import * as Inputs from "../../../inputs";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const OAK_URL = "https://cdn.example.com/oak/color.png";

const top = { faceIndex: 0, vertexCoord: [0, 0, 0, 10, 0, 0, 10, 20, 0, 0, 20, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2, 0, 2, 3] };
const side = { faceIndex: 1, vertexCoord: [0, 0, 0, 0, 20, 0, 0, 20, 5, 0, 0, 5], normalCoord: [-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0], triIndexes: [0, 1, 2, 0, 2, 3] };
const plateMesh: LookMeshSource = { faceList: [top, side] };

const oak = { maps: { size: [10, 10] as [number, number], baseColor: { url: OAK_URL } }, mapping: { mode: "box" as const } };
const plate: GlbDesignPart = { id: "plate", name: "Plate", material: { id: "oak", name: "Oak" }, appearance: { ...oak, faces: [{ indexes: [1], material: "paint", color: "#808080" }] } };

const placed = (name: string, x: number): GlbDesignComponent => ({ path: name, name, part: "plate", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1] });

const bench: GlbDesign = {
    parts: [plate],
    components: [placed("left", 0), placed("right", 50)],
    units: { length: "mm" },
    up: "z",
    meshes: new Map([["plate", plateMesh]]),
    images: new Map([[OAK_URL, PNG]]),
    name: "Bench",
};

const rounded = (values: ArrayLike<number>): number[] => Array.from(values, value => Math.round(value * 1e6) / 1e6 + 0);

describe("a design written as a glb file loads in Babylon's glTF loader", () => {
    let headless: HeadlessScene;
    let service: BabylonGltf;

    beforeEach(() => {
        headless = createHeadlessScene();
        headless.scene.useRightHandedSystem = true;
        service = new BabylonGltf(headless.context);
    });

    afterEach(() => {
        headless.dispose();
    });

    const load = (design: GlbDesign): Promise<BABYLON.AssetContainer> =>
        service.loadAssetContainer(new Inputs.Asset.AssetFileDto(new File([designGlbOf(design).slice().buffer], "bench.glb", { type: "model/gltf-binary" })));

    const worldBoundsOf = (name: string): number[][] => {
        const node = headless.scene.getNodeByName(name)!;
        node.computeWorldMatrix(true);
        const { min, max } = node.getHierarchyBoundingVectors(true);
        return [rounded(min.asArray()), rounded(max.asArray())];
    };

    it("should stand each placement on Y in metres, where the design's matrices put it", async () => {
        // Act
        await load(bench);

        // Assert
        expect([worldBoundsOf("left"), worldBoundsOf("right")]).toStrictEqual([
            [[0, 0, -0.02], [0.01, 0.005, 0]],
            [[0.05, 0, -0.02], [0.06, 0.005, 0]],
        ]);
        expect(headless.scene.getNodeByName("left")!.parent!.name).toBe("Bench");
    });

    it("should share the geometry of a part between its placements, one per look", async () => {
        // Act
        const container = await load(bench);

        // Assert
        expect(container.geometries.map(geometry => geometry.getTotalVertices())).toStrictEqual([4, 4]);
    });

    it("should give each look its material, the image on the coordinates the look lays and the color of a plain look as glTF's linear factor", async () => {
        // Act
        const container = await load(bench);
        const meshOf = (material: string): BABYLON.AbstractMesh => container.meshes.find(mesh => mesh.material?.name === material && !(mesh instanceof BABYLON.InstancedMesh))!;
        const wood = meshOf("Oak");
        const paint = meshOf("paint");
        const [texture] = wood.material!.getActiveTextures() as BABYLON.Texture[];

        // Assert
        expect(rounded(wood.getVerticesData(BABYLON.VertexBuffer.UVKind)!)).toStrictEqual(rounded(lookUvsOf([{ look: oak, faces: [top] }], false)!));
        expect([texture!.wrapU, texture!.wrapV, paint.material!.getActiveTextures().length]).toStrictEqual([BABYLON.Texture.WRAP_ADDRESSMODE, BABYLON.Texture.WRAP_ADDRESSMODE, 0]);
        expect(paint.isVerticesDataPresent(BABYLON.VertexBuffer.UVKind)).toBe(false);
        expect(rounded((paint.material as BABYLON.PBRMaterial).albedoColor.asArray())).toStrictEqual([0.215861, 0.215861, 0.215861]);
    });

    it("should switch the part between the design's variants by name, each image on the coordinates its look lays, and back", async () => {
        // Arrange
        const turned = { maps: { ...oak.maps, rotation: 90 }, mapping: oak.mapping };
        const variants: GlbDesignVariant[] = [
            { name: "Painted", parts: [{ id: "plate", appearance: { color: "#ff0000", faces: [] } }] },
            { name: "Turned", parts: [{ id: "plate", material: { id: "oak", name: "Oak" }, appearance: { ...turned, faces: [{ indexes: [1], material: "paint", color: "#808080" }] } }] },
        ];
        const container = await load({ ...bench, variants });
        const rootNode = container.meshes.find(mesh => mesh.name === "__root__")!;
        const wood = container.meshes.find(mesh => mesh.material?.name === "Oak" && !(mesh instanceof BABYLON.InstancedMesh))!;
        const lookOfWood = (): [string, number[], number] => {
            const material = wood.material as BABYLON.PBRMaterial;
            return [material.name, rounded(material.albedoColor.asArray()), (material.albedoTexture as BABYLON.Texture | null)?.coordinatesIndex ?? -1];
        };

        // Act
        const listed = service.listMaterialVariants({ rootNode });
        service.selectMaterialVariant({ rootNode, variantName: "Painted" });
        const painted = lookOfWood();
        service.selectMaterialVariant({ rootNode, variantName: "Turned" });
        const turnedLook = lookOfWood();
        service.resetMaterialVariant({ rootNode });
        const reset = lookOfWood();

        // Assert
        expect(listed).toStrictEqual(["Painted", "Turned"]);
        expect([painted, turnedLook, reset]).toStrictEqual([["Plate", [1, 0, 0], -1], ["Oak", [1, 1, 1], 1], ["Oak", [1, 1, 1], 0]]);
        expect(rounded(wood.getVerticesData(BABYLON.VertexBuffer.UV2Kind)!)).toStrictEqual(rounded(lookUvsOf([{ look: turned, faces: [top] }], false)!));
    });

    it("should show each variant's own decals and cut the others out whole, and bring the design's back", async () => {
        // Arrange
        const decal = (id: string, size: [number, number]) => ({ id, image: { url: OAK_URL }, faces: [0], frame: { origin: [5, 10, 0] as [number, number, number], normal: [0, 0, 1] as [number, number, number], direction: [1, 0, 0] as [number, number, number] }, size });
        const variants: GlbDesignVariant[] = [{ name: "Race", parts: [{ id: "plate", appearance: { faces: [], decals: [{ ...decal("number", [6, 6]), opacity: 0.5 }] } }] }];
        const container = await load({ ...bench, components: undefined, parts: [{ id: "plate", name: "Plate", appearance: { faces: [], decals: [decal("badge", [4, 2])] } }], variants });
        const rootNode = container.meshes.find(mesh => mesh.name === "__root__")!;
        const decals = container.meshes.filter(mesh => mesh.isVerticesDataPresent(BABYLON.VertexBuffer.UVKind));
        const looks = (): [string, number, boolean][] => decals.map(mesh => {
            const material = mesh.material as BABYLON.PBRMaterial;
            return [material.name, material.alpha, material.needAlphaTestingForMesh(mesh) && material.alpha < material.alphaCutOff];
        });

        // Act
        const own = looks();
        service.selectMaterialVariant({ rootNode, variantName: "Race" });
        const race = looks();
        service.resetMaterialVariant({ rootNode });
        const reset = looks();

        // Assert
        expect(own).toStrictEqual([["badge", 1, false], ["hidden decal", 0, true]]);
        expect(race).toStrictEqual([["hidden decal", 0, true], ["number", 0.5, false]]);
        expect(reset).toStrictEqual(own);
    });
});
