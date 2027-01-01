import { describe, expect, it } from "vitest";
import type { Base } from "@bitbybit-dev/base";
import { ARMS, FOUR_BAR, FOUR_BAR_SIZES, joint, LEG_VALUES, modelOf, seeded, SIX_LEG_PLATFORM, STANDARD_ARM, toolAt, toolTask, valuesWithin } from "./__test__/mechanisms";
import { HUMANOID, HUMANOID_FRAMES, HUMANOID_LINKS, HUMANOID_SUPPORT } from "./__test__/humanoid";
import { massCenter } from "./balance";
import { along, axesAlong, distanceOf, placedAxes, placedPoint } from "./geometry";
import type { LinkTask, MechanismTask } from "./kinematics-types";
import { GROUND } from "./kinematics.constants";
import { mechanismReached, reachProblem } from "./reach";
import { linkPlace, placedMechanism } from "./tree";

type Vec3 = Base.Vector3;

const NANOMETRE = 1e-9;
const TURN = Math.PI / 180;
const between = (from: readonly number[], to: readonly number[], share: number): number[] => from.map((value, at) => value + (to[at]! - value) * share);
const footTask = (side: "leftFoot" | "rightFoot"): LinkTask => ({ task: "frame", link: HUMANOID_LINKS[side], axes: HUMANOID_FRAMES[side], goal: HUMANOID_FRAMES[side], weight: 1, isKept: true });
const PLANTED = [footTask("leftFoot"), footTask("rightFoot")];
const handTask = (at: Vec3): LinkTask => ({ task: "point", link: HUMANOID_LINKS.leftHand, axes: HUMANOID_FRAMES.leftHand, goal: axesAlong(at, [0, 0, 1]), weight: 1, isKept: false });
const standing = (): number[] => new Array<number>(HUMANOID.values).fill(0);

