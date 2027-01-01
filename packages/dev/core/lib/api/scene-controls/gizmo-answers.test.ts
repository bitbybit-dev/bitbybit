import type { Base } from "@bitbybit-dev/base";
import { quaternionAbout, quaternionProduct, quaternionTurned } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/quaternions";
import { add3, distance2, polar2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, press } from "./__test__/fake-host";
import { GIZMO } from "./gizmo.constants";
import type { SceneGizmoOptions } from "./scene-gizmo-types";
import type { SceneValue, SceneValueChanges, SceneValueInfo, SceneValuesPort } from "./scene-values-types";

type Pixels = readonly [number, number];

const EYE: Base.Point3 = [3, 2.4, 4];
const DISTANCE = Math.hypot(...EYE);
const RING = GIZMO.radius * DISTANCE * 2 * Math.tan(Math.PI / 8) / 600;
const ON_ARROW = 0.8 * RING;
const X: Base.Vector3 = [1, 0, 0];
const Z: Base.Vector3 = [0, 0, 1];
const AT_ONCE = 0;
const tool: SceneGizmoOptions = { kind: "gizmo", id: "tool", update: "live", values: { position: "place", turn: "turn" } };

class SlowApp implements SceneValuesPort {
    readonly asked: SceneValueChanges[] = [];
    readonly finals: SceneValueChanges[] = [];
    readonly info: Record<string, SceneValueInfo> = { place: { value: [0, 0, 0] }, turn: { value: [0, 0, 0, 1] } };
    private readonly told = new Set<() => void>();

    constructor(private readonly milliseconds: number) { }

    describe(key: string): SceneValueInfo | undefined { return this.info[key]; }

    preview(changes: SceneValueChanges): void | Promise<void> { return this.take(changes); }

    commit(changes: SceneValueChanges): void | Promise<void> { return this.finish(changes); }

    cancel(changes: SceneValueChanges): void | Promise<void> { return this.finish(changes); }

    subscribe(tell: () => void): () => void {
        this.told.add(tell);
        return () => { this.told.delete(tell); };
    }

    set(key: string, value: SceneValue, more: Partial<SceneValueInfo> = {}): void {
        this.info[key] = { ...this.info[key], ...more, value };
        this.told.forEach((tell) => { tell(); });
    }

    private finish(changes: SceneValueChanges): void | Promise<void> {
        this.finals.push(changes);
        return this.take(changes);
    }

    private take(changes: SceneValueChanges): void | Promise<void> {
        this.asked.push(changes);
        const settle = (): void => { Object.entries(changes).forEach(([key, value]) => { this.set(key, value); }); };
        if (this.milliseconds === AT_ONCE) {
            settle();
            return undefined;
        }
        return new Promise((resolve) => {
            setTimeout(() => {
                settle();
                resolve();
            }, this.milliseconds);
        });
    }
}

const expectClose = (received: SceneValue | undefined, expected: readonly number[], digits: number = 2): void => {
    const numbers = received as readonly number[];
    expect(numbers).toHaveLength(expected.length);
    expected.forEach((value, at) => { expect(numbers[at]).toBeCloseTo(value, digits); });
};

