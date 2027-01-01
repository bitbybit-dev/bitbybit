import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { FOUR_BAR, frameAt, GRIPPER, LAMP, SIX_AXIS_ARM, TWO_LINKS, Y } from "../../__test__/mechanisms";
import { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms } = new SimulationService();
const { jointTypeEnum, jointValueEnum } = Simulation;

const expectAt = (received: ArrayLike<number>, expected: readonly number[], digits = 6): void => {
    expect(received).toHaveLength(expected.length);
    expected.forEach((part, at) => expect(received[at], `part ${at}`).toBeCloseTo(part, digits));
};
const frameOf = (pose: Simulation.MechanismPose, name: string): Base.Frame => [...pose.connectors, ...pose.joints].find(named => named.name === name)!.frame;
const read = (text: string): Simulation.MechanismTarget[] => JSON.parse(text) as Simulation.MechanismTarget[];
const distance = (from: Base.Point3, to: Base.Point3): number => Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]);

describe("describing a mechanism", () => {
    it("should write only what was said, so the JSON stays readable", () => {
        // Act
        const joint = mechanisms.joint({ name: "hinge", child: "door", frame: frameAt([0, 0, 0]) });

        // Assert
        expect(joint).toEqual({ name: "hinge", type: "revolute", child: "door", frame: frameAt([0, 0, 0]) });
    });

    it("should say which version of the format a mechanism is written in, and leave out the lists nothing is in", () => {
        // Arrange
        const joint = mechanisms.joint({ name: "hinge", child: "door", frame: frameAt([0, 0, 0]) });

        // Act
        const mechanism = mechanisms.create({ joints: [joint], connectors: [], links: [] });

        // Assert
        expect(mechanism).toEqual({ schemaVersion: 1, joints: [joint] });
        expect(mechanisms.inspect({ mechanism: { joints: [joint] } })).toEqual(mechanisms.inspect({ mechanism }));
    });

    it("should gather the limits and what a joint follows", () => {
        // Act
        const joint = mechanisms.joint({ name: "b", type: jointTypeEnum.cylindrical, parent: "a", child: "c", frame: frameAt([0, 0, 0]), angle: 10, offset: 5, angleLimits: [0, 90], offsetLimits: [1, 6] });
        const follower = mechanisms.joint({ name: "d", child: "e", frame: frameAt([0, 0, 0]), follows: "b", ratio: -2, shift: 3 });
        const ball = mechanisms.joint({ name: "f", type: jointTypeEnum.ball, child: "g", frame: frameAt([0, 0, 0]), swingLimit: 45 });

        // Assert
        expect(joint).toEqual({ name: "b", type: "cylindrical", parent: "a", child: "c", frame: frameAt([0, 0, 0]), angle: 10, offset: 5, limits: { angle: [0, 90], offset: [1, 6] } });
        expect(follower.follows).toEqual({ joint: "b", ratio: -2, shift: 3 });
        expect(ball.limits).toEqual({ swing: 45 });
    });

    it("should give a joint a motor by its force, and tell of its give only beside one", () => {
        // Arrange
        const motorOf = (strength: Partial<Simulation.JointDto>): unknown => mechanisms.joint({ name: "hinge", child: "door", frame: frameAt([0, 0, 0]), ...strength }).motor;

        // Act
        const motors = [{}, { motorForce: 150 }, { motorForce: 150, motorGive: 0.5 }].map(motorOf);
        const refused = (): unknown => motorOf({ motorGive: 0.5 });

        // Assert
        expect(motors).toEqual([undefined, { force: 150 }, { force: 150, give: 0.5 }]);
        expect(refused).toThrow(new InputError("`motorGive` needs the `force` at which it gives way that far.", "motorGive"));
    });

    it("should say of a connector what it fits, how wide it is held and that it leaves sideways", () => {
        // Arrange
        const plain = { name: "slot", link: "door", frame: frameAt([0, 0, 0]) };
        const meeting = { fits: "plate", width: 0.1, sideways: true };

        // Act
        const connectors = [mechanisms.connector(plain), mechanisms.connector({ ...plain, ...meeting })];

        // Assert
        expect(connectors).toEqual([plain, { ...plain, ...meeting }]);
    });

    it("should survive being written to a file and read back", () => {
        // Arrange
        const read = JSON.parse(JSON.stringify(SIX_AXIS_ARM)) as Simulation.Mechanism;

        // Act & Assert
        expect(mechanisms.check({ mechanism: read })).toEqual([]);
        expect(mechanisms.pose({ mechanism: read, values: [1, 2, 3, 4, 5, 6] })).toEqual(mechanisms.pose({ mechanism: SIX_AXIS_ARM, values: [1, 2, 3, 4, 5, 6] }));
    });

    it("should refuse a mechanism with something wrong, naming it", () => {
        // Act
        const make = (): Simulation.Mechanism => mechanisms.create({ joints: [{ name: "a", type: "revolute", child: "x", parent: "y", frame: frameAt([0, 0, 0]) }] });

        // Assert
        expect(make).toThrow(InputError);
        expect(make).toThrow("`joints[0].parent` names `y`, which no joint moves");
    });

    it("should list the joint values in order with their limits, and how free the mechanism is", () => {
        // Act
        const arm = mechanisms.inspect({ mechanism: SIX_AXIS_ARM });
        const linkage = mechanisms.inspect({ mechanism: FOUR_BAR });
        const gripper = mechanisms.inspect({ mechanism: GRIPPER });
        const lamp = mechanisms.inspect({ mechanism: LAMP });

        // Assert
        expect(arm.values.map(({ joint }) => joint)).toEqual(["base", "shoulder", "elbow", "roll", "bend", "spin"]);
        expect(arm.freedom).toBe(6);
        expect(linkage).toMatchObject({ freedom: 1, repeatedRules: 3, links: ["short bar", "long bar", "swinging bar"] });
        expect(gripper).toMatchObject({ values: [{ joint: "left", kind: "offset", least: 0, most: 6, modelled: 2 }], links: ["left finger", "right finger", "palm"], freedom: 1, size: 10 });
        expect(lamp.values.map(({ joint, kind }) => `${joint} ${kind}`)).toEqual([
            "neck turnX", "neck turnY", "neck turnZ", "tray x", "tray y", "tray angle", "fly x", "fly y", "fly z", "fly turnX", "fly turnY", "fly turnZ", "plunger angle", "plunger offset",
        ]);
        expect(lamp.values[13]).toEqual({ joint: "plunger", kind: "offset", least: 0, most: 10, modelled: 0, passive: false });
    });
});

