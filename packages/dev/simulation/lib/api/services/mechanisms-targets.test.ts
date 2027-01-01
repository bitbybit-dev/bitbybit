import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt, GRIPPER, LAMP, LINKED_GRIPPER, SIX_AXIS_ARM, TWO_LINKS, Y } from "../../__test__/mechanisms";
import { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms } = new SimulationService();
const { jointTypeEnum, jointValueEnum } = Simulation;
const X: Base.Vector3 = [1, 0, 0];
const HOME = [0, 20, 30, 0, 50, 0];
const read = (text: string): Simulation.MechanismTarget[] => JSON.parse(text) as Simulation.MechanismTarget[];

const expectNear = (received: readonly number[], expected: readonly number[], digits = 6): void => {
    expect(received).toHaveLength(expected.length);
    expected.forEach((part, at) => expect(received[at], `part ${at}`).toBeCloseTo(part, digits));
};
const connectorAt = (mechanism: Simulation.Mechanism, values: number[], name: string): Base.Frame => mechanisms.pose({ mechanism, values }).connectors.find(connector => connector.name === name)!.frame;
const issueOf = (make: () => unknown): InputError => {
    try {
        make();
    } catch (error) {
        if (error instanceof InputError) {
            return error;
        }
    }
    throw new Error("Nothing was refused.");
};

describe("a direction a connector points along", () => {
    it("should turn the connector and leave its place to the joints", () => {
        // Act
        const found = mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets: [mechanisms.directionTarget({ connector: "tool", direction: [0, 3, 0] })], values: HOME });

        // Assert
        expect(found).toMatchObject({ reached: true, targets: [{ distance: 0, reached: true }] });
        expectNear(connectorAt(SIX_AXIS_ARM, found.values, "tool").normal, [0, 1, 0]);
    });

    it("should hold while the hand goes elsewhere, and say in degrees how far it is off where it cannot", () => {
        // Arrange
        const level = mechanisms.directionTarget({ connector: "tool", direction: [0, 0, -1], must: true });

        // Act
        const held = mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets: [level, mechanisms.pointTarget({ connector: "tool", point: [500, 200, 300] })], values: HOME });
        const stuck = mechanisms.reach({ mechanism: TWO_LINKS, targets: [mechanisms.directionTarget({ connector: "hand", direction: X })], values: [10, 20] });

        // Assert
        expect(held.reached).toBe(true);
        expectNear(connectorAt(SIX_AXIS_ARM, held.values, "tool").normal, [0, 0, -1]);
        expectNear(connectorAt(SIX_AXIS_ARM, held.values, "tool").origin, [500, 200, 300]);
        expect(stuck.targets[0]!.angle).toBeCloseTo(90, 6);
        expect(stuck.message).toBe("Stopped 90 degrees off from target 1, the connector `hand`.");
    });
});

