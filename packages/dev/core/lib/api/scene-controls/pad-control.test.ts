import { dot3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, press } from "./__test__/fake-host";
import { padPlaneOf } from "./pad-plane";
import type { SceneCameraPose } from "./scene-host-types";
import type { SceneMoverOptions, SceneMoverPlace, ScenePadOptions } from "./scene-kinds-types";
import { LABEL_MARGIN } from "./scene-label.constants";
import type { SceneValueInfos } from "./scene-values-types";

const hole: ScenePadOptions = { kind: "pad", values: ["holeX", "holeY"], update: "live", place: { from: [-1, -0.5, 0], directions: [[1, 0, 0], [0, 1, 0]], scale: 0.01 } };
const infos: SceneValueInfos = {
    holeX: { value: 60, min: 0, max: 200, step: 5, unit: "cm", name: "From the left" },
    holeY: { value: 50, min: 10, max: 90, step: 5, unit: "cm", name: "From the front" },
};

describe("a pad", () => {
    let bench: Bench;

    const at = (first: number, second: number): [number, number] => bench.host.screen([-1 + first * 0.01, -0.5 + second * 0.01, 0]);
    const start = (options: Partial<ScenePadOptions> = {}, more: SceneValueInfos = {}, type: "mouse" | "touch" = "mouse", pose?: SceneCameraPose): void => {
        bench = new Bench({ ...infos, ...more }, {}, type);
        bench.host.pose = pose ?? bench.host.pose;
        bench.controls.add({ ...hole, ...options });
        bench.host.run(0.2);
        if (type === "mouse") {
            bench.hand.move(at(60, 50));
        } else {
            bench.hand.tap(at(60, 50));
        }
        bench.host.run();
    };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("moves two numbers at once and sends them together", () => {
        // Arrange
        start();

        // Act
        bench.hand.down(at(60, 50));
        bench.hand.drag(at(100, 70));
        bench.hand.up(at(100, 70));

        // Assert
        expect(bench.made).toEqual([[{ holeX: 100, holeY: 70 }, false], [{ holeX: 100, holeY: 70 }, true]]);
        expect(bench.events).toContainEqual({ type: "move", id: "holeX.holeY", changes: { holeX: 100, holeY: 70 } });
    });

    it.each<[string, "mouse" | "touch", SceneCameraPose]>([
        ["a finger", "touch", poseLooking([0, 0, 5], [0, 0, 0])],
        ["a camera without perspective", "mouse", poseLooking([0, 1, 3], [0, 0, 0], { parallel: true, span: 4 })],
        ["a camera without perspective that stands behind the model", "mouse", poseLooking([0, 0, -1], [0, 0, -2], { parallel: true, span: 4, near: -10 })],
        ["a mirrored camera", "mouse", poseLooking([1, 1, 4], [0, 0, 0], { right: [-0.970142500145332, 0, 0.24253562503633297] })],
    ])("goes where it is dragged under %s", (_, type, pose) => {
        // Arrange
        start({}, {}, type, pose);

        // Act
        bench.hand.down(at(60, 50));
        bench.sweep(at(60, 50), at(120, 30));
        bench.hand.up(at(120, 30));

        // Assert
        expect(bench.finals).toEqual([{ holeX: 120, holeY: 30 }]);
    });

    it("keeps both numbers inside their limits and on their steps wherever the hand goes", () => {
        // Arrange
        start();
        const place = fc.tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 600 }));

        // Act
        bench.hand.down(at(60, 50));
        const seen: [number, number][] = [];
        fc.assert(fc.property(place, (to) => {
            bench.hand.drag(to);
            seen.push([Number(bench.values.get("holeX")), Number(bench.values.get("holeY"))]);
        }), { numRuns: 60 });

        // Assert
        expect(seen.every(([x, y]) => x >= 0 && x <= 200 && x % 5 === 0 && y >= 10 && y <= 90 && y % 5 === 0)).toBe(true);
    });

    it("keeps its two numbers clear of the grip and of each other", () => {
        // Arrange
        start();
        const boxOf = (text: string): number[] => {
            const { shown, width, height } = bench.host.images.find((image) => image.shown !== undefined && image.canvas.texts.includes(text))!;
            const [x, y] = bench.host.screen(shown!.center);
            return [x, y, width - 2 * LABEL_MARGIN, height - 2 * LABEL_MARGIN];
        };
        const overlaps = ([x, y, width, height]: number[], [otherX, otherY, otherWidth, otherHeight]: number[]): boolean =>
            Math.abs(x! - otherX!) * 2 < width! + otherWidth! - 0.01 && Math.abs(y! - otherY!) * 2 < height! + otherHeight! - 0.01;

        // Act
        const covered = [[0, 10], [5, 15], [20, 25], [60, 50], [195, 85]].filter(([first, second]) => {
            bench.values.set("holeX", first!);
            bench.values.set("holeY", second!);
            bench.host.run(1);
            bench.hand.move(at(first!, second!));
            bench.host.run(0.5);
            const boxes = [boxOf(String(first)), boxOf(String(second)), [...at(first!, second!), 20, 20]];
            return overlaps(boxes[0]!, boxes[1]!) || overlaps(boxes[0]!, boxes[2]!) || overlaps(boxes[1]!, boxes[2]!);
        });

        // Assert
        expect(covered).toEqual([]);
    });

    it("stops where a marked pair is, though it is off the steps", () => {
        // Arrange
        start({ marks: [{ value: [102, 48], note: "Over the cable tray" }] });

        // Act
        bench.hand.down(at(60, 50));
        bench.hand.drag(at(101, 50));
        bench.host.run(0.4);

        // Assert
        expect([bench.values.get("holeX"), bench.values.get("holeY")]).toEqual([102, 48]);
        expect(bench.host.texts()).toContain("Over the cable tray");
    });

    it("gives both numbers back on Escape", () => {
        // Arrange
        start();

        // Act
        bench.hand.down(at(60, 50));
        bench.hand.drag(at(120, 80));
        press("Escape");
        bench.hand.drag(at(150, 20));
        bench.hand.up(at(150, 20));

        // Assert
        expect([bench.values.get("holeX"), bench.values.get("holeY")]).toEqual([60, 50]);
        expect(bench.made.at(-1)).toEqual([{ holeX: 60, holeY: 50 }, true]);
        expect(bench.events.filter(({ type }) => type === "move").at(-1)).toEqual({ type: "move", id: "holeX.holeY", changes: { holeX: 60, holeY: 50 } });
    });

    it("takes a click that moves nothing as no change", () => {
        // Arrange
        start();

        // Act
        bench.hand.tap(at(60, 50));

        // Assert
        expect(bench.made).toEqual([]);
    });

    it("takes the first number typed, then the second with Tab", () => {
        // Arrange
        start();

        // Act
        press("8", bench.host.element);
        const field = document.querySelector("input")!;
        field.value = "80";
        field.dispatchEvent(new Event("input"));
        press("Tab", field);
        const second = document.querySelector("input")!;
        second.value = "30";
        second.dispatchEvent(new Event("input"));
        press("Enter", second);

        // Assert
        expect(bench.finals).toEqual([{ holeX: 80 }, { holeY: 30 }]);
    });

    it("starts with its second number when Shift and Tab come to it", () => {
        // Arrange
        start();

        // Act
        press("8", bench.host.element);
        const field = document.querySelector("input")!;
        field.value = "80";
        field.dispatchEvent(new Event("input"));
        press("Tab", field, { shiftKey: true });
        field.value = "30";
        field.dispatchEvent(new Event("input"));
        press("Enter", field);

        // Assert
        expect(bench.finals).toEqual([{ holeX: 80 }, { holeY: 30 }]);
    });

    it("says why it is locked when either number is", () => {
        // Arrange
        start({}, { holeY: { ...infos["holeY"]!, disabled: true, hint: "Needs the wide top" } });

        // Act
        bench.hand.down(at(60, 50));
        bench.hand.drag(at(120, 80));
        bench.hand.up(at(120, 80));
        bench.hand.move(at(60, 50));
        bench.host.run(0.3);

        // Assert
        expect(bench.made).toEqual([]);
        expect(bench.host.element.style.cursor).toBe("not-allowed");
        expect(bench.host.texts()).toContain("Needs the wide top");
    });

    it("moves with limits that shrink under the hand", () => {
        // Arrange
        start();
        bench.hand.down(at(60, 50));
        bench.hand.drag(at(180, 80));

        // Act
        bench.values.limit("holeX", { max: 120 });
        bench.host.run(0.1);
        bench.hand.up(at(180, 80));

        // Assert
        expect(bench.finals).toEqual([{ holeX: 120, holeY: 80 }]);
    });

    it("gives up the drag when it is locked under the hand", () => {
        // Arrange
        start();
        bench.hand.down(at(60, 50));
        bench.hand.drag(at(120, 70));

        // Act
        bench.values.limit("holeX", { disabled: true });
        bench.host.run(0.1);
        bench.hand.up(at(140, 70));

        // Assert
        expect(bench.values.get("holeX")).toBe(60);
        expect(bench.finals).toEqual([{ holeX: 60, holeY: 50 }]);
    });

    it("is unknown to a scene whose two directions run the same way", () => {
        // Arrange
        bench = new Bench(infos);

        // Act
        const add = (): unknown => bench.controls.add({ ...hole, place: { from: [0, 0, 0], directions: [[1, 0, 0], [2, 0, 0]] } });

        // Assert
        expect(add).toThrow("run apart");
    });

    it.each<[string, ScenePadOptions["place"]]>([
        ["flat", { from: [0, 0, 0], directions: [[1, 0, 0], [0, 1, 0]], facing: [0, 0, 0] }],
        ["bent", { at: (first, second) => [first, second, 0], facing: [0, 0, 0] }],
    ])("is unknown to a scene when it is %s and its facing has no length", (_, place) => {
        // Arrange
        bench = new Bench(infos);

        // Act
        const add = (): unknown => bench.controls.add({ ...hole, place });

        // Assert
        expect(add).toThrow("The facing of a pad has no direction.");
    });

    it("finds the numbers of any place it gives, in slanted and mirrored planes too", () => {
        // Arrange
        const part = fc.double({ min: -5, max: 5, noNaN: true });
        const way = fc.tuple(part, part, part).filter((each) => Math.hypot(...each) > 0.5);

        // Act
        const scales = fc.constantFrom<number | [number, number]>(-2, 0.01, 3, [0.5, -4], [2, 0.01]);
        const holds = fc.property(way, way, part, part, scales, (first, second, x, y, scale) => {
            const plane = padPlaneOf({ from: [1, 2, 3], directions: [first, second], scale });
            const cosine = (first[0] * second[0] + first[1] * second[1] + first[2] * second[2]) / Math.hypot(...first) / Math.hypot(...second);
            fc.pre(Math.abs(cosine) < 0.99);
            const [foundX, foundY] = plane!.numbersAt(plane!.pointAt([x, y]));
            return Math.abs(foundX - x) < 1e-6 && Math.abs(foundY - y) < 1e-6;
        });

        // Assert
        fc.assert(holds);
    });

    it("gives each number a scale of its own, and follows it with a scale below 0", () => {
        // Act
        const plane = padPlaneOf({ from: [0, 0, 0], directions: [[3, 0, 0], [0, 0, 5]], scale: [0.02, -0.01] })!;

        // Assert
        expect(plane.pointAt([10, 10])).toEqual([0.2, 0, -0.1]);
        expect(plane.unitsPerNumber).toEqual([0.02, 0.01]);
        expect(dot3(plane.ways[1], [0, 0, -1])).toBeCloseTo(1, 12);
        expect(padPlaneOf({ from: [0, 0, 0], directions: [[1, 0, 0], [0, 0, 1]], scale: [1, 0] })).toBeUndefined();
    });
});

