import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, press, typeIn } from "./__test__/fake-host";
import type { SceneRailCurve, SceneRailPath } from "./scene-kinds-types";
import type { SceneValueInfos } from "./scene-values-types";

type Point = [number, number, number];

const polar = (radius: number, degrees: number): Point => [radius * Math.cos(degrees * Math.PI / 180), radius * Math.sin(degrees * Math.PI / 180), 0];

const corner: Point[] = [[-1, -0.5, 0], [1, -0.5, 0], [1, 0.5, 0]];
const frame: Point[] = [[-1, -0.5, 0], [1, -0.5, 0], [1, 0.5, 0], [-1, 0.5, 0]];

describe("tracks that bend", () => {
    let bench: Bench;

    const gap = (point: Point): number => {
        const [x, y] = bench.host.screen(point);
        const label = bench.host.images.filter(({ shown }) => shown && shown.alpha > 0.5).map(({ shown }) => bench.host.screen(shown!.center));
        return Math.min(...label.map(([left, top]) => Math.hypot(left - x, top - y)));
    };
    const start = (infos: SceneValueInfos): void => {
        bench = new Bench(infos, { reducedMotion: true });
    };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("keep the grip of a dial without ends under the hand while it goes over the seam", () => {
        // Arrange
        start({ turn: { value: 340, min: 0, max: 360, step: 5, unit: "°" } });
        bench.controls.add({ kind: "dial", value: "turn", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 1 }, update: "live" });
        bench.host.run(0.2);
        const hand = (degrees: number): [number, number] => bench.host.screen(polar(1, degrees));

        // Act
        bench.hand.move(hand(340));
        bench.host.run(0.5);
        bench.hand.down(hand(340));
        const away: number[] = [];
        for (let degrees = 340; degrees <= 380; degrees += 0.5) {
            bench.hand.drag(hand(degrees));
            bench.host.run(0.05);
            away.push(gap(polar(1, degrees)));
        }

        // Assert
        expect(Math.max(...away)).toBeLessThan(60);
        expect(bench.values.get("turn")).toBe(20);
    });

    const alongFrame = (length: number): Point => {
        const place = ((length % 600) + 600) % 600;
        if (place <= 200) {
            return [-1 + place / 100, -0.5, 0];
        }
        if (place <= 300) {
            return [1, -0.5 + (place - 200) / 100, 0];
        }
        return place <= 500 ? [1 - (place - 300) / 100, 0.5, 0] : [-1, 0.5 - (place - 500) / 100, 0];
    };
    const onRail = (place: SceneRailPath | SceneRailCurve, info: SceneValueInfos[string]): void => {
        start({ handle: info });
        bench.controls.add({ kind: "rail", value: "handle", place, update: "live" });
        bench.host.run(0.2);
    };
    const pull = (path: readonly Point[]): void => {
        const [first, ...rest] = path.map((point) => bench.host.screen(point));
        bench.hand.move(first!);
        bench.host.run(0.5);
        bench.hand.down(first!);
        for (const place of rest) {
            bench.hand.drag(place);
            bench.host.run(0.05);
        }
        bench.hand.up(rest.at(-1)!);
        bench.host.run(0.05);
    };
    it("slide round a corner, with the length along the edges as the number", () => {
        // Arrange
        onRail({ points: corner, scale: 0.01 }, { value: 100, min: 0, step: 5, unit: "cm" });

        // Act
        pull([[0, -0.5, 0], [0.5, -0.5, 0], [1, -0.5, 0], [1, -0.25, 0], [1, 0.2, 0]]);

        // Assert
        expect(bench.finals).toEqual([{ handle: 270 }]);
    });

    it("end where the line ends, whatever the limits say", () => {
        // Arrange
        onRail({ points: corner, scale: 0.01 }, { value: 100, min: 0, max: 900, step: 5, unit: "cm" });

        // Act
        pull([[0, -0.5, 0], [1, -0.5, 0], [1, 0.4, 0], [1, 1.2, 0]]);

        // Assert
        expect(bench.finals).toEqual([{ handle: 300 }]);
    });

    it("stay inside limits that are shorter than the line", () => {
        // Arrange
        onRail({ points: corner, scale: 0.01 }, { value: 100, min: 20, max: 230, step: 5, unit: "cm" });

        // Act
        pull([[0, -0.5, 0], [1, -0.5, 0], [1, 0.4, 0]]);
        pull([[1, -0.2, 0], [1, -0.5, 0], [0, -0.5, 0], [-1, -0.5, 0]]);

        // Assert
        expect(bench.finals).toEqual([{ handle: 230 }, { handle: 20 }]);
    });

    it("go round a closed wire, over its corners and its seam", () => {
        // Arrange
        onRail({ points: frame, scale: 0.01, closed: true }, { value: 0, min: 0, step: 10, unit: "cm" });
        const back = Array.from({ length: 27 }, (_, index) => alongFrame(-index * 10));
        const twice = Array.from({ length: 121 }, (_, index) => alongFrame(340 + index * 10));

        // Act
        pull(back);
        pull(twice);

        // Assert
        expect(bench.finals).toEqual([{ handle: 340 }, { handle: 340 }]);
        expect(bench.made.flatMap(([{ handle }]) => Number(handle)).every((value) => value >= 0 && value < 600)).toBe(true);
    });

    it("have ends on a closed wire when the limits leave a part of it out", () => {
        // Arrange
        onRail({ points: frame, scale: 0.01, closed: true }, { value: 100, min: 50, max: 450, step: 10, unit: "cm" });

        // Act
        pull([[0, -0.5, 0], [-0.5, -0.5, 0], [-0.8, -0.5, 0], [-1, -0.5, 0]]);

        // Assert
        expect(bench.values.get("handle")).toBe(50);
    });

    it("run a percentage over a line of any length", () => {
        // Arrange
        onRail({ points: corner, stretched: true }, { value: 0, min: 0, max: 100, step: 1, unit: "%" });

        // Act
        pull([[-1, -0.5, 0], [0, -0.5, 0], [1, -0.5, 0], [1, 0, 0]]);

        // Assert
        expect(bench.finals).toEqual([{ handle: 83 }]);
    });

    it("follow any curve, with what the curve is asked with as the number", () => {
        // Arrange
        const at = (value: number): Point => [2 * value - 1, 0.5 * Math.sin(value * Math.PI), 0];
        onRail({ at }, { value: 0.2, min: 0, max: 1, step: 0.05 });

        // Act
        pull([0.2, 0.3, 0.4, 0.5, 0.6, 0.7].map(at));

        // Assert
        expect(bench.finals).toEqual([{ handle: 0.7 }]);
    });

    it("go round a closed curve", () => {
        // Arrange
        const at = (value: number): Point => polar(1, value * 360);
        onRail({ at, closed: true }, { value: 0.9, min: 0, max: 1, step: 0.05 });

        // Act
        pull([0.9, 0.95, 1, 1.05, 1.1].map(at));

        // Assert
        expect(bench.finals).toEqual([{ handle: 0.1 }]);
    });

    it("draw the line through its corners, not past them", () => {
        // Arrange
        onRail({ points: corner, scale: 0.01 }, { value: 290, min: 0, step: 5, unit: "cm" });
        const [x, y] = bench.host.screen(corner[1]!);

        // Act
        bench.hand.move(bench.host.screen([1, 0.4, 0]));
        bench.host.run(0.5);

        // Assert
        const drawn = bench.host.strokes.flatMap(({ points }) => Array.from({ length: points.length / 3 }, (_, index) => bench.host.screen([points[index * 3]!, points[index * 3 + 1]!, points[index * 3 + 2]!])));
        expect(Math.min(...drawn.map(([left, top]) => Math.hypot(left - x, top - y)))).toBeLessThan(3);
    });

    it("wrap a typed length at the end of the wire, also when that is off the steps", () => {
        // Arrange
        const triangle: Point[] = [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0, 0.5, 0]];
        onRail({ points: triangle, scale: 0.01, closed: true }, { value: 0, min: 0, step: 10, unit: "cm" });
        bench.hand.move(bench.host.screen(triangle[0]!));
        bench.host.run(0.5);

        // Act
        typeIn("330", bench.host.element);
        bench.host.run(0.2);

        // Assert
        expect(bench.finals).toEqual([{ handle: 10 }]);
    });

    it("write the lowest number for a mark at the end of a line without ends", () => {
        // Arrange
        start({ turn: { value: 330, min: 0, max: 360, step: 5, unit: "°" } });
        bench.controls.add({ kind: "dial", value: "turn", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 1 }, marks: [{ value: 360, note: "Front" }] });
        bench.host.run(0.2);

        // Act
        pull([polar(1, 330), polar(1, 345), polar(1, 358)]);
        const texts = bench.host.texts();

        // Assert
        expect(bench.finals).toEqual([{ turn: 0 }]);
        expect(texts).toContain("FRONT");
    });

    it("write a bent dimension in its line however near its ends are to each other", () => {
        // Arrange
        start({ handle: { value: 580, min: 0, step: 5, unit: "cm" } });
        bench.controls.add({ kind: "rail", value: "handle", place: { points: frame, closed: true, scale: 0.01 }, resting: "dimension" });

        // Act
        bench.host.run(0.5);

        // Assert
        const { center } = bench.host.images.find(({ shown, canvas }) => shown && canvas.texts.includes("580"))!.shown!;
        const [x, y] = bench.host.screen(alongFrame(290));
        const [left, top] = bench.host.screen(center);
        expect(Math.hypot(left - x, top - y)).toBeLessThan(2);
    });

    it("write the length on a bent dimension beside the line", () => {
        // Arrange
        start({ handle: { value: 250, min: 0, step: 5, unit: "cm" } });
        bench.controls.add({ kind: "rail", value: "handle", place: { points: corner, scale: 0.01 }, resting: "dimension" });

        // Act
        bench.host.run(0.5);

        // Assert
        expect(bench.host.texts()).toContain("250");
    });

    it("stay on their turn of a coil while another one passes under the hand", () => {
        // Arrange
        const at = (value: number): Point => [Math.cos(value * 0.12 * Math.PI), value / 50 - 1, Math.sin(value * 0.12 * Math.PI)];
        onRail({ at }, { value: 33, min: 0, max: 100, step: 1 });
        bench.host.pose = poseLooking([0, 4, 5], [0, 0, 0]);
        bench.host.run(0.2);

        // Act
        pull(Array.from({ length: 29 }, (_, index) => at(33 + index / 4)));

        // Assert
        const path = bench.made.map(([{ handle }]) => Number(handle));
        expect(path).toEqual([34, 35, 36, 37, 38, 39, 40, 40]);
    });

    it("go to the other side of a bend with a hand that takes the short way", () => {
        // Arrange
        onRail({ points: [[-1, 0.8, 0], [-1, -0.8, 0], [1, -0.8, 0], [1, 0.8, 0]], scale: 0.01 }, { value: 80, min: 0, step: 5, unit: "cm" });

        // Act
        pull([[-1, 0, 0], [-0.5, 0, 0], [0, 0, 0], [0.5, 0, 0], [1, 0, 0]]);

        // Assert
        expect(bench.finals).toEqual([{ handle: 440 }]);
    });

    it("reach the end of a line whose length is a rounding short of a step", () => {
        // Arrange
        onRail({ points: [[0, 0, 0], [0.2, 0, 0], [0.9, 0, 0]], scale: 0.1 }, { value: 6, min: 0, step: 3, unit: "dm" });

        // Act
        pull([[0.6, 0, 0], [0.7, 0, 0], [0.9, 0, 0], [1.2, 0, 0]]);

        // Assert
        expect(bench.finals).toEqual([{ handle: 9 }]);
    });

    it("step over the seam of a wire to its last and its first number with the arrow keys", () => {
        // Arrange
        const triangle: Point[] = [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0, 0.5, 0]];
        onRail({ points: triangle, scale: 0.01, closed: true }, { value: 0, min: 0, step: 10, unit: "cm" });
        bench.hand.move(bench.host.screen(triangle[0]!));
        bench.host.run(0.5);
        press("0", bench.host.element);
        const field = document.querySelector("input")!;

        // Act
        const values = ["ArrowDown", "ArrowDown", "ArrowUp", "ArrowUp"].map((key) => {
            press(key, field);
            bench.host.run(0.05);
            return bench.values.get("handle");
        });

        // Assert
        expect(values).toEqual([320, 310, 320, 0]);
    });

    it("stay near the end of the line with a number far beyond it", () => {
        // Arrange
        onRail({ points: corner, scale: 0.01 }, { value: 900, min: 0, step: 5, unit: "cm" });

        // Act
        bench.host.run(1);

        // Assert
        expect(bench.host.seenNear(bench.host.screen([1, 0.65, 0]), 4)).toBeGreaterThan(0.5);
    });

    it("wake as a dimension along the whole of it when its number is below 0", () => {
        // Arrange
        start({ handle: { value: -0.9, min: -1, max: 1, step: 0.1 } });
        const at = (value: number): Point => [2.8 * value, 0.2 * value * value, 0];
        bench.controls.add({ kind: "rail", value: "handle", place: { at }, resting: "dimension" });
        bench.host.run(0.5);
        const away = bench.host.screen(at(-0.28));

        // Act
        bench.hand.move(away);
        bench.host.run(0.5);

        // Assert
        expect(bench.host.seenNear(bench.host.screen(at(0.9)), 3)).toBeGreaterThan(0.1);
    });

    it.each<[string, SceneRailPath]>([
        ["one point", { points: [[0, 0, 0]] }],
        ["points in one place", { points: [[1, 0, 0], [1, 0, 0]] }],
        ["a scale of 0", { points: corner, scale: 0 }],
        ["a scale below 0", { points: corner, scale: -0.01 }],
        ["a facing without a length", { points: corner, facing: [0, 0, 0] }],
    ])("refuse %s", (_, place) => {
        // Arrange
        start({ handle: { value: 0, min: 0 } });

        // Act
        const add = (): unknown => bench.controls.add({ kind: "rail", value: "handle", place });

        // Assert
        expect(add).toThrow(/rail/);
    });

    it("rest while their curve has no length, and come back with it", () => {
        // Arrange
        let size = 0;
        onRail({ at: (value) => [value * size, 0, 0] }, { value: 0.5, min: 0, max: 1, step: 0.1 });
        const before = bench.host.texts().length;

        // Act
        size = 1;
        bench.values.set("handle", 0.6);
        pull([[0.6, 0, 0], [0.8, 0, 0]]);

        // Assert
        expect(before).toBe(0);
        expect(bench.finals.at(-1)).toEqual({ handle: 0.8 });
    });
});