describe("joints that follow another", () => {
    const geared = mechanisms.create({
        joints: [
            mechanisms.joint({ name: "motor", child: "small wheel", frame: frameAt([0, 0, 0]), angle: 10 }),
            mechanisms.joint({ name: "wheel", child: "big wheel", frame: frameAt([30, 0, 0]), angle: 20, follows: "motor", ratio: -0.5, shift: 25, angleLimits: [-20, 60] }),
        ],
        connectors: [mechanisms.connector({ name: "pin", link: "big wheel", frame: frameAt([40, 0, 0]) })],
    });
    const pinAt = (turned: number): Base.Point3 => [30 + 10 * Math.cos(turned * Math.PI / 180), 10 * Math.sin(turned * Math.PI / 180), 0];

    it("should stand at their ratio and shift, measured from where they are modelled", () => {
        // Act & Assert
        expectNear(connectorAt(geared, [10], "pin").origin, pinAt(0));
        expectNear(connectorAt(geared, [-30], "pin").origin, pinAt(20));
    });

    it("should bring what they carry to a target by turning the joint they follow", () => {
        // Act
        const found = mechanisms.reach({ mechanism: geared, targets: [mechanisms.pointTarget({ connector: "pin", point: pinAt(30) })], values: [10] });

        // Assert
        expect(found.reached).toBe(true);
        expectNear(found.values, [-50], 5);
    });

    it("should keep their own limits, which hold for the joint they follow", () => {
        // Act
        const found = mechanisms.reach({ mechanism: geared, targets: [mechanisms.pointTarget({ connector: "pin", point: pinAt(60) })], values: [10] });

        // Assert
        expectNear(found.values, [-70], 5);
        expect(found.atLimits).toEqual(["motor"]);
        expect(mechanisms.inspect({ mechanism: geared }).values).toMatchObject([{ joint: "motor", least: -70, most: 90 }]);
    });

    it("should list every pose for a frame in the values of the joint they follow", () => {
        // Act
        const wheel = mechanisms.posesFor({ mechanism: geared, connector: "pin", frame: connectorAt(geared, [-30], "pin"), values: [10] });
        const pad = mechanisms.posesFor({ mechanism: GRIPPER, connector: "right pad", frame: connectorAt(GRIPPER, [5], "right pad"), values: [2] });

        // Assert
        expect(wheel.poses).toHaveLength(1);
        expectNear(wheel.poses[0]!, [-30], 5);
        expectNear(pad.poses[0]!, [5], 5);
    });
});