describe("posing a mechanism", () => {
    it("should keep the driven joint of a linkage where it is put when the others are passive", () => {
        // Arrange
        const joints = FOUR_BAR.joints.map(joint => (["coupling", "rocker"].includes(joint.name) ? { ...joint, passive: true } : joint));
        const linkage = mechanisms.create({ ...FOUR_BAR, joints });
        const values = [40, 0, 0];

        // Act
        const [driven, shared] = [linkage, FOUR_BAR].map(mechanism => mechanisms.pose({ mechanism, values }));

        // Assert
        expect([driven!.closed, driven!.values[0]]).toEqual([true, expect.closeTo(40, 6)]);
        expect(Math.abs(shared!.values[0]! - 40)).toBeGreaterThan(1);
        expect(mechanisms.inspect({ mechanism: linkage }).values.map(({ passive }) => passive)).toEqual([false, true, true]);
    });

    it("should leave the values of a mechanism without loops alone, passive or not", () => {
        // Arrange
        const mechanism = mechanisms.create({ joints: [mechanisms.joint({ name: "wheel", child: "wheel", frame: frameAt([0, 0, 0]), passive: true })] });

        // Act
        const { values } = mechanisms.pose({ mechanism, values: [400] });

        // Assert
        expect([mechanism.joints[0]!.passive, values]).toEqual([true, [400]]);
    });

    it("should stand every link where it was modelled when no values are given", () => {
        // Act
        const poses = [TWO_LINKS, SIX_AXIS_ARM, FOUR_BAR, GRIPPER, LAMP].map(mechanism => mechanisms.pose({ mechanism }));

        // Assert
        poses.flatMap(({ links }) => links).forEach(({ matrix }) => expectAt(matrix, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
        expect(poses.every(({ closed }) => closed)).toBe(true);
    });

    it("should turn by degrees and carry everything that hangs on a joint", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: TWO_LINKS, values: [90, -90] });

        // Assert
        expectAt(frameOf(pose, "hand").origin, [50, 60, 0]);
        expectAt(frameOf(pose, "elbow").origin, [0, 60, 0]);
        expectAt(pose.links[1]!.matrix, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -60, 60, 0, 1]);
    });

    it("should stop at a limit and say which values it stands at", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: TWO_LINKS, values: [10, 200] });

        // Assert
        expectAt(pose.values, [10, 150]);
    });

    it("should measure a joint's value from what it is where it is modelled, and move its follower the other way", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: GRIPPER, values: [5] });

        // Assert
        expectAt(frameOf(pose, "left pad").origin, [-2, 0, 0]);
        expectAt(frameOf(pose, "right pad").origin, [2, 0, 0]);
        expectAt(mechanisms.pose({ mechanism: GRIPPER, values: [8] }).values, [6]);
    });

    it("should close a loop by the smallest change", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: FOUR_BAR, values: [-30, 0, 0] });

        // Assert
        const [crankEnd, rockerFoot] = [frameOf(pose, "coupling").origin, frameOf(pose, "rocker").origin];
        const closing = frameOf(pose, "closing").origin;
        expect(pose.closed).toBe(true);
        expect(distance(crankEnd, closing)).toBeCloseTo(Math.hypot(40, 20), 8);
        expect(distance(rockerFoot, closing)).toBeCloseTo(30, 8);
    });

    it("should move joints of every kind by their own values", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: LAMP, values: [0, 30, 0, 4, 5, 90, 1, 2, 3, 0, 0, 180, 45, 7] });

        // Assert
        expectAt(frameOf(pose, "bulb").origin, [10, 0, 50 + 20 * Math.cos(Math.PI / 6)]);
        expectAt(frameOf(pose, "tip").origin, [1, -3, 93]);
        expectAt(pose.links.find(({ link }) => link === "cup")!.matrix.slice(12, 15), [104, -95, 0]);
        expectAt(pose.links.find(({ link }) => link === "rod")!.matrix.slice(14, 15), [7]);
    });

    it("should stop a ball joint at the most it may swing", () => {
        // Act
        const { values } = mechanisms.pose({ mechanism: LAMP, values: [60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] });

        // Assert
        expect(Math.hypot(values[0]!, values[1]!, values[2]!)).toBeCloseTo(40, 6);
    });

    it("should refuse a wrong number of values, naming those it has", () => {
        // Act & Assert
        expect(() => mechanisms.pose({ mechanism: TWO_LINKS, values: [1] })).toThrow("`values` holds 1 number; the mechanism has 2 joint values: shoulder angle, elbow angle.");
    });
});

