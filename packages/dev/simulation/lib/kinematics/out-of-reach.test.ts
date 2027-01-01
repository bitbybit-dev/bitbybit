import { describe, expect, it } from "vitest";
import type { Base } from "@bitbybit-dev/base";
import { joint, modelOf } from "./__test__/mechanisms";
import { supportSides } from "./balance";
import { along, axesAlong, distanceOf, placedAxes } from "./geometry";
import type { LinkTask, MechanismModel, MechanismTask } from "./kinematics-types";
import { GROUND } from "./kinematics.constants";
import { mechanismReached, reachProblem } from "./reach";
import { linkPlace, placedMechanism } from "./tree";

type Vec3 = Base.Vector3;

const TURN = Math.PI / 180;
const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const WRIST: Vec3 = [560, 0, 850];

const LONG_ARM = modelOf({
    links: 6, size: 1100, limits: [170, 130, 150, 190, 120, 360].map(most => [-most, most] as const),
    joints: [
        joint("revolute", GROUND, 0, [0, 0, 0]), joint("revolute", 0, 1, [100, 0, 400], Y), joint("revolute", 1, 2, [100, 0, 850], Y),
        joint("revolute", 2, 3, WRIST, X), joint("revolute", 3, 4, WRIST, Y), joint("revolute", 4, 5, WRIST, X),
    ],
});
const LONG_TOOL = axesAlong([660, 0, 850], X);

const pointTask = (link: number, from: Vec3, to: Vec3, more: Partial<LinkTask> = {}): LinkTask => ({ task: "point", link, axes: axesAlong(from, Z), goal: axesAlong(to, Z), weight: 1, isKept: false, ...more });
const placeOf = (model: MechanismModel, values: readonly number[], link: number, point: Vec3): Vec3 => placedAxes(linkPlace(placedMechanism(model, values), link), axesAlong(point, Z)).origin;

