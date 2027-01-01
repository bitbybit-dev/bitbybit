import { describe, expect, it } from "vitest";
import { poseLooking } from "./__test__/fake-host";
import type { SceneNode } from "./scene-controls-types";
import type { SceneDialOptions, SceneRailOptions } from "./scene-kinds-types";
import type { NumberScale } from "./scene-numbers-types";
import { partMatcher } from "./scene-part-meshes";
import { SceneView } from "./scene-view";
import { placeMistake, trackCourseOf } from "./track-course";
import { tickMultiple } from "./track-painter";
import { valuesBetween } from "./track-path";

const scale: NumberScale = { min: 10, max: 50, step: 1, unit: "" };
const view = new SceneView();
view.pose = poseLooking([0, 0, 5], [0, 0, 0]);
const rail = (place: SceneRailOptions["place"]): SceneRailOptions => ({ kind: "rail", value: "a", place });

describe("the course of a track", () => {
    it("measures from a point along a direction of any length", () => {
        // Act
        const course = trackCourseOf(rail({ from: [1, 0, 0], direction: [0, 5, 0], scale: 0.1 }), scale, view)!;

        // Assert
        expect(course.pointAt(20, 1)).toEqual([1, 2, 0]);
        expect(course.wayAt(20, 1)).toEqual([0, 1, 0]);
        expect([course.origin, course.unitsPerValue]).toEqual([0, 0.1]);
    });

    it("spreads a centered size to both sides by half", () => {
        // Act
        const course = trackCourseOf(rail({ from: [0, 0, 0], direction: [1, 0, 0], centered: true }), scale, view)!;

        // Assert
        expect(course.pointAt(20, 1)).toEqual([10, 0, 0]);
        expect(course.pointAt(20, -1)).toEqual([-10, 0, 0]);
        expect(course.wayAt(20, -1)[0]).toBe(-1);
    });

    it("runs between two places from the lowest number to the highest", () => {
        // Act
        const course = trackCourseOf(rail(() => ({ start: [0, 0, 0], end: [4, 0, 0] })), scale, view)!;

        // Assert
        expect([10, 30, 50].map((value) => course.pointAt(value, 1)[0])).toEqual([0, 2, 4]);
        expect([course.origin, course.unitsPerValue]).toEqual([10, 0.1]);
    });

    it("turns a dial the way a rotation about its axis turns", () => {
        // Act
        const course = trackCourseOf({ kind: "dial", value: "a", place: { center: [0, 0, 0], axis: [0, 2, 0], zero: [0, 0, 3], radius: 2 } }, scale, view)!;
        const [x, y, z] = course.pointAt(90, 1);

        // Assert
        expect([x, y, z].map((each) => Math.round(each * 1e9) / 1e9 + 0)).toEqual([2, 0, 0]);
        expect(course.wayAt(0, 1)[0]).toBeCloseTo(1);
        expect(course.unitsPerValue).toBeCloseTo(2 * Math.PI / 180);
    });

    it("squares the zero direction of a dial to its axis", () => {
        // Act
        const course = trackCourseOf({ kind: "dial", value: "a", place: { center: [0, 0, 0], axis: [0, 1, 0], zero: [0, 4, 1], radius: 2 } }, scale, view)!;

        // Assert
        expect(course.pointAt(0, 1)[1]).toBeCloseTo(0);
        expect(course.pointAt(0, 1)[2]).toBeCloseTo(2);
    });

    it("points its ticks down or to the left of the picture when nobody says where", () => {
        // Act
        const across = trackCourseOf(rail({ from: [0, 0, 0], direction: [1, 0, 0] }), scale, view)!.ticksAt(0);
        const upwards = trackCourseOf(rail({ from: [0, 0, 0], direction: [0, -1, 0] }), scale, view)!.ticksAt(0);

        // Assert
        expect(across[1]).toBeCloseTo(-1);
        expect(upwards[0]).toBeCloseTo(-1);
    });

    it.each<[string, SceneRailOptions | SceneDialOptions]>([
        ["The direction of a rail has no direction: [0, 0, 0].", rail({ from: [0, 0, 0], direction: [0, 0, 0] })],
        ["The way from start to end of a rail has no direction: [0, 0, 0].", rail({ start: [1, 1, 1], end: [1, 1, 1] })],
        ["The ticks direction of a rail has no direction: [0, 0, 0].", rail({ from: [0, 0, 0], direction: [1, 0, 0], ticks: [0, 0, 0] })],
        ["The facing of a rail has no direction: [NaN, 0, 0].", rail({ from: [0, 0, 0], direction: [1, 0, 0], facing: [NaN, 0, 0] })],
        ["The axis of a dial has no direction: [0, 0, 0].", { kind: "dial", value: "a", place: { center: [0, 0, 0], axis: [0, 0, 0], zero: [1, 0, 0], radius: 1 } }],
        ["The zero direction of a dial has no direction: [0, 0, 0].", { kind: "dial", value: "a", place: { center: [0, 0, 0], axis: [0, 1, 0], zero: [0, 0, 0], radius: 1 } }],
    ])("is none where a direction is missing: %s", (mistake, options) => {
        // Act & Assert
        expect(trackCourseOf(options, scale, view)).toBeUndefined();
        expect(placeMistake(options)).toBe(mistake);
    });

    it("has no mistake to name while a place follows the model", () => {
        // Act & Assert
        expect(placeMistake(rail(() => ({ start: [1, 1, 1], end: [1, 1, 1] })))).toBeUndefined();
        expect(placeMistake(rail({ from: [0, 0, 0], direction: [1, 0, 0] }))).toBeUndefined();
    });

    it("has as many ticks as there is room for, in round numbers", () => {
        // Act & Assert
        expect([10, 7, 4, 1.5, 0.6, 0.05].map((pixels) => tickMultiple(pixels, 7))).toEqual([1, 1, 2, 5, 20, 200]);
    });

    it("lies on the curve itself, also where that stands still, and asks it only within the limits", () => {
        // Arrange
        const asked: number[] = [];
        const at = (value: number): [number, number, number] => {
            asked.push(value);
            return [Math.cos(Math.min(value, 40) / 10), Math.sin(Math.min(value, 40) / 10), 0];
        };

        // Act
        const course = trackCourseOf(rail({ at }), scale, view)!;
        const places = [10, 10.3, 27.7, 50].map((value) => course.pointAt(value, 1));
        const beyond = [course.pointAt(-900, 1), course.pointAt(900, 1)].map(([x, y]) => Math.hypot(x, y));

        // Assert
        expect(places).toEqual([10, 10.3, 27.7, 50].map(at));
        expect(Math.max(...beyond)).toBeLessThan(1.1);
        expect(Math.min(...asked)).toBe(10);
        expect(Math.max(...asked)).toBe(50);
        expect(course.wayAt(50, 1).map((part) => Math.round(part * 10))).toEqual([Math.round(-10 * Math.sin(3.98)), Math.round(10 * Math.cos(3.98)), 0]);
    });

    it("asks a curve once for each of its corners, however often it is drawn through them", () => {
        // Arrange
        const asked: number[] = [];
        const at = (value: number): [number, number, number] => {
            asked.push(value);
            return [value, value * value, 0];
        };

        // Act
        const course = trackCourseOf(rail({ at }), scale, view)!;
        const before = asked.length;
        course.corners.forEach((corner) => { course.pointAt(corner, 1); });

        // Assert
        expect(course.corners.length).toBeGreaterThan(20);
        expect(asked).toHaveLength(before);
    });

    it("asks a curve for no other number when its limits leave one", () => {
        // Arrange
        const asked = new Set<number>();
        const at = (value: number): [number, number, number] => {
            asked.add(value);
            return [value, 0, 0];
        };

        // Act
        const course = trackCourseOf(rail({ at }), { ...scale, min: 5, max: 5 }, view);

        // Assert
        expect(course).toBeUndefined();
        expect([...asked]).toEqual([5]);
    });

    it.each([12, 12.000000000000002, 11.9999999999, 40, undefined])("has no ends on a wire of the length 12.000000000000002 with the limit %s", (max) => {
        // Arrange
        const points: [number, number, number][] = [[0, 0, 0], [0.2, 0, 0], [0.2, 0.4, 0], [0, 0.4, 0]];

        // Act
        const { loops, scale: found } = trackCourseOf(rail({ points, closed: true, scale: 0.1 }), { min: 0, max, step: 1 }, view)!;

        // Assert
        expect([loops, found.max]).toEqual([true, 12]);
    });

    it.each([[0, 11], [1, 12], [1, 11]])("has ends on a closed wire that its limits %s and %s leave a part of", (min, max) => {
        // Arrange
        const points: [number, number, number][] = [[0, 0, 0], [0.2, 0, 0], [0.2, 0.4, 0], [0, 0.4, 0]];

        // Act
        const { loops } = trackCourseOf(rail({ points, closed: true, scale: 0.1 }), { min, max, step: 1 }, view)!;

        // Assert
        expect(loops).toBe(false);
    });

    it("points the ticks of a bent rail out of its bend, or where it is told", () => {
        // Arrange
        const points: [number, number, number][] = [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]];
        const sides = [1, 3, 5, 7];
        const ticksOf = (place: SceneRailOptions["place"]): number[][] => sides.map((value) => trackCourseOf(rail(place), { min: 0, step: 1 }, view)!.ticksAt(value).map((part) => Math.round(part) + 0));

        // Act
        const ticks = [ticksOf({ points, closed: true }), ticksOf({ points: [...points].reverse(), closed: true }), ticksOf({ points, closed: true, ticks: [0, 0, 3] })];

        // Assert
        expect(ticks[0]).toEqual([[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]]);
        expect(ticks[1]).toEqual([[0, 1, 0], [1, 0, 0], [0, -1, 0], [-1, 0, 0]]);
        expect(ticks[2]).toEqual(sides.map(() => [0, 0, 1]));
    });

    it("faces where a bent rail is told to", () => {
        // Act
        const course = trackCourseOf(rail({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], facing: [0, 0, 4] }), scale, view)!;

        // Assert
        expect(course.facing).toEqual([0, 0, 1]);
    });

    it("draws through every corner between two numbers", () => {
        // Arrange
        const course = trackCourseOf(rail({ points: [[0, 0, 0], [1.3, 0, 0], [1.3, 1.1, 0]] }), { min: 0, step: 0.1 }, view)!;

        // Act
        const [up, down, beside] = [valuesBetween(course, 0, 2.4, 3), valuesBetween(course, 2.4, 0, 3), valuesBetween(course, 1.4, 2.4, 2)];

        // Assert
        const near = (values: number[]): unknown[] => values.map((value) => expect.closeTo(value, 9) as number);
        expect(up).toEqual(near([0, 0.8, 1.3, 1.6, 2.4]));
        expect(down).toEqual(near([2.4, 1.6, 1.3, 0.8, 0]));
        expect(beside).toEqual(near([1.4, 1.9, 2.4]));
    });

    it("does not read the scale of a line it stretches over", () => {
        // Act
        const mistake = placeMistake(rail({ points: [[0, 0, 0], [1, 0, 0]], stretched: true, scale: 0 }));

        // Assert
        expect(mistake).toBeUndefined();
    });
});

describe("the meshes of a part", () => {
    const wheel: SceneNode = { name: "wheel_1", parent: null };

    it("are found by name, by pattern and by object, with every letter of a name taken as it is", () => {
        // Act
        const matches = partMatcher(["wheel_*", "body (left)", "a.b*", wheel]);
        const named = (name: string): boolean => matches({ name, parent: null });

        // Assert
        expect(["wheel_1", "wheel_", "body (left)", "a.b2"].map(named)).toEqual([true, true, true, true]);
        expect(["my wheel_1", "body left", "axb2", "Wheel_1"].map(named)).toEqual([false, false, false, false]);
        expect(partMatcher([wheel])(wheel)).toBe(true);
        expect(partMatcher([wheel])({ name: "wheel_1", parent: null })).toBe(false);
    });
});