describe("what a reach leaves alone and what it counts", () => {
    it("should not move joints that carry no connector it was asked about", () => {
        // Arrange
        const values = [5, 6, 7, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 4];

        // Act
        const found = mechanisms.reach({ mechanism: LAMP, targets: [mechanisms.valueTarget({ joint: "plunger", kind: jointValueEnum.offset, value: 8 })], values });

        // Assert
        expectNear(found.values, [...values.slice(0, -1), 8], 9);
    });

    it("should meet a target alone however little it counts", () => {
        // Act
        const found = mechanisms.reach({ mechanism: TWO_LINKS, targets: [mechanisms.pointTarget({ connector: "hand", point: [70, 40, 0], weight: 1e-6 })], values: [0, 60] });

        // Assert
        expect(found.reached).toBe(true);
        expectNear(connectorAt(TWO_LINKS, found.values, "hand").origin, [70, 40, 0]);
    });

    it("should bring what must hold as near as it goes before it looks at the rest", () => {
        // Arrange
        const far = mechanisms.pointTarget({ connector: "hand", point: [0, 200, 0], must: true });
        const near = mechanisms.valueTarget({ joint: "elbow", value: 90, weight: 100 });

        // Act
        const found = mechanisms.reach({ mechanism: TWO_LINKS, targets: [near, far], values: [70, 20] });

        // Assert
        expectNear(found.values, [90, 0], 3);
    });

    it.each<readonly [string, Base.Vector3, Simulation.MechanismTarget]>([
        ["a point", [0, 0, -1], { type: "point", connector: "grip", point: [100, 50, 0] }],
        ["an axis", [1, 0, -2], { type: "axis", connector: "grip", point: [100, 50, 0], direction: [0, 1, 0] }],
        ["a frame", [1, 0, 0], { type: "frame", connector: "grip", frame: { origin: [100, 50, 0], normal: [0, 1, 0], direction: [1, 0, 0] } }],
    ])("should still bring a floating body to %s when it cannot turn as far as it must", (_, direction, target) => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "float", type: jointTypeEnum.free, child: "body", frame: frameAt([0, 0, 0]), swingLimit: 30 }),
                mechanisms.joint({ name: "wrist", parent: "body", child: "hand", frame: frameAt([10, 0, 0]) }),
            ],
            connectors: [mechanisms.connector({ name: "nose", link: "body", frame: frameAt([0, 0, 5]) }), mechanisms.connector({ name: "grip", link: "hand", frame: frameAt([20, 0, 0]) })],
        });

        // Act
        const { targets: [nose, grip], settled } = mechanisms.reach({ mechanism, targets: [mechanisms.directionTarget({ connector: "nose", direction, must: true }), target], values: [0, 0, 0, 0, 0, 0, 0] });

        // Assert
        expect(settled).toBe(true);
        expect(nose!.angle).toBeCloseTo(Math.acos(direction[2] / Math.hypot(...direction)) * 180 / Math.PI - 30, 5);
        expect(grip!.distance).toBeCloseTo(0, 5);
    });

    it("should bring the other targets as near whatever weight those that must hold are given", () => {
        // Arrange
        const targets = (weight: number): Simulation.MechanismTarget[] => [
            mechanisms.valueTarget({ joint: "shoulder", value: 20, must: true, weight }), mechanisms.pointTarget({ connector: "hand", point: [70, 40, 0], weight: 0.001 }),
        ];

        // Act
        const [light, heavy] = [1, 1e6].map(weight => mechanisms.reach({ mechanism: TWO_LINKS, targets: targets(weight), values: [0, 60] }));

        // Assert
        expectNear(heavy!.values, light!.values, 9);
    });

    it("should leave a joint that brings no target nearer where it is, however often it is asked", () => {
        // Arrange
        const targets = [mechanisms.pointTarget({ connector: "tool", point: [0, 0, 5000] })];
        const above = mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets, values: [25, 0, 0, 0, 0, 40] }).values;

        // Act
        const again = [1, 2, 3, 4].reduce(values => mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets, values }).values, above);

        // Assert
        expectNear(again, above, 6);
        expect(again[5]).toBeCloseTo(40, 6);
    });

    it("should reach just as well far from the origin, where coordinates carry fewer decimals", () => {
        // Arrange
        const away: Base.Vector3 = [5e5, 6e6, 100];
        const moved = ({ origin: [x, y, z], ...axes }: Base.Frame): Base.Frame => ({ ...axes, origin: [x / 5000 + away[0], y / 5000 + away[1], z / 5000 + away[2]] });
        const { joints, connectors = [] } = SIX_AXIS_ARM;
        const mechanism: Simulation.Mechanism = {
            joints: joints.map(joint => ({ ...joint, frame: moved(joint.frame) })), connectors: connectors.map(connector => ({ ...connector, frame: moved(connector.frame) })),
        };
        const poses = Array.from({ length: 20 }, (_, at) => [at * 9 - 90, at * 5 - 40, 60 - at * 4, at * 8 - 80, 30 + at * 3, 90 - at * 10]);

        // Act
        const found = poses.map(values => {
            const frame = connectorAt(mechanism, values, "tool");
            const start = values.map((value, at) => value + (at % 2 === 0 ? 8 : -8));
            const { reached } = mechanisms.reach({ mechanism, targets: [mechanisms.frameTarget({ connector: "tool", frame })], values: start });
            const { poses: listed, complete } = mechanisms.posesFor({ mechanism, connector: "tool", frame, values });
            return { reached, complete, isListed: listed.some(pose => pose.every((value, at) => Math.abs(value - values[at]!) < 1e-3)) };
        });

        // Assert
        expect(found).toEqual(poses.map(() => ({ reached: true, complete: true, isListed: true })));
    });

    it("should turn a ball joint onto a direction that points exactly the other way", () => {
        // Arrange
        const stick = mechanisms.create({
            joints: [mechanisms.joint({ name: "ball", type: jointTypeEnum.ball, child: "stick", frame: frameAt([0, 0, 0]) })],
            connectors: [mechanisms.connector({ name: "end", link: "stick", frame: { origin: [0, 0, 0], normal: [0.8238, -0.3553, -0.4416], direction: [0, 1, 0] } })],
        });

        // Act
        const found = mechanisms.reach({ mechanism: stick, targets: [mechanisms.directionTarget({ connector: "end", direction: [-0.8238, 0.3553, 0.4416] })] });

        // Assert
        expect(found).toMatchObject({ reached: true, settled: true });
        expectNear(connectorAt(stick, found.values, "end").normal, [-0.8238, 0.3553, 0.4416], 4);
    });

    it("should say when its passes ran out, and get there from the values it gave", () => {
        // Arrange
        const targets = [mechanisms.pointTarget({ connector: "tool", point: [-300, 500, 300] })];

        // Act
        const begun = mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets, values: HOME, passes: 1 });
        const done = mechanisms.reach({ mechanism: SIX_AXIS_ARM, targets, values: begun.values });

        // Assert
        expect(begun).toMatchObject({ reached: false, settled: false });
        expect(begun.message).toMatch(/The passes ran out; reach again from these values to go on\.$/);
        expect(done.reached).toBe(true);
    });

    it("should meet a target at no pose from which it could still come back towards its start", () => {
        // Arrange
        const chain = mechanisms.create({
            joints: [0, 1, 2].map(at => mechanisms.joint({ name: `joint ${at}`, child: `bar ${at}`, frame: frameAt([at, 0, 0]), ...(at === 0 ? {} : { parent: `bar ${at - 1}` }) })),
            connectors: [mechanisms.connector({ name: "hand", link: "bar 2", frame: frameAt([3, 0, 0]) })],
        });
        const asked = [{ values: [-50, -59, -44], point: [0.05, 2.45, 0] }, { values: [-33, 31, -86], point: [-1.29, 1.98, 0] }, { values: [-66, 87, 59], point: [-1.69, -0.93, 0] }] satisfies { values: number[]; point: Base.Point3 }[];
        const inDegrees = 180 / Math.PI;
        const poseAt = (first: number, [goalX, goalY]: Base.Point3, near: readonly number[]): number[] => {
            const [x, y] = [goalX - Math.cos(first / inDegrees), goalY - Math.sin(first / inDegrees)];
            const third = Math.sign(Math.sin(near[2]! / inDegrees)) * Math.acos((x * x + y * y - 2) / 2) * inDegrees;
            return [first, Math.atan2(y, x) * inDegrees - third / 2 - first, third].map((value, at) => value + 360 * Math.round((near[at]! - value) / 360));
        };
        const away = (values: readonly number[], from: readonly number[]): number => Math.hypot(...values.map((value, at) => value - from[at]!));

        // Act
        const found = asked.map(({ values, point }) => mechanisms.reach({ mechanism: chain, targets: [mechanisms.pointTarget({ connector: "hand", point })], values }));

        // Assert
        asked.forEach(({ values: start, point }, at) => {
            const { values, reached } = found[at]!;
            expect(reached).toBe(true);
            expectNear(poseAt(values[0]!, point, values), values, 5);
            [-3, -1, 1, 3].forEach(turn => expect(away(poseAt(values[0]! + turn, point, values), start)).toBeGreaterThan(away(values, start)));
        });
    });

    it("should leave a joint alone whose target stands on its own axis, since turning brings it no nearer", () => {
        // Arrange
        const hinge = mechanisms.create({ joints: [mechanisms.joint({ name: "hinge", child: "door", frame: frameAt([0, 0, 0]) })], connectors: [mechanisms.connector({ name: "handle", link: "door", frame: frameAt([1, 0, 0]) })] });
        const targets = [mechanisms.pointTarget({ connector: "handle", point: [0, 0, 0] })];

        // Act
        const found = [0, 10, 45, 133].map(angle => mechanisms.reach({ mechanism: hinge, targets, values: [angle] }));

        // Assert
        expect(found.map(({ values }) => values[0])).toEqual([0, 10, 45, 133]);
        expect(found.every(({ settled }) => settled)).toBe(true);
    });

    it("should come over a support from the far side of it, where it first has to go farther from one edge", () => {
        // Arrange
        const swing = mechanisms.create({ joints: [mechanisms.joint({ name: "swing", child: "boom", frame: frameAt([0, 0, 0], Y) })], links: [mechanisms.link({ name: "boom", mass: 1, center: [1, 0, 0] })] });
        const cases = [0.05, 0.1, 0.15].flatMap(half => {
            const [near, far] = [0.707 - half, 0.707 + half];
            return [50, 100].map(angle => ({ near, values: [angle], support: [[near, 0, near], [far, 0, near], [far, 0, far], [near, 0, far]] satisfies Base.Point3[] }));
        });

        // Act
        const found = cases.map(asked => mechanisms.reach({ mechanism: swing, targets: [], values: asked.values, support: asked.support }));

        // Assert
        cases.forEach(({ near }, at) => {
            const { balanced, settled, values } = found[at]!;
            expect({ balanced, settled }).toEqual({ balanced: true, settled: true });
            expect(values[0]).toBeCloseTo(-Math.asin(near) * 180 / Math.PI, 5);
        });
    });

    it("should not call a pose settled that a second call brings nearer, at a corner of what it stands on", () => {
        // Arrange
        const slanted = (origin: Base.Point3, normal: Base.Vector3): Base.Frame => ({ origin, normal, direction: [3, 5, 7] });
        const mechanism = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "lean", child: "post", frame: slanted([2, 1, 1], Y) }),
                mechanisms.joint({ name: "roll", parent: "post", child: "arm", frame: slanted([1, 0, 0], X), angleLimits: [-90, 30] }),
            ],
            connectors: [mechanisms.connector({ name: "hand", link: "arm", frame: frameAt([-1, -4, -3]) })],
            links: [mechanisms.link({ name: "post", mass: 1, center: [0, 2, 0] }), mechanisms.link({ name: "arm", mass: 2, center: [0, 1, 3] })],
        });
        const ask = { mechanism, targets: [mechanisms.pointTarget({ connector: "hand", point: [-3, -1, -4] })], support: [[-1, 0, 0], [0, 0, 0], [0, 0, 1], [-1, 0, 1]] satisfies Base.Point3[] };

        // Act
        const first = mechanisms.reach({ ...ask, values: [30, -90] });
        const second = mechanisms.reach({ ...ask, values: first.values });

        // Assert
        expect(first).toMatchObject({ settled: true, balanced: true });
        expect(first.targets[0]!.distance).toBeCloseTo(second.targets[0]!.distance, 6);
    });

    it("should balance against the way that is up", () => {
        // Arrange
        const upright = mechanisms.create({
            joints: [mechanisms.joint({ name: "ankle", child: "body", frame: frameAt([0, 0, 0], Y) })],
            connectors: [mechanisms.connector({ name: "head", link: "body", frame: frameAt([0, 0, 100]) })],
            links: [mechanisms.link({ name: "body", mass: 1, center: [0, 0, 100] })],
        });
        const support: Base.Point3[] = [[-50, -50, 0], [50, -50, 0], [50, 50, 0], [-50, 50, 0]];

        // Act
        const found = mechanisms.reach({ mechanism: upright, targets: [mechanisms.pointTarget({ connector: "head", point: [100, 0, 0] })], values: [0], support, up: [0, 0, 1] });

        // Assert
        expectNear(found.values, [30], 5);
        expect(found).toMatchObject({ reached: false, closed: true, balanced: true, settled: true, message: "Stopped 100 away from target 1, the connector `head`." });
    });

    it("should name a ball joint that stands at the most it may swing", () => {
        // Act
        const found = mechanisms.reach({ mechanism: LAMP, targets: [mechanisms.directionTarget({ connector: "bulb", direction: X })] });

        // Assert
        expect(found.atLimits).toEqual(["plunger", "neck"]);
        expect(found.targets[0]!.angle).toBeCloseTo(50, 5);
    });

    it("should let a ball joint that may swing half a turn swing freely", () => {
        // Arrange
        const free = mechanisms.create({ joints: [mechanisms.joint({ name: "ball", type: jointTypeEnum.ball, child: "stick", frame: frameAt([0, 0, 0]), swingLimit: 180 })] });

        // Act & Assert
        expectNear(mechanisms.pose({ mechanism: free, values: [0, 0, 200] }).values, [0, 0, -160], 9);
        expect(mechanisms.reach({ mechanism: free, targets: [], values: [0, 0, 180] }).atLimits).toEqual([]);
    });
});

