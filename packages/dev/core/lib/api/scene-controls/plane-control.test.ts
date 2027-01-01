import type { Base } from "@bitbybit-dev/base";
import { aimedAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-aims";
import { squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { FrameAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { add3, between3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, press } from "./__test__/fake-host";
import { planeCorners, planeRail, planeStandOf, planeTiltDial, planeTurnDial } from "./plane-stand";
import type { SceneDialPlace, ScenePlaneOptions, ScenePlanePlace } from "./scene-kinds-types";
import { SceneView } from "./scene-view";
import type { SceneValueInfo, SceneValueInfos } from "./scene-values-types";
import { trackCourseOf } from "./track-course";

const SEED = 20261225;
const infos: SceneValueInfos = {
    offset: { value: 0, min: -1, max: 1, step: 0.01 }, turn: { value: 0, min: -180, max: 180, step: 1, unit: "°" }, tilt: { value: 0, min: -90, max: 90, step: 1, unit: "°" }, flipped: { value: false },
};
const across: Base.Frame = { origin: [0, 0, 0], normal: [1, 0, 0], direction: [0, 0, -1] };
const uprightAtTheEye: Base.Frame = { origin: [0, 0, 0], normal: [0, -1, 0], direction: [1, 0, 0] };
const levelAtTheEye: Base.Frame = { origin: [0, 0, 0], normal: [-1, 0, 0], direction: [0, 0, 1] };
const towardsTheEye: Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
const section: ScenePlaneOptions = { kind: "plane", id: "section", update: "live", values: { offset: "offset", turn: "turn", tilt: "tilt", flipped: "flipped" }, label: "A", place: { frame: across, size: 2 } };
const ARROW_LENGTH = 34;

describe("a plane", () => {
    let bench: Bench;

    const start = (options: Partial<ScenePlaneOptions> = {}, more: Record<string, Partial<SceneValueInfo>> = {}, pose = poseLooking([0, 0, 5], [0, 0, 0])): void => {
        const all = Object.fromEntries(Object.entries(infos).map(([key, info]) => [key, { ...info, ...more[key] }]));
        bench = new Bench(all);
        bench.host.pose = pose;
        bench.controls.add({ ...section, ...options });
        bench.host.run(0.5);
    };
    const drag = (from: Base.Point3, ...through: Base.Point3[]): void => {
        const places = [from, ...through].map((point) => bench.host.screen(point));
        bench.hand.move(places[0]!);
        bench.host.run(0.3);
        bench.hand.down(places[0]!);
        places.slice(1).forEach((place, at) => { bench.sweep(places[at]!, place); });
        bench.hand.up(places.at(-1)!);
        bench.host.run(0.5);
    };
    const wake = (): void => {
        bench.hand.move(bench.host.screen([0, 0, 0]));
        bench.host.run(0.4);
    };
    const alongArrow = (corner: Base.Point3, way: Base.Vector3, pixels: number): [number, number] => {
        const [x, y] = bench.host.screen(corner);
        const [nextX, nextY] = bench.host.screen(add3(corner, scale3(way, 0.01)));
        const length = Math.hypot(nextX - x, nextY - y);
        return [x + (nextX - x) / length * pixels, y + (nextY - y) / length * pixels];
    };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("moves along its normal by its middle", () => {
        // Arrange
        start();

        // Act
        drag([0, 0, 0], [0.5, 0, 0]);

        // Assert
        expect(bench.finals).toEqual([{ offset: 0.5 }]);
        expect(bench.events).toContainEqual({ type: "move", id: "section.offset", changes: { offset: 0.5 } });
    });

    it.each<[string, Base.Frame, Base.Point3, Base.Point3, Record<string, number>]>([
        ["turns about its upright axis by its right edge", uprightAtTheEye, [1, 0, 0], [Math.SQRT1_2, Math.SQRT1_2, 0], { turn: 45 }],
        ["tilts about its level axis by its upper edge", levelAtTheEye, [0, 1, 0], [-Math.SQRT1_2, Math.SQRT1_2, 0], { tilt: 45 }],
    ])("%s", (_, frame, from, to, changes) => {
        // Arrange
        start({ place: { frame, size: 2 } });
        wake();

        // Act
        drag(from, to);

        // Assert
        expect(bench.finals).toEqual([changes]);
    });

    it("keeps its grips on its edges once it has been moved, turned and tilted", () => {
        // Arrange
        start({}, { offset: { value: 0.4 }, turn: { value: 35 }, tilt: { value: 20 } }, poseLooking([5, 1, 1], [0, 0, 0]));
        const { origin, x, y } = aimedAxes(squareFrame(across.origin, across.normal, across.direction) as FrameAxes, { turn: 35, tilt: 20, distance: 0.4 });
        const cursors: string[] = [];

        // Act
        for (const grip of [origin, add3(origin, x), add3(origin, y)]) {
            bench.hand.move(bench.host.screen(grip));
            bench.host.run(0.4);
            cursors.push(bench.host.element.style.cursor);
        }

        // Assert
        expect(cursors).toEqual(["grab", "grab", "grab"]);
    });

    it("is looked at from its other side by a click on an arrow, and back by another, with its numbers left alone", () => {
        // Arrange
        start({}, { turn: { value: 30 } }, poseLooking([2, 1, 5], [0, 0, 0]));
        const { origin, x, y, z } = aimedAxes(squareFrame(across.origin, across.normal, across.direction) as FrameAxes, { turn: 30, tilt: 0, distance: 0 });
        const corner = add3(origin, add3(x, y));
        const ways = [scale3(z, -1), z];
        const [ahead, behind] = ways.map((way) => alongArrow(corner, way, ARROW_LENGTH / 2));
        const seen = (): boolean[] => {
            bench.hand.move([0, 0]);
            bench.host.run(1);
            return ways.map((way) => bench.host.seenNear(alongArrow(corner, way, ARROW_LENGTH), 3) > 0.5);
        };
        const before = seen();

        // Act
        bench.click(ahead!);
        const flipped = seen();
        bench.click(behind!);
        const back = seen();

        // Assert
        expect(bench.finals).toEqual([{ flipped: true }, { flipped: false }]);
        expect(bench.events).toContainEqual({ type: "move", id: "section.flipped", changes: { flipped: true } });
        expect([before, flipped, back]).toEqual([[true, false], [false, true], [true, false]]);
    });

    it("is not looked at from its other side when the hand lets go beside the arrow", () => {
        // Arrange
        start({}, {}, poseLooking([2, 1, 5], [0, 0, 0]));
        const arrow = bench.host.screen([0, 1, 1]);

        // Act
        bench.hand.move(arrow);
        bench.host.run(0.3);
        const cursor = bench.host.element.style.cursor;
        bench.hand.down(arrow);
        bench.hand.drag([arrow[0] + 90, arrow[1] - 90]);
        bench.hand.up([arrow[0] + 90, arrow[1] - 90]);

        // Assert
        expect(cursor).toBe("pointer");
        expect(bench.made).toEqual([]);
    });

    it("can be flipped where an arrow points at the eye", () => {
        // Arrange
        start({ place: { frame: towardsTheEye, size: 2 } });

        // Act
        bench.click(bench.host.screen([1, 1, 0]));

        // Assert
        expect(bench.finals).toEqual([{ flipped: true }]);
    });

    it("says why it cannot be flipped", () => {
        // Arrange
        start({ place: { frame: towardsTheEye, size: 2 } }, { flipped: { disabled: true, hint: "Only one side has a view" } });
        const corner = bench.host.screen([1, 1, 0]);

        // Act
        bench.hand.move(corner);
        bench.host.run(0.3);
        const cursor = bench.host.element.style.cursor;
        bench.click(corner);
        bench.host.run(0.2);

        // Assert
        expect(cursor).toBe("not-allowed");
        expect(bench.made).toEqual([]);
        expect(bench.host.texts()).toContain("Only one side has a view");
    });

    it("shows which way it is looked at, and takes no click there, when nothing flips it", () => {
        // Arrange
        start({ values: { offset: "offset" }, place: { frame: towardsTheEye, size: 2 } });
        const corner = bench.host.screen([1, 1, 0]);

        // Act
        const seen = bench.host.seenNear(corner, 4);
        bench.click(corner);

        // Assert
        expect(seen).toBeGreaterThan(0.5);
        expect(bench.made).toEqual([]);
        expect(bench.host.element.style.cursor).toBe("");
    });

    it("writes its letter at both arrows, and none when it has none", () => {
        // Arrange
        start();
        const lettered = bench.host.texts().filter((text) => text === "A");

        // Act
        bench.controls.remove("section");
        bench.controls.add({ ...section, label: undefined });
        bench.host.run(0.5);

        // Assert
        expect(lettered).toEqual(["A", "A"]);
        expect(bench.host.texts()).not.toContain("A");
    });

    it("stops at offsets that depend on how it is turned", () => {
        // Arrange
        const note = "Through the hole";
        start({ marks: () => (bench.values.get("turn") === 0 ? [{ value: 0.5, note }] : []) }, { offset: { step: 0.001 } });
        const place = bench.host.screen([0.52, 0, 0]);
        const pulled = (): [offset: number, texts: string[]] => {
            const from = bench.host.screen([Number(bench.values.get("offset")), 0, 0]);
            bench.hand.move(from);
            bench.host.run(0.3);
            bench.hand.down(from);
            bench.sweep(from, place);
            bench.host.run(0.3);
            const pull: [number, string[]] = [Number(bench.values.get("offset")), bench.host.texts()];
            bench.hand.up(place);
            bench.host.run(0.5);
            return pull;
        };

        // Act
        const [straight, noted] = pulled();
        bench.values.set("offset", 0);
        bench.values.set("turn", 1);
        bench.host.run(0.5);
        const [turned, plain] = pulled();

        // Assert
        expect(straight).toBe(0.5);
        expect(noted).toContain(note.toUpperCase());
        expect(turned).toBeGreaterThan(0.51);
        expect(plain).not.toContain(note.toUpperCase());
    });

    it("wakes as one near its outline, and goes as one", () => {
        // Arrange
        start({ place: { frame: towardsTheEye, size: 2 } });
        bench.hand.move(bench.host.screen([0.5, 1, 0]));
        bench.host.run(0.4);
        bench.hand.move(bench.host.screen([1, 0, 0]));
        bench.host.run(0.4);

        // Act
        bench.controls.remove("section");
        bench.host.run(0.3);

        // Assert
        expect(bench.events.filter(({ type }) => type === "wake")).toEqual([{ type: "wake", id: "section" }, { type: "wake", id: undefined }]);
        expect(bench.host.images.every(({ disposed }) => disposed)).toBe(true);
        expect(() => bench.controls.add(section)).not.toThrow();
    });

    it("takes the mouse over its middle and its arrows and while it is dragged, and leaves a press beside its outline, which only wakes it, to the app", () => {
        // Arrange
        start({ place: { frame: towardsTheEye, size: 2 } });
        const over = (place: [number, number]): boolean => {
            bench.hand.move(place);
            bench.host.run(0.4);
            return bench.controls.takesPointer;
        };
        const middle = bench.host.screen([0, 0, 0]);
        const [cornerX, cornerY] = bench.host.screen([1, 1, 0]);

        // Act
        const away = over([2, 2]);
        const beside = over(bench.host.screen([0.5, 1, 0]));
        const isAwake = bench.events.at(-1);
        const onMiddle = over(middle);
        bench.hand.down(middle);
        bench.sweep(middle, [cornerX + 40, cornerY - 40]);
        const held = bench.controls.takesPointer;
        bench.hand.up([cornerX + 40, cornerY - 40]);
        const after = over([2, 2]);

        // Assert
        expect(isAwake).toEqual({ type: "wake", id: "section" });
        expect([away, beside, onMiddle, held, after]).toEqual([false, false, true, true, false]);
    });

    it("says of each key whether a grip takes it: over a grip, and not beside its outline, on a button of the page or together with Control", () => {
        // Arrange
        start({ place: { frame: towardsTheEye, size: 2 } });
        const button = document.createElement("button");
        document.body.append(button);
        const answers: boolean[] = [];
        const listening = new AbortController();
        window.addEventListener("keydown", (event) => { answers.push(bench.controls.takesKey(event)); }, { capture: true, signal: listening.signal });
        const at = (place: Base.Point3): void => {
            bench.hand.move(bench.host.screen(place));
            bench.host.run(0.4);
        };

        // Act
        at([0.5, 1, 0]);
        const beside = press("5");
        at([0, 0, 0]);
        const letter = press("x");
        const withControl = press("5", document.body, { ctrlKey: true });
        button.focus();
        const onButton = press("5", button);
        button.blur();
        const over = press("5");
        listening.abort();

        // Assert
        expect(answers).toEqual([false, false, false, false, true]);
        expect([beside, letter, withControl, onButton, over].map(({ defaultPrevented }) => defaultPrevented)).toEqual(answers);
        expect(document.querySelector("input")?.value).toBe("5");
    });

    it("stays as bright as it was while one of its own grips is held, and steps back for another control", () => {
        // Arrange
        start();
        bench.controls.add({ kind: "rail", id: "other", value: "tilt", place: { from: [-1.6, -1.2, 0], direction: [1, 0, 0], scale: 0.001 } });
        bench.host.run(0.5);
        const brightnessWhileHeld = (grip: Base.Point3): number => {
            const place = bench.host.screen(grip);
            bench.hand.move(place);
            bench.host.run(0.3);
            bench.hand.down(place);
            bench.host.run(0.3);
            const seen = bench.host.seenNear(bench.host.screen([0, 0.97, -1]), 4);
            bench.hand.up(place);
            bench.host.run(0.3);
            return seen;
        };

        // Act
        const [own, others] = [brightnessWhileHeld([0, 0, 0]), brightnessWhileHeld([-1.6, -1.2, 0])];

        // Assert
        expect(own).toBeGreaterThan(0.8);
        expect(others).toBeLessThan(0.4);
    });

    it("refuses to be made with nothing to change, with a value of another kind, or without a place", () => {
        // Arrange
        start();
        const add = (change: Partial<ScenePlaneOptions>) => (): unknown => bench.controls.add({ ...section, id: "none", ...change });
        const place = section.place as ScenePlanePlace;

        // Act & Assert
        expect(add({ values: {} })).toThrow("A plane needs at least one value");
        expect(add({ values: { offset: "flipped" } })).toThrow("the value \"flipped\" does not fit");
        expect(add({ values: { flipped: "offset" } })).toThrow("the value \"offset\" does not fit");
        expect(add({ place: { ...place, size: 0 } })).toThrow("a size above 0");
        expect(add({ place: { ...place, scale: 0 } })).toThrow("a size above 0");
        expect(add({ place: { ...place, frame: { ...across, direction: [2, 0, 0] } } })).toThrow("a frame to stand in");
    });
});

describe("the grips of a plane", () => {
    const pointAt = (place: SceneDialPlace, value: number): Base.Point3 => trackCourseOf({ kind: "dial", value: "it", place }, { min: -90, max: 90 }, new SceneView())!.pointAt(value, 1);

    it("stand in the middle of its edges, however it is moved, turned and tilted", () => {
        // Arrange
        const angle = fc.double({ min: -90, max: 90, noNaN: true });
        const place: ScenePlanePlace = { frame: { origin: [3, -1, 2], normal: [1, 2, 3], direction: [0, 3, -2] }, size: [40, 24], scale: 0.5 };

        // Act & Assert
        fc.assert(fc.property(angle, angle, angle, (offset, turn, tilt) => {
            const stand = planeStandOf(place, { offset, turn, tilt })!;
            const [topLeft, topRight, bottomRight] = planeCorners(stand);
            const rail = planeRail(stand);
            const [middle, right, top] = [between3(topLeft, bottomRight, 0.5), between3(topRight, bottomRight, 0.5), between3(topLeft, topRight, 0.5)];
            pointAt(planeTurnDial(stand), turn).forEach((value, axis) => { expect(value).toBeCloseTo(right[axis]!, 9); });
            pointAt(planeTiltDial(stand), tilt).forEach((value, axis) => { expect(value).toBeCloseTo(top[axis]!, 9); });
            add3(rail.from, scale3(rail.direction, offset * 0.5)).forEach((value, axis) => { expect(value).toBeCloseTo(middle[axis]!, 9); });
        }), { seed: SEED, numRuns: 100 });
    });
});
