import type { Base } from "@bitbybit-dev/base";
import { axesAlong } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { quaternionAbout, quaternionTurned } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/quaternions";
import { add3, distance3, polar2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, press } from "./__test__/fake-host";
import { GIZMO } from "./gizmo.constants";
import type { SceneGizmoOptions } from "./scene-gizmo-types";
import type { SceneValueInfo, SceneValueInfos, SceneValuesPort } from "./scene-values-types";

const EYE: Base.Point3 = [3, 2.4, 4];
const RING = GIZMO.radius * Math.hypot(...EYE) * 2 * Math.tan(Math.PI / 8) / 600;
const ON_ARROW = 0.8 * RING;
const X: Base.Vector3 = [1, 0, 0];
const Y: Base.Vector3 = [0, 1, 0];
const Z: Base.Vector3 = [0, 0, 1];
const NO_TURN: Base.Quaternion = [0, 0, 0, 1];
const infos: SceneValueInfos = { place: { value: [0, 0, 0], min: -10, max: 10 }, turn: { value: [...NO_TURN] } };
const tool: SceneGizmoOptions = { kind: "gizmo", id: "tool", update: "live", values: { position: "place", turn: "turn" } };

const onRing = (axis: Base.Vector3, degrees: number): Base.Point3 => {
    const { x, y } = axesAlong([0, 0, 0], axis)!;
    const [across, along] = polar2(RING, degrees * Math.PI / 180);
    return add3(scale3(x, across), scale3(y, along));
};

const angleTowardsEye = (axis: Base.Vector3): number => {
    const { x, y } = axesAlong([0, 0, 0], axis)!;
    const dot = (a: Base.Vector3): number => a[0] * EYE[0] + a[1] * EYE[1] + a[2] * EYE[2];
    return Math.atan2(dot(y), dot(x)) * 180 / Math.PI;
};

const expectClose = (received: unknown, expected: readonly number[], digits: number = 2): void => {
    expect((received as number[]).length).toBe(expected.length);
    expected.forEach((value, at) => { expect((received as number[])[at]).toBeCloseTo(value, digits); });
};

