import * as pc from "playcanvas";
import { BEHIND_OBJECTS, LEAST_EXPOSURE, LOST_IN_TONES, OWN_NAME, PLAIN_TONES } from "./scene-controls.constants";

const isDrawnAsLight = (pass: pc.FramePass): boolean =>
    ("gammaCorrection" in pass && pass.gammaCorrection === pc.GAMMA_NONE) || pass.beforePasses.some(isDrawnAsLight);

const tonesOf = (pass: pc.FramePass): number[] =>
    pass instanceof pc.FramePassCameraFrame && pass.composePass ? [pass.composePass.toneMapping] : [];

export class ScenePaints {
    private readonly tonedAlong = new Set<pc.StandardMaterial>();
    private brightness = 1;

    constructor(private readonly app: pc.AppBase, private readonly camera: pc.Entity) {
        this.follow();
    }

    get mixesLight(): boolean {
        const { camera } = this.camera;
        const target = camera?.renderTarget ?? this.app.graphicsDevice.backBuffer;
        return camera !== undefined && (camera.gammaCorrection !== pc.GAMMA_SRGB || this.isClearedAsLight || target?.isColorBufferSrgb(0) === true);
    }

    get isClearedAsLight(): boolean {
        return this.camera.camera?.framePasses.some(isDrawnAsLight) === true;
    }

    private get exposure(): number {
        const { scene } = this.app;
        const { camera } = this.camera.camera!;
        return (scene.physicalUnits ? camera.getExposure() : scene.exposure) * camera.exposureScale;
    }

    follow(): void {
        const [tones] = this.camera.camera?.framePasses.flatMap(tonesOf) ?? [];
        const kept = tones === undefined || PLAIN_TONES.includes(tones) ? 1 : LOST_IN_TONES;
        const brightness = tones === undefined || tones === pc.TONEMAP_NONE ? 1 : kept / Math.max(LEAST_EXPOSURE, this.exposure);
        if (brightness !== this.brightness) {
            this.brightness = brightness;
            this.tonedAlong.forEach((material) => {
                material.emissiveIntensity = brightness;
                material.update();
            });
        }
    }

    plain(name: string): pc.StandardMaterial {
        const material = new pc.StandardMaterial();
        material.name = `${OWN_NAME} ${name}`;
        material.diffuse.set(0, 0, 0);
        material.emissive.set(1, 1, 1);
        material.useLighting = false;
        material.useFog = false;
        material.useSkybox = false;
        material.useTonemap = false;
        material.blendType = pc.BLEND_NORMAL;
        material.cull = pc.CULLFACE_NONE;
        material.depthWrite = false;
        return material;
    }

    bright(name: string): pc.StandardMaterial {
        const material = this.plain(name);
        material.emissiveIntensity = this.brightness;
        this.tonedAlong.add(material);
        return material;
    }

    behind(material: pc.StandardMaterial): pc.StandardMaterial {
        material.depthFunc = pc.FUNC_GREATER;
        material.opacity = BEHIND_OBJECTS;
        return material;
    }

    inFront(material: pc.StandardMaterial): pc.StandardMaterial {
        material.depthTest = false;
        return material;
    }

    free(material: pc.StandardMaterial): void {
        this.tonedAlong.delete(material);
        material.destroy();
    }
}
