import * as BABYLON from "@babylonjs/core";
import { LEAST_EXPOSURE, LOST_IN_TONES } from "./scene-controls.constants";

export class ScenePaints {
    private readonly processing = new BABYLON.ImageProcessingConfiguration();
    private readonly brightness = BABYLON.Color3.White();

    constructor(private readonly scene: BABYLON.Scene) {
        this.followScene();
    }

    get tonedLater(): boolean {
        const { isEnabled, applyByPostProcess } = this.scene.imageProcessingConfiguration;
        return isEnabled && applyByPostProcess;
    }

    followScene(): void {
        const later = this.tonedLater;
        const { exposure, toneMappingEnabled } = this.scene.imageProcessingConfiguration;
        const share = later ? Math.min(1, (toneMappingEnabled ? LOST_IN_TONES : 1) / Math.max(LEAST_EXPOSURE, exposure)) : 1;
        this.brightness.set(share, share, share).toGammaSpaceToRef(this.brightness);
        if (this.processing.isEnabled !== later || this.processing.applyByPostProcess !== later) {
            this.processing.isEnabled = later;
            this.processing.applyByPostProcess = later;
        }
    }

    make(name: string): BABYLON.StandardMaterial {
        const material = new BABYLON.StandardMaterial(`scene controls ${name}`, this.scene);
        material.doNotSerialize = true;
        material.disableLighting = true;
        material.emissiveColor = this.brightness;
        material.disableDepthWrite = true;
        material.fogEnabled = false;
        material.backFaceCulling = false;
        material.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
        material.imageProcessingConfiguration = this.processing;
        return material;
    }

    inFront(material: BABYLON.StandardMaterial): BABYLON.StandardMaterial {
        material.depthFunction = BABYLON.Constants.ALWAYS;
        return material;
    }

    behind(material: BABYLON.StandardMaterial): BABYLON.StandardMaterial {
        material.depthFunction = this.scene.getEngine().useReverseDepthBuffer ? BABYLON.Constants.LESS : BABYLON.Constants.GREATER;
        return material;
    }
}