describe("the middle of the mass", () => {
    it("should be weighed over the links where they stand", () => {
        // Act & Assert
        expectAt(mechanisms.centerOfMass({ mechanism: TWO_LINKS }), [45, 0, 0]);
        expectAt(mechanisms.centerOfMass({ mechanism: TWO_LINKS, values: [0, 90] }), [37.5, 7.5, 0]);
        expect(() => mechanisms.centerOfMass({ mechanism: FOUR_BAR })).toThrow("No link of the mechanism has a mass");
    });
});

describe("bringing a mechanism to its targets", () => {
    it("should reach a point with the smallest move", () => {
        // Act
        const target = mechanisms.pointTarget({ connector: "hand", point: [70, 40, 0] });
        const found = mechanisms.reach({ mechanism: TWO_LINKS, targets: [target], values: [0, 60] });

        // Assert
        expect(found).toMatchObject({ reached: true, atLimits: [], message: "The target is met.", targets: [{ reached: true }] });
        expectAt(frameOf(mechanisms.pose({ mechanism: TWO_LINKS, values: found.values }), "hand").origin, [70, 40, 0]);
        expect(found.values[1]).toBeGreaterThan(0);
    });

    it("should say how far short it stopped, and stretch towards a point out of reach", () => {
        // Act
        const found = mechanisms.reach({ mechanism: TWO_LINKS, targets: [mechanisms.pointTarget({ connector: "hand", point: [0, 200, 0] })], values: [10, 10] });

        // Assert
        expectAt(found.values, [90, 0], 4);
        expect(found).toMatchObject({ reached: false, message: "Stopped 90 away from target 1, the connector `hand`." });
        expect(found.targets[0]!.distance).toBeCloseTo(90, 6);
    });

    it("should name the joint that stopped it", () => {
        // Act
        const found = mechanisms.reach({ mechanism: TWO_LINKS, targets: [mechanisms.pointTarget({ connector: "hand", point: [0, 0, 0] })], values: [0, 100] });

        // Assert
        expect(found.atLimits).toEqual(["elbow"]);
        expect(found.message).toMatch(/^Stopped 30\.\d away from target 1, the connector `hand`, with `elbow` at its limit\.$/);
    });

    it("should bring an arm onto a frame, along an axis, or only to a point", () => {
        // Arrange
        const frame: Base.Frame = { origin: [500, 200, 300], normal: [0, 0, -1], direction: [1, 0, 0] };
        const targets = [
            mechanisms.frameTarget({ connector: "tool", frame }),
            mechanisms.axisTarget({ connector: "tool", point: frame.origin, direction: [0, 0, -3] }),
            mechanisms.pointTarget({ connector: "tool", point: frame.origin }),
        ];

        // Act
        const found = targets.map(target => mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets: [target], values: [0, 0, 0, 0, 60, 0], attempts: 20 }));

        // Assert
        const tools = found.map(({ values }) => frameOf(mechanisms.pose({ mechanism: SIX_AXIS_ARM, values }), "tool"));
        expect(found.every(({ reached }) => reached)).toBe(true);
        tools.forEach(({ origin }) => expectAt(origin, frame.origin));
        expectAt(tools[0]!.normal, frame.normal);
        expectAt(tools[0]!.direction, frame.direction);
        expectAt(tools[1]!.normal, frame.normal);
    });

    it("should hold what must hold and bring the rest as near as it goes", () => {
        // Act
        const hold = mechanisms.valueTarget({ joint: "shoulder", value: 0, must: true });
        const found = mechanisms.reach({ mechanism: TWO_LINKS, targets: [mechanisms.pointTarget({ connector: "hand", point: [60, 80, 0] }), hold], values: [20, 20] });

        // Assert
        expectAt(found.values, [0, 90], 5);
        expect(found.targets.map(({ reached }) => reached)).toEqual([false, true]);
        expect(found.targets[0]!.distance).toBeCloseTo(30, 6);
    });

    it("should turn a linkage by its crank and keep it closed", () => {
        // Act
        const turned = mechanisms.reach({ mechanism: FOUR_BAR, targets: [mechanisms.valueTarget({ joint: "crank", value: 25 })] });

        // Assert
        expect(turned.reached).toBe(true);
        expect(turned.values[0]).toBeCloseTo(25, 6);
        expect(mechanisms.pose({ mechanism: FOUR_BAR, values: turned.values }).values.map((value, at) => Math.abs(value - turned.values[at]!) < 1e-6)).toEqual([true, true, true]);
    });

    it("should weigh targets that cannot all be met", () => {
        // Arrange
        const targets = (weight: number): Simulation.ValueTarget[] => [mechanisms.valueTarget({ joint: "tray", kind: jointValueEnum.x, value: 10, weight }), mechanisms.valueTarget({ joint: "tray", kind: jointValueEnum.x, value: 0 })];

        // Act
        const [even, heavy] = [1, 3].map(weight => mechanisms.reach({ mechanism: LAMP, targets: targets(weight) }).values[3]);

        // Assert
        expect(even).toBeCloseTo(5, 6);
        expect(heavy).toBeCloseTo(9, 6);
    });

    it("should keep the middle of the mass above what it stands on", () => {
        // Arrange
        const support: Base.Point3[] = [[-20, 0, -20], [20, 0, -20], [20, 0, 20], [-20, 0, 20]];
        const target = mechanisms.pointTarget({ connector: "hand", point: [110, 0, 0] });

        // Act
        const free = mechanisms.reach({ mechanism: TWO_LINKS, targets: [target], values: [80, 20] });
        const balanced = mechanisms.reach({ mechanism: TWO_LINKS, targets: [target], values: [80, 20], support });

        // Assert
        expectAt(free.values, [0, 0], 3);
        expect(balanced.reached).toBe(false);
        expect(mechanisms.centerOfMass({ mechanism: TWO_LINKS, values: balanced.values })[0]).toBeCloseTo(20, 6);
    });

    it.each<readonly [string, Partial<Simulation.ReachDto>, string]>([
        ["an unknown connector", { targets: [{ type: "point", connector: "foot", point: [0, 0, 0] }] }, "`targets[0].connector` names `foot`, which is no connector of the mechanism: it has `hand`."],
        ["an unknown joint", { targets: [{ type: "value", joint: "knee", value: 3 }] }, "`targets[0].joint` names `knee`, which is no joint value of the mechanism: its values are `shoulder` angle, `elbow` angle."],
        ["an unknown kind of target", { targets: read('[{ "type": "line" }]') }, "`targets[0].type` must be one of point, direction, axis, frame, value."],
        ["a target without a point", { targets: read('[{ "type": "point", "connector": "hand" }]') }, "`targets[0].point` must be a point of three finite numbers."],
        ["a weight of nothing", { targets: [{ type: "point", connector: "hand", point: [0, 0, 0], weight: 0 }] }, "`targets[0].weight` must be a finite number above 0"],
        ["targets that are no list", { targets: read('"hand"') }, "`targets` must be a list of targets."],
        ["too few points to stand on", { targets: [], support: [[0, 0, 0], [1, 0, 0]] }, "`support` needs at least three points"],
        ["points to stand on in one line", { targets: [], support: [[0, 0, 0], [1, 0, 0], [2, 5, 0]] }, "`support` needs at least three points"],
    ])("should refuse %s", (_, inputs, message) => {
        // Act & Assert
        expect(() => mechanisms.reach({ mechanism: TWO_LINKS, targets: [], ...inputs })).toThrow(message);
    });

    it("should pay no heed to how a joint moved before that the target does not feel", () => {
        // Arrange
        const mechanism = mechanisms.create({ ...TWO_LINKS, connectors: [mechanisms.connector({ name: "pin", link: "forearm", frame: frameAt([60, 0, 0]) })] });
        const asked = { mechanism, targets: [mechanisms.pointTarget({ connector: "pin", point: [0, 60, 0] })], values: [30, 45] };

        // Act
        const [fresh, carried] = [mechanisms.reach(asked), mechanisms.reach({ ...asked, before: [30, 20] })];

        // Assert
        expect(carried.reached).toBe(true);
        expect(carried.values).toEqual([90, 45].map(value => expect.closeTo(value, 4) as number));
        expect(carried).toEqual(fresh);
    });

    it("should follow a moving target without leaving its pose for another", () => {
        // Arrange
        let values = [0, 20, 30, 0, 50, 0];
        const from = frameOf(mechanisms.pose({ mechanism: SIX_AXIS_ARM, values }), "tool");

        // Act
        const steps = Array.from({ length: 50 }, (_, step) => {
            const target = mechanisms.frameTarget({ connector: "tool", frame: { ...from, origin: [from.origin[0], from.origin[1] + 4 * step, from.origin[2]] } });
            const found = mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets: [target], values });
            const largest = Math.max(...found.values.map((value, at) => Math.abs(value - values[at]!)));
            ({ values } = found);
            return { reached: found.reached, largest };
        });

        // Assert
        expect(steps.every(({ reached }) => reached)).toBe(true);
        expect(Math.max(...steps.map(({ largest }) => largest))).toBeLessThan(3);
    });

    it("should follow a dragged tool within four passes a step, so a drag stays live", () => {
        // Arrange
        const start = [0, 20, 30, 0, 50, 0];
        const from = frameOf(mechanisms.pose({ mechanism: SIX_AXIS_ARM, values: start }), "tool");
        const frames = Array.from({ length: 50 }, (_, step) => ({ ...from, origin: [from.origin[0], from.origin[1] + 4 * step, from.origin[2]] as Base.Point3 }));
        let values = start;

        // Act
        const reached = frames.map(frame => {
            const found = mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets: [mechanisms.frameTarget({ connector: "tool", frame })], values, passes: 4 });
            ({ values } = found);
            return found.reached;
        });

        // Assert
        expect(reached).toEqual(frames.map(() => true));
    });
});

