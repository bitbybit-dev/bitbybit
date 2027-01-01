import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { joint, modelOf } from "./__test__/mechanisms";
import { independentGroups, valuesInLoops } from "./chain";
import { axesAlong } from "./geometry";
import type { LinkTask, MechanismModel, MechanismTask, TreeJoint } from "./kinematics-types";
import { GROUND } from "./kinematics.constants";
import { mechanismReached } from "./reach";

type Vec3 = Base.Vector3;

const X: Vec3 = [1, 0, 0];
const [CRANK, BAR, COUPLER, ROCKER] = [2, 6, 5, 4];
const LINKAGE_LINKS = 3;

const linkageAt = (first: number, y: number): { joints: TreeJoint[]; loop: TreeJoint } => ({
    joints: [joint("revolute", GROUND, first, [0, y, 0]), joint("revolute", first, first + 1, [CRANK, y, 0]), joint("revolute", GROUND, first + 2, [BAR, y, 0])],
    loop: { ...joint("revolute", first + 1, first + 2, [CRANK + COUPLER, y, 0]), childAxes: axesAlong([BAR + ROCKER, y, 0], [0, 0, 1]) },
});

const [NEAR, FAR] = [linkageAt(0, 0), linkageAt(LINKAGE_LINKS, 50)];

const TWO_LINKAGES_AND_A_HINGE = modelOf({
    links: 7, size: 8,
    joints: [...NEAR.joints, ...FAR.joints, joint("revolute", 0, 6, [0, 0, 0])],
    loops: [NEAR.loop, FAR.loop],
    limits: [...Array.from({ length: 5 }, () => [-Infinity, Infinity] as const), [-185, -65], [-10, 40]],
});

const HINGE = 6;
const CRANKS = [40, 40];

const valueTask = (value: number, goal: number): MechanismTask => ({ task: "value", value, goal, weight: 1, isKept: false });

const pointTask = (link: number, goal: Vec3): LinkTask => ({ task: "point", link, axes: axesAlong([0, 0, 0], X), goal: axesAlong(goal, X), weight: 1, isKept: false });

const groupsOf = (model: MechanismModel, tasks: readonly MechanismTask[], isSupported = false): unknown[] =>
    independentGroups(model, tasks, isSupported).map(group => ({ values: group.values, loops: group.loops.length, tasks: group.tasks.length, isSupported: group.isSupported }));

describe("independent groups", () => {
    it("should put each loop with the values it moves and what is asked of them, and leave out a value nothing asks about", () => {
        // Act
        const groups = groupsOf(TWO_LINKAGES_AND_A_HINGE, [valueTask(3, 70), valueTask(0, 40)]);

        // Assert
        expect(groups).toEqual([
            { values: [3, 4, 5], loops: 1, tasks: 1, isSupported: false },
            { values: [0, 1, 2], loops: 1, tasks: 1, isSupported: false },
        ]);
    });

    it("should join what a target ties together, however many joints lie between", () => {
        // Act
        const groups = groupsOf(TWO_LINKAGES_AND_A_HINGE, [pointTask(HINGE, [1, 1, 0])]);

        // Assert
        expect(groups).toEqual([
            { values: [3, 4, 5], loops: 1, tasks: 0, isSupported: false },
            { values: [0, 1, 2, 6], loops: 1, tasks: 1, isSupported: false },
        ]);
    });

    it("should join every value that moves a mass where the whole is kept standing, and the three turns of a ball by its swing", () => {
        // Arrange
        const model = modelOf({
            links: 3, size: 1, joints: [joint("ball", GROUND, 0, [0, 0, 0]), joint("slider", GROUND, 1, [0, 0, 0]), joint("slider", GROUND, 2, [0, 0, 0])],
            spinLimits: [{ firstValue: 0, most: 90 }], masses: [{ link: 1, mass: 1, center: [0, 0, 0] }, { link: 2, mass: 1, center: [0, 0, 0] }],
        });

        // Act
        const [free, standing] = [false, true].map(isSupported => groupsOf(model, [], isSupported));

        // Assert
        const ball = { values: [0, 1, 2], loops: 0, tasks: 0, isSupported: false };
        expect(free).toEqual([ball]);
        expect(standing).toEqual([ball, { values: [3, 4], loops: 0, tasks: 0, isSupported: true }]);
    });

    it("should count a value that moves both sides of a loop by joints of their own, and close the loop by it", () => {
        // Arrange
        const model = modelOf({
            links: 2, size: 8, values: 1, follows: [{ source: 0, ratio: 1, shift: 0 }, { source: 0, ratio: -1, shift: 0 }],
            joints: [joint("slider", GROUND, 0, [-5, 0, 0], X), joint("slider", GROUND, 1, [5, 0, 0], X)],
            loops: [{ ...joint("ball", 0, 1, [-5, 0, 0]), childAxes: axesAlong([5, 0, 0], X) }],
        });

        // Act
        const { values, isClosed } = mechanismReached(model, [], [0]);

        // Assert
        expect([...valuesInLoops(model)]).toEqual([0]);
        expect(isClosed).toBe(true);
        expect(values[0]).toBeCloseTo(5, 9);
    });
});

describe("solving independent groups", () => {
    it("should close a linkage from another start without moving the linkage beside it or a joint in no loop", () => {
        // Arrange
        const tasks = CRANKS.map((goal, at) => valueTask(at * LINKAGE_LINKS, goal));
        const start = [40, 0, 90, 40, 70, -125, 33];
        const alone = mechanismReached(TWO_LINKAGES_AND_A_HINGE, tasks.slice(0, 1), start).values;

        // Act
        const [once, often] = [1, 24].map(attempts => mechanismReached(TWO_LINKAGES_AND_A_HINGE, tasks, start, { attempts }));

        // Assert
        expect(once!.isClosed).toBe(false);
        expect(often!.isReached).toBe(true);
        expect(often!.values.slice(0, LINKAGE_LINKS)).toEqual(alone.slice(0, LINKAGE_LINKS));
        expect(often!.values[HINGE]).toBe(33);
    });

    it("should close one linkage beside another that cannot be, and say that not all are closed", () => {
        // Arrange
        const tooFar = { ...FAR.loop, childAxes: axesAlong([BAR + 40, 50, 0], [0, 0, 1]) };
        const tasks = [valueTask(0, 40), valueTask(3, 180)];
        const start = [40, 0, 90, 180, 0, -80, 33];
        const alone = mechanismReached(TWO_LINKAGES_AND_A_HINGE, tasks.slice(0, 1), start).values;

        // Act
        const found = mechanismReached({ ...TWO_LINKAGES_AND_A_HINGE, loops: [NEAR.loop, tooFar] }, tasks, start, { attempts: 6 });

        // Assert
        expect(found.isClosed).toBe(false);
        expect(found.isReached).toBe(false);
        expect(found.values.slice(0, LINKAGE_LINKS)).toEqual(alone.slice(0, LINKAGE_LINKS));
        expect(found.misses[0]!.isMet).toBe(true);
    });

    it("should bring a value nothing asks about within its limits and leave one within them as it is", () => {
        // Act
        const values = [90, 12].map(hinge => mechanismReached(TWO_LINKAGES_AND_A_HINGE, [], [40, 0, 90, 70, 0, -90, hinge]).values[HINGE]);

        // Assert
        expect(values).toEqual([40, 12]);
    });
});