describe("a mechanism asked for more than it can do", () => {
    it.each([[1300, 1200], [1500, 700], [1800, 700], [900, 1900]])("should not swing a joint that makes no difference while the arm follows a point it cannot reach, %d out and %d up", (radius, height) => {
        // Arrange
        let values: readonly number[] = [0, 20, 30, 0, 50, 0];
        const moves: number[] = [];

        // Act
        for (let step = 0; step <= 90; step++) {
            const goal: Vec3 = [radius * Math.cos(step * TURN), radius * Math.sin(step * TURN), height];
            const found = mechanismReached(LONG_ARM, [pointTask(5, LONG_TOOL.origin, goal)], values).values;
            moves.push(...(step === 0 ? [] : found.map((value, at) => Math.abs(value - values[at]!))));
            values = found;
        }

        // Assert
        expect(Math.max(...moves)).toBeLessThan(3);
    });

    it("should come nearest while a held target is met, letting go of a limit it ran into on the way", () => {
        // Arrange
        const model = modelOf({
            links: 3, size: 30, limits: [[-60, 0], [0, 30], [-60, 0]],
            joints: [joint("revolute", GROUND, 0, [0, 0, 0], Y), joint("slider", 0, 1, [7, 4, 21]), joint("revolute", 1, 2, [18, 1, 20], Y)],
        });
        const middle: Vec3 = [8, -14, 23];
        const known = [-4.2, 8.6, -53.6];
        const held = pointTask(1, middle, placeOf(model, known, 1, middle), { isKept: true });
        const wanted = pointTask(2, [25, -5, 34], [7.508, -5, 64.097]);

        // Act
        const found = mechanismReached(model, [held, wanted], [0, 0, 0]);

        // Assert
        expect(found.misses[0]!.isMet).toBe(true);
        expect(found.misses[1]!.distance).toBeLessThanOrEqual(distanceOf(placeOf(model, known, 2, [25, -5, 34]), wanted.goal.origin) + 1e-6);
    });

    it("should slide a base along the edge of what it stands on to come nearest, not stop where it first meets it", () => {
        // Arrange
        const model = modelOf({ links: 1, size: 10, joints: [joint("planar", GROUND, 0, [0, 0, 0])], masses: [{ link: 0, mass: 1, center: [0, 0, 0] }] });
        const support = supportSides([[0, 0, 0], [20, -10, 0], [-10, 10, 0]], Z);
        const goal: Vec3 = [-1, 0, 0];

        // Act
        const { values, isReached, isWithinLimits } = mechanismReached(model, [pointTask(0, [0, 0, 0], goal)], [2, -0.5, 0], { support });
        const nearest = Math.min(...Array.from({ length: 6001 }, (_, at): Vec3 => [-at / 1000, at / 1000, 0]).map(point => distanceOf(point, goal)));

        // Assert
        expect(isReached).toBe(false);
        expect(isWithinLimits).toBe(true);
        expect(distanceOf(placeOf(model, values, 0, [0, 0, 0]), goal)).toBeLessThan(nearest + 1e-6);
    });

    it("should lean as far as it can when it cannot keep its balance, and still turn to its target from there", () => {
        // Arrange
        const model = modelOf({
            links: 2, size: 2, joints: [joint("revolute", GROUND, 0, [0, 0, 0]), joint("revolute", 0, 1, [1, 0, 0])],
            masses: [{ link: 0, mass: 1, center: [0.5, 0, 0] }],
        });
        const support = supportSides([[9, -1, 0], [10, -1, 0], [10, 1, 0], [9, 1, 0]], Z);

        // Act
        const found = mechanismReached(model, [pointTask(1, [2, 0, 0], [1, 5, 0])], [46, 23], { support });

        // Assert
        expect(found.isWithinLimits).toBe(false);
        expect(found.isReached).toBe(false);
        expect(found.values[0]).toBeCloseTo(0, 2);
        expect(found.values[1]).toBeCloseTo(90, 2);
    });

    it("should never end farther away for trying more starts", () => {
        // Arrange
        const goals: readonly Vec3[] = [[1500, 200, 700], [300, 0, 2400], [-900, 900, 1600], [80, 20, 500]];

        // Act
        const missed = goals.map(goal => [1, 3, 8].map(attempts => mechanismReached(LONG_ARM, [pointTask(5, LONG_TOOL.origin, goal, { isKept: true }), { task: "value", value: 3, goal: 57, weight: 1, isKept: false }], [0, 0, 0, 0, 0, 0], { attempts }).misses[0]!.distance));

        // Assert
        missed.forEach(([once, thrice, often]) => {
            expect(thrice).toBeLessThanOrEqual(once! + 1e-3);
            expect(often).toBeLessThanOrEqual(thrice! + 1e-3);
        });
    });

    it("should close a loop the right side up, though its axis starts out nearly turned over", () => {
        // Arrange
        const model = modelOf({ links: 1, size: 1, joints: [joint("ball", GROUND, 0, [0, 0, 0])], loops: [joint("revolute", GROUND, 0, [0, 0, 0])] });

        // Act
        const found = mechanismReached(model, [], [170, 0, 0]);

        // Assert
        expect(found.isClosed).toBe(true);
        expect(along(placedAxes(linkPlace(placedMechanism(model, found.values), 0), axesAlong([0, 0, 0], Z)).z, Z)).toBeCloseTo(1, 12);
    });

    it("should slide many times farther than the mechanism is long", () => {
        // Arrange
        const model = modelOf({ links: 1, size: 1, joints: [joint("slider", GROUND, 0, [0, 0, 0], X)] });

        // Act
        const found = mechanismReached(model, [pointTask(0, [0, 0, 0], [5000, 0, 0])], [0]);

        // Assert
        expect(found.isReached).toBe(true);
        expect(found.values[0]).toBeCloseTo(5000, 6);
    });

    it("should give a ball joint the short way round to a turn of more than half", () => {
        // Arrange
        const model = modelOf({ links: 1, size: 1, joints: [joint("ball", GROUND, 0, [0, 0, 0])] });
        const point: Vec3 = [0.3, 0.2, 0.9];
        const given = [0, 0, 270];

        // Act
        const found = mechanismReached(model, [], given);

        // Assert
        expect(found.values[2]).toBeCloseTo(-90, 10);
        expect(distanceOf(placeOf(model, found.values, 0, point), placeOf(model, given, 0, point))).toBeLessThan(1e-12);
        expect(mechanismReached(model, [{ task: "value", value: 2, goal: 270, weight: 1, isKept: false }], [0, 0, 57]).values[2]).toBeCloseTo(270, 7);
    });

    it("should not call a target met because it counts for little", () => {
        // Arrange
        const model = modelOf({ links: 1, size: 1, limits: [[-1, 1]], joints: [joint("slider", GROUND, 0, [0, 0, 0], X)] });
        const heavy: MechanismTask = pointTask(0, [0, 0, 0], [0.5, 0, 0]);

        // Act
        const beside = mechanismReached(model, [heavy, pointTask(0, [0, 0, 0], [0.5 + 1e-4, 0, 0], { weight: 1e-7 })], [0]);

        // Assert
        expect(beside.misses[1]!.isMet).toBe(false);
        expect(beside.isReached).toBe(false);
    });

    it("should turn a link to a direction and leave its place to the other joints", () => {
        // Arrange
        const model = modelOf({ links: 2, size: 2, joints: [joint("revolute", GROUND, 0, [0, 0, 0]), joint("revolute", 0, 1, [1, 0, 0])] });
        const upward: LinkTask = { task: "direction", link: 1, axes: axesAlong([2, 0, 0], X), goal: axesAlong([0, 0, 0], Y), weight: 1, isKept: false };

        // Act
        const found = mechanismReached(model, [upward, pointTask(0, [1, 0, 0], [0, -1, 0])], [0, 11]);

        // Assert
        expect(reachProblem(model, [upward]).levels).toEqual([0, 0, 2]);
        expect(found.isReached).toBe(true);
        expect(found.misses[0]!.distance).toBe(0);
        expect(found.values[0]! + found.values[1]!).toBeCloseTo(90, 7);
        expect(found.values[0]).toBeCloseTo(-90, 7);
    });
});
