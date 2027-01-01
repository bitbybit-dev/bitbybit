import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { modelOf, VALUES_OF } from "./__test__/mechanisms";
import { supportRule } from "./balance";
import { axesOf, lengthOf, turnedBy } from "./geometry";
import type { Axes, JointMotion, LinkMass, LinkTask, MechanismModel, PlaceTask, Rule, TreeJoint } from "./kinematics-types";
import { GROUND } from "./kinematics.constants";
import { loopMatch, matchRule, mismatch, spinLimitRule, taskMatch } from "./rules";
import { placedMechanism } from "./tree";

type Vec3 = Base.Vector3;

const HAIR = 1e-5;
const SIZE = 250;
const MOTIONS: readonly JointMotion[] = ["revolute", "slider", "cylindrical", "planar", "ball", "free", "fastened"];
const LAST = MOTIONS.length - 1;
const MASSES: readonly LinkMass[] = [{ link: 2, mass: 3, center: [5, 6, 7] }, { link: LAST, mass: 1, center: [70, 0, 2] }];

const frameAt = (origin: Vec3, normal: Vec3): Axes => axesOf({ origin, normal, direction: [1, 0.3, -0.2] });

const CHAIN: readonly TreeJoint[] = MOTIONS.map((motion, at) => ({ motion, parent: at === 0 ? GROUND : at - 1, child: at, axes: frameAt([10 * at, 5 - at, 3 * at], [0.3 * at, 0.5, 1 - 0.2 * at]) }));
const PLAIN = modelOf({ joints: CHAIN, links: MOTIONS.length, size: SIZE, masses: MASSES });
const VALUES = Array.from({ length: PLAIN.values }, (_, at) => 20 * Math.sin(1 + 2.7 * at));
const HOME = VALUES.map(() => 0);
const FOLLOWING: MechanismModel = (() => {
    const own = PLAIN.values - 1;
    const follows = [...PLAIN.follows.slice(0, 1), { source: 0, ratio: -1.5, shift: 4 }, ...PLAIN.follows.slice(1, own).map(({ source }) => ({ source, ratio: 1, shift: 0 }))];
    return modelOf({ joints: CHAIN, links: MOTIONS.length, size: SIZE, masses: MASSES, follows, values: own });
})();

const expectSlopesOf = (model: MechanismModel, rule: Rule, at = VALUES): void => {
    const values = at.slice(0, model.values);
    const slopes = rule.slopes(placedMechanism(model, values));
    expect(slopes).toHaveLength(rule.rows);
    for (let value = 0; value < model.values; value++) {
        const [more, less] = [HAIR, -HAIR].map(change => rule.misses(placedMechanism(model, values.map((own, index) => (index === value ? own + change : own)))));
        slopes.forEach((row, index) => expect(row[value], `row ${index}, value ${value}`).toBeCloseTo((more![index]! - less![index]!) / (2 * HAIR), 7));
    }
};

const expectSlopesToFollow = (ruleOf: (model: MechanismModel) => Rule): void => [PLAIN, FOLLOWING].forEach(model => expectSlopesOf(model, ruleOf(model)));

describe("the rules a mechanism is solved by", () => {
    it("should tell how every kind of joint moves a point of a link", () => {
        // Arrange
        const goal = frameAt([20, 30, 10], [0.4, 1.1, -0.3]);
        const task: LinkTask = { task: "point", link: LAST, axes: frameAt([80, 4, 9], [0.2, 0.1, 0.9]), goal, weight: 2, isKept: false };

        // Act & Assert
        expectSlopesToFollow(model => matchRule(model, taskMatch(task)));
    });

    it.each<PlaceTask>(["direction", "axis", "frame"])("should tell how every kind of joint turns a link that points where its %s should", task => {
        // Arrange
        const axes = frameAt([80, 4, 9], [0.2, 0.1, 0.9]);

        // Act & Assert
        for (const model of [PLAIN, FOLLOWING]) {
            const { turn } = placedMechanism(model, VALUES.slice(0, model.values)).links[LAST]!;
            const goal = axesOf({ origin: [0, 0, 0], normal: turnedBy(turn, axes.z), direction: turnedBy(turn, axes.x) });
            const rule = matchRule(model, taskMatch({ task, link: LAST, axes, goal, weight: 2, isKept: false }));
            expectSlopesOf(model, rule);
        }
    });

    it.each<[string, PlaceTask]>([["a direction", "direction"], ["an axis", "axis"]])("should tell how %s tilts back about the axis it is tilted by, however far that is", (_, task) => {
        // Arrange
        const wheel = modelOf({ joints: [{ motion: "revolute", parent: GROUND, child: 0, axes: axesOf({ origin: [0, 0, 0], normal: [1, 0, 0], direction: [0, 1, 0] }) }], links: 1, size: 10 });
        const upright = axesOf({ origin: [0, 0, 5], normal: [0, 0, 1], direction: [1, 0, 0] });

        // Act & Assert
        [10, 80, 150].forEach(angle => expectSlopesOf(wheel, matchRule(wheel, taskMatch({ task, link: 0, axes: upright, goal: upright, weight: 1, isKept: false })), [angle]));
    });

    it.each(MOTIONS)("should tell how a loop closed by a %s joint opens", motion => {
        // Arrange
        const closing: TreeJoint = { motion, parent: 1, child: LAST, axes: frameAt([40, 10, 5], [0.6, 0.2, 0.1]) };

        // Act & Assert
        expect(matchRule(PLAIN, loopMatch(closing)).rows).toBe(6 - VALUES_OF[motion]);
        expectSlopesOf(PLAIN, matchRule(PLAIN, loopMatch(closing)), HOME);
    });

    it("should tell how a loop that ends on the ground opens, from whichever side its joint is written", () => {
        // Arrange
        const axes = frameAt([40, 10, 5], [0.6, 0.2, 0.1]);
        const loops: TreeJoint[] = [{ motion: "revolute", parent: GROUND, child: LAST, axes }, { motion: "revolute", parent: LAST, child: GROUND, axes }];

        // Act & Assert
        loops.forEach(loop => expectSlopesOf(PLAIN, matchRule(PLAIN, loopMatch(loop)), HOME));
    });

    it("should ask a direction that points the opposite way for half a turn", () => {
        // Arrange
        const goal = axesOf({ origin: [0, 0, 0], normal: [0, 0, -1], direction: [1, 0, 0] });
        const still = modelOf({ joints: [{ motion: "fastened", parent: GROUND, child: 0, axes: goal }], links: 1, size: 1 });
        const up = axesOf({ origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] });

        // Act
        const { turn } = mismatch(placedMechanism(still, []), taskMatch({ task: "direction", link: 0, axes: up, goal, weight: 1, isKept: false }));

        // Assert
        expect(lengthOf(turn)).toBeCloseTo(Math.PI, 12);
        expect(turn[2]).toBeCloseTo(0, 12);
    });

    it("should tell how a ball joint uses up its room and how the middle of the mass nears a side", () => {
        // Arrange
        const firstOf = ({ tree }: MechanismModel): number => tree.steps.find(({ joint }) => joint.motion === "ball")!.firstValue;
        const sides = [{ normal: [1, 0, 0] as Vec3, offset: -50 }, { normal: [0, 0.6, 0.8] as Vec3, offset: 10 }];

        // Act & Assert
        expectSlopesToFollow(model => spinLimitRule(model, { firstValue: firstOf(model), most: 60 }));
        expectSlopesToFollow(model => supportRule(model, sides));
    });
});
