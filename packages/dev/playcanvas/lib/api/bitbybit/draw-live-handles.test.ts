import * as pc from "playcanvas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BitByBitBase } from "../bitbybit-base";
import type * as Inputs from "../inputs";
import { PlayCanvasSceneControls } from "./scene-controls";

const fakePen = (): CanvasRenderingContext2D => new Proxy(Object.create(null) as CanvasRenderingContext2D, {
    get: (_, name) => (name === "measureText" ? (text: string) => ({ width: text.length * 8 }) : () => undefined),
    set: () => true,
});

describe("the handles of a live mechanism drawn in PlayCanvas", () => {
    let app: pc.AppBase;
    let camera: pc.Entity;
    let bitbybit: BitByBitBase;
    let arm: Inputs.Simulation.LiveMechanism;

    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(fakePen);
        const canvas = document.createElement("canvas");
        app = new pc.AppBase(canvas);
        const options = new pc.AppOptions();
        options.graphicsDevice = new pc.NullGraphicsDevice(canvas);
        options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem];
        app.init(options);
        camera = new pc.Entity("camera", app);
        camera.addComponent("camera");
        app.root.addChild(camera);
        bitbybit = new BitByBitBase();
        Object.assign(bitbybit.context, { app, scene: app.root });
        const { robots, motion } = bitbybit.simulation;
        arm = motion.live({ mechanism: robots.sixAxisArm({}) });
    });

    afterEach(() => {
        app.destroy();
        vi.restoreAllMocks();
    });

    const areThere = (): boolean => app.scene.layers.layerList.some(({ name }) => name === "scene controls");

    it("should be in the scene with the drawing once the view is known, and go with it", () => {
        // Arrange
        const create = vi.spyOn(PlayCanvasSceneControls.prototype, "create");
        bitbybit.context.view = { camera };
        const drawn = bitbybit.draw.drawAny({ entity: arm });
        const during = areThere();

        // Act
        drawn.destroy();

        // Assert
        expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ values: arm, camera }));
        expect([during, areThere()]).toEqual([true, false]);
    });

    it("should hide with the drawing, and with what the drawing is a part of", () => {
        // Arrange
        const create = vi.spyOn(PlayCanvasSceneControls.prototype, "create");
        bitbybit.context.view = { camera };
        const cell = new pc.Entity("cell", app);
        app.root.addChild(cell);
        const drawn = bitbybit.draw.drawAny({ entity: arm });
        drawn.reparent(cell);
        const { shownWhile } = create.mock.calls.at(-1)![0];
        const shown = [shownWhile!()];

        // Act
        [drawn, cell].forEach(entity => {
            entity.enabled = false;
            shown.push(shownWhile!());
            entity.enabled = true;
        });

        // Assert
        expect(shown).toEqual([true, false, false]);
    });

    it("should have the application draw on for as long as something in them moves, when it draws only when it has to", () => {
        // Arrange
        app.autoRender = false;
        Object.defineProperties(app.graphicsDevice.canvas, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
        camera.setPosition(0, 1, 3);
        bitbybit.context.view = { camera };
        bitbybit.draw.drawAny({ entity: arm });
        app.renderNextFrame = true;
        const isDrawn = (): boolean => {
            const isAsked = app.renderNextFrame;
            if (isAsked) {
                app.fire("prerender");
                app.renderNextFrame = false;
            }
            app.fire("frameend");
            return isAsked;
        };

        // Act
        const drawn = Array.from({ length: 10 }, isDrawn);

        // Assert
        expect(drawn).toEqual(new Array(10).fill(true));
    });

    it("should be left out while nobody told what the visitor looks through", () => {
        // Act
        const drawn = bitbybit.draw.drawAny({ entity: arm });

        // Assert
        expect(drawn.children.length).toBeGreaterThan(0);
        expect(areThere()).toBe(false);
    });
});
