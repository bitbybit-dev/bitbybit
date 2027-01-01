import type { Base } from "@bitbybit-dev/base";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, typeIn } from "./__test__/fake-host";
import { ARROW } from "./arrow.constants";
import { HELD } from "./numbers-control.constants";
import type { SceneArrowOptions, SceneArrowPlace } from "./scene-kinds-types";
import type { SceneValueInfo, SceneValueInfos } from "./scene-values-types";

const newton: SceneValueInfo = { value: 0, min: -1000, max: 1000, step: 1, unit: "N" };
const infos: SceneValueInfos = { x: { ...newton, value: 400, name: "Force X" }, y: { ...newton }, z: { ...newton } };
const SCALE = 0.002;
const SLANTED: Base.Vector3 = [0.6, 0.8, 0];
const force: SceneArrowOptions = { kind: "arrow", values: ["x", "y", "z"], update: "live", place: { from: [0, 0, 0], scale: SCALE } };

describe("an arrow", () => {
    let bench: Bench;

    const at = (x: number, y: number, z: number = 0): [number, number] => bench.host.screen([x * SCALE, y * SCALE, z * SCALE]);
    const newBench = (options: Partial<SceneArrowOptions> = {}, more: SceneValueInfos = {}, type: "mouse" | "touch" = "mouse"): void => {
        bench = new Bench({ ...infos, ...more }, {}, type);
        bench.controls.add({ ...force, ...options });
        bench.host.run(0.5);
    };
    const pull = (from: [number, number], to: [number, number]): void => {
        bench.hand.move(from);
        bench.host.run(0.3);
        bench.hand.down(from);
        bench.sweep(from, to);
        bench.hand.up(to);
        bench.host.run(0.5);
    };
    const forceNow = (): Base.Vector3 => [Number(bench.values.get("x")), Number(bench.values.get("y")), Number(bench.values.get("z"))];

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("keeps to one of its directions while it is pulled near it, in one change of three numbers", () => {
        // Arrange
        newBench();

        // Act
        pull(at(400, 0), at(10, 300));

        // Assert
        expect(bench.finals).toEqual([{ x: 0, y: 300, z: 0 }]);
        expect(bench.events).toContainEqual({ type: "move", id: "x.y.z", changes: { x: 0, y: 300, z: 0 } });
    });

    it("goes any way across the picture when no direction is near", () => {
        // Arrange
        newBench();

        // Act
        pull(at(400, 0), at(300, 300));

        // Assert
        expect(bench.finals).toEqual([{ x: 300, y: 300, z: 0 }]);
    });

    it.each<[string, 1 | -1]>([["along", 1], ["against", -1]])("is drawn to the way a surface faces, %s it", (_, sign) => {
        // Arrange
        newBench({ place: { from: [0, 0, 0], scale: SCALE, towards: [SLANTED] } });

        // Act
        pull(at(400, 0), at(sign * 300, sign * 410));

        // Assert
        const [x, y, z] = forceNow();
        expect(y / x).toBeCloseTo(4 / 3, 3);
        expect(Math.hypot(x, y)).toBeCloseTo(510, 0);
        expect(Math.sign(x)).toBe(sign);
        expect(z).toBe(0);
    });

    it.each<[string, 1 | -1, Base.Vector3]>([["onwards", 1, [150, 200, 0]], ["back", -1, [-37.5, -50, 0]]])("gets no longer %s than the first of its limits, and does not bend", (_, sign, longest) => {
        // Arrange
        newBench({ place: { from: [0, 0, 0], scale: SCALE, towards: [SLANTED] } }, { y: { ...newton, min: -50, max: 200 } });

        // Act
        pull(at(400, 0), at(sign * 450, sign * 600));

        // Assert
        expect(forceNow()).toEqual(longest);
    });

    it("is not drawn to a direction that points at the eye", () => {
        // Arrange
        newBench({ place: { from: [0.6, 0.6, 0], scale: SCALE } });
        const beside = (x: number, y: number): [number, number] => bench.host.screen([0.6 + x * SCALE, 0.6 + y * SCALE, 0]);

        // Act
        pull(beside(400, 0), beside(300, 300));

        // Assert
        expect(bench.finals).toEqual([{ x: 300, y: 300, z: 0 }]);
    });

    it("has no length once it is pulled back into its start, or close to it", () => {
        // Arrange
        newBench();
        const [x, y] = at(0, 0);

        // Act
        pull(at(400, 0), [x + 4, y - 4]);

        // Assert
        expect(bench.finals).toEqual([{ x: 0, y: 0, z: 0 }]);
    });

    it("is felt once when it comes to a line, and not again along it", () => {
        // Arrange
        const buzz = vi.fn();
        Object.defineProperty(navigator, "vibrate", { configurable: true, value: buzz });
        newBench({}, {}, "touch");

        // Act
        pull(at(400, 0), at(900, 0));
        pull(at(900, 0), at(300, 300));
        Reflect.deleteProperty(navigator, "vibrate");

        // Assert
        expect(buzz.mock.calls.filter(([length]) => length === HELD.markBuzz)).toHaveLength(1);
    });

    it("can be pulled out of nothing, the way it is drawn to first", () => {
        // Arrange
        newBench({ place: { from: [0, 0, 0], scale: SCALE, towards: [[0, -3, 0]] } }, { x: { ...newton } });
        const shortest = 30 * bench.host.pose!.span * 5 / 600 / SCALE;

        // Act
        pull(at(0, -shortest), at(0, -500));

        // Assert
        expect(bench.finals).toEqual([{ x: 0, y: -500, z: 0 }]);
    });

    it("is not changed by a tap whose hand trembles, although it points at the eye", () => {
        // Arrange
        newBench({}, { x: { ...newton }, z: { ...newton, value: 400 } });
        const [x, y] = at(0, 0, 400);

        // Act
        bench.hand.down([x, y]);
        bench.hand.drag([x + 1, y]);
        bench.hand.drag([x + 3, y - 4]);
        bench.hand.up([x + 1, y]);

        // Assert
        expect(bench.made).toEqual([]);
        expect(forceNow()).toEqual([0, 0, 400]);
    });

    it.each<[string, number]>([["points at the eye", 0], ["seems to lie along one of its directions", 300]])("keeps the way that is not seen when it %s", (_, x) => {
        // Arrange
        newBench({}, { x: { ...newton, value: x }, z: { ...newton, value: 400 } });
        const [left, top] = at(x, 0, 400);

        // Act
        pull([left, top], [left + 60, top]);

        // Assert
        const [along, across, towardsEye] = forceNow();
        expect(along).toBeGreaterThan(x + 100);
        expect(across).toBe(0);
        expect(towardsEye).toBe(400);
    });

    it("is drawn to a direction it only seemed to lie along once it was led away from it", () => {
        // Arrange
        newBench({}, { x: { ...newton, value: 300 }, z: { ...newton, value: 400 } });
        const [left, top] = at(300, 0, 400);
        const above: [number, number] = [left, top - 60];

        // Act
        bench.hand.move([left, top]);
        bench.host.run(0.3);
        bench.hand.down([left, top]);
        bench.sweep([left, top], above);
        bench.sweep(above, [left, top]);
        bench.hand.up([left, top]);

        // Assert
        const [along, across, towardsEye] = forceNow();
        expect(along).toBeGreaterThan(300);
        expect([across, towardsEye]).toEqual([0, 0]);
    });

    it("grows from the length it has when it is shorter than it can be drawn", () => {
        // Arrange
        newBench({}, { x: { ...newton, value: 10 } });
        const pixel = at(1000, 0)[0] - at(0, 0)[0];
        const perPixel = 1000 / pixel;
        const [x, y] = at(0, 0);
        const seenTip: [number, number] = [x + ARROW.least, y];

        // Act
        pull(seenTip, [seenTip[0] + 10, y]);

        // Assert
        expect(Math.abs(forceNow()[0] - (10 + 10 * perPixel))).toBeLessThanOrEqual(perPixel);
        expect(bench.host.seenNear(seenTip, 6)).toBeGreaterThan(0.5);
    });

    it("comes to rest at nothing without a step", () => {
        // Arrange
        const smooth: SceneValueInfo = { ...newton, step: 0 };
        const asked = vi.fn();
        bench = new Bench({ x: { ...smooth, value: 400 }, y: smooth, z: smooth }, { requestRender: asked });
        bench.controls.add(force);
        bench.host.run(0.5);

        // Act
        pull(at(400, 0), at(0, 0));
        bench.hand.move([0, 0]);
        bench.host.run(5);
        asked.mockClear();
        bench.host.run(1);

        // Assert
        expect(forceNow()).toEqual([0, 0, 0]);
        expect(asked).not.toHaveBeenCalled();
    });

    it.each<[string, number, number, string, number]>([["onwards", -0.3, 0.3, "5", 0.3], ["back", -0.3, 0.3, "-5", -0.3]])("takes a typed length up to the last step before its limit, %s", (_, min, max, typed, longest) => {
        // Arrange
        const fine: SceneValueInfo = { ...newton, min, max, step: 0.1 };
        newBench({ place: { from: [0, 0, 0], scale: 2 } }, { x: { ...fine, value: 0.2 }, y: fine, z: fine });
        bench.hand.move(bench.host.screen([0.4, 0, 0]));
        bench.host.run(0.5);

        // Act
        typeIn(typed);
        bench.host.run(0.5);

        // Assert
        expect(forceNow()).toEqual([longest, 0, 0]);
    });

    it("reads its numbers along the directions it is given", () => {
        // Arrange
        newBench({ place: { from: [0, 0, 0], scale: SCALE, directions: [[1, 0, 0], [0, 0, -1], [0, 1, 0]] } });

        // Act
        pull(at(400, 0), at(0, 250));

        // Assert
        expect(bench.finals).toEqual([{ x: 0, y: 0, z: 250 }]);
    });

    it("reads its numbers along directions that are not square to each other", () => {
        // Arrange
        newBench({ place: { from: [0, 0, 0], scale: SCALE, directions: [[1, 0, 0], [1, 1, 0], [0, 0, 1]] } });

        // Act
        pull(at(400, 0), at(500, 200));

        // Assert
        const [first, second, third] = forceNow();
        expect(first + second * Math.SQRT1_2).toBeCloseTo(500, -1);
        expect(second * Math.SQRT1_2).toBeCloseTo(200, -1);
        expect(third).toBe(0);
    });

    it("shows the lines it is drawn to only while it is held", () => {
        // Arrange
        newBench();
        const [x, y] = at(0, 0);
        const cornersAtTheEnd = (): number => bench.host.strokes.flatMap(({ points, alphas }) => [...alphas].filter((_, index) => {
            const [left, top] = bench.host.screen([points[index * 3]!, points[index * 3 + 1]!, points[index * 3 + 2]!]);
            return Math.hypot(left - (x - ARROW.guide), top - y) < 3;
        })).length;
        const free = cornersAtTheEnd();

        // Act
        bench.hand.move(at(400, 0));
        bench.host.run(0.3);
        bench.hand.down(at(400, 0));
        bench.sweep(at(400, 0), at(300, 300));
        bench.host.run(0.3);

        // Assert
        expect(free).toBe(0);
        expect(cornersAtTheEnd()).toBeGreaterThan(0);
    });

    it("follows a direction that leads away from the viewer", () => {
        // Arrange
        newBench();
        bench.host.pose = poseLooking([4, 2, 4], [0, 0, 0]);
        bench.host.run(0.3);

        // Act
        pull(at(400, 0), at(0, 0, 500));

        // Assert
        expect(bench.finals).toEqual([{ x: 0, y: 0, z: 500 }]);
    });

    it("keeps its scale while it is held, however the place changes", () => {
        // Arrange
        let scale = SCALE;
        newBench({ place: (): SceneArrowPlace => ({ from: [0, 0, 0], scale }) });

        // Act
        bench.hand.move(at(400, 0));
        bench.host.run(0.3);
        bench.hand.down(at(400, 0));
        scale = SCALE / 4;
        bench.sweep(at(400, 0), at(600, 0));
        const held = forceNow();
        bench.hand.up(at(600, 0));
        bench.host.run(1);

        // Assert
        expect(held).toEqual([600, 0, 0]);
        expect(bench.host.seenNear(at(150, 0), 6)).toBeGreaterThan(0.5);
        expect(bench.host.seenNear(at(600, 0), 6)).toBe(0);
    });

    it("stays within the limits of every number and on its steps wherever the hand goes", () => {
        // Arrange
        newBench({ place: { from: [0, 0, 0], scale: SCALE, towards: [SLANTED] } }, { y: { ...newton, min: -50, max: 200, step: 10 } });
        const place = fc.tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 600 }));
        const seen: Base.Vector3[] = [];

        // Act
        bench.hand.down(at(400, 0));
        fc.assert(fc.property(place, (to) => {
            bench.hand.drag(to);
            seen.push(forceNow());
        }), { numRuns: 80 });

        // Assert
        expect(seen.every(([x, y, z]) => Math.abs(x) <= 1000 && y >= -50 && y <= 200 && z === 0)).toBe(true);
        expect(seen.filter(([x, y]) => Math.abs(y / x - 4 / 3) > 0.01).every(([x, y]) => Number.isInteger(x) && Number.isInteger(y / 10))).toBe(true);
    });

    it("shows its length and takes a typed one, a negative one turning it round", () => {
        // Arrange
        newBench({ name: "Force" }, { y: { ...newton, value: 300 } });
        bench.hand.move(at(400, 300));
        bench.host.run(0.5);
        const written = bench.host.texts();

        // Act
        typeIn("1000");
        bench.host.run(0.5);
        const longer = forceNow();
        typeIn("-250");
        bench.host.run(0.5);

        // Assert
        expect(written).toContain("500");
        expect(written).toContain("N");
        expect(longer).toEqual([800, 600, 0]);
        expect(forceNow()).toEqual([-200, -150, 0]);
    });

    it("keeps its direction when a longer length is typed than one of its limits allows", () => {
        // Arrange
        newBench({}, { y: { ...newton, value: 300, min: -50 } });
        bench.hand.move(at(400, 300));
        bench.host.run(0.5);

        // Act
        typeIn("-900");
        bench.host.run(0.5);

        // Assert
        const [x, y] = forceNow();
        expect(y).toBeCloseTo(-50, 0);
        expect(y / x).toBeCloseTo(3 / 4, 3);
    });

    it("writes its length while nobody uses it only when asked to", () => {
        // Arrange
        newBench();
        const quiet = bench.host.texts();
        bench.controls.remove("x.y.z");

        // Act
        bench.controls.add({ ...force, resting: "dimension", format: (length) => `${String(length / 1000)} kN` });
        bench.host.run(0.5);

        // Assert
        expect(quiet).toEqual([]);
        expect(bench.host.texts()).toEqual(["0.4 kN"]);
    });

    it("goes back to where it was when the pull is given up", () => {
        // Arrange
        newBench();

        // Act
        bench.hand.move(at(400, 0));
        bench.host.run(0.3);
        bench.hand.down(at(400, 0));
        bench.sweep(at(400, 0), at(0, 300));
        bench.controls.remove("x.y.z");

        // Assert
        expect(forceNow()).toEqual([400, 0, 0]);
    });

    it("cannot be pulled while one of its values is locked", () => {
        // Arrange
        newBench({}, { z: { ...newton, disabled: true, hint: "Held by the wall" } });

        // Act
        pull(at(400, 0), at(0, 300));

        // Assert
        expect(bench.made).toEqual([]);
        expect(bench.host.texts()).toContain("Held by the wall");
    });

    it("shows its length and nothing more when it is only for reading", () => {
        // Arrange
        newBench({ readOnly: true, name: "Force" });

        // Act
        pull(at(400, 0), at(0, 300));
        const typed = bench.controls.type("x.y.z");

        // Assert
        expect(bench.made).toEqual([]);
        expect(bench.events).toEqual([]);
        expect(typed).toBe(false);
        expect(bench.host.texts()).toEqual(["400", "N"]);
        expect(bench.host.seenNear(at(0, 0), 7)).toBeGreaterThan(0.9);
    });

    it("draws nothing to pull along when it is only for reading and has no length", () => {
        // Arrange
        const nothing: SceneValueInfos = { x: { ...newton } };
        newBench({ place: { from: [0, 0, 0], scale: SCALE, towards: [[1, 0, 0]] } }, nothing);
        const pulled = bench.host.seenNear(at(100, 0), 8);
        bench.controls.remove("x.y.z");

        // Act
        bench.controls.add({ ...force, readOnly: true, place: { from: [0, 0, 0], scale: SCALE, towards: [[1, 0, 0]] } });
        bench.host.run(0.5);

        // Assert
        expect(pulled).toBeGreaterThan(0);
        expect(bench.host.seenNear(at(100, 0), 8)).toBe(0);
    });

    it("fades while its place faces away, and is drawn as a ring while it points at the eye", () => {
        // Arrange
        newBench({ place: { from: [0, 0, 0], scale: SCALE, facing: [0, 0, -1] } });
        const away = bench.host.seenNear(at(0, 0), 7);
        bench.controls.remove("x.y.z");

        // Act
        bench.controls.add({ ...force, place: { from: [0, 0, 0], scale: SCALE, directions: [[0, 0, 1], [1, 0, 0], [0, 1, 0]] } });
        bench.host.run(0.5);

        // Assert
        expect(away).toBeLessThan(0.2);
        const [x, y] = at(0, 0);
        expect(bench.host.seenNear([x + 5, y], 1.5)).toBeGreaterThan(0.9);
        expect(bench.host.strokes.every(({ finite }) => finite)).toBe(true);
    });

    it.each<[string, SceneArrowPlace]>([
        ["directions in one plane", { from: [0, 0, 0], directions: [[1, 0, 0], [0, 1, 0], [1, 1, 0]] }],
        ["a scale of 0", { from: [0, 0, 0], scale: 0 }],
        ["a scale below 0", { from: [0, 0, 0], scale: -1 }],
        ["a place nowhere", { from: [0, NaN, 0] }],
        ["a way without a length", { from: [0, 0, 0], towards: [[0, 0, 0]] }],
        ["a place that faces nowhere", { from: [0, 0, 0], facing: [0, 0, 0] }],
    ])("is refused with %s", (_, place) => {
        // Arrange
        bench = new Bench(infos);

        // Act
        const add = (): void => { bench.controls.add({ ...force, place }); };

        // Assert
        expect(add).toThrow("An arrow needs a place to start from");
    });
});
