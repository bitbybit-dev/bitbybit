import { describe, expect, it } from "vitest";
import type { Base } from "@bitbybit-dev/base";
import { HUMANOID, HUMANOID_LINKS } from "./__test__/humanoid";
import { VALUES_OF } from "./__test__/mechanisms";
import { axesOf, placedAxes, placedPoint, placeMatrix, turnAbout } from "./geometry";
import type { Axes, JointMotion, LinkPlace, TreeJoint } from "./kinematics-types";
import { GROUND } from "./kinematics.constants";
import { linkPlace, mechanismTree, placedMechanism, placedTree } from "./tree";

type Vec3 = Base.Vector3;

const QUARTER = 90;
const upright = (origin: Vec3): Axes => axesOf({ origin, normal: [0, 0, 1], direction: [1, 0, 0] });
const jointOf = (motion: JointMotion, parent: number, child: number, origin: Vec3): TreeJoint => ({ motion, parent, child, axes: upright(origin) });

const placesOf = (links: number, joints: readonly TreeJoint[], values: readonly number[]): readonly LinkPlace[] => {
    const tree = mechanismTree(links, joints);
    const placement = placedTree(tree, values, values);
    return Array.from({ length: links }, (_, link) => linkPlace(placement, link));
};

const expectAt = (received: Vec3, expected: Vec3): void => {
    expected.forEach((part, at) => expect(received[at]).toBeCloseTo(part, 10));
};

describe("a tree of joints", () => {
    it("should stand every link where it was modelled when all joints are at zero", () => {
        // Arrange
        const motions: JointMotion[] = ["revolute", "slider", "cylindrical", "planar", "ball", "free", "fastened"];
        const joints = motions.map((motion, at) => jointOf(motion, at - 1, at, [at, 2 * at, 3]));
        const values = motions.flatMap(motion => Array.from({ length: VALUES_OF[motion] }, () => 0));

        // Act
        const places = placesOf(motions.length, joints, values);

        // Assert
        places.forEach(place => expectAt(placedPoint(place, [7, 8, 9]), [7, 8, 9]));
    });

    it("should carry a link on the joints before it, in whatever order they are given", () => {
        // Arrange
        const shoulder = jointOf("revolute", GROUND, 0, [0, 0, 0]);
        const elbow = jointOf("revolute", 0, 1, [10, 0, 0]);

        // Act
        const [, lower] = placesOf(2, [elbow, shoulder], [QUARTER, QUARTER]);

        // Assert
        expectAt(placedPoint(lower!, [15, 0, 0]), [-5, 10, 0]);
    });

    it.each<readonly [JointMotion, readonly number[], Vec3]>([
        ["slider", [4], [3, 0, 4]],
        ["cylindrical", [QUARTER, 4], [1, 2, 4]],
        ["planar", [5, 6, QUARTER], [6, 8, 0]],
        ["ball", [0, QUARTER, 0], [1, 0, -2]],
        ["free", [5, 6, 7, 0, 0, QUARTER], [6, 8, 7]],
    ])("should move a point 2 from the origin of a %s joint by its values", (motion, values, expected) => {
        // Act
        const [place] = placesOf(1, [jointOf(motion, GROUND, 0, [1, 0, 0])], values);

        // Assert
        expectAt(placedPoint(place!, [3, 0, 0]), expected);
    });

    it("should count a joint's values from what they are where it is modelled", () => {
        // Arrange
        const joint = { ...jointOf("cylindrical", GROUND, 0, [1, 0, 0]), modelled: [QUARTER, 4] };

        // Act
        const [atRest] = placesOf(1, [joint], [QUARTER, 4]);
        const [moved] = placesOf(1, [joint], [2 * QUARTER, 5]);

        // Assert
        expectAt(placedPoint(atRest!, [3, 0, 0]), [3, 0, 0]);
        expectAt(placedPoint(moved!, [3, 0, 0]), [1, 2, 1]);
    });

    it("should list the values that move a link, its own and those of the joints that carry it", () => {
        // Act
        const tree = mechanismTree(4, [jointOf("revolute", GROUND, 0, [0, 0, 0]), jointOf("planar", 0, 1, [0, 0, 0]), jointOf("slider", 0, 2, [0, 0, 0])]);

        // Assert
        expect(tree.movedBy).toEqual([[0], [0, 1, 2, 3], [0, 4], []]);
        expect(tree.values).toBe(5);
    });

    it("should list the values of what a fastened link hangs on once for both", () => {
        // Act
        const { movedBy } = mechanismTree(3, [jointOf("revolute", GROUND, 0, [0, 0, 0]), jointOf("fastened", 0, 1, [0, 0, 0]), jointOf("slider", 1, 2, [0, 0, 0])]);

        // Assert
        expect(movedBy).toEqual([[0], [0], [0, 1]]);
        expect(movedBy[1]).toBe(movedBy[0]);
    });

    it("should leave out joints that hang on each other and on nothing else", () => {
        // Act
        const tree = mechanismTree(3, [jointOf("revolute", GROUND, 0, [0, 0, 0]), jointOf("revolute", 2, 1, [0, 0, 0]), jointOf("revolute", 1, 2, [0, 0, 0])]);

        // Assert
        expect(tree.steps.map(({ joint }) => joint.child)).toEqual([0]);
    });

    it("should turn and move a frame of a link with it", () => {
        // Act
        const frame = placedAxes({ turn: turnAbout([0, 0, 1], QUARTER), move: [1, 1, 1] }, upright([2, 0, 0]));

        // Assert
        expectAt(frame.origin, [1, 3, 1]);
        expectAt(frame.x, [0, 1, 0]);
        expectAt(frame.y, [-1, 0, 0]);
        expectAt(frame.z, [0, 0, 1]);
    });
});

describe("where a link stands", () => {
    it("should be the same worked out from another place as worked out anew, and keep what did not move", () => {
        // Arrange
        const [first, second] = [HUMANOID_LINKS.leftHand, HUMANOID_LINKS.rightFoot];
        const before = placedMechanism(HUMANOID, Array.from({ length: HUMANOID.values }, (_, at) => at));
        const elbow = HUMANOID.tree.movedBy[first]!.at(-4)!;
        const values = before.values.map((value, at) => (at === elbow ? value + 5 : value));

        // Act
        const [anew, onward] = [placedMechanism(HUMANOID, values), placedMechanism(HUMANOID, values, before)];

        // Assert
        expect(onward).toEqual(anew);
        expect(onward.links[second]).toBe(before.links[second]);
        expect(onward.links[first]).not.toEqual(before.links[first]);
    });

    it("should write where a link stands as a matrix", () => {
        // Act
        const matrix = placeMatrix({ turn: turnAbout([0, 0, 1], QUARTER), move: [7, 8, 9] });

        // Assert
        [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 7, 8, 9, 1].forEach((part, at) => expect(matrix[at]).toBeCloseTo(part, 12));
    });
});
