import * as THREEJS from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BitByBitBase } from "../bitbybit-base";
import type * as Inputs from "../inputs";
import { ThreeJSSceneControls } from "./scene-controls";

const FRAME_MS = 20;

const fakePen = (): CanvasRenderingContext2D => new Proxy(Object.create(null) as CanvasRenderingContext2D, {
    get: (_, name) => (name === "measureText" ? (text: string) => ({ width: text.length * 8 }) : () => undefined),
    set: () => true,
});

describe("the handles of a live mechanism drawn in three.js", () => {
    let scene: THREEJS.Scene;
    let camera: THREEJS.PerspectiveCamera;
    let bitbybit: BitByBitBase;
    let arm: Inputs.Simulation.LiveMechanism;

    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(fakePen);
        scene = new THREEJS.Scene();
        camera = new THREEJS.PerspectiveCamera();
        bitbybit = new BitByBitBase();
        bitbybit.context.scene = scene;
        const { robots, motion } = bitbybit.simulation;
        arm = motion.live({ mechanism: robots.sixAxisArm({}) });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const areThere = (): boolean => {
        const picture = [{ xr: { isPresenting: false } } as THREEJS.WebGLRenderer, scene, camera] as const;
        scene.onBeforeRender(...picture, null as never, null as never, null as never);
        const isInPicture = scene.getObjectByName("scene controls") !== undefined;
        scene.onAfterRender(...picture, null as never, null as never, null as never);
        return isInPicture;
    };
    const frame = async (): Promise<void> => {
        [...bitbybit.context.renderLoopBag].forEach(update => { update(FRAME_MS); });
        await Promise.resolve();
    };

    it("should be in the scene with the drawing once the view is known, and go with it", () => {
        // Arrange
        const create = vi.spyOn(ThreeJSSceneControls.prototype, "create");
        const view = { camera, canvas: document.createElement("canvas") };
        bitbybit.context.view = view;
        const drawn = bitbybit.draw.drawAny({ entity: arm });
        const during = areThere();

        // Act
        scene.remove(drawn);

        // Assert
        expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ values: arm, ...view }));
        expect([during, areThere()]).toEqual([true, false]);
    });

    it("should have the scene go on for one frame when something in them still moves", async () => {
        // Arrange
        const create = vi.spyOn(ThreeJSSceneControls.prototype, "create");
        bitbybit.context.view = { camera: new THREEJS.PerspectiveCamera(), canvas: document.createElement("canvas") };
        bitbybit.draw.drawAny({ entity: arm });
        await frame();
        const before = bitbybit.context.renderLoopBag.length;

        // Act
        create.mock.calls[0]![0].requestRender!();
        const asked = bitbybit.context.renderLoopBag.length;
        await frame();

        // Assert
        expect([before, asked, bitbybit.context.renderLoopBag.length]).toEqual([0, 1, 0]);
    });

    it("should hide with the drawing, and with a group it is in, also when that leaves the scene", () => {
        // Arrange
        const create = vi.spyOn(ThreeJSSceneControls.prototype, "create");
        bitbybit.context.view = { camera: new THREEJS.PerspectiveCamera(), canvas: document.createElement("canvas") };
        const cell = new THREEJS.Group();
        scene.add(cell);
        const drawn = bitbybit.draw.drawAny({ entity: arm });
        cell.add(drawn);
        const { shownWhile } = create.mock.calls.at(-1)![0];
        const shown = [shownWhile!()];

        // Act
        [drawn, cell].forEach(object => {
            object.visible = false;
            shown.push(shownWhile!());
            object.visible = true;
        });
        shown.push(shownWhile!());
        scene.remove(cell);
        shown.push(shownWhile!());

        // Assert
        expect(shown).toEqual([true, false, false, true, false]);
    });

    it("should be left out while nobody told what the visitor looks through", () => {
        // Act
        const drawn = bitbybit.draw.drawAny({ entity: arm });

        // Assert
        expect(drawn.children.length).toBeGreaterThan(0);
        expect(areThere()).toBe(false);
    });
});