describe("what is refused, in the caller's own names", () => {
    it("should keep the limits of a sliding plate and of a free link", () => {
        // Act
        const joint = mechanisms.joint({ name: "fly", type: jointTypeEnum.free, child: "moth", frame: frameAt([0, 0, 0]), xLimits: [0, 1], yLimits: [2, 3], zLimits: [4, 5] });

        // Assert
        expect(joint.limits).toEqual({ x: [0, 1], y: [2, 3], z: [4, 5] });
    });

    it.each<readonly [string, Partial<Simulation.JointDto>, string]>([
        ["a limit another kind of joint has", { offsetLimits: [0, 1] }, "offsetLimits"],
        ["limits the wrong way round", { angleLimits: [90, 0] }, "angleLimits"],
        ["a swing past half a turn", { type: jointTypeEnum.ball, swingLimit: 270 }, "swingLimit"],
        ["limits on a joint that closes a loop", { closesLoop: true, angleLimits: [0, 1] }, "angleLimits"],
        ["a ratio that is no number", { follows: "a", ratio: NaN }, "ratio"],
    ])("should name the property that gave a joint %s", (_, fields, property) => {
        // Act
        const issue = issueOf(() => mechanisms.joint({ name: "b", child: "x", frame: frameAt([0, 0, 0]), ...fields }));

        // Assert
        expect(issue.property).toBe(property);
        expect(issue.message).toContain(`\`${property}\``);
    });

    it.each<readonly [string, string, string]>([
        ["a property no target has", '[{ "type": "point", "connector": "hand", "point": [0, 0, 0], "wieght": 2 }]', "`targets[0].wieght` is not a property of a target of type point"],
        ["a value target on a connector", '[{ "type": "value", "connector": "hand", "value": 1 }]', "`targets[0].connector` is not a property of a target of type value"],
        ["a `must` that is text", '[{ "type": "point", "connector": "hand", "point": [0, 0, 0], "must": "yes" }]', "`targets[0].must` must be true or false"],
        ["a direction without a length", '[{ "type": "direction", "connector": "hand", "direction": [0, 0, 0] }]', "`targets[0].direction` has no length, so it points nowhere"],
        ["a direction of two numbers", '[{ "type": "direction", "connector": "hand", "direction": [0, 1] }]', "`targets[0].direction` must be a direction of three finite numbers"],
        ["a target that is a number", "[4]", "`targets[0]` must be an object"],
        ["a value target without a value", '[{ "type": "value", "joint": "elbow" }]', "`targets[0].value` must be the value the joint goes to"],
        ["a value no joint has", '[{ "type": "value", "joint": "elbow", "value": 1, "kind": "speed" }]', "`targets[0].kind` must be one of angle, offset"],
        ["a value this joint has not", '[{ "type": "value", "joint": "elbow", "value": 1, "kind": "offset" }]', "names `elbow` and its `offset`, which is no joint value of the mechanism"],
    ])("should refuse %s", (_, targets, message) => {
        // Act & Assert
        expect(() => mechanisms.reach({ mechanism: TWO_LINKS, targets: read(targets) })).toThrow(message);
    });

    it.each<readonly [string, string, string]>([
        ["start values that are text", '{ "values": ["0", 0] }', "`values` must be a list of finite numbers."],
        ["a support that is no list", '{ "support": 4 }', "`support` must be a list of points"],
        ["no pass at all", '{ "passes": 0 }', "`passes` must be a whole number from 1 to 1000"],
        ["half an attempt", '{ "attempts": 0.5 }', "`attempts` must be a whole number from 1 to 1000"],
    ])("should refuse to reach with %s", (_, given, message) => {
        // Arrange
        const inputs = JSON.parse(given) as Partial<Simulation.ReachDto>;

        // Act & Assert
        expect(() => mechanisms.reach({ mechanism: TWO_LINKS, targets: [], ...inputs })).toThrow(message);
    });

    it("should say that a mechanism without connectors has none to bring anywhere", () => {
        // Arrange
        const bare: Simulation.Mechanism = { joints: TWO_LINKS.joints };

        // Act & Assert
        expect(() => mechanisms.reach({ mechanism: bare, targets: [mechanisms.pointTarget({ connector: "hand", point: [1, 0, 0] })] }))
            .toThrow("names `hand`, which is no connector of the mechanism: it has none; add one to `connectors`");
    });

    it("should say that a mechanism whose joints are all fastened has no value to bring anywhere", () => {
        // Arrange
        const fixed = mechanisms.create({ joints: [mechanisms.joint({ name: "weld", type: jointTypeEnum.fastened, child: "plate", frame: frameAt([0, 0, 0]) })] });

        // Act & Assert
        expect(() => mechanisms.reach({ mechanism: fixed, targets: [mechanisms.valueTarget({ joint: "weld", value: 1 })] })).toThrow("which is no joint value of the mechanism: it has none.");
    });

    it("should name the first five things that are wrong and count the others", () => {
        // Arrange
        const wrong: Simulation.Mechanism = { joints: ["a", "b", "c", "d", "e", "f", "g"].map(name => ({ ...TWO_LINKS.joints[0]!, name, child: `link ${name}`, angle: NaN })) };

        // Act & Assert
        expect(() => mechanisms.inspect({ mechanism: wrong })).toThrow("`joints[4].angle` must be a finite number; and 2 more.");
    });
});

