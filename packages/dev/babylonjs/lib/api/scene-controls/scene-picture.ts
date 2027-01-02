import * as BABYLON from "@babylonjs/core";
import type { SceneImage, SceneImagePlace } from "@bitbybit-dev/core";
import { FEWEST_IMAGE_PIXELS, LEAST_ALPHA, MOST_IMAGE_PIXELS, SQUARE } from "./scene-controls.constants";
import type { ScenePaints } from "./scene-materials";
import type { SceneOwnMeshes } from "./scene-objects";

export class ScenePicture implements SceneImage {
    private readonly mesh: BABYLON.Mesh;
    private readonly material: BABYLON.StandardMaterial;
    private readonly matrix = BABYLON.Matrix.Identity();
    private readonly across = new BABYLON.Vector3();
    private readonly up = new BABYLON.Vector3();
    private readonly out = new BABYLON.Vector3();
    private readonly center = new BABYLON.Vector3();
    private texture: BABYLON.DynamicTexture | undefined;

    constructor(private readonly own: SceneOwnMeshes, paints: ScenePaints, private readonly page: Document) {
        this.mesh = own.add("picture", 0);
        this.mesh.setVerticesData(BABYLON.VertexBuffer.PositionKind, [...SQUARE.positions]);
        this.mesh.setVerticesData(BABYLON.VertexBuffer.UVKind, [...SQUARE.uvs]);
        this.mesh.setIndices([...SQUARE.indices]);
        this.material = paints.whole(paints.inFront(paints.make("picture")));
        this.material.useAlphaFromDiffuseTexture = true;
        this.material.allowShaderHotSwapping = false;
        this.mesh.material = this.material;
    }

    paint(width: number, height: number, draw: (canvas: CanvasRenderingContext2D) => void): void {
        const density = this.page.defaultView?.devicePixelRatio ?? 1;
        const scale = Math.min(MOST_IMAGE_PIXELS, Math.max(FEWEST_IMAGE_PIXELS, density));
        const wide = Math.max(1, Math.ceil(width * scale));
        const high = Math.max(1, Math.ceil(height * scale));
        const size = this.texture?.getSize();
        if (!this.texture || size?.width !== wide || size.height !== high) {
            this.texture?.dispose();
            this.texture = this.newTexture(wide, high);
        }
        const pen = this.texture.getContext() as CanvasRenderingContext2D;
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, wide, high);
        pen.setTransform(scale, 0, 0, scale, 0, 0);
        pen.save();
        draw(pen);
        pen.restore();
        this.texture.update(true);
    }

    place({ center, across, up, alpha, order }: SceneImagePlace): void {
        this.mesh.isVisible = alpha > LEAST_ALPHA && this.texture !== undefined;
        this.across.fromArray(across);
        this.up.fromArray(up);
        this.center.fromArray(center);
        BABYLON.Vector3.CrossToRef(this.across, this.up, this.out).normalize();
        BABYLON.Matrix.FromXYZAxesToRef(this.across, this.up, this.out, this.matrix);
        this.matrix.setTranslation(this.center);
        this.mesh.freezeWorldMatrix(this.matrix);
        this.material.alpha = alpha;
        this.mesh.alphaIndex = order;
    }

    hide(): void {
        this.mesh.isVisible = false;
    }

    dispose(): void {
        this.texture?.dispose();
        this.material.dispose();
        this.own.remove(this.mesh);
    }

    private newTexture(width: number, height: number): BABYLON.DynamicTexture {
        const texture = new BABYLON.DynamicTexture("scene controls picture", { width, height }, this.own.scene, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE);
        texture.hasAlpha = true;
        texture.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
        texture.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
        this.material.diffuseTexture = texture;
        return texture;
    }
}
