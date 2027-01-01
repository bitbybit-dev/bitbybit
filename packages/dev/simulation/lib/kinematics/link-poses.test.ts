import { describe, expect, it } from "vitest";
import type { Arm } from "./__test__/mechanisms";
import { COLLABORATIVE_ARM, FOUR_BAR, joint, modelOf, SEVEN_AXIS_ARM, STANDARD_ARM, seeded, toolAt, toolTask, valuesWithin } from "./__test__/mechanisms";
import { axesAlong, distanceOf, placedAxes } from "./geometry";
import { GROUND } from "./kinematics.constants";
import { linkPoses } from "./link-poses";
import { mechanismReached } from "./reach";
import { linkPlace, placedMechanism } from "./tree";

const OFFSET_WRIST: Arm = {
    name: "an arm with a bent wrist", tool: axesAlong([0.5, 0, 1.6], [1, 0, 0]), limits: Array.from({ length: 6 }, () => [-180, 180] as const),
    model: modelOf({
        links: 6, size: 1.5, limits: Array.from({ length: 6 }, () => [-180, 180] as const),
        joints: [joint("revolute", -1, 0, [0, 0, 0]), joint("revolute", 0, 1, [0.1, 0, 0.4], [0, 1, 0]), joint("revolute", 1, 2, [0.1, 0, 0.9], [0, 1, 0]), joint("revolute", 2, 3, [0.1, 0, 1.4], [1, 0, 0]), joint("revolute", 3, 4, [0.3, 0.1, 1.4], [0, 0, 1]), joint("revolute", 4, 5, [0.4, 0, 1.6], [1, 0, 0])],
    }),
};

