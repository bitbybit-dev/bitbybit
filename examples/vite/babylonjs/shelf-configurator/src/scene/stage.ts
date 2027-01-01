import { Color3, DefaultRenderingPipeline, ImageProcessingConfiguration, ShadowGenerator } from "@babylonjs/core";
import type { Camera, DirectionalLight, Scene } from "@babylonjs/core";
import { Inputs, initBabylonJS } from "@bitbybit-dev/babylonjs";
import type { Stage } from "./scene-types";

const SCENE_SIZE = 640;
const TARGET: [number, number, number] = [0, 108, -18];
const DISTANCE = 470;
const SAMPLES = 4;

function cameraOptions(): Inputs.BabylonCamera.ArcRotateCameraDto {
    const camera = new Inputs.BabylonCamera.ArcRotateCameraDto();
    camera.radius = DISTANCE;
    camera.target = TARGET;
    camera.alpha = -76;
    camera.beta = 90;
    camera.lowerBetaLimit = 50;
    camera.upperBetaLimit = 94;
    camera.lowerAlphaLimit = -150;
    camera.upperAlphaLimit = -30;
    camera.lowerRadiusLimit = 90;
    camera.upperRadiusLimit = 600;
    camera.wheelPrecision = 1.2;
    camera.panningSensibility = 14;
    camera.maxZ = 4000;
    return camera;
}

function softShadows(sun: DirectionalLight): ShadowGenerator {
    const shadows = new ShadowGenerator(4096, sun);
    shadows.useContactHardeningShadow = true;
    shadows.contactHardeningLightSizeUVRatio = 0.012;
    shadows.filteringQuality = ShadowGenerator.QUALITY_LOW;
    shadows.bias = 0.0006;
    shadows.normalBias = 0.3;
    return shadows;
}

function picture(scene: Scene, camera: Camera): DefaultRenderingPipeline {
    const pipeline = new DefaultRenderingPipeline("picture", true, scene, [camera]);
    pipeline.samples = SAMPLES;
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 1.1;
    pipeline.bloomWeight = 0.22;
    pipeline.bloomKernel = 96;
    pipeline.bloomScale = 0.5;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL;
    pipeline.imageProcessing.contrast = 1.12;
    pipeline.imageProcessing.exposure = 1;
    pipeline.imageProcessing.vignetteEnabled = true;
    pipeline.imageProcessing.vignetteWeight = 1.6;
    pipeline.imageProcessing.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
    return pipeline;
}

export function openStage(canvasId: string): Stage {
    const options = new Inputs.BabylonJSScene.InitBabylonJSDto();
    options.canvasId = canvasId;
    options.sceneSize = SCENE_SIZE;
    options.enableGround = false;
    options.enableShadows = false;
    options.hemisphereLightIntensity = 0;
    options.backgroundColor = "#0e0d0c";
    options.arcRotateCameraOptions = cameraOptions();
    const { scene, arcRotateCamera: camera, hemisphericLight, directionalLight: sun, startRenderLoop } = initBabylonJS(options);
    if (!camera) {
        throw new Error("The stage has no camera");
    }
    hemisphericLight.dispose();
    camera.minZ = 20;
    sun.specular = new Color3(1, 1, 1);
    sun.autoCalcShadowZBounds = true;
    const shadows = softShadows(sun);
    startRenderLoop();
    return { scene, camera, sun, shadows, pipeline: picture(scene, camera) };
}
