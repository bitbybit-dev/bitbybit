import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, typeIn } from "./__test__/fake-host";
import { padAreaOf } from "./pad-area";
import type { ScenePadOptions, ScenePadSurface } from "./scene-kinds-types";
import { NO_GRASP } from "./pad.constants";
import { scaleOf } from "./scene-number-info";
import type { SceneValueInfos } from "./scene-values-types";
import { SceneView } from "./scene-view";

const bottle: ScenePadSurface = {
    closed: [true, false],
    at: (turn, height) => [Math.sin(turn * Math.PI / 180), height / 100 - 0.5, Math.cos(turn * Math.PI / 180)],
};
const hill: ScenePadSurface = { at: (first, second) => [first, second, 0.4 * Math.cos(first * 2) * Math.cos(second * 2)] };
const infos: SceneValueInfos = {
    turn: { value: 0, min: 0, max: 360, step: 5, unit: "°", name: "Turn" },
    height: { value: 50, min: 0, max: 100, step: 5, unit: "cm", name: "Height" },
};

describe("a pad on a surface that bends", () => {
    let bench: Bench;

    const at = (turn: number, height: number): [number, number] => bench.host.screen(bottle.at(turn, height));
    const start = (options: Partial<ScenePadOptions> = {}, more: SceneValueInfos = {}): void => {
        bench = new Bench({ ...infos, ...more }, { reducedMotion: true });
        bench.host.pose = poseLooking([0, 0.6, 5], [0, 0, 0]);
        bench.controls.add({ kind: "pad", values: ["turn", "height"], update: "live", place: bottle, ...options });
        bench.host.run(0.2);
    };
    const pull = (path: readonly (readonly [number, number])[], shift: number = 0): void => {
        const places = path.map(([turn, height]) => at(turn, height)).map(([x, y]): [number, number] => [x + shift, y]);
        bench.hand.move(places[0]!);
        bench.host.run(0.5);
        bench.hand.down(places[0]!);
        for (const place of places.slice(1)) {
            bench.hand.drag(place);
            bench.host.run(0.05);
        }
        bench.hand.up(places.at(-1)!);
        bench.host.run(0.05);
    };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("stays under the hand", () => {
        // Arrange
        start();

        // Act
        pull([[0, 50], [15, 60], [30, 70], [45, 80]]);

        // Assert
        expect(bench.finals).toEqual([{ turn: 45, height: 80 }]);
    });

    it("keeps the hand where it took the grip, beside its middle", () => {
        // Arrange
        start();

        // Act
        pull([[0, 50], [15, 60], [30, 70]], 8);

        // Assert
        expect(bench.finals).toEqual([{ turn: 30, height: 70 }]);
    });

    it("goes over the seam of a closed direction, and never writes the number of its end", () => {
        // Arrange
        start({}, { turn: { ...infos["turn"]!, value: 30 } });

        // Act
        pull([30, 20, 10, 0, -10, -20, -30].map((turn) => [turn, 50] as const));

        // Assert
        expect(bench.finals).toEqual([{ turn: 330, height: 50 }]);
        expect(bench.made.every(([{ turn }]) => Number(turn) >= 0 && Number(turn) < 360)).toBe(true);
    });

    it("keeps finite numbers when the limits of a closed direction leave one", () => {
        // Arrange
        start({}, { turn: { ...infos["turn"]!, value: 40, min: 40, max: 40 } });

        // Act
        pull([[40, 50], [40, 60], [40, 70]]);
        bench.host.run(0.5);

        // Assert
        expect(bench.finals).toEqual([{ turn: 40, height: 70 }]);
        expect(bench.host.strokes.every(({ finite }) => finite)).toBe(true);
        expect(bench.host.seenNear(at(40, 70), 12)).toBeGreaterThan(0.5);
    });

    it("writes the lowest number for a mark at the end of a closed direction", () => {
        // Arrange
        start({ marks: [{ value: [360, 50], note: "Seam" }] }, { turn: { ...infos["turn"]!, value: 30 } });

        // Act
        bench.hand.move(at(30, 50));
        bench.host.run(0.5);
        bench.hand.down(at(30, 50));
        bench.sweep(at(30, 50), at(1, 51));
        bench.host.run(0.2);
        const texts = bench.host.texts();
        bench.hand.up(at(1, 51));

        // Assert
        expect(bench.finals).toEqual([{ turn: 0, height: 50 }]);
        expect(texts).toContain("Seam");
    });

    it("draws the way from where it was taken over the seam, not round the back", () => {
        // Arrange
        start({}, { turn: { ...infos["turn"]!, value: 60 } });
        bench.host.pose = poseLooking([0, 3, 5], [0, 0, 0]);
        bench.host.run(0.2);

        // Act
        bench.hand.move(at(60, 50));
        bench.host.run(0.5);
        bench.hand.down(at(60, 50));
        bench.sweep(at(60, 50), at(-60, 50), 20);
        bench.host.run(0.5);

        // Assert
        const between = Array.from({ length: 5 }, (_, index) => bench.host.seenNear(at(-45 + index * 22, 50), 5));
        expect(Math.min(...between)).toBeGreaterThan(0.2);
    });

    it("stays on its floor of a ramp that winds up over itself", () => {
        // Arrange
        const ramp: ScenePadSurface = { at: (turn, out) => [Math.cos(turn * Math.PI / 180) * out, turn / 720, Math.sin(turn * Math.PI / 180) * out] };
        start({ place: ramp }, { turn: { value: 100, min: 0, max: 720, step: 5 }, height: { value: 1, min: 0.5, max: 1.5, step: 0.1 } });
        bench.host.pose = poseLooking([0, 6, 0.5], [0, 0, 0]);
        bench.host.run(0.2);
        const hand = (turn: number): [number, number] => bench.host.screen(ramp.at(turn, 1));

        // Act
        bench.hand.move(hand(100));
        bench.host.run(0.5);
        bench.hand.down(hand(100));
        for (let turn = 100; turn <= 150; turn += 2) {
            bench.hand.drag(hand(turn));
        }

        // Assert
        expect(bench.made.map(([{ turn }]) => Number(turn)).every((turn) => turn >= 100 && turn <= 150)).toBe(true);
        expect(bench.values.get("turn")).toBe(150);
    });

    it("does not search its surface for a hand that is on its grip", () => {
        // Arrange
        const seen = vi.fn(bottle.at);
        start({ place: { ...bottle, at: seen } });
        bench.hand.move(at(0, 50));
        bench.host.run(0.5);
        seen.mockClear();

        // Act
        bench.host.run(0.001);

        // Assert
        expect(seen.mock.calls.length).toBeGreaterThan(0);
        expect(seen.mock.calls.filter(([, height]) => Math.abs(height - 100 / 18) < 1e-9)).toEqual([]);
    });

    const drawnNear = (point: readonly [number, number, number], pixels: number): boolean => {
        const [x, y] = bench.host.screen([...point]);
        const lines = bench.host.strokes.flatMap(({ points }) => Array.from({ length: points.length / 3 }, (_, index) => bench.host.screen([points[index * 3]!, points[index * 3 + 1]!, points[index * 3 + 2]!])));
        return lines.some(([left, top]) => Math.hypot(left - x, top - y) < pixels);
    };

    it("draws its lines on the surface, and no border where a direction closes", () => {
        // Arrange
        start({}, { turn: { ...infos["turn"]!, value: 45 } });

        // Act
        bench.hand.move(at(45, 50));
        bench.host.run(0.5);

        // Assert
        expect([10, 25, 60, 80].map((turn) => drawnNear(bottle.at(turn, 50), 6))).toEqual([true, true, true, true]);
        expect(drawnNear(bottle.at(60, 100), 6)).toBe(true);
        expect([94, 6].map((height) => drawnNear(bottle.at(0, height), 4))).toEqual([false, false]);
    });

    it("closes in its second direction too", () => {
        // Arrange
        const ring: ScenePadSurface = { closed: [false, true], at: (along, turn) => [along / 100 - 0.5, Math.sin(turn * Math.PI / 180), Math.cos(turn * Math.PI / 180)] };
        start({ place: ring, values: ["height", "turn"] }, { turn: { ...infos["turn"]!, value: 20 } });
        const hand = (turn: number): [number, number] => bench.host.screen(ring.at(50, turn));

        // Act
        bench.hand.move(hand(20));
        bench.host.run(0.5);
        bench.hand.down(hand(20));
        bench.sweep(hand(20), hand(-15), 10);
        bench.hand.up(hand(-15));

        // Assert
        expect(bench.finals).toEqual([{ height: 50, turn: 345 }]);
    });

    it("hides while the function of its place gives a facing without a length", () => {
        // Arrange
        let facing: [number, number, number] = [0, 0, 0];
        start({ place: () => ({ ...bottle, facing }) });

        // Act
        pull([[0, 50], [15, 60]]);
        const before = [bench.made.length, bench.host.seenNear(at(0, 50), 6)];
        facing = [0, 0, 1];
        bench.host.run(0.5);
        pull([[0, 50], [15, 60]]);

        // Assert
        expect(before).toEqual([0, 0]);
        expect(bench.finals).toEqual([{ turn: 15, height: 60 }]);
    });

    it("fades where it is told to face away", () => {
        // Arrange
        start({ place: { ...bottle, facing: [0, 0, -2] } });

        // Act
        pull([[0, 50], [15, 60]]);

        // Assert
        expect(bench.made).toEqual([]);
        expect(bench.host.seenNear(at(0, 50), 6)).toBeLessThan(0.2);
    });

    it("keeps its grip near the hand while it goes over the seam", () => {
        // Arrange
        start({}, { turn: { ...infos["turn"]!, value: 30 } });
        const gaps: number[] = [];

        // Act
        bench.hand.move(at(30, 50));
        bench.host.run(0.5);
        bench.hand.down(at(30, 50));
        for (let turn = 30; turn >= -30; turn -= 1) {
            bench.hand.drag(at(turn, 50));
            bench.host.run(0.05);
            gaps.push(bench.host.seenNear(at(turn, 50), 14));
        }

        // Assert
        expect(Math.min(...gaps)).toBeGreaterThan(0.5);
    });

    it("stops at the borders of an open direction", () => {
        // Arrange
        start();

        // Act
        pull([[0, 50], [0, 80], [0, 100], [0, 140]]);

        // Assert
        expect(bench.finals).toEqual([{ turn: 0, height: 100 }]);
    });

    it("stays on the front when the hand goes over the rim, where the inside of the back is seen", () => {
        // Arrange
        start();
        bench.host.pose = poseLooking([0, 2.5, 5], [0, 0, 0]);
        bench.host.run(0.2);

        // Act
        pull([[0, 50], [0, 90], [180, 90], [180, 70]]);

        // Assert
        expect(bench.finals).toEqual([{ turn: 0, height: 100 }]);
    });

    it("stays on the side of the viewer when the hand leaves the shape", () => {
        // Arrange
        start();
        const [x, y] = at(90, 50);

        // Act
        bench.hand.move(at(0, 50));
        bench.host.run(0.5);
        bench.hand.down(at(0, 50));
        bench.sweep(at(0, 50), [x + 200, y], 12);
        const turn = Number(bench.values.get("turn"));

        // Assert
        expect(turn).toBeGreaterThan(60);
        expect(turn).toBeLessThan(105);
    });

    it("keeps both numbers beside the grip, however far round the shape it stands", () => {
        // Arrange
        start({}, { turn: { ...infos["turn"]!, value: 330 } });
        const [x, y] = at(330, 50);

        // Act
        bench.hand.move([x, y]);
        bench.host.run(0.5);

        // Assert
        const gaps = ["330°", "50"].map((text) => {
            const [left, top] = bench.host.screen(bench.host.images.find(({ shown, canvas }) => shown && shown.alpha > 0.5 && canvas.texts.includes(text))!.shown!.center);
            return Math.hypot(left - x, top - y);
        });
        expect(Math.max(...gaps)).toBeLessThan(70);
    });

    it("wraps a typed number of a closed direction", () => {
        // Arrange
        start();
        bench.hand.move(at(0, 50));
        bench.host.run(0.5);

        // Act
        typeIn("370", bench.host.element);
        bench.host.run(0.2);

        // Assert
        expect(bench.finals).toEqual([{ turn: 10 }]);
    });

    describe("asked for the place under a hand", () => {
        const view = new SceneView();
        view.pose = poseLooking([0, 0, 5], [0, 0, 0]);
        const side = padAreaOf(bottle, [scaleOf({ min: 0, max: 360 }), scaleOf({ min: 0, max: 100 })])!;
        const turnUnder = (turn: number, now: number, from: number | undefined): number => {
            const { x, y } = view.project(side.pointAt([turn, 50]));
            return side.under(view, x, y, [now, 50], from === undefined ? NO_GRASP : side.graspAt(view, [from, 50]))!.numbers[0];
        };

        it.each([[70, 85, 0], [290, 275, 0], [60, 78.46, undefined], [300, 281.54, undefined]])("gives the front at %s with the grip at %s, on the edge of what is seen", (turn, now, from) => {
            // Act
            const found = turnUnder(turn, now, from);

            // Assert
            expect(found).toBeCloseTo(turn, 0);
        });

        it("stays on the floor of its grip, also when that was taken where its side could not be told", () => {
            // Arrange
            const ramp: ScenePadSurface = { at: (turn, out) => [Math.cos(turn * Math.PI / 180) * out, turn / 720, Math.sin(turn * Math.PI / 180) * out] };
            const area = padAreaOf(ramp, [scaleOf({ min: 0, max: 720 }), scaleOf({ min: 0.5, max: 1.5 })])!;
            const above = new SceneView();
            above.pose = poseLooking([0, 6, 0.5], [0, 0, 0]);
            const { x, y } = above.project(area.pointAt([104, 1]));

            // Act
            const { numbers } = area.under(above, x, y, [100, 1], NO_GRASP)!;

            // Assert
            expect(numbers[0]).toBeCloseTo(104, 0);
        });
    });

    it("finds back the numbers of any place that is seen, for any camera", () => {
        // Arrange
        start();
        const scales = [scaleOf({ min: -1, max: 1 }), scaleOf({ min: -1, max: 1 })] as const;
        const area = padAreaOf(hill, scales)!;
        const between = (most: number): fc.Arbitrary<number> => fc.double({ min: -most, max: most, noNaN: true });

        // Act
        const property = fc.property(between(0.95), between(0.95), between(1.5), between(1.5), (first, second, left, up) => {
            const view = new SceneView();
            view.pose = poseLooking([left, up, 5], [0, 0, 0]);
            const { x, y } = view.project(area.pointAt([first, second]));
            const { numbers, inside } = area.under(view, x, y, [0, 0], NO_GRASP)!;
            const found = view.project(area.pointAt(numbers));
            return inside && Math.hypot(found.x - x, found.y - y) < 0.5;
        });

        // Assert
        expect(() => { fc.assert(property, { numRuns: 200 }); }).not.toThrow();
    });

    it("has directions of the length 1, also where the surface comes to a point", () => {
        // Arrange
        const scales = [scaleOf({ min: 0, max: 360 }), scaleOf({ min: 0, max: 180 })] as const;
        const ball: ScenePadSurface = { at: (turn, tilt) => [Math.sin(tilt * Math.PI / 180) * Math.cos(turn * Math.PI / 180), Math.cos(tilt * Math.PI / 180), Math.sin(tilt * Math.PI / 180) * Math.sin(turn * Math.PI / 180)] };
        const area = padAreaOf(ball, scales)!;

        // Act
        const lengths = ([[0, 0], [90, 90], [360, 180]] as const).flatMap(([turn, tilt]) => area.waysAt([turn, tilt]).map((way) => Math.hypot(...way)));

        // Assert
        lengths.forEach((length) => { expect(length).toBeCloseTo(1, 9); });
    });
});