describe("a mover", () => {
    let bench: Bench;

    const lamp: SceneMoverOptions = {
        kind: "mover", id: "lamp", update: "live", values: { along: "x", across: "y", up: "lift", turn: "angle" },
        place: { from: [0, 0, 0], along: [1, 0, 0], across: [0, 1, 0], up: [0, 0, 1], radius: 0.5 },
    };
    const start = (options: Partial<SceneMoverOptions> = {}): void => {
        bench = new Bench({
            x: { value: 0, min: -2, max: 2, step: 0.1 }, y: { value: 0, min: -1, max: 1, step: 0.1 },
            lift: { value: 0, min: 0, max: 1, step: 0.1 }, angle: { value: 0, min: 0, max: 360, step: 5, unit: "°" },
        });
        bench.controls.add({ ...lamp, ...options });
        bench.host.run(0.2);
    };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("moves over the floor by its middle", () => {
        // Arrange
        start();
        const from = bench.host.screen([0, 0, 0]);
        const to = bench.host.screen([1, 0.5, 0]);

        // Act
        bench.hand.move(from);
        bench.host.run();
        bench.hand.down(from);
        bench.hand.drag(to);
        bench.hand.up(to);

        // Assert
        expect(bench.finals).toEqual([{ x: 1, y: 0.5 }]);
        expect(bench.events).toContainEqual({ type: "move", id: "lamp.floor", changes: { x: 1, y: 0.5 } });
    });

    it("follows a height that lost its own handle", () => {
        // Arrange
        start({ place: { from: [0, 0, 0], along: [1, 0, 0], across: [0, 0, 1], up: [0, 1, 0], radius: 0.3 }, values: { along: "x", across: "y", up: "lift" } });

        // Act
        bench.controls.remove("lamp.up");
        bench.values.set("lift", 1);
        bench.host.run(1);

        // Assert
        expect(bench.host.seenNear(bench.host.screen([0, 1, 0]), 6)).toBeGreaterThan(0);
        expect(bench.host.seenNear(bench.host.screen([0, 0, 0]), 6)).toBe(0);
    });

    it("turns by its ring", () => {
        // Arrange
        start();
        const from = bench.host.screen([0.5, 0, 0]);
        const half = bench.host.screen([Math.SQRT1_2 / 2, Math.SQRT1_2 / 2, 0]);
        const to = bench.host.screen([0, 0.5, 0]);

        // Act
        bench.hand.move(from);
        bench.host.run();
        bench.hand.down(from);
        bench.sweep(from, half);
        bench.sweep(half, to);
        bench.hand.up(to);

        // Assert
        expect(bench.finals).toEqual([{ angle: 90 }]);
    });

    it("turns the other way round about an axis of its own", () => {
        // Arrange
        start({ place: { from: [0, 0, 0], along: [1, 0, 0], across: [0, 1, 0], up: [0, 0, 1], turnAxis: [0, 0, -1], radius: 0.5 } });
        const from = bench.host.screen([0.5, 0, 0]);
        const half = bench.host.screen([Math.SQRT1_2 / 2, Math.SQRT1_2 / 2, 0]);
        const to = bench.host.screen([0, 0.5, 0]);

        // Act
        bench.hand.move(from);
        bench.host.run();
        bench.hand.down(from);
        bench.sweep(from, half);
        bench.sweep(half, to);
        bench.hand.up(to);

        // Assert
        expect(bench.finals).toEqual([{ angle: 270 }]);
    });

    it("carries every handle along when one of them moved the part", () => {
        // Arrange
        start();

        // Act
        bench.values.set("x", 1);
        bench.host.run();
        const ring = bench.host.screen([1.5, 0, 0]);
        bench.hand.move(ring);
        bench.host.run();

        // Assert
        expect(bench.host.element.style.cursor).toBe("grab");
    });

    it("moves each way by a scale of its own", () => {
        // Arrange
        start({ place: { from: [0, 0, 0], along: [1, 0, 0], across: [0, 1, 0], up: [0, 0, 1], radius: 0.5, scale: [2, 0.5, 1] } });
        const from = bench.host.screen([0, 0, 0]);
        const to = bench.host.screen([1, 0.25, 0]);

        // Act
        bench.hand.move(from);
        bench.host.run();
        bench.hand.down(from);
        bench.hand.drag(to);
        bench.hand.up(to);
        bench.host.run(0.5);
        const ring = bench.host.screen([1.5, 0.25, 0]);
        bench.hand.move(ring);
        bench.host.run();

        // Assert
        expect(bench.finals).toEqual([{ x: 0.5, y: 0.5 }]);
        expect(bench.host.element.style.cursor).toBe("grab");
    });

    it("wakes as one, and goes as one", () => {
        // Arrange
        start();
        bench.hand.move(bench.host.screen([0, 0, 0]));
        bench.host.run(0.3);
        bench.hand.move(bench.host.screen([0.5, 0, 0]));
        bench.host.run(0.3);

        // Act
        bench.controls.remove("lamp");
        bench.host.run(0.3);

        // Assert
        expect(bench.events.filter(({ type }) => type === "wake")).toEqual([{ type: "wake", id: "lamp" }, { type: "wake", id: undefined }]);
        expect(() => bench.controls.add(lamp)).not.toThrow();
    });

    it("offers a rail where only one way over the floor is given", () => {
        // Arrange
        start({ values: { along: "x" } });
        const from = bench.host.screen([0, 0, 0]);
        const to = bench.host.screen([1, 0.05, 0]);

        // Act
        bench.hand.move(from);
        bench.host.run();
        bench.hand.down(from);
        bench.hand.drag(to);
        bench.hand.up(to);

        // Assert
        expect(bench.finals).toEqual([{ x: 1 }]);
    });

    it("refuses to be made with nothing to change", () => {
        // Arrange
        start();

        // Act
        const add = (change: Partial<SceneMoverOptions>) => (): unknown => bench.controls.add({ ...lamp, id: "none", ...change });
        const place = lamp.place as SceneMoverPlace;

        // Assert
        expect(add({ values: {} })).toThrow("at least one value");
        expect(add({ place: { ...place, scale: 0 } })).toThrow("must not be 0");
        expect(add({ place: { ...place, scale: [1, 0, 1] } })).toThrow("must not be 0");
        expect(add({ place: { ...place, radius: 0 } })).toThrow("must not be 0");
    });
});
