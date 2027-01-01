import type { SceneImage, SceneImagePlace } from "@bitbybit-dev/core";
import * as THREEJS from "three";
import { FEWEST_IMAGE_PIXELS, IMAGE_ORDER, LEAST_ALPHA, MOST_IMAGE_PIXELS, SHARPNESS_ASLANT } from "./scene-controls.constants";
import { markAsOurs } from "./scene-objects";

export class ScenePicture implements SceneImage {
    private readonly canvas: HTMLCanvasElement;
    private readonly pen: CanvasRenderingContext2D | null;
    private readonly material = new THREEJS.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREEJS.DoubleSide, fog: false, forceSinglePass: true });
    private readonly mesh: THREEJS.Mesh;
    private readonly across = new THREEJS.Vector3();
    private readonly up = new THREEJS.Vector3();
    private readonly out = new THREEJS.Vector3();
    private texture: THREEJS.CanvasTexture | undefined;

    constructor(square: THREEJS.BufferGeometry, parent: THREEJS.Object3D, page: Document, brightness: THREEJS.Color) {
        this.material.color = brightness;
        this.canvas = page.createElement("canvas");
        this.pen = this.canvas.getContext("2d");
        this.mesh = markAsOurs(new THREEJS.Mesh(square, this.material), parent.layers);
        this.mesh.visible = false;
        parent.add(this.mesh);
    }

    paint(width: number, height: number, draw: (canvas: CanvasRenderingContext2D) => void): void {
        const { canvas, pen } = this;
        if (!pen) {
            return;
        }
        const density = canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1;
        const scale = Math.min(MOST_IMAGE_PIXELS, Math.max(FEWEST_IMAGE_PIXELS, density));
        const wide = Math.max(1, Math.ceil(width * scale));
        const high = Math.max(1, Math.ceil(height * scale));
        if (wide !== canvas.width || high !== canvas.height) {
            canvas.width = wide;
            canvas.height = high;
            this.texture?.dispose();
            this.texture = undefined;
        }
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, wide, high);
        pen.setTransform(scale, 0, 0, scale, 0, 0);
        pen.save();
        draw(pen);
        pen.restore();
        this.texture ??= this.newTexture();
        this.texture.needsUpdate = true;
    }

    place({ center, across, up, alpha, order }: SceneImagePlace): void {
        this.mesh.visible = alpha > LEAST_ALPHA && this.texture !== undefined;
        this.across.fromArray(across);
        this.up.fromArray(up);
        this.out.crossVectors(this.across, this.up).normalize();
        this.mesh.matrixWorld.makeBasis(this.across, this.up, this.out).setPosition(center[0], center[1], center[2]);
        this.material.opacity = alpha;
        this.mesh.renderOrder = IMAGE_ORDER + order;
    }

    hide(): void {
        this.mesh.visible = false;
    }

    dispose(): void {
        this.texture?.dispose();
        this.material.dispose();
        this.mesh.removeFromParent();
    }

    private newTexture(): THREEJS.CanvasTexture {
        const texture = new THREEJS.CanvasTexture(this.canvas);
        texture.colorSpace = THREEJS.SRGBColorSpace;
        texture.anisotropy = SHARPNESS_ASLANT;
        texture.generateMipmaps = false;
        texture.minFilter = THREEJS.LinearFilter;
        this.material.map = texture;
        this.material.needsUpdate = true;
        return texture;
    }
}
