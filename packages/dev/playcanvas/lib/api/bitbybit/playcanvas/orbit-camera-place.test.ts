import * as pc from "playcanvas";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Inputs } from "@bitbybit-dev/base";
import { Context } from "../../context";
import { PlayCanvasOrbitCamera } from "./orbit-camera";
import { initPlayCanvas } from "./scene-helper";

vi.mock("playcanvas", async (original) => {
    const real = await original<typeof pc>();
    class Application extends real.AppBase {
        constructor(canvas: HTMLCanvasElement) {
            super(canvas);
            const options = new real.AppOptions();
            options.graphicsDevice = new real.NullGraphicsDevice(canvas);
            options.componentSystems = [real.CameraComponentSystem, real.RenderComponentSystem, real.LightComponentSystem];
            this.init(options);
        }

        override start(): void { }
    }
    return { ...real, Application };
});

type Place = [eye: Inputs.Base.Point3, target: Inputs.Base.Point3];
type PlaceOfOrbit = Pick<NonNullable<ReturnType<typeof initPlayCanvas>["orbitCamera"]>, "orbitCamera" | "cameraEntity">;

const PLACES: Place[] = [[[3, 1, 2], [1, 0, 0]], [[-4, 6, -1], [0, 2, 1]], [[2, -3, 5], [0, 0, 0]], [[0.01, 8, -0.012], [0, 0, 0]]];

describe("the place an orbit camera is put at", () => {
    const ending: (() => void)[] = [];

    const sceneOf = (): ReturnType<typeof initPlayCanvas> => {
        const made = initPlayCanvas({ enableOrbitCamera: true });
        ending.push(() => { made.dispose(); });
        return made;
    };

    afterEach(() => {
        ending.splice(0).forEach((end) => { end(); });
    });

    const orbitOf = (maker: string): PlaceOfOrbit => {
        const { app, scene, orbitCamera } = sceneOf();
        const context = new Context();
        context.app = app;
        context.scene = scene;
        return maker === "the scene helper" ? orbitCamera! : new PlayCanvasOrbitCamera(context).create({ pivotPoint: [0, 0, 0] });
    };

    it.each(["the scene helper", "the camera service"])("by %s keeps its turn when it is told to look straight down or up", (maker) => {
        // Arrange
        const { orbitCamera: orbit, cameraEntity } = orbitOf(maker);

        for (const yaw of [0, 45, 90, -120]) {
            for (const height of [5, -5]) {
                orbit.reset(yaw, 20, 5);
                orbit.update(1);

                // Act
                orbit.resetAndLookAtPoint(new pc.Vec3(0, height, 0), new pc.Vec3(0, 0, 0));
                orbit.update(1);

                // Assert
                expect(cameraEntity.right.distance(new pc.Vec3(Math.cos(yaw * pc.math.DEG_TO_RAD), 0, -Math.sin(yaw * pc.math.DEG_TO_RAD)))).toBeLessThan(1e-4);
                expect(cameraEntity.forward.y).toBeCloseTo(-Math.sign(height), 5);
            }
        }
    });

    it.each(["the scene helper", "the camera service"])("by %s is where it was told to stand, looking where it was told to look", (maker) => {
        // Arrange
        const { orbitCamera: orbit, cameraEntity } = orbitOf(maker);

        for (const [eye, target] of PLACES) {
            // Act
            orbit.resetAndLookAtPoint(new pc.Vec3(...eye), new pc.Vec3(...target));
            orbit.update(1 / 60);

            // Assert
            const wanted = new pc.Vec3(...target).sub(new pc.Vec3(...eye)).normalize();
            expect(cameraEntity.getPosition().distance(new pc.Vec3(...eye))).toBeLessThan(1e-5);
            expect(cameraEntity.forward.distance(wanted)).toBeLessThan(1e-5);
        }
    });
});
