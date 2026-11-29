import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { Context } from "../../context";
import { BabylonScene } from "./scene";
import * as Inputs from "../../inputs";
import type { Inputs as BaseInputs } from "@bitbybit-dev/base";

const A_COLOUR = "#ff0000";
const A_POSITION: Inputs.Base.Point3 = [1, 2, 3];
const A_DIRECTION: Inputs.Base.Vector3 = [0, -1, 0];
const MANY = 20;
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
const READY_WAIT_MS = 1000;

describe("BabylonScene", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;
    let context: Context;
    let sceneService: BabylonScene;
    let canvas: HTMLCanvasElement;

    const pointLight = (adjust: (inputs: Inputs.BabylonScene.PointLightDto) => void = () => undefined): Inputs.BabylonScene.PointLightDto => {
        const inputs = new Inputs.BabylonScene.PointLightDto(A_POSITION, 1, A_COLOUR, A_COLOUR, 0.1, 512, false);
        adjust(inputs);
        return inputs;
    };

    const directionalLight = (adjust: (inputs: Inputs.BabylonScene.DirectionalLightDto) => void = () => undefined): Inputs.BabylonScene.DirectionalLightDto => {
        const inputs = new Inputs.BabylonScene.DirectionalLightDto(A_DIRECTION, 1, A_COLOUR, A_COLOUR, 512, false);
        adjust(inputs);
        return inputs;
    };

    const madeWithItsTextures = <T>(make: () => T): { made: T; textures: BABYLON.BaseTexture[] } => {
        const before = scene.textures.slice();
        const made = make();
        return { made, textures: scene.textures.filter(texture => !before.includes(texture)) };
    };

    const stillLoaded = (textures: BABYLON.BaseTexture[]): boolean[] => textures.map(texture => scene.textures.includes(texture) && texture.getInternalTexture() !== null);

    const wear = (mesh: BABYLON.Mesh, texture: BABYLON.BaseTexture, slot: "diffuseTexture" | "reflectionTexture"): void => {
        const material = mesh.material as BABYLON.StandardMaterial;
        material[slot] = texture;
    };

    beforeEach(() => {
        canvas = document.createElement("canvas");
        document.body.appendChild(canvas);
        engine = new BABYLON.NullEngine();
        vi.spyOn(engine, "getRenderingCanvas").mockReturnValue(canvas);
        scene = new BABYLON.Scene(engine);
        scene.metadata = { shadowGenerators: [] };
        new BABYLON.ArcRotateCamera("Camera", 0, 0, 10, BABYLON.Vector3.Zero(), scene);
        new BABYLON.TransformNode("root", scene);
        context = new Context();
        context.scene = scene;
        sceneService = new BabylonScene(context);
    });

    afterEach(() => {
        scene.dispose();
        engine.dispose();
        canvas.remove();
        vi.restoreAllMocks();
    });

    describe("getScene", () => {
        it("should hand back the scene the context holds", () => {
            expect(sceneService.getScene()).toBe(scene);
        });
    });

    describe("setAndAttachScene", () => {
        it("should take the scene it was given as the one in use", () => {
            // Arrange
            const other = new BABYLON.Scene(engine);

            // Act
            const result = sceneService.setAndAttachScene(new Inputs.BabylonScene.SceneDto(other));

            // Assert
            expect(result).toBe(other);
            expect(context.scene).toBe(other);
        });

        it("should give the new scene somewhere to record its shadow generators", () => {
            // Arrange
            const other = new BABYLON.Scene(engine);

            // Act
            sceneService.setAndAttachScene(new Inputs.BabylonScene.SceneDto(other));

            // Assert
            expect(other.metadata).toEqual({ shadowGenerators: [] });
        });
    });

    describe("activateCamera", () => {
        it("should make the camera it was given the active one", () => {
            // Arrange
            const camera = new BABYLON.FreeCamera("second", BABYLON.Vector3.Zero(), scene);

            // Act
            sceneService.activateCamera(new Inputs.BabylonScene.ActiveCameraDto(camera));

            // Assert
            expect(scene.activeCamera).toBe(camera);
        });
    });

    describe("useRightHandedSystem", () => {
        it("should switch the scene to a right handed system", () => {
            // Act
            sceneService.useRightHandedSystem(new Inputs.BabylonScene.UseRightHandedSystemDto(true));

            // Assert
            expect(scene.useRightHandedSystem).toBe(true);
        });
    });

    describe("drawPointLight", () => {
        it("should add a light to the scene at the position it was given", () => {
            // Act
            const light = sceneService.drawPointLight(pointLight());

            // Assert
            expect(light.position.asArray()).toEqual(A_POSITION);
            expect(scene.lights).toContain(light);
        });

        it("should give the light the colour and intensity it was asked for", () => {
            // Act
            const light = sceneService.drawPointLight(pointLight((inputs) => { inputs.intensity = 3; }));

            // Assert
            expect(light.intensity).toBe(3);
            expect(light.diffuse.toHexString()).toBe("#FF0000");
        });

        it("should not cast shadows unless it was asked to", () => {
            // Act
            sceneService.drawPointLight(pointLight());

            // Assert
            expect(sceneService.getShadowGenerators()).toEqual([]);
        });

        it("should build a shadow generator when it was asked to cast shadows", () => {
            // Act
            sceneService.drawPointLight(pointLight((inputs) => { inputs.enableShadows = true; }));

            // Assert
            expect(sceneService.getShadowGenerators()).toHaveLength(1);
        });

        it("should give the shadow generator the settings it was given", () => {
            // Act
            sceneService.drawPointLight(pointLight((inputs) => {
                inputs.enableShadows = true;
                inputs.shadowDarkness = 0.4;
                inputs.shadowBias = 0.002;
            }));
            const [generator] = sceneService.getShadowGenerators();

            // Assert
            expect(generator!.darkness).toBe(0.4);
            expect(generator!.bias).toBe(0.002);
        });

        it("should let shadows fall through transparent surfaces when asked", () => {
            // Act
            sceneService.drawPointLight(pointLight((inputs) => {
                inputs.enableShadows = true;
                inputs.transparencyShadow = true;
            }));
            const [generator] = sceneService.getShadowGenerators();

            // Assert
            expect(generator!.transparencyShadow).toBe(true);
        });
    });

    describe("drawPointLightNoReturn", () => {
        it("should add the light without handing it back", () => {
            // Act
            const result = sceneService.drawPointLightNoReturn(pointLight());

            // Assert
            expect(result).toBeUndefined();
            expect(scene.lights).toHaveLength(1);
        });
    });

    describe("drawDirectionalLight", () => {
        it("should add a light pointing the way it was given", () => {
            // Act
            const light = sceneService.drawDirectionalLight(directionalLight());

            // Assert
            expect(light.direction.asArray()).toEqual(A_DIRECTION);
            expect(scene.lights).toContain(light);
        });

        it("should build a shadow generator when it was asked to cast shadows", () => {
            // Act
            sceneService.drawDirectionalLight(directionalLight((inputs) => { inputs.enableShadows = true; }));

            // Assert
            expect(sceneService.getShadowGenerators()).toHaveLength(1);
        });
    });

    describe("drawDirectionalLightNoReturn", () => {
        it("should add the light without handing it back", () => {
            // Act
            const result = sceneService.drawDirectionalLightNoReturn(directionalLight());

            // Assert
            expect(result).toBeUndefined();
            expect(scene.lights).toHaveLength(1);
        });
    });

    describe("getShadowGenerators", () => {
        it("should give none for a scene that records none", () => {
            // Arrange
            scene.metadata = undefined;

            // Act & Assert
            expect(sceneService.getShadowGenerators()).toEqual([]);
        });
    });

    describe("getActiveCamera", () => {
        it("should hand back the camera the scene is looking through", () => {
            expect(sceneService.getActiveCamera()).toBe(scene.activeCamera);
        });
    });

    describe("adjustActiveArcRotateCamera", () => {
        const configuration = (adjust: (inputs: Inputs.BabylonScene.CameraConfigurationDto) => void = () => undefined): Inputs.BabylonScene.CameraConfigurationDto => {
            const inputs = new Inputs.BabylonScene.CameraConfigurationDto([0, 10, 20], [0, 0, 0]);
            adjust(inputs);
            return inputs;
        };

        it("should stand the camera where it was told and point it where it was told", () => {
            // Act
            sceneService.adjustActiveArcRotateCamera(configuration());
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;

            // Assert
            expect(camera.position.asArray()).toEqual([0, 10, 20]);
            expect(camera.target.asArray()).toEqual([0, 0, 0]);
        });

        it("should set the radius to the distance between the two", () => {
            // Act
            sceneService.adjustActiveArcRotateCamera(configuration());
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;

            // Assert
            expect(camera.radius).toBeCloseTo(Math.sqrt(500), 5);
        });

        it("should take the radius limits it was given", () => {
            // Act
            sceneService.adjustActiveArcRotateCamera(configuration((inputs) => {
                inputs.lowerRadiusLimit = 2;
                inputs.upperRadiusLimit = 50;
            }));
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;

            // Assert
            expect(camera.lowerRadiusLimit).toBe(2);
            expect(camera.upperRadiusLimit).toBe(50);
        });

        it("should take the angle limits it was given, in radians", () => {
            // Act
            sceneService.adjustActiveArcRotateCamera(configuration((inputs) => {
                inputs.lowerAlphaLimit = -90;
                inputs.upperAlphaLimit = 90;
                inputs.lowerBetaLimit = 10;
                inputs.upperBetaLimit = 170;
            }));
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;

            // Assert
            expect(camera.lowerAlphaLimit).toBeCloseTo(-Math.PI / 2, 5);
            expect(camera.upperAlphaLimit).toBeCloseTo(Math.PI / 2, 5);
            expect(camera.lowerBetaLimit).toBeCloseTo(10 * Math.PI / 180, 5);
            expect(camera.upperBetaLimit).toBeCloseTo(170 * Math.PI / 180, 5);
        });

        it("should turn a negative angle into the negative radians it names", () => {
            // Act
            sceneService.adjustActiveArcRotateCamera(configuration((inputs) => { inputs.lowerAlphaLimit = -90; }));
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;

            // Assert
            expect(camera.lowerAlphaLimit).toBeCloseTo(-Math.PI / 2, 5);
        });

        it("should take the sensitivities and the far plane it was given", () => {
            // Act
            sceneService.adjustActiveArcRotateCamera(configuration((inputs) => {
                inputs.angularSensibilityX = 500;
                inputs.angularSensibilityY = 600;
                inputs.panningSensibility = 700;
                inputs.wheelPrecision = 8;
                inputs.maxZ = 5000;
            }));
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;

            // Assert
            expect(camera.angularSensibilityX).toBe(500);
            expect(camera.angularSensibilityY).toBe(600);
            expect(camera.panningSensibility).toBe(700);
            expect(camera.wheelPrecision).toBe(8);
            expect(camera.maxZ).toBe(5000);
        });

        it("should take the near plane it was given", () => {
            // Act
            sceneService.adjustActiveArcRotateCamera(configuration((inputs) => {
                inputs.maxZ = 3000;
                inputs.minZ = 1;
            }));
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;

            // Assert
            expect([camera.minZ, camera.maxZ]).toEqual([1, 3000]);
        });

        it("should keep the camera's own near plane when none was given", () => {
            // Arrange
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;
            camera.minZ = 0.25;

            // Act
            sceneService.adjustActiveArcRotateCamera(configuration());

            // Assert
            expect(camera.minZ).toBe(0.25);
        });

        it("should leave a limit alone when none was given", () => {
            // Arrange
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;
            camera.lowerRadiusLimit = 3;

            // Act
            sceneService.adjustActiveArcRotateCamera(configuration());

            // Assert
            expect(camera.lowerRadiusLimit).toBe(3);
        });

        it("should set a beta limit, a sensitivity or the far plane left out to its default rather than keep the camera's own", () => {
            // Arrange
            const camera = scene.getCameraByName("Camera") as BABYLON.ArcRotateCamera;
            camera.upperBetaLimit = 0.5;
            camera.panningSensibility = 5;
            camera.wheelPrecision = 8;
            camera.maxZ = 5000;

            // Act
            sceneService.adjustActiveArcRotateCamera({ position: [0, 10, 20], lookAt: [0, 0, 0] });

            // Assert
            expect(camera.upperBetaLimit).toBeCloseTo(179 * Math.PI / 180, 9);
            expect(camera.panningSensibility).toBe(1000);
            expect(camera.wheelPrecision).toBe(3);
            expect(camera.maxZ).toBe(1000);
        });
    });

    describe("the pointer callbacks", () => {
        it("should hand the scene the function to call on a press", () => {
            // Arrange
            const inputs = new Inputs.BabylonScene.PointerDto();
            inputs.statement_update = () => undefined;

            // Act
            sceneService.onPointerDown(inputs);

            // Assert
            expect(scene.onPointerDown).toBe(inputs.statement_update);
        });

        it("should hand the scene the function to call on a release", () => {
            // Arrange
            const inputs = new Inputs.BabylonScene.PointerDto();
            inputs.statement_update = () => undefined;

            // Act
            sceneService.onPointerUp(inputs);

            // Assert
            expect(scene.onPointerUp).toBe(inputs.statement_update);
        });

        it("should hand the scene the function to call on a move", () => {
            // Arrange
            const inputs = new Inputs.BabylonScene.PointerDto();
            inputs.statement_update = () => undefined;

            // Act
            sceneService.onPointerMove(inputs);

            // Assert
            expect(scene.onPointerMove).toBe(inputs.statement_update);
        });
    });

    describe("fog", () => {
        const fogInputs = (mode: Inputs.Base.fogModeEnum): Inputs.BabylonScene.FogDto =>
            new Inputs.BabylonScene.FogDto(mode, A_COLOUR, 0.1, 10, 100);

        it("should turn the fog off", () => {
            // Act
            sceneService.fog(fogInputs(Inputs.Base.fogModeEnum.none));

            // Assert
            expect(scene.fogMode).toBe(BABYLON.Scene.FOGMODE_NONE);
        });

        it("should set exponential fog", () => {
            // Act
            sceneService.fog(fogInputs(Inputs.Base.fogModeEnum.exponential));

            // Assert
            expect(scene.fogMode).toBe(BABYLON.Scene.FOGMODE_EXP);
        });

        it("should set squared exponential fog", () => {
            // Act
            sceneService.fog(fogInputs(Inputs.Base.fogModeEnum.exponentialSquared));

            // Assert
            expect(scene.fogMode).toBe(BABYLON.Scene.FOGMODE_EXP2);
        });

        it("should set linear fog", () => {
            // Act
            sceneService.fog(fogInputs(Inputs.Base.fogModeEnum.linear));

            // Assert
            expect(scene.fogMode).toBe(BABYLON.Scene.FOGMODE_LINEAR);
        });

        it("should take the density, the range and the colour it was given", () => {
            // Act
            sceneService.fog(fogInputs(Inputs.Base.fogModeEnum.linear));

            // Assert
            expect(scene.fogDensity).toBe(0.1);
            expect(scene.fogStart).toBe(10);
            expect(scene.fogEnd).toBe(100);
            expect(scene.fogColor.toHexString()).toBe("#FF0000");
        });
    });

    describe("backgroundColour", () => {
        it("should clear the scene to the colour it was given", () => {
            // Act
            sceneService.backgroundColour(new Inputs.BabylonScene.SceneBackgroundColourDto(A_COLOUR));

            // Assert
            expect(scene.clearColor.toHexString()).toBe("#FF0000FF");
        });

        it("should take the page's own background off the canvas", () => {
            // Arrange
            canvas.style.backgroundImage = "url(old.png)";

            // Act
            sceneService.backgroundColour(new Inputs.BabylonScene.SceneBackgroundColourDto(A_COLOUR));

            // Assert
            expect(canvas.style.backgroundImage).toBe("none");
        });
    });

    describe("the canvas backgrounds", () => {
        it("should put a css background behind a transparent canvas", () => {
            // Act
            const style = sceneService.canvasCSSBackgroundImage(new Inputs.BabylonScene.SceneCanvasCSSBackgroundImageDto("url(bricks.png)"));

            // Assert
            expect(style.backgroundImage).toBe("url(bricks.png)");
            expect(canvas.style.backgroundImage).toBe("url(\"bricks.png\")");
            expect(scene.clearColor.a).toBe(0);
        });

        it("should write a two colour linear gradient", () => {
            // Act
            const style = sceneService.twoColorLinearGradientBackground(
                new Inputs.BabylonScene.SceneTwoColorLinearGradientDto("#ff0000", "#0000ff", Inputs.Base.gradientDirectionEnum.toBottom, 0, 100));

            // Assert
            expect(style.backgroundImage).toBe("linear-gradient(to bottom, #ff0000 0%, #0000ff 100%)");
        });

        it("should write a two colour radial gradient", () => {
            // Act
            const style = sceneService.twoColorRadialGradientBackground(
                new Inputs.BabylonScene.SceneTwoColorRadialGradientDto("#ff0000", "#0000ff", Inputs.Base.gradientPositionEnum.center, 0, 100, Inputs.Base.gradientShapeEnum.circle));

            // Assert
            expect(style.backgroundImage).toBe("radial-gradient(circle at center, #ff0000 0%, #0000ff 100%)");
        });

        it("should write a gradient through every colour it was given", () => {
            // Act
            const style = sceneService.multiColorLinearGradientBackground(
                new Inputs.BabylonScene.SceneMultiColorLinearGradientDto(["#ff0000", "#00ff00", "#0000ff"], [0, 50, 100], Inputs.Base.gradientDirectionEnum.toRight));

            // Assert
            expect(style).toEqual({ backgroundImage: "linear-gradient(to right, #ff0000 0%, #00ff00 50%, #0000ff 100%)" });
        });

        it("should refuse a linear gradient whose colours and stops do not line up", () => {
            // Arrange
            vi.spyOn(console, "warn").mockImplementation(() => undefined);

            // Act
            const style = sceneService.multiColorLinearGradientBackground(
                new Inputs.BabylonScene.SceneMultiColorLinearGradientDto(["#ff0000", "#00ff00"], [0], Inputs.Base.gradientDirectionEnum.toRight));

            // Assert
            expect(style).toEqual({ error: "Colors and stops arrays must have the same length" });
        });

        it("should write a radial gradient through every colour it was given", () => {
            // Act
            const style = sceneService.multiColorRadialGradientBackground(
                new Inputs.BabylonScene.SceneMultiColorRadialGradientDto(["#ff0000", "#0000ff"], [0, 100], Inputs.Base.gradientPositionEnum.center, Inputs.Base.gradientShapeEnum.ellipse));

            // Assert
            expect(style).toEqual({ backgroundImage: "radial-gradient(ellipse at center, #ff0000 0%, #0000ff 100%)" });
        });

        it("should refuse a radial gradient whose colours and stops do not line up", () => {
            // Arrange
            vi.spyOn(console, "warn").mockImplementation(() => undefined);

            // Act
            const style = sceneService.multiColorRadialGradientBackground(
                new Inputs.BabylonScene.SceneMultiColorRadialGradientDto(["#ff0000", "#00ff00"], [0], Inputs.Base.gradientPositionEnum.center, Inputs.Base.gradientShapeEnum.circle));

            // Assert
            expect(style).toEqual({ error: "Colors and stops arrays must have the same length" });
        });

        it("should put an image behind the canvas with every setting it was given", () => {
            // Act
            const style = sceneService.canvasBackgroundImage(new Inputs.BabylonScene.SceneCanvasBackgroundImageDto(
                "bricks.png",
                Inputs.Base.backgroundRepeatEnum.noRepeat,
                Inputs.Base.backgroundSizeEnum.cover,
                Inputs.Base.gradientPositionEnum.center,
                Inputs.Base.backgroundAttachmentEnum.fixed,
                Inputs.Base.backgroundOriginClipEnum.borderBox,
                Inputs.Base.backgroundOriginClipEnum.contentBox));

            // Assert
            expect(style.backgroundImage).toBe("url(bricks.png)");
            expect(style.backgroundRepeat).toBe("no-repeat");
            expect(canvas.style.backgroundSize).toBe("cover");
        });
    });

    describe("clearAllDrawn", () => {
        it("should leave the transform nodes empty rather than holding nothing", () => {
            scene.getTransformNodeByName("root")!.dispose();

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.transformNodes).toEqual([]);
        });

        it("should take every mesh out of the scene", () => {
            // Arrange
            BABYLON.MeshBuilder.CreateBox("box", { size: 1 }, scene);

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.meshes).toEqual([]);
        });

        it("should turn the fog off again", () => {
            // Arrange
            scene.fogMode = BABYLON.Scene.FOGMODE_EXP;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.fogMode).toBe(BABYLON.Scene.FOGMODE_NONE);
        });

        it("should put the scene back to a left handed system", () => {
            // Arrange
            scene.useRightHandedSystem = true;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.useRightHandedSystem).toBe(false);
        });

        it.each([
            ["a right-handed scene right-handed when that is the coordinate system set", "rightHanded", false, true],
            ["a right-handed scene a script made left-handed back to right-handed", "rightHanded", true, true],
            ["a left-handed scene a script made right-handed back to left-handed", "leftHanded", true, false],
            ["a left-handed scene left-handed when that is the coordinate system set", "leftHanded", false, false],
        ])("should leave %s", (_name, coordinateSystem, changedByAScript, rightHandedAfter) => {
            // Arrange
            context.settings = { coordinateSystem: coordinateSystem as BaseInputs.Base.coordinateSystemEnum };
            scene.useRightHandedSystem = changedByAScript ? !rightHandedAfter : rightHandedAfter;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.useRightHandedSystem).toBe(rightHandedAfter);
        });
    });
    describe("the meshes a shadow-casting light picks up", () => {
        const meshNamed = (name: string): BABYLON.Mesh => BABYLON.MeshBuilder.CreateBox(name, { size: 1 }, scene);

        it("should sign up every ordinary mesh already in the scene", () => {
            // Arrange
            const mesh = meshNamed("part");

            // Act
            sceneService.drawPointLight(pointLight((inputs) => { inputs.enableShadows = true; }));
            const [generator] = sceneService.getShadowGenerators();

            // Assert
            expect(generator!.getShadowMap()!.renderList).toContain(mesh);
            expect(mesh.receiveShadows).toBe(true);
        });

        it.each([
            ["bitbybit-hdrSkyBox"],
            ["poi_marker"],
            ["dimension_text_3d_1"],
            ["bitbybit-ground"],
        ])("should leave the library's own %s out of the shadows", (name) => {
            // Arrange
            const mesh = meshNamed(name);

            // Act
            sceneService.drawPointLight(pointLight((inputs) => { inputs.enableShadows = true; }));
            const [generator] = sceneService.getShadowGenerators();

            // Assert
            expect(generator!.getShadowMap()!.renderList).not.toContain(mesh);
        });

        it("should leave a mesh marked as casting no shadows out of the shadows", () => {
            // Arrange
            const mesh = meshNamed("part");
            mesh.metadata = { shadows: false };

            // Act
            sceneService.drawPointLight(pointLight((inputs) => { inputs.enableShadows = true; }));
            const [generator] = sceneService.getShadowGenerators();

            // Assert
            expect(generator!.getShadowMap()!.renderList).not.toContain(mesh);
        });

        it("should do the same for a directional light", () => {
            // Arrange
            const mesh = meshNamed("part");
            meshNamed("bitbybit-ground");

            // Act
            sceneService.drawDirectionalLight(directionalLight((inputs) => { inputs.enableShadows = true; }));
            const [generator] = sceneService.getShadowGenerators();

            // Assert
            expect(generator!.getShadowMap()!.renderList).toContain(mesh);
            expect(generator!.getShadowMap()!.renderList).not.toContain(scene.getMeshByName("bitbybit-ground"));
        });

        it("should let shadows fall through transparent surfaces of a directional light when asked", () => {
            // Act
            sceneService.drawDirectionalLight(directionalLight((inputs) => {
                inputs.enableShadows = true;
                inputs.transparencyShadow = true;
            }));
            const [generator] = sceneService.getShadowGenerators();

            // Assert
            expect(generator!.transparencyShadow).toBe(true);
        });
    });

    describe("what a shadow-casting light takes with it when it goes", () => {
        it("should take its shadow generator off the scene when the light is disposed of", () => {
            // Arrange
            const light = sceneService.drawPointLight(pointLight((inputs) => { inputs.enableShadows = true; }));

            // Act
            light.dispose();

            // Assert
            expect(sceneService.getShadowGenerators()).toEqual([]);
        });

        it("should leave the other lights' generators alone", () => {
            // Arrange
            const first = sceneService.drawPointLight(pointLight((inputs) => { inputs.enableShadows = true; }));
            sceneService.drawDirectionalLight(directionalLight((inputs) => { inputs.enableShadows = true; }));

            // Act
            first.dispose();

            // Assert
            expect(sceneService.getShadowGenerators()).toHaveLength(1);
        });
    });

    describe("enableSkybox", () => {
        it.each([
            [Inputs.Base.skyboxEnum.default],
            [Inputs.Base.skyboxEnum.greyGradient],
            [Inputs.Base.skyboxEnum.clearSky],
            [Inputs.Base.skyboxEnum.city],
            [Inputs.Base.skyboxEnum.studio],
            [Inputs.Base.skyboxEnum.night],
        ])("should put a skybox of the %s kind into the scene", (kind) => {
            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(kind, 100, 0.1, 1));

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")).toBeTruthy();
        });

        it.each([
            [Inputs.Base.skyboxEnum.studio, "studio-small-09"],
            [Inputs.Base.skyboxEnum.partlyCloudy, "kloofendal-partly-cloudy"],
            [Inputs.Base.skyboxEnum.sunset, "qwantani-sunset"],
            [Inputs.Base.skyboxEnum.clearDay, "autumn-field"],
            [Inputs.Base.skyboxEnum.fairWeather, "sunflowers"],
            [Inputs.Base.skyboxEnum.overcast, "overcast-soil"],
            [Inputs.Base.skyboxEnum.morning, "kloppenheim-06"],
            [Inputs.Base.skyboxEnum.dusk, "citrus-orchard-road"],
            [Inputs.Base.skyboxEnum.night, "qwantani-moonrise"],
        ])("should load the photographed %s environment from its own folder", (kind, folder) => {
            // Arrange
            const load = vi.spyOn(BABYLON.CubeTexture, "CreateFromPrefilteredData");

            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(kind, 100, 0.1, 1, true));

            // Assert
            expect(load).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/textures/environments/${folder}/environment\\.env$`)), scene, false, false);
        });

        it("should take the environment intensity it was given", () => {
            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 0.4));

            // Assert
            expect(scene.environmentIntensity).toBe(0.4);
        });

        it("should keep the skybox out of sight when it was asked to", () => {
            // Act
            sceneService.enableSkybox(
                new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1, true));

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")!.isVisible).toBe(false);
        });

        it("should replace the skybox already there rather than add a second", () => {
            // Arrange
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1));

            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.city, 100, 0.1, 1));

            // Assert
            expect(scene.meshes.filter(m => m.name === "bitbybit-hdrSkyBox")).toHaveLength(1);
        });

        it("should keep the PBR skybox that follows the camera when ground projection is off", () => {
            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1, false, false));
            const skybox = scene.getMeshByName("bitbybit-hdrSkyBox")!;

            // Assert
            expect(skybox.material).toBeInstanceOf(BABYLON.PBRMaterial);
            expect(skybox.infiniteDistance).toBe(true);
        });

        it("should build a ground projected skybox standing on the ground when asked to", () => {
            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.2, 0.5, false, true, 30, 4));
            const skybox = scene.getMeshByName("bitbybit-hdrSkyBox") as BABYLON.Mesh;
            const material = skybox.material as BABYLON.BackgroundMaterial;

            // Assert
            expect(material).toBeInstanceOf(BABYLON.BackgroundMaterial);
            expect(material.enableGroundProjection).toBe(true);
            expect(material.projectedGroundRadius).toBe(30);
            expect(material.projectedGroundHeight).toBe(4);
            expect(material.reflectionBlur).toBe(0.2);
            expect(material.reflectionTexture).not.toBe(scene.environmentTexture);
            expect(material.reflectionTexture!.coordinatesMode).toBe(BABYLON.Texture.SKYBOX_MODE);
            expect(material.reflectionTexture!.level).toBe(0.5);
            expect(scene.environmentTexture).toBeTruthy();
            expect(scene.environmentIntensity).toBe(0.5);
            expect(skybox.position.y).toBe(50);
            expect(skybox.receiveShadows).toBe(true);
            expect(skybox.isPickable).toBe(false);
            expect(skybox.ignoreCameraMaxZ).toBe(true);
            expect(skybox.infiniteDistance).toBe(false);
        });

        it("should fall back to the ground values of 20 and 3 when a script leaves them out", () => {
            // Act
            sceneService.enableSkybox({ skybox: Inputs.Base.skyboxEnum.default, size: 100, blur: 0.1, environmentIntensity: 1, enableGroundProjection: true });
            const material = scene.getMeshByName("bitbybit-hdrSkyBox")!.material as BABYLON.BackgroundMaterial;

            // Assert
            expect(material.projectedGroundRadius).toBe(20);
            expect(material.projectedGroundHeight).toBe(3);
        });

        it("should keep a ground projected skybox out of sight when it was asked to", () => {
            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1, true, true));

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")!.isVisible).toBe(false);
        });

        it("should replace a ground projected skybox rather than add a second", () => {
            // Arrange
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1, false, true));

            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.city, 100, 0.1, 1, false, true));

            // Assert
            expect(scene.meshes.filter(m => m.name === "bitbybit-hdrSkyBox")).toHaveLength(1);
        });

        it("should never sign the ground projected skybox up as a shadow caster", () => {
            // Arrange
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1, false, true));
            const skybox = scene.getMeshByName("bitbybit-hdrSkyBox")!;

            // Act
            sceneService.drawDirectionalLight(directionalLight((inputs) => { inputs.enableShadows = true; }));
            const [generator] = sceneService.getShadowGenerators();

            // Assert
            expect(generator!.getShadowMap()!.renderList).not.toContain(skybox);
            expect(skybox.receiveShadows).toBe(true);
        });

        it("should keep a light slot for the shadows of more lights than a material takes by default", () => {
            // Arrange
            new BABYLON.HemisphericLight("ambient", new BABYLON.Vector3(0, 1, 0), scene);
            for (let index = 0; index < 4; index++) {
                sceneService.drawDirectionalLight(directionalLight((inputs) => { inputs.enableShadows = true; }));
            }

            // Act
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1, false, true));
            const skybox = scene.getMeshByName("bitbybit-hdrSkyBox") as BABYLON.Mesh;
            const material = skybox.material as BABYLON.BackgroundMaterial;

            // Assert
            expect(skybox.lightSources).toHaveLength(5);
            expect(material.maxSimultaneousLights).toBeGreaterThanOrEqual(skybox.lightSources.length);
        });
    });

    describe("enableSkyboxFromTexture", () => {
        const aCubeTexture = (): BABYLON.CubeTexture => new BABYLON.CubeTexture("https://example.test/sky", scene);

        it("should keep the texture it was given as the environment texture", () => {
            // Arrange
            const texture = aCubeTexture();

            // Act
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(texture, 100, 0.1, 1));

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")).toBeTruthy();
            expect(scene.environmentTexture).toBe(texture);
        });

        it("should build the PBR skybox when ground projection is off", () => {
            // Act
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(aCubeTexture(), 100, 0.1, 1, false, false));

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")!.material).toBeInstanceOf(BABYLON.PBRMaterial);
        });

        it("should build the ground projected skybox when ground projection is on", () => {
            // Arrange
            const texture = aCubeTexture();

            // Act
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(texture, 100, 0.1, 1, false, true, 25, 2));
            const material = scene.getMeshByName("bitbybit-hdrSkyBox")!.material as BABYLON.BackgroundMaterial;

            // Assert
            expect(material).toBeInstanceOf(BABYLON.BackgroundMaterial);
            expect(material.projectedGroundRadius).toBe(25);
            expect(material.projectedGroundHeight).toBe(2);
            expect(scene.environmentTexture).toBe(texture);
        });

        it("should fall back to the PBR skybox when the texture cannot be cloned for the ground", () => {
            // Arrange
            const texture = new BABYLON.BaseTexture(scene);

            // Act
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(texture, 100, 0.1, 1, false, true));

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")!.material).toBeInstanceOf(BABYLON.PBRMaterial);
        });

        it("should keep the skybox out of sight when it was asked to", () => {
            // Act
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(aCubeTexture(), 100, 0.1, 1, true));

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")!.isVisible).toBe(false);
        });

        it("should replace the skybox already there rather than add a second", () => {
            // Arrange
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(aCubeTexture(), 100, 0.1, 1));

            // Act
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(aCubeTexture(), 100, 0.1, 1, false, true));

            // Assert
            expect(scene.meshes.filter(m => m.name === "bitbybit-hdrSkyBox")).toHaveLength(1);
        });
    });

    describe("the PBR skybox", () => {
        const aCubeTexture = (): BABYLON.CubeTexture => new BABYLON.CubeTexture("https://example.test/sky", scene);

        const skyboxShape = (mesh: BABYLON.Mesh) => {
            const material = mesh.material as BABYLON.PBRMaterial;
            return {
                materialClass: material.getClassName(),
                materialName: material.name,
                backFaceCulling: material.backFaceCulling,
                microSurface: material.microSurface,
                disableLighting: material.disableLighting,
                twoSidedLighting: material.twoSidedLighting,
                coordinatesMode: material.reflectionTexture?.coordinatesMode,
                reflectionIsACopy: material.reflectionTexture !== scene.environmentTexture,
                extent: mesh.getBoundingInfo().boundingBox.extendSize.asArray(),
                vertices: mesh.getTotalVertices(),
                isPickable: mesh.isPickable,
                infiniteDistance: mesh.infiniteDistance,
                ignoreCameraMaxZ: mesh.ignoreCameraMaxZ,
            };
        };

        it("should build the same skybox as the BabylonJS scene helper", () => {
            // Arrange
            const texture = aCubeTexture();
            const reference = scene.createDefaultSkybox(texture, true, 100, 0.3, true)!;
            const expected = skyboxShape(reference);
            reference.dispose(false, true);

            // Act
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(texture, 100, 0.3, 1, false, false));

            // Assert
            expect(skyboxShape(scene.getMeshByName("bitbybit-hdrSkyBox") as BABYLON.Mesh)).toStrictEqual(expected);
            expect(scene.environmentTexture).toBe(texture);
        });

        it("should build the skybox without the BabylonJS scene helper", () => {
            // Arrange
            const helper = vi.spyOn(scene, "createDefaultSkybox");

            // Act
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(aCubeTexture(), 100, 0.1, 1, false, false));
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(new BABYLON.BaseTexture(scene), 100, 0.1, 1, false, true));

            // Assert
            expect(helper).not.toHaveBeenCalled();
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")!.material).toBeInstanceOf(BABYLON.PBRMaterial);
        });

        it("should warn as the BabylonJS scene helper does and build nothing when there is no texture", () => {
            // Arrange
            const warn = vi.spyOn(BABYLON.Logger, "Warn").mockImplementation(() => undefined);

            // Act
            const act = () => sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(undefined, 100, 0.1, 1));

            // Assert
            expect(act).toThrow(TypeError);
            expect(warn).toHaveBeenCalledWith("Can not create default skybox without environment texture.");
            expect(scene.getMeshByName("hdrSkyBox")).toBeNull();
        });
    });

    describe("enableSkyboxCustomTexture", () => {
        it.each([
            ["https://example.test/sky.env"],
            ["https://example.test/sky"],
            ["https://example.test/sky.env?v=2"],
        ])("should read the kind of texture out of the url %s", (url) => {
            // Act
            sceneService.enableSkyboxCustomTexture(
                new Inputs.BabylonScene.SkyboxCustomTextureDto(url, 256, 100, 0.1, 1));

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")).toBeTruthy();
        });

        it("should do nothing at all when it was given no url", () => {
            // Act
            sceneService.enableSkyboxCustomTexture(new Inputs.BabylonScene.SkyboxCustomTextureDto());

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")).toBeNull();
        });
    });

    describe("what else clearAllDrawn takes away", () => {
        it("should take a ground projected skybox and its material with it", () => {
            // Arrange
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1, false, true));
            const material = scene.getMeshByName("bitbybit-hdrSkyBox")!.material!;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.getMeshByName("bitbybit-hdrSkyBox")).toBeNull();
            expect(scene.materials).not.toContain(material);
        });

        it("should let go of the environment texture", () => {
            // Arrange
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1));

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.environmentTexture).toBeNull();
        });

        it("should take the materials and the textures with it", () => {
            // Arrange
            const mesh = BABYLON.MeshBuilder.CreateBox("box", { size: 1 }, scene);
            mesh.material = new BABYLON.StandardMaterial("mat", scene);

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.materials).toEqual([]);
            expect(scene.textures).toEqual([]);
        });

        it("should take the geometries with it", () => {
            // Arrange
            BABYLON.MeshBuilder.CreateBox("box", { size: 1 }, scene);

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.geometries).toEqual([]);
        });

        it("should take every light except the hemispheric one it is told to keep", () => {
            // Arrange
            new BABYLON.HemisphericLight("HemiLight", new BABYLON.Vector3(0, 1, 0), scene);
            sceneService.drawPointLight(pointLight());

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.lights.map(l => l.name)).toEqual(["HemiLight"]);
        });

        it("should take every transform node except the one everything hangs off", () => {
            // Arrange
            const root = scene.getTransformNodeByName("root")!;
            new BABYLON.TransformNode("other", scene);

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.transformNodes).toEqual([root]);
        });

        it("should take the shadow generators with it", () => {
            // Arrange
            sceneService.drawPointLight(pointLight((inputs) => { inputs.enableShadows = true; }));

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(sceneService.getShadowGenerators()).toEqual([]);
        });

        it("should put the default camera back where a script had swapped it", () => {
            // Arrange
            const other = new BABYLON.FreeCamera("mine", new BABYLON.Vector3(0, 0, -10), scene);
            scene.activeCamera = other;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.activeCamera.name).toBe("Camera");
            expect(scene.activeCamera).toBeInstanceOf(BABYLON.ArcRotateCamera);
        });

        it("should leave the default camera where it is", () => {
            // Arrange
            const camera = scene.activeCamera!;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.activeCamera).toBe(camera);
        });
    });

    describe("the environment texture a skybox replaces", () => {
        const defaultSkybox = (): Inputs.BabylonScene.SkyboxDto => new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1);
        const groundProjectedSkybox = (): Inputs.BabylonScene.SkyboxDto => new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1, false, true);

        it("should dispose the environment texture it made for the skybox it replaces", () => {
            // Arrange
            sceneService.enableSkybox(defaultSkybox());
            const replaced = scene.environmentTexture!;

            // Act
            sceneService.enableSkybox(defaultSkybox());

            // Assert
            expect(scene.environmentTexture).not.toBe(replaced);
            expect(scene.textures).not.toContain(replaced);
        });

        it("should dispose the environment texture it made for a ground projected skybox it replaces", () => {
            // Arrange
            sceneService.enableSkybox(groundProjectedSkybox());
            const replaced = scene.environmentTexture!;

            // Act
            sceneService.enableSkybox(groundProjectedSkybox());

            // Assert
            expect(scene.textures).not.toContain(replaced);
        });

        it("should dispose the environment texture it loaded from a url when the skybox is replaced", () => {
            // Arrange
            sceneService.enableSkyboxCustomTexture(new Inputs.BabylonScene.SkyboxCustomTextureDto("https://example.test/sky.env", 256, 100, 0.1, 1));
            const replaced = scene.environmentTexture!;

            // Act
            sceneService.enableSkybox(defaultSkybox());

            // Assert
            expect(scene.textures).not.toContain(replaced);
        });

        it("should hold as many textures after replacing its skybox again and again as after making it once", () => {
            // Arrange
            sceneService.enableSkybox(defaultSkybox());
            const once = scene.textures.length;

            // Act
            for (let replacement = 0; replacement < MANY; replacement++) {
                sceneService.enableSkybox(defaultSkybox());
            }

            // Assert
            expect(scene.textures).toHaveLength(once);
        });

        it("should leave the texture a script handed it when the skybox is replaced", () => {
            // Arrange
            const own = new BABYLON.CubeTexture("https://example.test/sky", scene);
            sceneService.enableSkyboxFromTexture(new Inputs.BabylonScene.SkyboxFromTextureDto(own, 100, 0.1, 1));

            // Act
            sceneService.enableSkybox(defaultSkybox());

            // Assert
            expect(scene.textures).toContain(own);
        });

        it("should leave the environment texture it made when a script's material wears it", () => {
            // Arrange
            sceneService.enableSkybox(defaultSkybox());
            const worn = scene.environmentTexture!;
            const material = new BABYLON.PBRMaterial("mirror", scene);
            material.reflectionTexture = worn;

            // Act
            sceneService.enableSkybox(defaultSkybox());

            // Assert
            expect(scene.textures).toContain(worn);
        });
    });

    describe("what clearAllDrawn leaves to the scene's own systems", () => {
        const pbrBox = (name: string): BABYLON.Mesh => {
            const box = BABYLON.MeshBuilder.CreateBox(name, { size: 1 }, scene);
            box.material = new BABYLON.PBRMaterial(`${name}Material`, scene);
            return box;
        };
        const standardBox = (name: string): BABYLON.Mesh => {
            const box = BABYLON.MeshBuilder.CreateBox(name, { size: 1 }, scene);
            box.material = new BABYLON.StandardMaterial(`${name}Material`, scene);
            return box;
        };
        const drawLikeInitBabylonJS = (): void => {
            new BABYLON.HemisphericLight("hemisphericLight", new BABYLON.Vector3(0, 1, 0), scene);
            sceneService.drawDirectionalLight(directionalLight((inputs) => { inputs.enableShadows = true; }));
            const ground = standardBox("ground");
            ground.receiveShadows = true;
            pbrBox("part");
        };
        const readyInTime = (): Promise<boolean> => Promise.race([
            scene.whenReadyAsync().then(() => true),
            new Promise<boolean>(resolve => setTimeout(() => resolve(false), READY_WAIT_MS)),
        ]);

        it("should let a PBR mesh drawn after it become ready, because the BRDF lookup PBR materials read stays", async () => {
            // Arrange
            drawLikeInitBabylonJS();
            sceneService.clearAllDrawn();
            const redrawn = pbrBox("redrawn");

            // Act
            const ready = await readyInTime();

            // Assert
            expect(ready).toBe(true);
            expect(redrawn.isReady(true)).toBe(true);
        });

        it("should keep the BRDF lookup the scene hands every PBR material", () => {
            // Arrange
            drawLikeInitBabylonJS();
            const lookup = scene.environmentBRDFTexture;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.environmentBRDFTexture).toBe(lookup);
            expect(scene.textures).toEqual([lookup]);
            expect(lookup.getInternalTexture()).not.toBeNull();
        });

        it("should keep every texture the effect layers it leaves in the scene render into", () => {
            // Arrange
            const highlight = new BABYLON.HighlightLayer("highlight", scene);
            new BABYLON.GlowLayer("glow", scene);
            const layerTextures = scene.textures.slice();
            standardBox("part");

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.effectLayers).toHaveLength(2);
            expect(scene.textures).toEqual(layerTextures);
            expect(highlight.mainTexture.getInternalTexture()).not.toBeNull();
        });

        it("should let a mesh drawn after it become ready where the scene grades its colours through a texture", async () => {
            // Arrange
            const grading = new BABYLON.Texture(PIXEL, scene);
            scene.imageProcessingConfiguration.colorGradingTexture = grading;
            scene.imageProcessingConfiguration.colorGradingEnabled = true;
            sceneService.clearAllDrawn();
            standardBox("redrawn");

            // Act
            const ready = await readyInTime();

            // Assert
            expect(ready).toBe(true);
            expect(scene.textures).toEqual([grading]);
        });

        it("should dispose the shadow map of every shadow generator it takes with it", () => {
            // Arrange
            sceneService.drawDirectionalLight(directionalLight((inputs) => { inputs.enableShadows = true; }));
            const [generator] = sceneService.getShadowGenerators();
            const shadowMap = generator!.getShadowMap()!;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.textures).not.toContain(shadowMap);
            expect(shadowMap.getInternalTexture()).toBeNull();
        });

        it("should dispose a procedural texture a script made, which renders into itself every frame", () => {
            // Arrange
            const procedural = new BABYLON.ProceduralTexture("noise", 16, "noise", scene, null, false, false);

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.proceduralTextures).toEqual([]);
            expect(scene.textures).not.toContain(procedural);
        });

        it("should keep the noise an SSAO pipeline reads and leave the pipeline on the camera", () => {
            // Arrange
            const { made: pipeline, textures } = madeWithItsTextures(() => new BABYLON.SSAORenderingPipeline("ssao", scene, 1, [scene.activeCamera!]));
            standardBox("part");

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(textures).toHaveLength(2);
            expect(stillLoaded(textures)).toEqual([true, true]);
            expect(scene.postProcessRenderPipelineManager.supportedPipelines).toContain(pipeline);
        });

        it("should keep the noise an SSAO2 pipeline reads", () => {
            // Arrange
            const { made: pipeline, textures } = madeWithItsTextures(() => new BABYLON.SSAO2RenderingPipeline("ssao2", scene, 1, [scene.activeCamera!]));
            standardBox("part");

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(textures).toHaveLength(1);
            expect(stillLoaded(textures)).toEqual([true]);
            expect(scene.postProcessRenderPipelineManager.supportedPipelines).toContain(pipeline);
        });

        it("should keep the grain a lens pipeline reads", () => {
            // Arrange
            const { made: pipeline, textures } = madeWithItsTextures(() => new BABYLON.LensRenderingPipeline("lens", { grain_amount: 1 }, scene, 1, [scene.activeCamera!]));
            standardBox("part");

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(textures).toHaveLength(2);
            expect(stillLoaded(textures)).toEqual([true, true]);
            expect(scene.postProcessRenderPipelineManager.supportedPipelines).toContain(pipeline);
        });

        it("should keep the lookup table a colour correction post-process reads", () => {
            // Arrange
            const { made: postProcess, textures } = madeWithItsTextures(() => new BABYLON.ColorCorrectionPostProcess("correction", PIXEL, 1, scene.activeCamera));
            standardBox("part");

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(textures).toHaveLength(1);
            expect(stillLoaded(textures)).toEqual([true]);
            expect(scene.postProcesses).toContain(postProcess);
        });

        it("should keep the texture of a particle system it leaves in the scene, because a texture no drawn material wears belongs to whoever made it", () => {
            // Arrange
            const particles = new BABYLON.ParticleSystem("particles", 10, scene);
            particles.emitter = BABYLON.Vector3.Zero();
            const particleTexture = new BABYLON.Texture(PIXEL, scene);
            particles.particleTexture = particleTexture;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.particleSystems).toEqual([particles]);
            expect(stillLoaded([particleTexture])).toEqual([true]);
        });

        it("should keep the cube a reflection probe renders into although a drawn material wore it", () => {
            // Arrange
            const probe = new BABYLON.ReflectionProbe("probe", 16, scene);
            const part = standardBox("part");
            probe.renderList!.push(part);
            wear(part, probe.cubeTexture, "reflectionTexture");

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.reflectionProbes).toEqual([probe]);
            expect(scene.textures).toContain(probe.cubeTexture);
        });
    });

    describe("what clearAllDrawn frees with the drawing", () => {
        const drawnBox = (name: string): BABYLON.Mesh => {
            const box = BABYLON.MeshBuilder.CreateBox(name, { size: 1 }, scene);
            box.material = new BABYLON.StandardMaterial(`${name}Material`, scene);
            return box;
        };

        it("should dispose a mirror a drawn material wears", () => {
            // Arrange
            const mirror = new BABYLON.MirrorTexture("mirror", 16, scene);
            wear(drawnBox("part"), mirror, "reflectionTexture");

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.textures).not.toContain(mirror);
            expect(mirror.getInternalTexture()).toBeNull();
        });

        it("should dispose a render target a script registered with the scene and take it off the scene's list", () => {
            // Arrange
            const target = new BABYLON.RenderTargetTexture("target", 16, scene);
            target.renderList!.push(drawnBox("part"));
            scene.customRenderTargets.push(target);

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.customRenderTargets).toEqual([]);
            expect(scene.textures).not.toContain(target);
            expect(target.getInternalTexture()).toBeNull();
        });

        it("should hold as many textures after a script draws a box with its own render target again and again as before it first drew one", () => {
            // Arrange
            const drawWithItsOwnTarget = (): void => {
                const target = new BABYLON.RenderTargetTexture("target", 16, scene);
                target.renderList!.push(drawnBox("part"));
                scene.customRenderTargets.push(target);
            };
            const before = scene.textures.length;

            // Act
            for (let rerun = 0; rerun < MANY; rerun++) {
                drawWithItsOwnTarget();
                sceneService.clearAllDrawn();
            }

            // Assert
            expect(scene.textures).toHaveLength(before);
            expect(scene.customRenderTargets).toEqual([]);
        });

        it("should dispose a texture a drawn material wears", () => {
            // Arrange
            const image = new BABYLON.Texture(PIXEL, scene);
            wear(drawnBox("part"), image, "diffuseTexture");

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.textures).not.toContain(image);
            expect(image.getInternalTexture()).toBeNull();
        });

        it("should dispose a texture the material of a drawn mesh wears when the material goes with the mesh", () => {
            // Arrange
            const part = drawnBox("part");
            const image = new BABYLON.Texture(PIXEL, scene);
            wear(part, image, "diffuseTexture");
            part.onDisposeObservable.addOnce(() => part.material!.dispose());

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.textures).not.toContain(image);
        });

        it("should dispose the environment texture it takes away", () => {
            // Arrange
            sceneService.enableSkybox(new Inputs.BabylonScene.SkyboxDto(Inputs.Base.skyboxEnum.default, 100, 0.1, 1));
            const environment = scene.environmentTexture!;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(scene.environmentTexture).toBeNull();
            expect(scene.textures).not.toContain(environment);
        });
    });

    describe("clearAllDrawn over many of each kind", () => {
        const manyOf = <T>(make: (at: number) => T): T[] => Array.from({ length: MANY }, (_, at) => make(at));
        const allDisposed = Array<boolean>(MANY).fill(true);
        const disposalsOf = (items: { onDisposeObservable: { addOnce: (callback: () => void) => unknown } }[]): { count: number } => {
            const disposals = { count: 0 };
            items.forEach(item => item.onDisposeObservable.addOnce(() => { disposals.count++; }));
            return disposals;
        };

        it("should dispose every mesh in the scene, not every other one", () => {
            // Arrange
            const boxes = manyOf(at => BABYLON.MeshBuilder.CreateBox(`box${at}`, { size: 1 }, scene));

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(boxes.map(box => box.isDisposed())).toEqual(allDisposed);
            expect(scene.meshes).toEqual([]);
        });

        it("should dispose every material in the scene, not every other one", () => {
            // Arrange
            const disposals = disposalsOf(manyOf(at => new BABYLON.StandardMaterial(`material${at}`, scene)));

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(disposals.count).toBe(MANY);
            expect(scene.materials).toEqual([]);
        });

        it("should dispose every texture the drawn materials wear, not every other one, and keep only the BRDF lookup the scene owns", () => {
            // Arrange
            const disposals = disposalsOf(manyOf(at => {
                const texture = new BABYLON.Texture(PIXEL, scene);
                new BABYLON.StandardMaterial(`material${at}`, scene).diffuseTexture = texture;
                return texture;
            }));
            new BABYLON.PBRMaterial("pbr", scene);

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(disposals.count).toBe(MANY);
            expect(scene.textures).toEqual([scene.environmentBRDFTexture]);
        });

        it("should dispose every geometry in the scene, not every other one", () => {
            // Arrange
            const geometries = manyOf(at => new BABYLON.Geometry(`geometry${at}`, scene, BABYLON.CreateBoxVertexData({ size: 1 })));
            geometries.forEach(geometry => scene.pushGeometry(geometry));

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(geometries.map(geometry => geometry.isDisposed())).toEqual(allDisposed);
            expect(scene.geometries).toEqual([]);
        });

        it("should dispose every light but the hemispheric one, not every other one", () => {
            // Arrange
            const lights = manyOf(at => new BABYLON.PointLight(`light${at}`, BABYLON.Vector3.Zero(), scene));

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(lights.map(light => light.isDisposed())).toEqual(allDisposed);
        });

        it("should dispose every transform node but the root, not every other one", () => {
            // Arrange
            const nodes = manyOf(at => new BABYLON.TransformNode(`node${at}`, scene));

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(nodes.map(node => node.isDisposed())).toEqual(allDisposed);
        });

        it("should dispose every camera when a script had swapped the default one, not every other one", () => {
            // Arrange
            const cameras = manyOf(at => new BABYLON.FreeCamera(`camera${at}`, BABYLON.Vector3.Zero(), scene));
            scene.activeCamera = cameras[0]!;

            // Act
            sceneService.clearAllDrawn();

            // Assert
            expect(cameras.map(camera => camera.isDisposed())).toEqual(allDisposed);
        });
    });
});