describe("a mechanism brought to its tasks", () => {
    it.each(ARMS)("should bring $name back to any pose it can take, within a millionth of a millimetre", (arm) => {
        // Arrange
        const random = seeded(7);
        const goals = Array.from({ length: 150 }, () => toolAt(arm, valuesWithin(arm.limits, random)));
        const start = arm.limits.map(([low, high]) => (low + high) / 2 + 11);

        // Act
        const results = goals.map(goal => mechanismReached(arm.model, [toolTask(arm, goal)], start, { attempts: 40 }));

        // Assert
        expect(results.filter(({ isReached }) => !isReached)).toEqual([]);
        expect(Math.max(...results.map(({ misses }) => misses[0]!.distance))).toBeLessThan(NANOMETRE);
        expect(Math.max(...results.map(({ misses }) => misses[0]!.angle))).toBeLessThan(1e-7);
    });

    it.each(ARMS)("should follow a dragged tool with $name and stop only at a joint limit or where the arm ends", (arm) => {
        // Arrange
        const random = seeded(12345);
        const steps = 100;
        const stuck: { values: number[], goal: ReturnType<typeof toolAt> }[] = [];

        // Act
        for (let path = 0; path < 30; path++) {
            const [from, to] = [valuesWithin(arm.limits, random), valuesWithin(arm.limits, random)];
            let values = from;
            for (let step = 1; step <= steps; step++) {
                const wanted = between(from, to, step / steps);
                const goal = toolAt(arm, wanted);
                const result = mechanismReached(arm.model, [toolTask(arm, goal)], values);
                if (!result.isReached) {
                    stuck.push({ values: result.values, goal });
                }
                values = result.isReached ? result.values : wanted;
            }
        }
        const stillStuck = stuck.filter(({ values, goal }) => !mechanismReached(arm.model, [toolTask(arm, goal)], values.map(value => value + 0.01)).isReached);

        // Assert
        expect(stuck.length).toBeLessThan(30);
        expect(stillStuck.length).toBeGreaterThanOrEqual(stuck.length - 1);
    });

    it("should stop at the nearest pose when the target is out of reach, and stay there when asked again", () => {
        // Arrange
        const goal = axesAlong([4, 0, 1.5], [1, 0, 0]);
        const task: LinkTask = { ...toolTask(STANDARD_ARM, goal), task: "point" };
        const shoulder: Vec3 = [0.1, 0, 0.615];
        const start = [17, 23, 17, 6, 29, 0];

        // Act
        const first = mechanismReached(STANDARD_ARM.model, [task], start);
        const again = mechanismReached(STANDARD_ARM.model, [task], first.values);

        // Assert
        const reach = 0.705 + Math.hypot(0.135, 0.755 + 0);
        expect(first.isReached).toBe(false);
        expect(first.misses[0]!.distance).toBeGreaterThan(distanceOf(shoulder, goal.origin) - reach - 0.085 - NANOMETRE);
        expect(first.misses[0]!.distance).toBeLessThan(distanceOf(shoulder, goal.origin) - reach - 0.07);
        expect(Math.max(...first.values.map((value, at) => Math.abs(value - again.values[at]!)))).toBeLessThan(1e-4);
    });

    it("should turn a four-bar linkage through its whole range with the loop closed", () => {
        // Arrange
        const { crank, ground, coupler, rocker } = FOUR_BAR_SIZES;
        let values = [0, 0, 0];
        const apart: number[] = [];
        const lengths: number[] = [];
        const results: boolean[] = [];

        // Act
        for (let step = 1; step <= 360; step++) {
            const angle = step * TURN;
            const task: MechanismTask = { task: "value", value: 0, goal: step, weight: 1, isKept: false };
            const result = mechanismReached(FOUR_BAR, [task], values);
            ({ values } = result);
            const placement = placedMechanism(FOUR_BAR, values);
            const joinedAt = FOUR_BAR.loops[0]!.axes.origin;
            const [onCoupler, onRocker] = [placedPoint(linkPlace(placement, 1), joinedAt), placedPoint(linkPlace(placement, 2), joinedAt)];
            results.push(result.isReached && result.isClosed);
            apart.push(distanceOf(onCoupler, onRocker));
            lengths.push(Math.abs(distanceOf(onCoupler, [crank * Math.cos(angle), crank * Math.sin(angle), 0]) - coupler), Math.abs(distanceOf(onRocker, [ground, 0, 0]) - rocker));
        }

        // Assert
        expect(results.every(isMet => isMet)).toBe(true);
        expect(Math.max(...apart)).toBeLessThan(NANOMETRE);
        expect(Math.max(...lengths)).toBeLessThan(NANOMETRE);
    });

    it("should keep a four-bar linkage closed when its rocker is asked farther than it swings", () => {
        // Arrange
        const task: MechanismTask = { task: "value", value: 2, goal: -180, weight: 1, isKept: false };

        // Act
        const result = mechanismReached(FOUR_BAR, [task], [0, 0, 0]);

        // Assert
        const placement = placedMechanism(FOUR_BAR, result.values);
        const joinedAt = FOUR_BAR.loops[0]!.axes.origin;
        const [onCoupler, onRocker] = [placedPoint(linkPlace(placement, 1), joinedAt), placedPoint(linkPlace(placement, 2), joinedAt)];
        const { crank, ground, coupler, rocker } = FOUR_BAR_SIZES;
        const farthest = crank + coupler;
        expect(result.isReached).toBe(false);
        expect(result.isClosed).toBe(true);
        expect(distanceOf(onCoupler, onRocker)).toBeLessThan(NANOMETRE);
        expect([farthest, coupler - crank].some(length => Math.abs(distanceOf([0, 0, 0], onRocker) - length) < 1e-6)).toBe(true);
        expect(distanceOf([ground, 0, 0], onRocker)).toBeCloseTo(rocker, 9);
    });

    it("should bring a platform on six legs to a tilted frame, each leg as long as its ends are apart", () => {
        // Arrange
        const random = seeded(3);
        const goals = Array.from({ length: 40 }, () => axesAlong([random() * 0.4 - 0.2, random() * 0.4 - 0.2, 0.9 + random() * 0.4], [random() * 0.5 - 0.25, random() * 0.5 - 0.25, 1]));
        const axes = axesAlong([0, 0, 1], [0, 0, 1]);
        let values = new Array<number>(SIX_LEG_PLATFORM.values).fill(0);
        const wrong: number[] = [];

        // Act
        const results = goals.map(goal => {
            const result = mechanismReached(SIX_LEG_PLATFORM, [{ task: "axis", link: 0, axes, goal, weight: 1, isKept: false }], values);
            ({ values } = result);
            const placement = placedMechanism(SIX_LEG_PLATFORM, values);
            SIX_LEG_PLATFORM.loops.forEach(({ axes: { origin } }, leg) => {
                const foot = SIX_LEG_PLATFORM.tree.steps.find(({ joint: { child } }) => child === 1 + 2 * leg)!.joint.axes.origin;
                const atRest = distanceOf(foot, origin);
                const now = distanceOf(foot, placedPoint(linkPlace(placement, 0), origin));
                wrong.push(Math.abs(now - atRest - values[LEG_VALUES[leg]!]!));
            });
            return result;
        });

        // Assert
        expect(results.every(({ isReached, isClosed }) => isReached && isClosed)).toBe(true);
        expect(Math.max(...wrong)).toBeLessThan(NANOMETRE);
    });

    it("should lean a rod on a ball joint only as far as it may swing, towards a target beyond that", () => {
        // Arrange
        const most = 30;
        const rod = modelOf({ links: 1, size: 1, joints: [joint("ball", GROUND, 0, [0, 0, 0])], spinLimits: [{ firstValue: 0, most }] });
        const top = axesAlong([0, 0, 1], [0, 0, 1]);
        const task: LinkTask = { task: "point", link: 0, axes: top, goal: axesAlong([0.6, 0.8, 0], [0, 0, 1]), weight: 1, isKept: false };

        // Act
        const { values, isReached } = mechanismReached(rod, [task], [6, 0, 0]);
        const [x, y, z] = placedPoint(linkPlace(placedMechanism(rod, values), 0), top.origin);

        // Assert
        expect(isReached).toBe(false);
        expect(x).toBeCloseTo(0.6 * Math.sin(most * TURN), 8);
        expect(y).toBeCloseTo(0.8 * Math.sin(most * TURN), 8);
        expect(z).toBeCloseTo(Math.cos(most * TURN), 8);
    });

    it("should let a humanoid reach with a hand while both feet stay planted and it keeps its balance", () => {
        // Arrange
        const random = seeded(11);
        const from: Vec3 = HUMANOID_FRAMES.leftHand.origin;
        const goals = Array.from({ length: 25 }, (): Vec3 => [0.1 + random() * 0.4, 0.7 + random() * 0.8, 0.1 + random() * 0.4]);
        let values = standing();
        let last = from;
        const poses: { values: readonly number[], isReached: boolean }[] = [];

        // Act
        for (const goal of goals) {
            for (let step = 1; step <= 10; step++) {
                const at: Vec3 = [last[0] + (goal[0] - last[0]) * step / 10, last[1] + (goal[1] - last[1]) * step / 10, last[2] + (goal[2] - last[2]) * step / 10];
                const result = mechanismReached(HUMANOID, [...PLANTED, handTask(at)], values, { support: HUMANOID_SUPPORT });
                ({ values } = result);
                poses.push({ values, isReached: result.isReached });
            }
            last = goal;
        }

        // Assert
        const placements = poses.map(({ values: pose }) => placedMechanism(HUMANOID, pose));
        const slips = placements.flatMap(placement => (["leftFoot", "rightFoot"] as const).map(foot => distanceOf(placedAxes(linkPlace(placement, HUMANOID_LINKS[foot]), HUMANOID_FRAMES[foot]).origin, HUMANOID_FRAMES[foot].origin)));
        const rooms = placements.flatMap(placement => HUMANOID_SUPPORT.map(({ normal, offset }) => along(massCenter(HUMANOID, placement), normal) - offset));
        const beyond = poses.flatMap(({ values: pose }) => pose.map((value, at) => Math.max(HUMANOID.least[at]! - value, value - HUMANOID.most[at]!)));
        expect(poses.filter(({ isReached }) => !isReached)).toEqual([]);
        expect(Math.max(...slips)).toBeLessThan(1e-8);
        expect(Math.min(...rooms)).toBeGreaterThan(-1e-8);
        expect(Math.max(...beyond)).toBeLessThanOrEqual(0);
    });

    it("should lean a humanoid as far as its balance allows when the hand is pulled out of reach", () => {
        // Arrange
        const far = handTask([0.2, 1.2, 4]);

        // Act
        const result = mechanismReached(HUMANOID, [...PLANTED, far], standing(), { support: HUMANOID_SUPPORT });

        // Assert
        const placement = placedMechanism(HUMANOID, result.values);
        const rooms = HUMANOID_SUPPORT.map(({ normal, offset }) => along(massCenter(HUMANOID, placement), normal) - offset);
        expect(result.isReached).toBe(false);
        expect(Math.max(result.misses[0]!.distance, result.misses[1]!.distance)).toBeLessThan(1e-8);
        expect(Math.min(...rooms)).toBeGreaterThan(-1e-8);
        expect(Math.min(...rooms)).toBeLessThan(1e-6);
        expect(result.misses[2]!.distance).toBeLessThan(4 - 0.7);
    });

    it.each<[string, Vec3]>([
        ["in front of its shoulder", [1.2, 1.6, 0.9]], ["beside its chest", [0.8, 1.2, 0.9]], ["far behind its head", [0, 2, -1.2]], ["high behind it", [0, 2.4, -1.2]],
    ])("should settle in few passes when a hand is pulled out of reach to a point %s", (_, at) => {
        // Act
        const { passes, isReached, isSettled, isWithinLimits } = mechanismReached(HUMANOID, [...PLANTED, handTask(at)], standing(), { support: HUMANOID_SUPPORT });

        // Assert
        expect({ isReached, isSettled, isWithinLimits }).toEqual({ isReached: false, isSettled: true, isWithinLimits: true });
        expect(passes).toBeLessThan(60);
    });

    it("should place the mechanism once for the misses and the slopes at the same values", () => {
        // Arrange
        const { misses, slopes, levels, limits, limitSlopes } = reachProblem(HUMANOID, [...PLANTED, handTask([0.4, 1.2, 0.4])], HUMANOID_SUPPORT);
        const values = standing();

        // Act
        const [rows, table, rooms, roomTable] = [misses(values), slopes(values), limits!(values), limitSlopes!(values)];

        // Assert
        expect(levels).toEqual([0, 12, 3]);
        expect(rows).toHaveLength(15);
        expect(table.map(({ length }) => length)).toEqual(rows.map(() => HUMANOID.values));
        expect(rooms.every(room => room > 0)).toBe(true);
        expect(roomTable).toHaveLength(HUMANOID_SUPPORT.length);
        expect(misses(standing())).toEqual(rows);
    });
});
