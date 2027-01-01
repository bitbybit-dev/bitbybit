import * as BABYLON from "@babylonjs/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeadlessScene } from "../__test__/headless";
import { createHeadlessScene } from "../__test__/headless";
import { BitByBitBase } from "../bitbybit-base";
import type * as Inputs from "../inputs";
import { BabylonSceneControls } from "./scene-controls";

const FRAME_MS = 20;

const fakePen = (): CanvasRenderingContext2D => new Proxy(Object.create(null) as CanvasRenderingContext2D, {
    get: (_, name) => (name === "measureText" ? (text: string) => ({ width: text.length * 8 }) : () => undefined),
    set: () => true,
});

describe("the handles of a live mechanism drawn in Babylon.js", () => {
    let headless: HeadlessScene;
    let bitbybit: BitByBitBase;
    let arm: Inputs.Simulation.LiveMechanism;

    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(fakePen);
        headless = createHeadlessScene();
        bitbybit = new BitByBitBase();
        bitbybit.context.scene = headless.scene;
        const { robots, motion } = bitbybit.simulation;
        arm = motion.live({ mechanism: robots.sixAxisArm({}) });
    });

    afterEach(() => {
        headless.dispose();
        vi.restoreAllMocks();
    });

    const ofControls = (): number => headless.scene.meshes.filter(({ name }) => name.startsWith("scene controls")).length;
    const frame = async (): Promise<void> => {
        [...bitbybit.context.renderLoopBag].forEach(update => { update(FRAME_MS); });
        await Promise.resolve();
    };

    it("should be in the scene with the drawing, and go with it", () => {
        // Arrange
        const create = vi.spyOn(BabylonSceneControls.prototype, "create");
        const drawn = bitbybit.draw.drawAny({ entity: arm });
        const during = ofControls();

        // Act
        drawn.dispose();

        // Assert
        expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ values: arm }));
        expect(during).toBeGreaterThan(0);
        expect(ofControls()).toBe(0);
    });

    it("should have the scene go on for one frame when something in them still moves", async () => {
        // Arrange
        const create = vi.spyOn(BabylonSceneControls.prototype, "create");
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

    it("should hide with the drawing, and with what the drawing is a part of", () => {
        // Arrange
        const create = vi.spyOn(BabylonSceneControls.prototype, "create");
        const drawn = bitbybit.draw.drawAny({ entity: arm });
        const cell = new BABYLON.TransformNode("cell", headless.scene);
        const { shownWhile } = create.mock.calls[0]![0];
        const shown = [shownWhile!()];

        // Act
        drawn.setEnabled(false);
        shown.push(shownWhile!());
        drawn.setEnabled(true);
        drawn.parent = cell;
        cell.setEnabled(false);
        shown.push(shownWhile!());

        // Assert
        expect(shown).toEqual([true, false, false]);
    });

    it("should be left out of a scene that no canvas shows", () => {
        // Arrange
        headless.engine.getRenderingCanvas = () => null;

        // Act
        const drawn = bitbybit.draw.drawAny({ entity: arm });

        // Assert
        expect(drawn.getChildMeshes().length).toBeGreaterThan(0);
        expect(ofControls()).toBe(0);
    });
});