describe("a follower written by hand", () => {
    it("should go the same way and as far as its leader when nothing else is said, and stand still at a ratio of 0", () => {
        // Arrange
        const [shoulder, elbow] = TWO_LINKS.joints as [Simulation.MechanismJoint, Simulation.MechanismJoint];
        const angleOf = (follows: Simulation.JointFollows): number => {
            const { normal, direction } = mechanisms.pose({ mechanism: { joints: [shoulder, { ...elbow, follows }], connectors: TWO_LINKS.connectors! }, values: [30] }).connectors[0]!.frame;
            expectNear(normal, [0, 0, 1]);
            return Math.atan2(direction[1], direction[0]) * 180 / Math.PI;
        };

        // Act & Assert
        expect(angleOf({ joint: "shoulder" })).toBeCloseTo(60, 6);
        expect(angleOf({ joint: "shoulder", ratio: 0, shift: 10 })).toBeCloseTo(40, 6);
    });
});

describe("a linkage that closes a loop", () => {
    const standing: [string, Base.Point3, Base.Vector3, Base.Vector3][] = [
        ["square to the scene", [0, 0, 0], [0, 0, 1], [1, 0, 0]], ["at a slant", [0.3, 0.1, -0.2], [0.2, 0.7, -0.4], [0.5, -0.1, 0.3]], ["at a slant far off", [420, -90, 700], [-0.6, 0.3, 0.8], [0.1, 0.9, 0.2]],
    ];

    it.each(standing)("should be driven by its crank however it stands: %s", (_, origin, normal, direction) => {
        // Arrange
        const post = mechanisms.create({ joints: [], links: [mechanisms.link({ name: "post" })], connectors: [mechanisms.connector({ name: "top", link: "post", frame: { origin, normal, direction } })] });
        const mechanism = mechanisms.mount({ mechanism: post, connector: "top", mounted: LINKED_GRIPPER });

        // Act
        const found = mechanisms.reach({ mechanism, targets: [mechanisms.valueTarget({ joint: "crank", value: 20, must: true })] });

        // Assert
        expect(found).toMatchObject({ reached: true, closed: true });
        expectNear(found.values, [20, -19.4479, 6.9205], 3);
    });

    it("should be driven at the end of an arm, which stays where it is", () => {
        // Arrange
        const mechanism = mechanisms.mount({ mechanism: SIX_AXIS_ARM, mounted: LINKED_GRIPPER });

        // Act
        const found = mechanisms.reach({ mechanism, targets: [mechanisms.valueTarget({ joint: "crank", value: 20, must: true })], values: [...HOME, 0, 0, 0] });

        // Assert
        expect(found).toMatchObject({ reached: true, closed: true });
        expectNear(found.values, [...HOME, 20, -19.4479, 6.9205], 3);
    });
});
