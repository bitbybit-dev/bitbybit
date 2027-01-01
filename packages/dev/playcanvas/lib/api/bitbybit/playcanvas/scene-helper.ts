import * as pc from "playcanvas";
import type { InitPlayCanvasResult, PlayCanvasOrbitCameraController } from "../../inputs/playcanvas-scene-helper-inputs";
import { PlayCanvasScene } from "../../inputs/playcanvas-scene-helper-inputs";
import { PlayCanvasCamera } from "../../inputs/playcanvas-camera-inputs";
import { resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../../resolved-inputs";
import { newOrbitCameraController } from "./orbit-camera-controller";
import type { Base } from "../../inputs/base-inputs";
import { CHANNEL_MAX, HEXADECIMAL } from "@bitbybit-dev/core/lib/api/draw-numbers.constants";
import { FARTHEST_CAMERA_PER_SIZE, LIGHT_DIRECTION, LIGHT_HEIGHT_PER_SIZE, LIGHT_OFFSET_PER_SIZE, NEAREST_CAMERA_PER_SIZE, SHADOW_BIAS_PER_SIZE, SHADOW_NORMAL_BIAS_PER_SIZE, SHADOW_REACH_PER_SIZE, VIEW_DEPTH_PER_SIZE } from "./scene-helper.constants";

/**
 * Helper function to initialize a basic PlayCanvas scene with lights, shadows, and optional ground plane.
 * This provides a quick setup for common use cases while remaining fully customizable.
 * 
 * @param inputs Configuration options for the scene
 * @returns Object containing the app, scene, lights, ground, and dispose function
 * 
 * @example
 * ```typescript
 * import { initPlayCanvas, PlayCanvasScene } from "@bitbybit-dev/playcanvas";
 * 
 * // Basic usage with defaults
 * const { app, scene } = initPlayCanvas();
 * 
 * // Custom configuration
 * const options = new PlayCanvasScene.InitPlayCanvasDto();
 * options.sceneSize = 500;
 * options.enableGround = true;
 * options.enableShadows = true;
 * const { app, scene, directionalLight } = initPlayCanvas(options);
 * ```
 */
export function initPlayCanvas(inputs?: PlayCanvasScene.InitPlayCanvasDto): InitPlayCanvasResult {
    const config = resolveDto(PlayCanvasScene.InitPlayCanvasDto, inputs) as Resolved.PlayCanvasScene.InitPlayCanvasDto;

    let canvas: HTMLCanvasElement;
    if (config.canvasId) {
        const existingCanvas = document.getElementById(config.canvasId) as HTMLCanvasElement;
        if (!existingCanvas) {
            throw new Error(`Canvas with id "${config.canvasId}" not found`);
        }
        canvas = existingCanvas;
    } else {
        canvas = document.createElement("canvas");
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.style.display = "block";
        document.body.appendChild(canvas);
    }

    const app = new pc.Application(canvas, {
        graphicsDeviceOptions: {
            antialias: true,
            alpha: false,
        },
        mouse: new pc.Mouse(canvas),
        touch: new pc.TouchDevice(canvas),
    });

    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    
    app.graphicsDevice.maxPixelRatio = window.devicePixelRatio;
    
    const scene = new pc.Entity("scene");
    app.root.addChild(scene);

    const bgColor = hexToRgb(config.backgroundColor);

    const lightHeight = config.sceneSize * LIGHT_HEIGHT_PER_SIZE;
    const lightOffset = config.sceneSize * LIGHT_OFFSET_PER_SIZE;

    const ambientColor = hexToRgb(config.ambientLightColor);
    app.scene.ambientLight = new pc.Color(
        ambientColor.r * config.ambientLightIntensity,
        ambientColor.g * config.ambientLightIntensity,
        ambientColor.b * config.ambientLightIntensity
    );

    const directionalLight = new pc.Entity("directionalLight");
    const lightColor = hexToRgb(config.directionalLightColor);

    const scaledShadowBias = SHADOW_BIAS_PER_SIZE * config.sceneSize;
    const scaledNormalOffsetBias = SHADOW_NORMAL_BIAS_PER_SIZE * config.sceneSize;

    directionalLight.addComponent("light", {
        type: "directional",
        color: new pc.Color(lightColor.r, lightColor.g, lightColor.b),
        intensity: config.directionalLightIntensity,
        castShadows: config.enableShadows,
        shadowResolution: config.shadowMapSize,
        shadowDistance: config.sceneSize * SHADOW_REACH_PER_SIZE,
        shadowBias: scaledShadowBias,
        normalOffsetBias: scaledNormalOffsetBias,
        numCascades: 4,
        cascadeDistribution: 0.5,
    });
    directionalLight.setPosition(lightOffset, lightHeight, lightOffset);
    directionalLight.setEulerAngles(...LIGHT_DIRECTION);
    scene.addChild(directionalLight);

    let ground: pc.Entity | null = null;
    if (config.enableGround) {
        const groundSize = config.sceneSize * config.groundScaleFactor;
        ground = new pc.Entity("ground");
        ground.addComponent("render", {
            type: "plane",
        });
        ground.setLocalScale(groundSize, 1, groundSize);
        ground.setPosition(
            config.groundCenter[0],
            config.groundCenter[1],
            config.groundCenter[2]
        );

        const groundMaterial = new pc.StandardMaterial();
        const groundColor = hexToRgb(config.groundColor);
        groundMaterial.diffuse = new pc.Color(groundColor.r, groundColor.g, groundColor.b);
        groundMaterial.opacity = config.groundOpacity;
        if (config.groundOpacity < 1) {
            groundMaterial.blendType = pc.BLEND_NORMAL;
        }
        groundMaterial.update();

        const meshInstances = ground.render?.meshInstances;
        if (meshInstances) {
            for (const mi of meshInstances) {
                mi.material = groundMaterial;
            }
        }

        scene.addChild(ground);
    }

    let orbitCamera: PlayCanvasOrbitCameraController | null = null;
    if (config.enableOrbitCamera) {
        const camOpts = resolveDto(PlayCanvasCamera.OrbitCameraDto, config.orbitCameraOptions) as Resolved.PlayCanvasCamera.OrbitCameraDto;

        const userProvidedCameraOptions = config.orbitCameraOptions !== undefined;
        const effectiveDistance = userProvidedCameraOptions ? camOpts.distance : config.sceneSize * Math.sqrt(2);
        const effectiveDistanceMin = userProvidedCameraOptions ? camOpts.distanceMin : config.sceneSize * NEAREST_CAMERA_PER_SIZE;
        const effectiveDistanceMax = userProvidedCameraOptions ? camOpts.distanceMax : config.sceneSize * FARTHEST_CAMERA_PER_SIZE;

        const cameraEntity = new pc.Entity("OrbitCamera");
        cameraEntity.addComponent("camera", {
            clearColor: new pc.Color(bgColor.r, bgColor.g, bgColor.b, 1),
            fov: 70,
            nearClip: 0.1,
            farClip: config.sceneSize * VIEW_DEPTH_PER_SIZE,
        });
        scene.addChild(cameraEntity);

        orbitCamera = newOrbitCameraController(app, cameraEntity, {
            autoRender: camOpts.autoRender,
            distanceMax: effectiveDistanceMax,
            distanceMin: effectiveDistanceMin,
            pitchAngleMax: camOpts.pitchAngleMax,
            pitchAngleMin: camOpts.pitchAngleMin,
            inertiaFactor: camOpts.inertiaFactor,
            focusEntity: camOpts.focusEntity || null,
            frameOnStart: camOpts.frameOnStart,
            pivotPoint: camOpts.pivotPoint,
            distance: effectiveDistance,
            pitch: camOpts.pitch,
            yaw: camOpts.yaw,
            orbitSensitivity: camOpts.orbitSensitivity,
            distanceSensitivity: camOpts.distanceSensitivity,
        });
    }

    const onWindowResize = (): void => {
        app.resizeCanvas();
    };
    window.addEventListener("resize", onWindowResize, false);

    app.start();

    const dispose = (): void => {
        window.removeEventListener("resize", onWindowResize);

        if (orbitCamera) {
            orbitCamera.destroy();
        }

        if (ground) {
            const meshInstances = ground.render?.meshInstances;
            if (meshInstances) {
                for (const mi of meshInstances) {
                    mi.material?.destroy();
                }
            }
            ground.destroy();
        }

        directionalLight.destroy();
        scene.destroy();

        app.destroy();

        if (!config.canvasId && canvas.parentNode) {
            canvas.parentNode.removeChild(canvas);
        }
    };

    return {
        app,
        scene,
        directionalLight,
        ground,
        orbitCamera,
        dispose
    };
}

function hexToRgb(hex: string): Base.ColorRGB {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    if (result) {
        return {
            r: parseInt(result[1]!, HEXADECIMAL) / CHANNEL_MAX,
            g: parseInt(result[2]!, HEXADECIMAL) / CHANNEL_MAX,
            b: parseInt(result[3]!, HEXADECIMAL) / CHANNEL_MAX
        };
    }
    return { r: 0.1, g: 0.1, b: 0.1 };
}