describe("a gizmo and the application that answers it", () => {
    let bench: Bench;
    let app: SlowApp;

    const start = (options: Partial<SceneGizmoOptions> = {}, milliseconds: number = AT_ONCE, eye: Base.Point3 = EYE, type: "mouse" | "touch" = "mouse"): void => {
        app = new SlowApp(milliseconds);
        bench = new Bench({}, { values: app }, type);
        bench.host.pose = poseLooking(eye, [0, 0, 0]);
        bench.controls.add({ ...tool, ...options });
        bench.host.run(0.5);
    };
    const pass = async (milliseconds: number): Promise<void> => {
        await vi.advanceTimersByTimeAsync(milliseconds);
        bench.host.run(milliseconds / 1000);
    };
    const wakeAt = (place: Base.Point3): void => {
        bench.hand.move(bench.host.screen(place));
        bench.host.run(0.6);
    };
    const take = (at: Pixels): void => {
        bench.hand.move(at);
        bench.host.run(0.1);
        bench.hand.down(at);
    };
    const arrowAt = (place: Base.Point3, further: number = 0): Pixels => bench.host.screen(add3(place, [ON_ARROW + further, 0, 0]));
    const drawn = (): number[] => bench.host.strokes.flatMap(({ points }) => Array.from({ length: points.length / 3 }, (_, at) => points[at * 3]!));
    const rightmost = (): number => Math.max(...drawn());

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    describe("gives back the very values it was taken with", () => {
        it("when the place it is counted from is lost while it is held", () => {
            // Arrange
            let from: Base.Point3 = [0, 0, 0];
            start({ place: () => ({ from }) });
            wakeAt([0, 0, 0]);
            take(arrowAt([0, 0, 0]));
            bench.sweep(arrowAt([0, 0, 0]), arrowAt([0, 0, 0], 0.5));

            // Act
            from = [NaN, 0, 0];
            bench.host.run(0.1);
            from = [0, 0, 0];
            bench.host.run(0.5);

            // Assert
            expect(app.finals).toEqual([{ place: [0, 0, 0], turn: [0, 0, 0, 1] }]);
            expect(bench.controls.stands("tool")).toBe(true);
        });

        it("when that place moved meanwhile, and with a turn that has not the length 1", () => {
            // Arrange
            let from: Base.Point3 = [0, 0, 0];
            start({ place: () => ({ from }) });
            app.set("turn", [0, 0, 0, 2]);
            wakeAt([0, 0, 0]);
            take(arrowAt([0, 0, 0]));
            bench.sweep(arrowAt([0, 0, 0]), arrowAt([0, 0, 0], 0.5));

            // Act
            from = [1, 0, 0];
            bench.host.run(0.05);
            press("Escape");

            // Assert
            expect(app.finals).toEqual([{ place: [0, 0, 0], turn: [0, 0, 0, 2] }]);
        });
    });

    it("moves by as much as the hand while the place it is counted from follows the value", () => {
        // Arrange
        start({ place: () => ({ from: [(app.info["place"]!.value as readonly number[])[0]!, 0, 0] }) });
        wakeAt([0, 0, 0]);
        take(arrowAt([0, 0, 0]));

        // Act
        bench.sweep(arrowAt([0, 0, 0]), arrowAt([0, 0, 0], 0.6), 12);

        // Assert
        expectClose(app.asked.at(-1)?.["place"], [0.6, 0, 0]);
    });

    describe("while the application is slow", () => {
        it("is taken where it is drawn, and goes on from there", async () => {
            // Arrange
            start({ update: "release" }, 1000);
            wakeAt([0, 0, 0]);
            take(arrowAt([0, 0, 0]));
            bench.sweep(arrowAt([0, 0, 0]), arrowAt([0, 0, 0], 1));
            bench.hand.up(arrowAt([0, 0, 0], 1));
            await pass(100);

            // Act
            take(arrowAt([1, 0, 0]));
            bench.sweep(arrowAt([1, 0, 0]), arrowAt([1, 0, 0], 0.5));
            bench.hand.up(arrowAt([1, 0, 0], 0.5));
            await pass(3000);

            // Assert
            expect(app.finals).toHaveLength(2);
            expectClose(app.finals[0]?.["place"], [1, 0, 0]);
            expectClose(app.finals[1]?.["place"], [1.5, 0, 0]);
        });

        it("goes with the hand and never steps back while it is pulled one way", async () => {
            // Arrange
            start({ update: "live" }, 200);
            wakeAt([0, 0, 0]);
            const from = arrowAt([0, 0, 0]);
            const to = arrowAt([0, 0, 0], 1);
            take(from);
            await pass(100);
            const seen: number[] = [];

            // Act
            for (let step = 1; step <= 40; step++) {
                bench.hand.drag([from[0] + (to[0] - from[0]) * step / 40, from[1] + (to[1] - from[1]) * step / 40]);
                await pass(25);
                seen.push(rightmost());
            }

            // Assert
            const backwards = seen.slice(1).map((now, at) => seen[at]! - now);
            expect(Math.max(...backwards)).toBeLessThan(0.02);
            expect(seen.at(-1)! - seen[0]!).toBeGreaterThan(0.6);
        });

        it("goes to where the thing ended up once the application has answered", async () => {
            // Arrange
            start({ update: "release" }, 300);
            wakeAt([0, 0, 0]);
            take(arrowAt([0, 0, 0]));
            bench.sweep(arrowAt([0, 0, 0]), arrowAt([0, 0, 0], 1));
            bench.hand.up(arrowAt([0, 0, 0], 1));
            await pass(400);

            // Act
            app.set("place", [0.2, 0, 0]);
            await pass(600);
            wakeAt([0.2, 0, 0]);
            take(arrowAt([0.2, 0, 0]));
            bench.sweep(arrowAt([0.2, 0, 0]), arrowAt([0.2, 0, 0], 0.3));
            bench.hand.up(arrowAt([0.2, 0, 0], 0.3));

            // Assert
            expectClose(app.finals.at(-1)?.["place"], [0.5, 0, 0]);
        });
    });

    describe("under a finger", () => {
        const around = (radius: number): Pixels[] => {
            const [x, y] = bench.host.screen([0, 0, 0]);
            return Array.from({ length: 24 }, (_, at): Pixels => {
                const [right, up] = polar2(radius, at * Math.PI / 12);
                return [x + right, y + up];
            });
        };
        const takenAt = (place: Pixels): boolean => {
            const before = app.asked.length;
            bench.hand.down(place);
            bench.sweep(place, [place[0] + 30, place[1] + 20]);
            press("Escape");
            bench.hand.up(place);
            bench.host.run(1);
            return app.asked.length > before;
        };

        it.each([40, 60, 80])("leaves what is %d pixels beside it to the camera while it sleeps, for nothing is drawn there", (radius) => {
            // Arrange
            start({}, AT_ONCE, EYE, "touch");

            // Act
            const taken = around(radius).filter(takenAt);

            // Assert
            expect(taken).toEqual([]);
        });

        it("is moved by the mark that is drawn, with room for a finger, and has its arrows and rings once it was tapped", () => {
            // Arrange
            start({}, AT_ONCE, EYE, "touch");
            const byTheMark = around(18).filter(takenAt);
            const [x, y] = bench.host.screen([0, 0, 0]);

            // Act
            bench.hand.tap([x + 40, y]);
            bench.host.run(0.6);
            const [aheadX, aheadY] = bench.host.screen([ON_ARROW * GIZMO.coarse, 0, 0]);
            const onArrow = takenAt([aheadX, aheadY]);

            // Assert
            expect(byTheMark).toHaveLength(24);
            expect(onArrow).toBe(true);
        });
    });

    describe("a ring seen along its own axis", () => {
        const eyes: [string, Base.Point3][] = [["straight on", [0, 5, 0.00001]], ["a little aside", [0, 5, 0.3]]];

        it.each(eyes)("is taken all the way round, %s", (_, eye) => {
            // Arrange
            start({ grips: ["rings"] }, AT_ONCE, eye);
            wakeAt([0, 0, 0]);
            const radius = GIZMO.radius * Math.hypot(...eye) * 2 * Math.tan(Math.PI / 8) / 600;

            // Act
            const refused = Array.from({ length: 12 }, (__, at) => at * 30 + 15).filter((degrees) => {
                const [x, z] = polar2(radius, degrees * Math.PI / 180);
                const at = bench.host.screen([x, 0, z]);
                bench.hand.move(at);
                bench.host.run(0.1);
                bench.hand.down(at);
                const before = app.asked.length;
                bench.sweep(at, bench.host.screen([z, 0, -x]));
                const isTaken = app.asked.length > before && Math.abs((app.info["turn"]!.value as readonly number[])[1]!) > 0.1;
                press("Escape");
                bench.hand.up(at);
                bench.host.run(0.2);
                return !isTaken;
            });

            // Assert
            expect(refused).toEqual([]);
        });
    });

    describe("keeps to the limits of the position", () => {
        it("on the line of an arrow that is turned, which gets shorter and does not bend", () => {
            // Arrange
            start();
            const turn = quaternionAbout(Z, 30);
            const own = quaternionTurned(turn, X);
            app.set("turn", turn);
            app.set("place", [0, 0, 0], { min: -1, max: 1 });
            bench.host.run(0.1);
            wakeAt([0, 0, 0]);
            const from = bench.host.screen(scale3(own, ON_ARROW));
            const to = bench.host.screen(scale3(own, ON_ARROW + 1.8));

            // Act
            take(from);
            bench.sweep(from, to);

            // Assert
            expectClose(app.asked.at(-1)?.["place"], [1, Math.tan(Math.PI / 6), 0], 6);
        });

        it.each([["one way", 0.7], ["the other way", -0.7]])("also on the floor, along an arrow that leans by what was rounded off its turn, %s", (_, way) => {
            // Arrange
            start();
            const level = quaternionAbout([0, 1, 0], 10);
            const tilted = quaternionProduct(level, quaternionAbout(X, 20)).map((part) => Number(part.toFixed(4))) as Base.Quaternion;
            const own = quaternionTurned(level, X);
            app.set("turn", tilted);
            app.set("place", [5, 0, 5], { min: 0, max: 10 });
            bench.host.pose = poseLooking(add3([5, 0, 5], EYE), [5, 0, 5]);
            bench.host.run(0.1);
            wakeAt([5, 0, 5]);
            const from = bench.host.screen(add3([5, 0, 5], scale3(own, ON_ARROW)));
            const to = bench.host.screen(add3([5, 0, 5], scale3(own, ON_ARROW + way)));

            // Act
            take(from);
            bench.sweep(from, to);

            // Assert
            expectClose(app.asked.at(-1)?.["place"], add3([5, 0, 5], scale3(own, way)), 2);
            expect(app.asked.every(({ place }) => (place as readonly number[])[1]! >= 0)).toBe(true);
        });

        it.each<[string, number, number, Pixels]>([["an arrow", 0.164, 0.434, [1, 0]], ["the knob", 0.035, 0.334, [0, 0]]])("never by the last digit past them, pulled by %s", (_, value, max, [along]) => {
            // Arrange
            start({}, AT_ONCE, [0, 0, 5]);
            app.set("place", [value, value, value], { min: 0, max });
            bench.host.run(0.1);
            wakeAt([value, value, value]);
            const from = bench.host.screen([value + along * ON_ARROW, value, value]);
            const to = bench.host.screen([value + along * ON_ARROW + 1, value, value]);

            // Act
            take(from);
            bench.sweep(from, to);

            // Assert
            expect((app.asked.at(-1)?.["place"] as readonly number[])[0]).toBe(max);
        });

        it("and leaves a thing outside them where it is when it is only turned", () => {
            // Arrange
            start({ grips: ["rings"] }, AT_ONCE, [0, 0, 5]);
            app.set("place", [0.5, 0, 0], { min: 1, max: 2 });
            bench.host.run(0.1);
            wakeAt([0.5, 0, 0]);
            const [x, y] = bench.host.screen([0.5, 0, 0]);

            // Act
            take([x + 25, y]);
            bench.sweep([x + 25, y], [x + 55, y]);

            // Assert
            expect(app.asked.length).toBeGreaterThan(0);
            expect(app.asked.every(({ place }) => (place as readonly number[]).join() === "0.5,0,0")).toBe(true);
        });
    });

    it.each([
        ["points away from the eye is pushed", -1, 1], ["points to the eye is pulled back", 1, 1],
        ["points away from an eye close by is pushed", -1, 0.02], ["points to an eye close by is pulled back", 1, 0.02],
    ] as const)("stops a thing whose arrow %s before it is too small to see", (_, side, size) => {
        // Arrange
        const eye: Base.Point3 = [4 * side * size, 1.5 * size, size];
        start({}, AT_ONCE, eye);
        wakeAt([0, 0, 0]);
        const from = bench.host.screen([0.9 * RING * size, 0, 0]);
        const [endX, endY] = bench.host.screen([-1e6 * side, 0, 0]);
        const beyond: Pixels = [endX + (endX - from[0]) * 0.2, endY + (endY - from[1]) * 0.2];

        // Act
        take(from);
        bench.sweep(from, beyond, 60);
        const farthest = Math.max(...app.asked.map(({ place }) => -side * (place as readonly number[])[0]!));

        // Assert
        expect(farthest).toBeGreaterThan(5 * Math.hypot(...eye));
        expect(farthest).toBeLessThan(GIZMO.smallest * 1.3 * Math.hypot(...eye));
    });

    it("asks for nothing while a ring is pulled by less than half a step, also when the turn has not quite the length 1", () => {
        // Arrange
        start({ grips: ["rings"], turnStep: 15 }, AT_ONCE, [0, 0, 5]);
        app.set("turn", [0, 0.3827, 0, 0.9239]);
        bench.host.run(0.1);
        wakeAt([0, 0, 0]);
        const [x, y] = bench.host.screen([0, 0, 0]);
        const atRing: Pixels = [x + GIZMO.radius * Math.SQRT1_2, y + GIZMO.radius * Math.SQRT1_2];

        // Act
        take(atRing);
        bench.sweep(atRing, [atRing[0] + 3, atRing[1] - 3]);
        const askedBelowHalfAStep = app.asked.length;
        bench.sweep([atRing[0] + 3, atRing[1] - 3], [atRing[0] + 15, atRing[1] - 40]);

        // Assert
        expect(askedBelowHalfAStep).toBe(0);
        expect(app.asked.length).toBeGreaterThan(0);
    });

    it("gives clean numbers for whole steps", () => {
        // Arrange
        start({ moveStep: 0.1, place: { scale: 0.7 } });
        app.set("place", [0.1, 0, 0]);
        bench.host.run(0.1);
        wakeAt([0.07, 0, 0]);

        // Act
        take(arrowAt([0.07, 0, 0]));
        bench.sweep(arrowAt([0.07, 0, 0]), arrowAt([0.07, 0, 0], 0.7), 20);

        // Assert
        const numbers = app.asked.map(({ place }) => (place as readonly number[])[0]!);
        expect(numbers.length).toBeGreaterThan(5);
        expect(numbers.filter((number) => String(number).length > 3)).toEqual([]);
    });

    it("says why it cannot be moved, above itself, and only for a while", () => {
        // Arrange
        start();
        app.set("turn", [0, 0, 0, 1], { disabled: true, hint: "Runs by itself" });
        bench.host.run(0.1);
        wakeAt([0, 0, 0]);

        // Act
        take(arrowAt([0, 0, 0]));
        bench.host.run(0.3);
        const said = bench.host.texts();
        bench.hand.up(arrowAt([0, 0, 0]));
        bench.host.run(4);

        // Assert
        expect(said).toEqual(["Runs by itself"]);
        expect(bench.host.texts()).toEqual([]);
        expect(app.asked).toEqual([]);
    });

    it("sends the turn it was taken with along with every move, so that a tool keeps its direction", () => {
        // Arrange
        start();
        wakeAt([0, 0, 0]);
        take(arrowAt([0, 0, 0]));

        // Act
        bench.sweep(arrowAt([0, 0, 0]), arrowAt([0, 0, 0], 0.2));
        app.set("turn", [0, 0.6, 0, 0.8]);
        bench.sweep(arrowAt([0, 0, 0], 0.2), arrowAt([0, 0, 0], 0.5));

        // Assert
        expect(app.asked.at(-1)?.["turn"]).toEqual([0, 0, 0, 1]);
    });

    it.each<[string, Partial<SceneGizmoOptions>, string]>([
        ["a size that is no number", { size: NaN }, "The size of a gizmo needs a number of pixels above 0."],
        ["grips that none of its values allow", { values: { position: "place" }, grips: ["rings"] }, "A gizmo needs a grip to be taken by: arrows and a knob for its position, or rings for its turn."],
        ["one value for both", { values: { position: "turn", turn: "turn" } }, "The control \"gizmo\" changes a position of three numbers and a turn of four, a quaternion, and the value \"turn\" does not fit that."],
    ])("refuses %s", (_, options, message) => {
        // Arrange
        start();

        // Act
        const act = (): void => { bench.controls.add({ ...tool, id: "other", ...options }); };

        // Assert
        expect(act).toThrow(message);
    });

    it("is as easy to hit at its middle with a finger as the other controls", () => {
        // Assert
        expect(GIZMO.knobRoomCoarse).toBeGreaterThan(2 * GIZMO.knobRoom);
        expect(distance2([0, 0], [GIZMO.knobRoomCoarse, 0])).toBeLessThan(GIZMO.radius * GIZMO.coarse - GIZMO.roomCoarse);
    });
});