describe("every pose for one frame of a link", () => {
    it("should list the poses of a standard arm within its limits, the nearest first, and count those beyond them", () => {
        // Arrange
        const random = seeded(5);
        const near = [6, 11, 17, 6, 23, 0];
        const goals = Array.from({ length: 60 }, () => toolAt(STANDARD_ARM, valuesWithin(STANDARD_ARM.limits, random)));

        // Act
        const found = goals.map(goal => linkPoses(STANDARD_ARM.model, toolTask(STANDARD_ARM, goal), near));

        // Assert
        found.forEach(({ poses, isComplete, beyondLimits }, at) => {
            expect(isComplete).toBe(true);
            expect(poses.length).toBeGreaterThan(0);
            expect(poses.length + beyondLimits).toBeLessThanOrEqual(8);
            const moves = poses.map(pose => pose.reduce((sum, value, index) => sum + (value - near[index]!) ** 2, 0));
            expect(moves).toEqual([...moves].sort((first, second) => first - second));
            poses.forEach(pose => {
                expect(distanceOf(toolAt(STANDARD_ARM, pose).origin, goals[at]!.origin)).toBeLessThan(1e-9);
                pose.forEach((value, index) => expect(value).toBeGreaterThanOrEqual(STANDARD_ARM.limits[index]![0]));
                pose.forEach((value, index) => expect(value).toBeLessThanOrEqual(STANDARD_ARM.limits[index]![1]));
            });
        });
        expect(found.some(({ beyondLimits }) => beyondLimits > 0)).toBe(true);
    });

    it("should turn a joint with room for several turns to the one nearest to where it stands", () => {
        // Arrange
        const near = [0, -52, 57, 11, 57, 350];
        const goal = toolAt(COLLABORATIVE_ARM, [0, -52, 57, 11, 57, -5]);

        // Act
        const { poses } = linkPoses(COLLABORATIVE_ARM.model, toolTask(COLLABORATIVE_ARM, goal), near);

        // Assert
        expect(poses[0]![5]).toBeCloseTo(355, 4);
    });

    it("should search an arm of another build, and say that its list may miss some", () => {
        // Arrange
        const random = seeded(77);
        const pose = valuesWithin(OFFSET_WRIST.limits, random);

        // Act
        const found = linkPoses(OFFSET_WRIST.model, toolTask(OFFSET_WRIST, toolAt(OFFSET_WRIST, pose)), [0, 0, 0, 0, 0, 0]);

        // Assert
        expect(found.isComplete).toBe(false);
        expect(found.poses.length).toBeGreaterThan(1);
        expect(Math.min(...found.poses.map(known => Math.max(...known.map((value, at) => Math.abs(value - pose[at]!)))))).toBeLessThan(1e-3);
    });

    it("should say that an arm with a joint to spare has no end of poses", () => {
        // Act
        const found = linkPoses(SEVEN_AXIS_ARM.model, toolTask(SEVEN_AXIS_ARM, toolAt(SEVEN_AXIS_ARM, new Array<number>(7).fill(23))), new Array<number>(7).fill(17));

        // Assert
        expect(found).toEqual({ poses: [], isComplete: false, isEndless: true, beyondLimits: 0 });
    });

    it("should list one pose once, and not call the list complete where the wrist is straight", () => {
        // Arrange
        const goal = toolAt(STANDARD_ARM, [17, 11, 23, 29, 0, -17]);

        // Act
        const { poses, isComplete } = linkPoses(STANDARD_ARM.model, toolTask(STANDARD_ARM, goal), [17, 11, 23, 29, 0, -17]);

        // Assert
        const apart = poses.flatMap((pose, at) => poses.slice(at + 1).map(other => Math.max(...pose.map((value, index) => Math.abs(value - other[index]!)))));
        expect(poses.length).toBeGreaterThan(0);
        expect(apart.every(most => most > 1e-2)).toBe(true);
        expect(isComplete).toBe(false);
    });

    it("should still list an arm's poses in full when another part of the mechanism holds a loop", () => {
        // Arrange
        const { model, tool, limits } = STANDARD_ARM;
        const bars = FOUR_BAR.tree.steps.map(({ joint: { motion, parent, child, axes } }) => ({ motion, parent: parent === GROUND ? GROUND : parent + 6, child: child + 6, axes }));
        const joints = [...model.tree.steps.map(step => step.joint), ...bars];
        const both = modelOf({ links: 9, size: 8, joints, loops: FOUR_BAR.loops.map(loop => ({ ...loop, parent: loop.parent + 6, child: loop.child + 6 })), limits });
        const near = [6, 11, 17, 6, 23, 0];
        const goal = toolAt(STANDARD_ARM, [23, 17, 11, 29, 34, 6]);

        // Act
        const alone = linkPoses(model, toolTask(STANDARD_ARM, goal), near);
        const beside = linkPoses(both, { task: "frame", link: 5, axes: tool, goal, weight: 1, isKept: false }, [...near, 0, 0, 0]);

        // Assert
        expect(beside.isComplete).toBe(true);
        expect(beside.poses).toHaveLength(alone.poses.length);
        beside.poses.forEach((pose, at) => {
            expect(Math.max(...alone.poses[at]!.map((value, index) => Math.abs(value - pose[index]!)))).toBeLessThan(1e-5);
        });
    });

    it("should find the poses of a link that is part of a loop", () => {
        // Arrange
        const pen = axesAlong([2, 1, 0], [0, 0, 1]);
        const crank = 70;
        const closed = mechanismReached(FOUR_BAR, [{ task: "value", value: 0, goal: crank, weight: 1, isKept: false }], [0, 0, 0]).values;
        const goal = placedAxes(linkPlace(placedMechanism(FOUR_BAR, closed), 1), pen);

        // Act
        const { poses } = linkPoses(FOUR_BAR, { task: "frame", link: 1, axes: pen, goal, weight: 1, isKept: false }, [0, 0, 0]);

        // Assert
        expect(poses.length).toBeGreaterThan(0);
        expect(Math.min(...poses.map(pose => Math.abs(pose[0]! - crank)))).toBeLessThan(1e-4);
    });
});