describe("every pose for a frame", () => {
    it("should list all poses of a six-axis arm, the nearest first", () => {
        // Arrange
        const values = [20, 10, 30, 40, 50, 60];
        const { frame } = mechanisms.pose({ mechanism: SIX_AXIS_ARM, values }).connectors[0]!;

        // Act
        const found = mechanisms.posesFor({ mechanism: SIX_AXIS_ARM, connector: "tool", frame, values });

        // Assert
        expect(found.complete).toBe(true);
        expectAt(found.poses[0]!, values);
        expect(found.poses.length).toBeGreaterThan(1);
        found.poses.forEach(pose => expectAt(frameOf(mechanisms.pose({ mechanism: SIX_AXIS_ARM, values: pose }), "tool").origin, frame.origin));
        expect(found.message).toBe(`${found.poses.length} poses.${found.beyondLimits === 0 ? "" : ` ${found.beyondLimits} more pose${found.beyondLimits === 1 ? "" : "s"} would need a joint beyond its limit.`}`);
    });

    it("should say why there is none", () => {
        // Act
        const far = mechanisms.posesFor({ mechanism: SIX_AXIS_ARM, connector: "tool", frame: frameAt([9000, 0, 0]) });
        const endless = mechanisms.posesFor({ mechanism: LAMP, connector: "bulb", frame: frameAt([0, 0, 90]) });

        // Assert
        expect(far).toEqual({ poses: [], complete: true, beyondLimits: 0, message: "No pose stands the connector there." });
        expect(endless.poses).toEqual([]);
        expect(endless.message).toBe("No pose was found that stands the connector there.");
    });
});

