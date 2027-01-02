import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { cube } from "./__test__/fake-host";
import type { SceneRailOptions } from "./scene-kinds-types";
import type { SceneValueInfos } from "./scene-values-types";

const infos: SceneValueInfos = { width: { value: 100, min: 0, max: 200 } };
const RAIL: SceneRailOptions = { kind: "rail", value: "width", place: { from: [-1, 0, 0], direction: [1, 0, 0], scale: 0.01 }, update: "live" };
const GRIP = [400, 300] as const;
const BESIDE = [460, 380] as const;

describe.each(["mouse", "touch"] as const)("two sets of controls on one canvas, under a %s", (type) => {
    let rail: Bench;
    let door: Bench;

    const run = (seconds: number): void => {
        door.host.run(seconds);
        rail.host.run(seconds);
    };
    const benchOn = (element?: HTMLElement): Bench => new Bench(infos, { reducedMotion: true }, type, element);
    const start = (first: "door" | "rail"): void => {
        const one = benchOn();
        const two = benchOn(one.host.element);
        [door, rail] = first === "door" ? [one, two] : [two, one];
        door.host.scene = [cube("door", [0, 0, 0], 0.5)];
        door.controls.addPart({ id: "door", meshes: ["door"], marker: false });
        rail.controls.add(RAIL);
        run(0.3);
    };

    beforeEach(readyPage);

    afterEach(() => {
        door.controls.dispose();
        leavePage(rail);
    });

    it.each(["door", "rail"] as const)("leave a press to the one that takes it, with the %s on the canvas first", (first) => {
        // Arrange
        start(first);

        // Act
        rail.hand.tap(GRIP);
        run(0.1);

        // Assert
        expect(door.controls.openPart).toBeUndefined();
    });

    it.each(["door", "rail"] as const)("both hear a press that neither takes, with the %s on the canvas first", (first) => {
        // Arrange
        start(first);

        // Act
        rail.hand.tap(BESIDE);
        run(0.1);

        // Assert
        expect(door.controls.openPart).toBe("door");
    });

    it("leave the cursor to the one that is held", () => {
        // Arrange
        start("door");
        rail.hand.move(GRIP);
        run(0.1);

        // Act
        rail.hand.down(GRIP);
        rail.hand.drag([430, 330]);
        run(0.1);
        const held = door.host.element.style.cursor;
        rail.hand.up([430, 330]);
        rail.hand.move(BESIDE);
        run(0.1);

        // Assert
        expect(held).toBe("grabbing");
        expect(door.controls.openPart).toBeUndefined();
        expect(door.host.element.style.cursor).toBe(type === "mouse" ? "pointer" : "");
    });
});