describe("a gizmo", () => {
    let bench: Bench;

    const start = (options: Partial<SceneGizmoOptions> = {}, more: Record<string, Partial<SceneValueInfo>> = {}, eye: Base.Point3 = EYE): void => {
        bench = new Bench(Object.fromEntries(Object.entries(infos).map(([key, info]) => [key, { ...info, ...more[key] }])));
        bench.host.pose = poseLooking(eye, [0, 0, 0]);
        bench.controls.add({ ...tool, ...options });
        bench.host.run(0.5);
    };
    const wake = (): void => {
        bench.hand.move(bench.host.screen([0, 0, 0]));
        bench.host.run(0.6);
    };
    const drag = (from: Base.Point3, ...through: Base.Point3[]): void => {
        wake();
        const places = [from, ...through].map((point) => bench.host.screen(point));
        bench.hand.move(places[0]!);
        bench.host.run(0.1);
        bench.hand.down(places[0]!);
        places.slice(1).forEach((place, at) => { bench.sweep(places[at]!, place); });
        bench.hand.up(places.at(-1)!);
        bench.host.run(0.3);
    };
    const valueOf = (key: string): readonly number[] => bench.values.get(key) as readonly number[];
    const farthestDrawn = (): number => Math.max(...bench.host.strokes.flatMap(({ points }) => Array.from({ length: points.length / 3 }, (_, at) => points[at * 3]!)));

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it.each([["X", X], ["Y", Y], ["Z", Z]])("moves along its %s arrow by as much as the hand does, and keeps its turn", (_, axis) => {
        // Arrange
        start();

        // Act
        drag(scale3(axis, ON_ARROW), scale3(axis, ON_ARROW + 0.7));

        // Assert
        expectClose(valueOf("place"), scale3(axis, 0.7));
        expect(valueOf("turn")).toEqual(NO_TURN);
        expect(bench.finals).toHaveLength(1);
    });

    it("moves freely across the screen by its knob, without a jump when it is taken beside its middle", () => {
        // Arrange
        start();
        wake();
        const [x, y] = bench.host.screen([0, 0, 0]);

        // Act
        bench.hand.move([x + 4, y - 3]);
        bench.host.run(0.1);
        bench.hand.down([x + 4, y - 3]);
        bench.sweep([x + 4, y - 3], [x + 64, y - 3]);
        bench.hand.up([x + 64, y - 3]);

        // Assert
        const [nowX, nowY] = bench.host.screen(valueOf("place") as Base.Point3);
        expect([nowX - x, nowY - y].map(Math.round)).toEqual([60, 0]);
    });

    it.each([["X", X, 40], ["Y", Y, -35], ["Z", Z, 50]])("turns about its %s ring by as much as the hand goes round, and stays where it is", (_, axis, degrees) => {
        // Arrange
        start();
        const from = angleTowardsEye(axis) - degrees / 2;

        // Act
        drag(onRing(axis, from), onRing(axis, from + degrees / 2), onRing(axis, from + degrees));

        // Assert
        expectClose(valueOf("turn"), quaternionAbout(axis, degrees));
        expect(valueOf("place")).toEqual([0, 0, 0]);
    });

    it("turns past half a turn without going back the other way", () => {
        // Arrange
        start();
        const from = angleTowardsEye(Y);

        // Act
        drag(onRing(Y, from), ...[60, 120, 180, 240, 300].map((degrees) => onRing(Y, from + degrees)));

        // Assert
        expectClose(valueOf("turn"), quaternionAbout(Y, 300));
    });

    it("goes on past a whole turn, so what follows it never jumps", () => {
        // Arrange
        start();
        const from = angleTowardsEye(Y);

        // Act
        drag(onRing(Y, from), ...[1, 2, 3, 4, 5, 6, 7].map((sixths) => onRing(Y, from + sixths * 60)));

        // Assert
        expectClose(valueOf("turn"), quaternionAbout(Y, 420));
    });

    it("turns by whole steps", () => {
        // Arrange
        start({ turnStep: 15 });
        const from = angleTowardsEye(Y) - 20;

        // Act
        drag(onRing(Y, from), onRing(Y, from + 40));

        // Assert
        expectClose(valueOf("turn"), quaternionAbout(Y, 45), 9);
    });

    it("turns by a ring seen from its edge, along the ring", () => {
        // Arrange
        start({ grips: ["rings"] }, {}, [0, 0, 5]);
        wake();
        const [x, y] = bench.host.screen([0, 0, 0]);

        // Act
        bench.hand.move([x + 25, y]);
        bench.host.run(0.1);
        bench.hand.down([x + 25, y]);
        bench.sweep([x + 25, y], [x + 55, y]);
        bench.hand.up([x + 55, y]);

        // Assert
        expectClose(valueOf("turn"), quaternionAbout(Y, 30 / GIZMO.radius * 180 / Math.PI));
    });

    it("moves and turns the same under a camera without perspective", () => {
        // Arrange
        const span = 6;
        const radius = GIZMO.radius * span / 600;
        const onItsRing = (degrees: number): Base.Point3 => scale3(onRing(Y, degrees), radius / RING);
        start();
        bench.host.pose = poseLooking(EYE, [0, 0, 0], { parallel: true, span });
        const from = angleTowardsEye(Y) - 20;

        // Act
        drag(onItsRing(from), onItsRing(from + 40));
        const turned = valueOf("turn");
        bench.values.set("turn", NO_TURN);
        drag(scale3(X, 0.8 * radius), scale3(X, 0.8 * radius + 0.7));

        // Assert
        expectClose(turned, quaternionAbout(Y, 40));
        expectClose(valueOf("place"), [0.7, 0, 0]);
    });

    it("points its arrows along its own axes as it is turned, or along the scene's", () => {
        // Arrange
        const turn = quaternionAbout(Z, 30);
        const own = quaternionTurned(turn, X);

        // Act
        start({}, { turn: { value: turn } });
        drag(scale3(own, ON_ARROW), scale3(own, ON_ARROW + 0.5));
        const alongOwn = valueOf("place");
        leavePage(bench);
        readyPage();
        start({ axes: "scene" }, { turn: { value: turn } });
        drag(scale3(X, ON_ARROW), scale3(X, ON_ARROW + 0.5));

        // Assert
        expectClose(alongOwn, scale3(own, 0.5));
        expectClose(valueOf("place"), [0.5, 0, 0]);
        expectClose(valueOf("turn"), turn, 12);
    });

    it("keeps to its steps and to the limits of the position", () => {
        // Arrange
        start({ moveStep: 0.25 }, { place: { min: -1, max: 1 } });

        // Act
        drag(scale3(X, ON_ARROW), scale3(X, ON_ARROW + 0.6));
        const stepped = valueOf("place");
        drag(add3(stepped as Base.Point3, scale3(X, ON_ARROW)), scale3(X, 3));

        // Assert
        expectClose(stepped, [0.5, 0, 0], 9);
        expectClose(valueOf("place"), [1, 0, 0], 9);
    });

    it("counts the position in the units and from the place it is given", () => {
        // Arrange
        start({ place: { from: [0, 0.2, 0], scale: 0.01 } }, { place: { min: -1000, max: 1000 } });

        // Act
        bench.hand.move(bench.host.screen([0, 0.2, 0]));
        bench.host.run(0.6);
        drag([ON_ARROW, 0.2, 0], [ON_ARROW + 0.5, 0.2, 0]);

        // Assert
        expectClose(valueOf("place"), [50, 0, 0], 0);
    });

    describe("with a place of its own beside the thing", () => {
        const BESIDE: Base.Vector3 = [0, 0.4, 0];
        const besideIt = (point: Base.Point3): Base.Point3 => add3(point, BESIDE);
        const seenAt = (place: Base.Point3): number => bench.host.seenNear(bench.host.screen(place), 5);
        const dragThere = (from: Base.Point3, ...through: Base.Point3[]): void => {
            bench.hand.move(bench.host.screen(BESIDE));
            bench.host.run(0.6);
            drag(besideIt(from), ...through.map(besideIt));
        };

        it("is taken there, and moves the thing by as much as the hand", () => {
            // Arrange
            start({ place: { offset: BESIDE } });

            // Act
            dragThere(scale3(X, ON_ARROW), scale3(X, ON_ARROW + 0.7));

            // Assert
            expectClose(valueOf("place"), [0.7, 0, 0]);
            expect(valueOf("turn")).toEqual(NO_TURN);
        });

        it("counts the position in the units it is given, and the offset in those of the scene", () => {
            // Arrange
            start({ place: { from: [0, 0.2, 0], scale: 0.01, offset: BESIDE } }, { place: { min: -1000, max: 1000 } });
            const place: Base.Point3 = [0, 0.6, 0];

            // Act
            bench.hand.move(bench.host.screen(place));
            bench.host.run(0.6);
            drag(add3(place, scale3(X, ON_ARROW)), add3(place, scale3(X, ON_ARROW + 0.5)));

            // Assert
            expectClose(valueOf("place"), [50, 0, 0], 0);
        });

        it.each([["up", Y], ["along", X]])("turns the thing about the thing's own axis %s, and stays where it is beside it", (_, axis) => {
            // Arrange
            start({ place: { offset: BESIDE } });
            const from = angleTowardsEye(axis);

            // Act
            dragThere(onRing(axis, from - 20), onRing(axis, from), onRing(axis, from + 20));

            // Assert
            expectClose(valueOf("turn"), quaternionAbout(axis, 40));
            expect(valueOf("place")).toEqual([0, 0, 0]);
            expect(seenAt(BESIDE)).toBeGreaterThan(0.5);
        });

        it("is joined to the thing by a line, also while nobody is near", () => {
            // Act
            start({ place: { offset: BESIDE } });

            // Assert
            expect(seenAt([0, 0, 0])).toBeGreaterThan(0.2);
            expect(seenAt(BESIDE)).toBeGreaterThan(0.2);
        });
    });

    it("stands where the application says the thing is, however far the hand has gone", () => {
        // Arrange
        let place: Base.Point3 = [0, 0, 0];
        const asked: Base.Point3[] = [];
        const changed = new Set<() => void>();
        const settle = (next: Base.Point3): void => {
            asked.push(next);
            const length = distance3(next, [0, 0, 0]);
            place = length > 0.5 ? scale3(next, 0.5 / length) : next;
            changed.forEach((tell) => { tell(); });
        };
        const arm: SceneValuesPort = {
            describe: (key) => (key === "place" ? { value: place } : undefined),
            preview: (changes) => { settle(changes["place"] as Base.Point3); },
            commit: (changes) => { settle(changes["place"] as Base.Point3); },
            cancel: (changes) => { settle(changes["place"] as Base.Point3); },
            subscribe: (tell) => {
                changed.add(tell);
                return () => { changed.delete(tell); };
            },
        };
        bench = new Bench({}, { values: arm });
        bench.host.pose = poseLooking(EYE, [0, 0, 0]);
        bench.controls.add({ ...tool, values: { position: "place" } });
        bench.host.run(0.5);

        // Act
        const from = bench.host.screen(scale3(X, ON_ARROW));
        const to = bench.host.screen(scale3(X, ON_ARROW + 2));
        wake();
        bench.hand.move(from);
        bench.host.run(0.1);
        bench.hand.down(from);
        bench.sweep(from, to);
        bench.hand.up(to);
        bench.host.run(0.5);
        wake();

        // Assert
        expectClose(asked.at(-1), [2, 0, 0]);
        expectClose(place, [0.5, 0, 0], 9);
        expect(farthestDrawn()).toBeGreaterThan(0.5 + RING);
        expect(farthestDrawn()).toBeLessThan(0.5 + 2 * RING);
    });

    it("gives back both values when the drag is given up", () => {
        // Arrange
        start();
        const from = bench.host.screen(scale3(X, ON_ARROW));
        const to = bench.host.screen(scale3(X, ON_ARROW + 0.5));

        // Act
        wake();
        bench.hand.move(from);
        bench.host.run(0.1);
        bench.hand.down(from);
        bench.sweep(from, to);
        const during = valueOf("place");
        press("Escape");
        bench.host.run(0.3);

        // Assert
        expectClose(during, [0.5, 0, 0]);
        expect(bench.finals).toEqual([{ place: [0, 0, 0], turn: NO_TURN }]);
    });

    it("gives back the very numbers it was taken with, in the units of the application", () => {
        // Arrange
        start({ place: { from: [0, 0.2, 0], scale: 0.01 } }, { place: { value: [12.3, 0, -4.1], min: -1000, max: 1000 } });
        const middle: Base.Point3 = [0.123, 0.2, -0.041];
        const from = bench.host.screen(add3(middle, scale3(X, ON_ARROW)));

        // Act
        bench.hand.move(bench.host.screen(middle));
        bench.host.run(0.6);
        bench.hand.move(from);
        bench.host.run(0.1);
        bench.hand.down(from);
        bench.sweep(from, bench.host.screen(add3(middle, scale3(X, ON_ARROW + 0.5))));
        const during = valueOf("place");
        press("Escape");
        bench.host.run(0.3);

        // Assert
        expectClose(during, [62.3, 0, -4.1], 0);
        expect(bench.finals).toEqual([{ place: [12.3, 0, -4.1], turn: NO_TURN }]);
    });

    it("has only the grips its values and its settings allow", () => {
        // Arrange
        start({ values: { position: "place" }, grips: ["knob"] });

        // Act
        drag(scale3(X, ON_ARROW), scale3(X, ON_ARROW + 0.5));
        const untouched = valueOf("place");
        drag([0, 0, 0], [0.4, 0.1, -0.2]);

        // Assert
        expect(untouched).toEqual([0, 0, 0]);
        expect(bench.finals).toHaveLength(1);
        expect(Object.keys(bench.finals[0]!)).toEqual(["place"]);
    });

    it("cannot be moved while a value is locked, and says why", () => {
        // Arrange
        start({}, { turn: { disabled: true, hint: "Runs by itself" } });

        // Act
        wake();
        const before = bench.host.texts();
        drag(scale3(X, ON_ARROW), scale3(X, ON_ARROW + 0.5));

        // Assert
        expect(bench.made).toEqual([]);
        expect(before).not.toContain("Runs by itself");
        expect(bench.host.texts()).toContain("Runs by itself");
    });

    it("hides and comes back with its values, and draws only finite numbers", () => {
        // Arrange
        start();
        wake();
        const before = bench.host.strokes.reduce((all, { vertices }) => all + vertices, 0);

        // Act
        bench.values.limit("turn", { value: [0, 0, 0, 0] });
        bench.host.run(1);
        const without = bench.controls.stands("tool");
        bench.values.limit("turn", { value: NO_TURN });
        bench.host.run(1);

        // Assert
        expect(before).toBeGreaterThan(0);
        expect(without).toBe(false);
        expect(bench.controls.stands("tool")).toBe(true);
        expect(bench.host.strokes.every(({ finite }) => finite)).toBe(true);
    });

    it.each<[string, Partial<SceneGizmoOptions>, string]>([
        ["a value that is no place", { values: { position: "turn" } }, "The control \"gizmo\" changes a position of three numbers and a turn of four, a quaternion, and the value \"turn\" does not fit that."],
        ["no value", { values: {} }, "A gizmo needs at least one value to change."],
        ["a scale of 0", { place: { scale: 0 } }, "The place of a gizmo needs three finite numbers to start from, three for an offset, and a scale above 0."],
        ["an offset that is no direction", { place: { offset: [0, NaN, 0] } }, "The place of a gizmo needs three finite numbers to start from, three for an offset, and a scale above 0."],
    ])("refuses %s", (_, options, message) => {
        // Arrange
        bench = new Bench(infos);

        // Act
        const act = (): void => { bench.controls.add({ ...tool, ...options }); };

        // Assert
        expect(act).toThrow(message);
    });
});
