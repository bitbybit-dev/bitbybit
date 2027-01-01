import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, press, typeIn } from "./__test__/fake-host";
import type { SceneCameraPose } from "./scene-host-types";
import type { SceneShapeOptions, SceneShapePlace } from "./scene-kinds-types";
import type { SceneValueInfo, SceneValueInfos } from "./scene-values-types";

type Point = [number, number, number];

const HEIGHTS = [-0.8, -0.2, 0.4, 0.8];
const vase: SceneShapeOptions = { kind: "shape", values: ["radii"], update: "live", place: { points: HEIGHTS.map((height): Point => [0, height, 0]), directions: [[1, 0, 0]], scale: 0.01 } };
const edge: SceneShapeOptions = { kind: "shape", values: ["along", "out"], update: "live", place: { from: [-1, -0.5, 0], directions: [[1, 0, 0], [0, 1, 0]], scale: 0.01 } };
const radii: SceneValueInfo = { value: [40, 70, 30, 50], min: 10, max: 100, step: 5, unit: "cm", name: "Width" };
const infos: SceneValueInfos = {
    radii,
    along: { value: [0, 80, 160], min: 0, max: 200, step: 10, unit: "cm", name: "Along" },
    out: { value: [20, 60, 30], min: 0, max: 100, step: 10, unit: "cm", name: "Out" },
};

