
import { uniqueName } from "../../unique-name";
import * as BABYLON from "@babylonjs/core";
import type { Context } from "../../context";
import type * as Inputs from "../../inputs";

const NUMBERS_PER_SPLAT = 4;

/**
 * Gaussian splatting scenes, captured real-world environments stored as clouds of soft colored
 * blobs in `.ply` files, loaded into the scene as meshes that can be moved, cloned and shadowed
 * like any other.
 */
export class BabylonGaussianSplatting {

    constructor(
        private readonly context: Context,
    ) { }

    /**
     * Loads a Gaussian splatting `.ply` file from a URL into the scene as a mesh that casts and
     * receives shadows; nothing is loaded without a URL.
     * @param inputs - The URL of the file
     * @returns The splatting mesh, or undefined when there is no URL
     * @group create
     * @shortname gaussian splatting mesh
     * @disposableOutput true
     * @example
     * ```typescript
     * const splat = await bitbybit.babylon.gaussianSplatting.create({ url: "https://example.com/scans/room.ply" });
     * ```
     */
    async create(inputs: Inputs.BabylonGaussianSplatting.CreateGaussianSplattingMeshDto): Promise<BABYLON.GaussianSplattingMesh> {
        const loaded = inputs.url ? await this.load(inputs.url) : undefined;
        return loaded!;
    }

    /**
     * Makes a copy of a Gaussian splatting mesh that shares its splat data, so the same capture can
     * appear at several places cheaply.
     * @param inputs - The splatting mesh to copy
     * @returns The copy
     * @group multiply
     * @shortname clone splat
     * @disposableOutput true
     * @example
     * ```typescript
     * const copy = bitbybit.babylon.gaussianSplatting.clone({ babylonMesh: splat });
     * bitbybit.babylon.mesh.setPosition({ babylonMesh: copy, position: [10, 0, 0] });
     * ```
     */
    clone(inputs: Inputs.BabylonGaussianSplatting.GaussianSplattingMeshDto): BABYLON.GaussianSplattingMeshBase {
        return inputs.babylonMesh.clone(uniqueName("gaussian-splatting"));
    }

    /**
     * Reads the center point of every splat in a Gaussian splatting mesh, in its own coordinates;
     * the engine stores four numbers per splat and only the first three are the point. An unloaded
     * mesh gives an empty list.
     * @param inputs - The splatting mesh
     * @returns One point per splat
     * @group get
     * @shortname get splat positions
     * @drawable true
     * @example
     * ```typescript
     * const centers = bitbybit.babylon.gaussianSplatting.getSplatPositions({ babylonMesh: splat });
     * ```
     */
    getSplatPositions(inputs: Inputs.BabylonGaussianSplatting.GaussianSplattingMeshDto): Inputs.Base.Point3[] {
        const data = inputs.babylonMesh["_splatPositions"];
        const points: Inputs.Base.Point3[] = [];
        if (!data) {
            return points;
        }
        for (let i = 0; i + 2 < data.length; i += NUMBERS_PER_SPLAT) {
            points.push([data[i]!, data[i + 1]!, data[i + 2]!]);
        }
        return points;
    }

    private async load(url: string): Promise<BABYLON.GaussianSplattingMesh> {
        const result = await BABYLON.SceneLoader.ImportMeshAsync(null, url, undefined, this.context.scene, undefined, ".ply");
        const mesh = result.meshes[0] as BABYLON.GaussianSplattingMesh;
        mesh.name = uniqueName("gaussian-splatting");
        this.enableShadows(mesh);
        return mesh;
    }

    private enableShadows(mesh: BABYLON.Mesh): void {
        if (this.context.scene.metadata.shadowGenerators) {
            mesh.receiveShadows = true;
            const sgs = this.context.scene.metadata.shadowGenerators as BABYLON.ShadowGenerator[];
            sgs.forEach(s => {
                s.addShadowCaster(mesh);
            });
        }
    }

}