describe("how freely a connector moves", () => {
    it("should count its ways and warn where one is lost", () => {
        // Act
        const [bent, lined, nearly] = [50, 0, 0.5].map(bend => mechanisms.freedom({ mechanism: SIX_AXIS_ARM, connector: "tool", values: [0, 20, 30, 10, bend, 0] }));

        // Assert
        expect(bent).toMatchObject({ ways: 6, directions: 3, message: "The connector moves in 6 ways." });
        expect(bent!.margin).toBeGreaterThan(0.02);
        expect(lined!.margin).toBeLessThan(1e-6);
        expect(lined!.message).toMatch(/^The connector cannot (move along|turn about) \[.*\] from here, whatever the joints do\.$/);
        expect(nearly!.message).toMatch(/^The connector can hardly /);
    });

    it("should say that a connector on the ground stands still", () => {
        // Arrange
        const mechanism: Simulation.Mechanism = { ...TWO_LINKS, links: [{ name: "table" }], connectors: [{ name: "corner", link: "table", frame: frameAt([1, 1, 1], Y) }] };

        // Act & Assert
        expect(mechanisms.freedom({ mechanism, connector: "corner" })).toEqual({ ways: 0, directions: 0, margin: 0, move: [0, 0, 0], turn: [0, 0, 0], message: "The connector stands still: no joint moves it." });
        expect(mechanisms.freedom({ mechanism: { ...TWO_LINKS, links: [] }, connector: "hand", values: [0, 45] })).toMatchObject({ ways: 2 });
    });
});
