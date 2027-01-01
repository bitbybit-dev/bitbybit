import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { Hand, press } from "./__test__/fake-host";
import type { SceneRailOptions } from "./scene-kinds-types";

const RAIL: SceneRailOptions = { kind: "rail", value: "width", place: { from: [-1, 0, 0], direction: [1, 0, 0], scale: 0.01 }, update: "live" };
const GRIP = [400, 300] as const;
const BESIDE = [60, 60] as const;
const CAMERA_EVENTS = ["pointermove", "touchmove", "mousemove"] as const;

describe("the camera of the scene", () => {
    let bench: Bench;
    let camera: ReturnType<typeof vi.fn<(name: string) => void>>;
    let thumb: Hand;
    let finger: Hand;

    beforeEach(() => {
        readyPage();
        bench = new Bench({ width: { value: 100, min: 0, max: 200 } }, {}, "touch");
        bench.controls.add(RAIL);
        bench.host.run(1);
        camera = vi.fn<(name: string) => void>();
        for (const name of CAMERA_EVENTS) {
            bench.host.element.addEventListener(name, () => { camera(name); });
        }
        thumb = new Hand(bench.host, "touch", 1);
        finger = new Hand(bench.host, "touch", 2);
    });

    afterEach(() => { leavePage(bench); });

    const slide = (hand: Hand, to: readonly [number, number]): void => {
        hand.drag(to);
        for (const name of ["touchmove", "mousemove"]) {
            bench.host.element.dispatchEvent(new Event(name, { bubbles: true, cancelable: true }));
        }
    };
    const hold = (): void => {
        thumb.down(GRIP);
        slide(thumb, [430, 300]);
        bench.host.run(0.1);
    };

    it.each<[string, () => void]>([
        ["Escape is pressed", () => { press("Escape"); }],
        ["the value is locked", () => { bench.values.limit("width", { disabled: true }); bench.host.run(0.1); }],
        ["the control is removed", () => { bench.controls.remove("width"); }],
        ["the controls are hidden", () => { bench.controls.setVisible(false); }],
        ["the controls are disposed of", () => { bench.controls.dispose(); }],
    ])("does not follow the rest of a drag that ends because %s", (_, interrupt) => {
        // Arrange
        hold();

        // Act
        interrupt();
        slide(thumb, [460, 320]);
        thumb.up([460, 320]);

        // Assert
        expect(camera).not.toHaveBeenCalled();
    });

    it.each<[string, () => void]>([
        ["is lifted", () => { thumb.up([460, 320]); }],
        ["is taken by the browser", () => { thumb.send("pointercancel", [460, 320], 0); }],
        ["comes down again, when the page never heard it lift", () => undefined],
    ])("follows the finger again once it %s", (_, lift) => {
        // Arrange
        hold();
        bench.controls.remove("width");
        lift();

        // Act
        thumb.down(BESIDE);
        slide(thumb, [90, 60]);

        // Assert
        expect(camera.mock.calls.flat()).toEqual(CAMERA_EVENTS);
    });

    it("follows a mouse again that was let go outside of the window", () => {
        // Arrange
        const mouse = new Hand(bench.host, "mouse", 3);
        mouse.down(GRIP);
        mouse.drag([430, 300]);
        press("Escape");

        // Act
        mouse.move([500, 300]);
        mouse.move([510, 300]);

        // Assert
        expect(camera.mock.calls.flat()).toEqual(["pointermove", "pointermove"]);
    });

    it("does not follow a second finger that came down during a drag, also once the first is lifted", () => {
        // Arrange
        hold();
        finger.down(BESIDE);

        // Act
        thumb.up([430, 300]);
        slide(finger, [90, 60]);

        // Assert
        expect(camera).not.toHaveBeenCalled();
    });

    it("keeps its turn while a finger turns it, however often others tap a grip", () => {
        // Arrange
        thumb.down(BESIDE);
        slide(thumb, [90, 60]);
        finger.down([200, 500]);
        finger.up([200, 500]);

        // Act
        finger.down(GRIP);
        finger.drag([430, 300]);
        bench.host.run(0.1);

        // Assert
        expect(bench.values.get("width")).toBe(100);
        expect(bench.controls.takesPointer).toBe(false);
    });

    it("gives a grip back to the first finger that comes down after the page lost sight of the others", () => {
        // Arrange
        finger.down(BESIDE);

        // Act
        hold();

        // Assert
        expect(bench.values.get("width")).toBeGreaterThan(100);
    });
});
