import type { SceneImage, SceneImagePlace } from "@bitbybit-dev/core";
import * as pc from "playcanvas";
import { FEWEST_IMAGE_PIXELS, IMAGE_ORDER, LEAST_ALPHA, MOST_IMAGE_PIXELS, OWN_NAME, SHARPNESS_ASLANT } from "./scene-controls.constants";
import type { SceneOwnLayer } from "./scene-own-layer";
import type { ScenePaints } from "./scene-paints";

export class ScenePicture implements SceneImage {
    private readonly canvas: HTMLCanvasElement;
    private readonly pen: CanvasRenderingContext2D | null;
    private readonly material: pc.StandardMaterial;
    private readonly instance: pc.MeshInstance;
    private readonly node = new pc.GraphNode(`${OWN_NAME} image`);
    private readonly across = new pc.Vec3();
    private readonly up = new pc.Vec3();
    private readonly out = new pc.Vec3();
    private readonly turn = new pc.Mat4();
    private texture: pc.Texture | undefined;

    constructor(private readonly square: pc.Mesh, private readonly page: Document, private readonly layer: SceneOwnLayer, private readonly paints: ScenePaints) {
        this.canvas = page.createElement("canvas");
        this.pen = this.canvas.getContext("2d");
        this.material = paints.inFront(paints.bright("image"));
        this.instance = new pc.MeshInstance(square, this.material, this.node);
        this.instance.visible = false;
        layer.add(this.instance, IMAGE_ORDER);
    }

    paint(width: number, height: number, draw: (canvas: CanvasRenderingContext2D) => void): void {
        const { canvas, pen } = this;
        if (!pen) {
            return;
        }
        const density = this.page.defaultView?.devicePixelRatio ?? 1;
        const scale = Math.min(MOST_IMAGE_PIXELS, Math.max(FEWEST_IMAGE_PIXELS, density));
        const wide = Math.max(1, Math.ceil(width * scale));
        const high = Math.max(1, Math.ceil(height * scale));
        if (wide !== canvas.width || high !== canvas.height) {
            canvas.width = wide;
            canvas.height = high;
            this.texture?.destroy();
            this.texture = undefined;
        }
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, wide, high);
        pen.setTransform(scale, 0, 0, scale, 0, 0);
        pen.save();
        draw(pen);
        pen.restore();
        this.texture ??= this.newTexture(wide, high);
        this.texture.setSource(canvas);
    }

    place({ center, across, up, alpha, order }: SceneImagePlace): void {
        const { node, instance, material } = this;
        instance.visible = alpha > LEAST_ALPHA && this.texture !== undefined;
        if (!instance.visible) {
            return;
        }
        this.across.set(...across);
        this.up.set(...up);
        node.setLocalScale(this.across.length(), this.up.length(), 1);
        this.across.normalize();
        this.up.normalize();
        this.out.cross(this.across, this.up);
        this.turn.data.set([this.across.x, this.across.y, this.across.z, 0, this.up.x, this.up.y, this.up.z, 0, this.out.x, this.out.y, this.out.z, 0]);
        node.setLocalRotation(new pc.Quat().setFromMat4(this.turn));
        node.setLocalPosition(...center);
        node.getWorldTransform();
        instance.drawOrder = IMAGE_ORDER + order;
        if (material.opacity !== alpha) {
            material.opacity = alpha;
            material.update();
        }
    }

    hide(): void {
        this.instance.visible = false;
    }

    dispose(): void {
        this.layer.remove(this.instance);
        this.paints.free(this.material);
        this.texture?.destroy();
    }

    private newTexture(width: number, height: number): pc.Texture {
        const texture = new pc.Texture(this.square.device, {
            name: this.material.name, width, height, format: pc.PIXELFORMAT_SRGBA8, mipmaps: false, flipY: false, anisotropy: SHARPNESS_ASLANT,
            minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
        });
        this.material.emissiveMap = texture;
        this.material.opacityMap = texture;
        this.material.opacityMapChannel = "a";
        this.material.update();
        return texture;
    }
}
