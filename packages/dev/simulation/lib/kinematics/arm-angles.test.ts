import { describe, expect, it } from "vitest";
import type { Arm } from "./__test__/mechanisms";
import { COLLABORATIVE_ARM, SEVEN_AXIS_ARM, STANDARD_ARM, seeded, valuesWithin } from "./__test__/mechanisms";
import { armAngles } from "./arm-angles";
import { distanceOf, lengthOf, turnFrom, turnVectorOf } from "./geometry";
import type { JointLine, LinkPlace } from "./kinematics-types";
import { placedMechanism } from "./tree";

const SLACK = 1e-9;
const FULL_TURN = 360;
const HOME = [0, 0, 0, 0, 0, 0];
const axesOf = ({ model }: Arm): JointLine[] => model.tree.steps.map(({ joint }) => ({ origin: joint.axes.origin, along: joint.axes.z }));
const placeAt = ({ model }: Arm, values: readonly number[]): LinkPlace => placedMechanism(model, values).links[5]!;
const apart = (first: readonly number[], second: readonly number[]): number =>
    Math.max(...first.map((value, at) => Math.abs(value - second[at]! - FULL_TURN * Math.round((value - second[at]!) / FULL_TURN))));
const missOf = (arm: Arm, values: readonly number[], wanted: LinkPlace): number => {
    const place = placeAt(arm, values);
    return Math.max(distanceOf(place.move, wanted.move), lengthOf(turnVectorOf(turnFrom(place.turn, wanted.turn))));
};

describe("the angles of a six-axis arm", () => {
    it.each([STANDARD_ARM, COLLABORATIVE_ARM])("should list different poses of $name for one place, the pose it came from among them", arm => {
        // Arrange
        const random = seeded(31);
        const poses = Array.from({ length: 400 }, () => valuesWithin(arm.limits, random));

        // Act
        const found = poses.map(pose => armAngles(axesOf(arm), placeAt(arm, pose), HOME, SLACK)!);

        // Assert
        poses.forEach((pose, at) => {
            const all = found[at]!.found;
            expect(Math.min(...all.map(angles => apart(angles, pose)))).toBeLessThan(1e-4);
            all.forEach((angles, index) => {
                expect(missOf(arm, angles, placeAt(arm, pose))).toBeLessThan(1e-8);
                all.slice(index + 1).forEach(other => expect(apart(angles, other)).toBeGreaterThan(1e-4));
            });
        });
        expect(Math.max(...found.map(({ found: { length } }) => length))).toBe(8);
        expect(found.every(({ areAllFound }) => areAllFound)).toBe(true);
    });

    it.each([STANDARD_ARM, COLLABORATIVE_ARM])("should keep a joint of $name that may stand anywhere where it was, and not call its list whole", arm => {
        // Arrange
        const singular = arm === STANDARD_ARM ? [17, 23, 29, 40, 0, 11] : [17, -23, 52, 40, 0, 11];

        // Act
        const { found, areAllFound } = armAngles(axesOf(arm), placeAt(arm, singular), singular, SLACK)!;

        // Assert
        expect(Math.min(...found.map(angles => apart(angles, singular)))).toBeLessThan(1e-4);
        expect(areAllFound).toBe(false);
    });

    it.each([STANDARD_ARM, COLLABORATIVE_ARM])("should not call the list of $name whole where rounding cost it a pose, a hair away from a straight wrist", arm => {
        // Arrange
        const random = seeded(7);
        const bent = (bend: number): number[] => (arm === STANDARD_ARM ? [17, 23, 29, 40, bend, 11] : [17, -23, 52, 40, bend, 11]);
        const hairs = Array.from({ length: 200 }, () => 10 ** -(4 + 5 * random()));

        // Act
        const [clear, ...nearly] = [5, ...hairs].map(bend => armAngles(axesOf(arm), placeAt(arm, bent(bend)), HOME, SLACK)!);

        // Assert
        expect(clear!.areAllFound).toBe(true);
        nearly.filter(({ areAllFound }) => areAllFound).forEach(({ found }) => expect(found).toHaveLength(clear!.found.length));
        expect(nearly.some(({ areAllFound }) => areAllFound)).toBe(true);
        expect(nearly.some(({ areAllFound }) => !areAllFound)).toBe(true);
    });

    it("should find nothing for a place out of reach", () => {
        // Act
        const found = armAngles(axesOf(STANDARD_ARM), { turn: [0, 0, 0, 1], move: [30, 0, 0] }, HOME, SLACK);

        // Assert
        expect(found).toEqual({ found: [], areAllFound: true });
    });

    it("should keep the lowest joint where it was when the wrist stands straight above it", () => {
        // Arrange
        const wrist = axesOf(STANDARD_ARM)[3]!.origin;
        const above: LinkPlace = { turn: [0, 0, 0, 1], move: [-wrist[0], -wrist[1], 0] };
        const near = [25, 0, 0, 0, 0, 0];

        // Act
        const { found, areAllFound } = armAngles(axesOf(STANDARD_ARM), above, near, SLACK)!;

        // Assert
        expect(areAllFound).toBe(false);
        expect(found.length).toBeGreaterThan(0);
        found.forEach(angles => {
            expect(angles[0]).toBe(near[0]);
            expect(missOf(STANDARD_ARM, angles, above)).toBeLessThan(1e-8);
        });
    });

    it("should find nothing above the lowest joint for an arm whose wrist stands to the side of it", () => {
        // Arrange
        const wrist = axesOf(COLLABORATIVE_ARM)[4]!.origin;

        // Act
        const found = armAngles(axesOf(COLLABORATIVE_ARM), { turn: [0, 0, 0, 1], move: [-wrist[0], -wrist[1], 0] }, HOME, SLACK);

        // Assert
        expect(found).toEqual({ found: [], areAllFound: true });
    });

    it.each<readonly [string, (axes: JointLine[]) => JointLine[]]>([
        ["whose elbow is not parallel to its shoulder", axes => axes.map((axis, at) => (at === 2 ? { ...axis, along: [1, 0, 0] } : axis))],
        ["whose last three axes are all parallel", axes => axes.map((axis, at) => (at > 2 ? { ...axis, along: [1, 0, 0] } : axis))],
    ])("should have no direct answer for an arm %s", (_, changed) => {
        // Act
        const found = armAngles(changed(axesOf(STANDARD_ARM)), placeAt(STANDARD_ARM, HOME), HOME, SLACK);

        // Assert
        expect(found).toBeUndefined();
    });

    it("should have no direct answer for an arm of another build", () => {
        // Act
        const found = armAngles(axesOf(SEVEN_AXIS_ARM), { turn: [0, 0, 0, 1], move: [0, 0, 0] }, HOME, SLACK);

        // Assert
        expect(found).toBeUndefined();
    });
});