describe("a shape", () => {
    let bench: Bench;

    const onVase = (index: number, radius: number): [number, number] => bench.host.screen([radius / 100, HEIGHTS[index]!, 0]);
    const onEdge = (along: number, out: number): [number, number] => bench.host.screen([-1 + along / 100, -0.5 + out / 100, 0]);
    const start = (options: SceneShapeOptions, more: SceneValueInfos = {}, type: "mouse" | "touch" = "mouse", pose?: SceneCameraPose): void => {
        bench = new Bench({ ...infos, ...more }, { reducedMotion: true }, type);
        bench.host.pose = pose ?? bench.host.pose;
        bench.controls.add(options);
        bench.host.run(0.2);
    };
    const over = (place: [number, number]): void => {
        bench.hand.move(place);
        bench.host.run(0.5);
    };
    const pull = (from: [number, number], to: [number, number]): void => {
        over(from);
        bench.hand.down(from);
        bench.sweep(from, to);
        bench.hand.up(to);
        bench.host.run(0.05);
    };
    const numberAt = (text: string): [number, number] => bench.host.screen(bench.host.images.find(({ shown, canvas }) => shown && shown.alpha > 0.5 && canvas.texts.includes(text))!.shown!.center);

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("moves one point along its line and sends the whole list", () => {
        // Arrange
        start(vase);

        // Act
        pull(onVase(1, 70), onVase(1, 95));

        // Assert
        expect(bench.finals).toEqual([{ radii: [40, 95, 30, 50] }]);
        expect(bench.made[0]).toEqual([{ radii: [40, 75, 30, 50] }, false]);
        expect(bench.events).toContainEqual({ type: "move", id: "radii", changes: { radii: [40, 95, 30, 50] } });
        expect(radii.value).toEqual([40, 70, 30, 50]);
    });

    it("moves a point over a flat area and sends both lists together", () => {
        // Arrange
        start(edge);

        // Act
        pull(onEdge(80, 60), onEdge(120, 90));

        // Assert
        expect(bench.finals).toEqual([{ along: [0, 120, 160], out: [20, 90, 30] }]);
    });

    it("moves along a direction of its own for each point", () => {
        // Arrange
        start({ ...vase, place: { points: HEIGHTS.map((height): Point => [0, height, 0]), directions: [[1, 0, 0], [-1, 0, 0], [1, 0, 0], [1, 0, 0]], scale: 0.01 } });

        // Act
        pull(onVase(1, -70), onVase(1, -90));

        // Assert
        expect(bench.finals).toEqual([{ radii: [40, 90, 30, 50] }]);
    });

    it("grows against its direction when the scale is below 0", () => {
        // Arrange
        start({ ...vase, place: { points: HEIGHTS.map((height): Point => [0, height, 0]), directions: [[1, 0, 0]], scale: -0.01 } });

        // Act
        pull(onVase(1, -70), onVase(1, -90));

        // Assert
        expect(bench.finals).toEqual([{ radii: [40, 90, 30, 50] }]);
    });

    it("keeps every number inside the limits and on the steps wherever the hand goes", () => {
        // Arrange
        start(edge);
        const seen: number[] = [];
        over(onEdge(80, 60));
        bench.hand.down(onEdge(80, 60));

        // Act
        fc.assert(fc.property(fc.tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 600 })), (place) => {
            bench.hand.drag(place);
            seen.push(...bench.values.get("along") as number[], ...(bench.values.get("out") as number[]).map((out) => out * 2));
        }), { numRuns: 60 });

        // Assert
        expect(seen.every((number) => number >= 0 && number <= 200 && number % 10 === 0)).toBe(true);
    });

    it("gives the number whose place the hand goes to, for any camera", () => {
        // Arrange
        start(vase);
        const eye = fc.tuple(fc.double({ min: -2, max: 2, noNaN: true }), fc.double({ min: -2, max: 2, noNaN: true }), fc.double({ min: 3, max: 6, noNaN: true }));
        const property = fc.property(eye, fc.integer({ min: 0, max: 3 }), fc.integer({ min: 2, max: 20 }), (place, index, fives) => {
            bench.host.pose = poseLooking(place, [0, 0, 0]);
            bench.values.set("radii", [40, 70, 30, 50]);
            bench.host.run(1);
            pull(onVase(index, [40, 70, 30, 50][index]!), onVase(index, fives * 5));
            return (bench.values.get("radii") as number[])[index] === fives * 5;
        });

        // Act
        const check = (): void => { fc.assert(property, { numRuns: 25 }); };

        // Assert
        expect(check).not.toThrow();
    });

    it("lifts a point whose line comes towards the viewer when it is dragged up", () => {
        // Arrange
        start({ ...vase, place: { points: HEIGHTS.map((height): Point => [height, 0, 0]), directions: [[0, 0, 1]], scale: 0.01 } });
        const from = bench.host.screen([-0.2, 0, 0.7]);

        // Act
        pull(from, [from[0], from[1] - 20]);
        const up = (bench.values.get("radii") as number[])[1]!;
        bench.values.set("radii", [40, 70, 30, 50]);
        bench.host.run(1);
        pull(from, [from[0], from[1] + 20]);

        // Assert
        expect(up).toBeGreaterThan(75);
        expect((bench.values.get("radii") as number[])[1]).toBe(70 - (up - 70));
    });

    it("moves the point a finger takes", () => {
        // Arrange
        start(vase, {}, "touch");
        bench.hand.tap(onVase(1, 70));
        bench.host.run(0.5);

        // Act
        bench.hand.down(onVase(1, 70));
        bench.sweep(onVase(1, 70), onVase(1, 50));
        bench.hand.up(onVase(1, 50));

        // Assert
        expect(bench.finals).toEqual([{ radii: [40, 50, 30, 50] }]);
    });

    it("leaves a drag beside its points to the camera", () => {
        // Arrange
        start(vase);
        over(onVase(1, 70));

        // Act
        const event = bench.hand.down(onVase(1, 20));

        // Assert
        expect(event.defaultPrevented).toBe(false);
        expect(bench.made).toEqual([]);
    });

    it("goes back to where it was with Escape", () => {
        // Arrange
        start(vase);
        over(onVase(1, 70));
        bench.hand.down(onVase(1, 70));
        bench.sweep(onVase(1, 70), onVase(1, 95));

        // Act
        press("Escape");
        bench.hand.drag(onVase(1, 20));

        // Assert
        expect(bench.values.get("radii")).toEqual([40, 70, 30, 50]);
        expect(bench.events.at(-1)).toEqual({ type: "move", id: "radii", changes: { radii: [40, 70, 30, 50] } });
    });

    it.each(["live", "release"] as const)("keeps what the application changes on other points during a drag that updates %s", (update) => {
        // Arrange
        start({ ...vase, update });
        over(onVase(1, 70));
        bench.hand.down(onVase(1, 70));
        bench.sweep(onVase(1, 70), onVase(1, 80));
        const now = bench.values.get("radii") as number[];

        // Act
        bench.values.set("radii", [now[0]!, now[1]!, 90, now[3]!]);
        bench.host.run(0.05);
        bench.sweep(onVase(1, 80), onVase(1, 95));
        bench.hand.up(onVase(1, 95));

        // Assert
        expect(bench.finals.at(-1)).toEqual({ radii: [40, 95, 90, 50] });
    });

    it("takes back only its own point with Escape", () => {
        // Arrange
        start(vase);
        over(onVase(1, 70));
        bench.hand.down(onVase(1, 70));
        bench.sweep(onVase(1, 70), onVase(1, 95));
        bench.values.set("radii", [40, 95, 90, 50]);
        bench.host.run(0.05);

        // Act
        press("Escape");
        bench.host.run(0.05);

        // Assert
        expect(bench.values.get("radii")).toEqual([40, 70, 90, 50]);
    });

    it("goes back inside limits that close in while it is held", () => {
        // Arrange
        start(vase);
        over(onVase(1, 70));
        bench.hand.down(onVase(1, 70));
        bench.sweep(onVase(1, 70), onVase(1, 95));

        // Act
        bench.values.limit("radii", { max: 80 });
        bench.host.run(0.05);

        // Assert
        expect(bench.values.get("radii")).toEqual([40, 80, 30, 50]);
    });

    it("stays under the hand when its place moves with the model during a drag", () => {
        // Arrange
        let left = 0;
        start({ ...vase, place: () => ({ points: HEIGHTS.map((height): Point => [left, height, 0]), directions: [[1, 0, 0]], scale: 0.01 }) });
        over(onVase(1, 70));
        bench.hand.down(onVase(1, 70));
        bench.sweep(onVase(1, 70), onVase(1, 80));

        // Act
        left = -0.2;
        bench.host.run(0.05);
        bench.sweep(onVase(1, 80), onVase(1, 70));

        // Assert
        expect(bench.values.get("radii")).toEqual([40, 90, 30, 50]);
    });

    it("says why it is locked to a finger", () => {
        // Arrange
        start(vase, { radii: { ...radii, disabled: true, hint: "Choose a glass first" } }, "touch");
        bench.hand.tap(onVase(1, 70));
        bench.host.run(0.5);

        // Act
        bench.hand.tap(onVase(1, 70));
        bench.host.run(0.3);

        // Assert
        expect(bench.host.texts()).toContain("Choose a glass first");
    });

    it("sends nothing when a point is pressed and let go", () => {
        // Arrange
        start(vase);

        // Act
        bench.click(onVase(1, 70));

        // Assert
        expect(bench.made).toEqual([]);
    });

    it("shows the numbers of the point under the hand and keeps them while the hand goes to them", () => {
        // Arrange
        start(edge);

        // Act
        over(onEdge(80, 60));
        const shown = bench.host.texts();
        over(numberAt("80"));

        // Assert
        expect(shown).toEqual(expect.arrayContaining(["80", "60"]));
        expect(shown).not.toContain("160");
        expect(bench.host.texts()).toEqual(expect.arrayContaining(["80", "60"]));
    });

    it("takes a typed number for the point whose number was clicked", () => {
        // Arrange
        start(edge);
        over(onEdge(80, 60));

        // Act
        bench.click(numberAt("60"));
        typeIn("90", document.querySelector("input")!);

        // Assert
        expect(bench.finals).toEqual([{ out: [20, 90, 30] }]);
    });

    it("moves a point that is dragged by its number", () => {
        // Arrange
        start(edge);
        over(onEdge(80, 60));
        const [x, y] = numberAt("80");
        const right = onEdge(120, 60)[0] - onEdge(80, 60)[0];

        // Act
        bench.hand.move([x, y]);
        bench.host.run(0.2);
        bench.hand.down([x, y]);
        bench.sweep([x, y], [x + right, y]);
        bench.hand.up([x + right, y]);

        // Assert
        expect(bench.finals).toEqual([{ along: [0, 120, 160], out: [20, 60, 30] }]);
    });

    it("goes round through every number of every point with Tab", () => {
        // Arrange
        start(edge);
        over(onEdge(80, 60));
        press("7", bench.host.element);
        const names: string[] = [];

        // Act
        for (let turn = 0; turn < 6; turn++) {
            const field = document.querySelector("input")!;
            names.push(field.getAttribute("aria-label")!);
            press("Tab", field);
            bench.host.run(0.05);
        }

        // Assert
        expect(names.map((name) => name.split(",")[0])).toEqual(["Along 2", "Out 2", "Along 3", "Out 3", "Along 1", "Out 1"]);
    });

    it("keeps the number that is typed on its point while the hand goes over others", () => {
        // Arrange
        start(vase);
        over(onVase(1, 70));
        press("9", bench.host.element);

        // Act
        over(onVase(0, 40));
        const field = document.querySelector("input")!;
        field.value = "95";
        field.dispatchEvent(new Event("input"));
        press("Enter", field);

        // Assert
        expect(bench.finals).toEqual([{ radii: [40, 95, 30, 50] }]);
    });

    it("says why it is locked and stays where it is", () => {
        // Arrange
        start(vase, { radii: { ...radii, disabled: true, hint: "Choose a glass first" } });

        // Act
        pull(onVase(1, 70), onVase(1, 95));
        bench.host.run(0.2);

        // Assert
        expect(bench.made).toEqual([]);
        expect(bench.host.texts()).toContain("Choose a glass first");
    });

    it("bends the lines of the application under the hand, before the model follows", () => {
        // Arrange
        const lines = vi.fn((first: readonly number[]): Point[][] => [first.map((radius, index) => [radius / 100, HEIGHTS[index]!, 0.5])]);
        start({ ...vase, update: "release", lines });
        over(onVase(1, 70));
        bench.hand.down(onVase(1, 70));

        // Act
        bench.sweep(onVase(1, 70), onVase(1, 100), 8);
        bench.host.run(1);

        // Assert
        expect(lines.mock.lastCall![0][1]).toBeCloseTo(100, 0);
        expect(bench.host.seenNear(bench.host.screen([1, HEIGHTS[1]!, 0.5]), 3)).toBeGreaterThan(0.5);
        expect(bench.made).toEqual([]);
    });

    it.each<[string, Partial<SceneShapeOptions>, boolean, boolean]>([
        ["from the first to the last by themselves", {}, true, false],
        ["all the way round when asked", { joined: "closed" }, true, true],
        ["not at all when asked", { joined: "none" }, false, false],
        ["not at all beside lines of the application", { lines: () => [] }, false, false],
        ["beside lines of the application when asked", { lines: () => [], joined: "open" }, true, false],
    ])("joins its points %s", (_, options, between, round) => {
        // Arrange
        const far: SceneValueInfos = { along: { ...infos["along"]!, value: [0, 100, 200] }, out: { ...infos["out"]!, value: [0, 100, 0] } };
        start({ ...edge, ...options }, far);

        // Act
        over(onEdge(100, 100));

        // Assert
        const isDrawn = ([along, out]: readonly [number, number]): boolean => {
            const [x, y] = onEdge(along, out);
            const lines = bench.host.strokes.filter(({ layer }) => layer === "surface").flatMap(({ points }) => Array.from({ length: points.length / 3 }, (_each, index) => bench.host.screen([points[index * 3]!, points[index * 3 + 1]!, points[index * 3 + 2]!])));
            return lines.some(([left, top]) => Math.hypot(left - x, top - y) < 4);
        };
        const ends = [isDrawn([0, 0]), isDrawn([200, 0])];
        const strokes = bench.host.strokes.find(({ layer }) => layer === "surface")!.vertices;
        expect(ends).toEqual([between, between]);
        start({ ...edge, ...options, joined: "none" }, far);
        over(onEdge(100, 100));
        const none = bench.host.strokes.find(({ layer }) => layer === "surface")!.vertices;
        start({ ...edge, ...options, joined: "open" }, far);
        over(onEdge(100, 100));
        const open = bench.host.strokes.find(({ layer }) => layer === "surface")!.vertices;
        expect(strokes > none).toBe(between);
        expect(strokes > open).toBe(round);
    });

    it("moves the points it has a number for, and keeps the numbers it has no point for", () => {
        // Arrange
        start(vase, { radii: { ...radii, value: [40, 70, 30, 50, 60, 60] } });

        // Act
        pull(onVase(3, 50), onVase(3, 80));
        bench.values.set("radii", [40, 70]);
        bench.host.run(0.5);
        pull(onVase(1, 70), onVase(1, 80));

        // Assert
        expect(bench.finals).toEqual([{ radii: [40, 70, 30, 80, 60, 60] }, { radii: [40, 70] }, { radii: [40, 80] }]);
    });

    it("lets go of a point that goes away while it is held", () => {
        // Arrange
        let points = HEIGHTS.map((height): Point => [0, height, 0]);
        start({ ...vase, place: () => ({ points, directions: [[1, 0, 0]], scale: 0.01 }) });
        over(onVase(3, 50));
        bench.hand.down(onVase(3, 50));
        bench.sweep(onVase(3, 50), onVase(3, 80));

        // Act
        points = points.slice(0, 2);
        bench.host.run(0.1);
        bench.hand.drag(onVase(3, 90));
        bench.hand.up(onVase(3, 90));

        // Assert
        expect(bench.values.get("radii")).toEqual([40, 70, 30, 50]);
    });

    it("rests while its lists do not fit its place, and hides with them", () => {
        // Arrange
        start({ ...edge, place: () => ({ points: [[0, 0, 0]], directions: [[1, 0, 0]] }) });

        // Act
        over(onEdge(80, 60));

        // Assert
        expect(bench.host.texts()).toEqual([]);
        expect(bench.host.strokes.every(({ vertices }) => vertices === 0)).toBe(true);
    });

    it("hands both of its lists to the lines of the application", () => {
        // Arrange
        const lines = vi.fn((): Point[][] => []);
        start({ ...edge, lines });

        // Act
        over(onEdge(80, 60));

        // Assert
        expect(lines).toHaveBeenLastCalledWith([0, 80, 160], [20, 60, 30]);
    });

    it("is locked by either of its lists, and called after both", () => {
        // Arrange
        start(edge, { out: { ...infos["out"]!, disabled: true, hint: "Fixed depth" } });

        // Act
        pull(onEdge(80, 60), onEdge(120, 90));
        bench.host.run(0.2);

        // Assert
        expect(bench.made).toEqual([]);
        expect(bench.host.texts()).toContain("Fixed depth");
        expect(bench.events).toContainEqual({ type: "wake", id: "along.out" });
    });

    it("wakes near its line, also far from every point", () => {
        // Arrange
        const far: SceneValueInfos = { along: { ...infos["along"]!, value: [0, 200] }, out: { ...infos["out"]!, value: [0, 0] } };
        start({ ...edge, place: { from: [-2, -0.5, 0], directions: [[1, 0, 0], [0, 1, 0]], scale: 0.02 } }, far);

        // Act
        over(bench.host.screen([0, -0.4, 0]));

        // Assert
        expect(bench.events).toContainEqual({ type: "wake", id: "along.out" });
    });

    it.each<[string, SceneShapeOptions, Point, [number, number][], boolean]>([
        ["its line, once the hand is on it", vase, [0.7, -0.2, 0], [[0.15, -0.2], [0.95, -0.2]], false],
        ["both of its directions, once it is held", edge, [-0.2, 0.1, 0], [[-0.95, 0.1], [0.95, 0.1], [-0.2, -0.45], [-0.2, 0.45]], true],
    ])("shows how far a point can go along %s", (_, options, point, ends, held) => {
        // Arrange
        start({ ...options, joined: "none" });
        over(bench.host.screen(point));

        // Act
        if (held) {
            bench.hand.down(bench.host.screen(point));
            bench.host.run(0.5);
        }

        // Assert
        const seen = ends.map(([x, y]) => bench.host.seenNear(bench.host.screen([x, y, 0]), 12));
        expect(Math.min(...seen)).toBeGreaterThan(0.1);
    });

    it.each<[string, SceneShapeOptions]>([["lines", vase], ["an area", edge]])("hides on %s while the function of its place gives a facing without a length", (_, options) => {
        // Arrange
        start({ ...options, place: () => ({ ...options.place as SceneShapePlace, facing: [0, 0, 0] }) });

        // Act
        bench.host.run(0.5);

        // Assert
        expect(bench.host.strokes.every(({ vertices }) => vertices === 0)).toBe(true);
    });

    it("fades when its area faces away", () => {
        // Arrange
        start({ ...edge, place: { from: [-1, -0.5, 0], directions: [[1, 0, 0], [0, 1, 0]], scale: 0.01, facing: [0, 0, -1] } });

        // Act
        pull(onEdge(80, 60), onEdge(120, 90));

        // Assert
        expect(bench.made).toEqual([]);
    });

    it("fades when it faces away", () => {
        // Arrange
        start({ ...vase, place: { points: HEIGHTS.map((height): Point => [0, height, 0]), directions: [[1, 0, 0]], scale: 0.01, facing: [0, 0, -1] } });

        // Act
        pull(onVase(1, 70), onVase(1, 95));

        // Assert
        expect(bench.made).toEqual([]);
        expect(bench.host.seenNear(onVase(1, 70), 4)).toBeLessThan(0.2);
    });

    it.each<[string, SceneShapeOptions]>([
        ["two lists for points on lines", { ...vase, values: ["along", "out"] }],
        ["one list for points on an area", { ...edge, values: ["along"] }],
        ["fewer directions than points", { ...vase, place: { points: [[0, 0, 0], [0, 1, 0], [0, 2, 0]], directions: [[1, 0, 0], [1, 0, 0]] } }],
        ["more directions than points", { ...vase, place: { points: [[0, 0, 0]], directions: [[1, 0, 0], [1, 0, 0]] } }],
        ["a facing without a length", { ...vase, place: { points: [[0, 0, 0]], directions: [[1, 0, 0]], facing: [0, 0, 0] } }],
        ["a facing of an area without a length", { ...edge, place: { from: [0, 0, 0], directions: [[1, 0, 0], [0, 1, 0]], facing: [0, 0, 0] } }],
        ["a direction without a length", { ...vase, place: { points: [[0, 0, 0]], directions: [[0, 0, 0]] } }],
        ["a scale of 0", { ...vase, place: { points: [[0, 0, 0]], directions: [[1, 0, 0]], scale: 0 } }],
        ["directions of an area that run the same way", { ...edge, place: { from: [0, 0, 0], directions: [[1, 0, 0], [2, 0, 0]] } }],
        ["a value that is no list", { ...vase, values: ["width"] }],
    ])("refuses %s", (_, options) => {
        // Arrange
        bench = new Bench({ ...infos, width: { value: 5 } });

        // Act
        const add = (): unknown => bench.controls.add(options);

        // Assert
        expect(add).toThrow(/shape/);
    });

    it("says that a place without points has none", () => {
        // Arrange
        bench = new Bench(infos);

        // Act
        const add = (): unknown => bench.controls.add({ ...vase, place: { points: [], directions: [[1, 0, 0]] } });

        // Assert
        expect(add).toThrow(/at least one point/);
    });
});
