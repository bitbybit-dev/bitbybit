import { InputError } from "@bitbybit-dev/base";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { frameAt, LAMP, LINKED_GRIPPER, TWO_LINKS, Y } from "../../__test__/mechanisms";
import { loadedEngine } from "../../__test__/physics";
import * as Inputs from "../inputs";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { cells, mechanisms, physics, robots } = new SimulationService({ engine: loadedEngine });
const { jointTypeEnum } = Inputs.Simulation;
const PULL = 9.81;

const lever = (motorForce?: number): Simulation.Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: "shoulder", child: "arm", frame: frameAt([0, 0, 0]), ...(motorForce === undefined ? {} : { motorForce }) })],
    links: [mechanisms.link({ name: "arm", mass: 20, center: [1, 0, 0], inertia: { xx: 1.5, yy: 1.5, zz: 3, xy: 0, xz: 0, yz: 0 } })],
});

type Follower = Partial<Simulation.MechanismJoint> & Pick<Simulation.MechanismJoint, "type">;

const FOLLOWERS: readonly [string, Follower, number][] = [
    ["turns the other way, twice as fast", { type: jointTypeEnum.revolute, follows: { joint: "lead", ratio: -2 }, damping: 3, friction: 5 }, 2],
    ["slides", { type: jointTypeEnum.slider, follows: { joint: "lead", ratio: 0.002 }, damping: 200, friction: 300 }, 0.002 * 180 / Math.PI],
];

const geared = (follower: Follower): Simulation.Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: "lead", child: "wheel", frame: frameAt([0, 0, 0]) }), { name: "behind", child: "gear", frame: frameAt([1, 0, 0]), ...follower }],
    links: ["wheel", "gear"].map((name, at) => mechanisms.link({ name, mass: 1, center: [at, 0, 0], inertia: { xx: 0.1, yy: 0.1, zz: 0.1, xy: 0, xz: 0, yz: 0 } })),
});

const motionOf = (times: number[], values: number[][]): Simulation.MechanismMotion => ({ times, values });

describe("physics.checkLoads", () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it("gives the weight at its lever, and where the two links add up", async () => {
        const { loads } = await physics.checkLoads({ scene: { ...TWO_LINKS, unit: "cm" } });

        expect(loads.map(({ joint, turns }) => [joint, turns])).toStrictEqual([["shoulder", true], ["elbow", true]]);
        expect(loads[0]!.most).toBeCloseTo((3 * 0.3 + 1 * 0.9) * PULL, 9);
        expect(loads[1]!.most).toBeCloseTo(1 * 0.3 * PULL, 9);
    });

    it("counts what speeding up costs", async () => {
        const times = Array.from({ length: 101 }, (_, at) => at / 100);
        const spun = motionOf(times, times.map(time => [90 * time * time]));

        const { loads: [load] } = await physics.checkLoads({ scene: lever(), motion: spun, gravity: [0, 0, 0], cornerSeconds: 0.02 });

        expect(load!.most).toBeGreaterThanOrEqual((20 + 3) * Math.PI * (1 - 1e-6));
        expect(load!.most).toBeLessThan((20 + 3) * Math.PI * 101);
    });

    it("counts turning about an axis that is not the body's own", async () => {
        const skewed = mechanisms.create({
            joints: [mechanisms.joint({ name: "spindle", child: "disc", frame: frameAt([0, 0, 0]) }), mechanisms.joint({ name: "tilt", parent: "disc", child: "wheel", frame: frameAt([0, 0, 0], Y) })],
            links: [mechanisms.link({ name: "disc", mass: 1, center: [0, 0, 0], inertia: { xx: 1, yy: 1, zz: 1, xy: 0, xz: 0, yz: 0 } }), mechanisms.link({ name: "wheel", mass: 1, center: [0, 0, 0], inertia: { xx: 1, yy: 2, zz: 3, xy: 0, xz: 0, yz: 0 } })],
        });
        const times = Array.from({ length: 41 }, (_, at) => at / 20);

        const { loads } = await physics.checkLoads({ scene: skewed, motion: motionOf(times, times.map(time => [180 * time, 30])), gravity: [0, 0, 0] });

        const halfway = Math.PI ** 2 * (3 - 1) * Math.sin(Math.PI / 6) * Math.cos(Math.PI / 6);
        expect(loads[1]!.most).toBeCloseTo(halfway, 6);
    });

    it.each([
        [undefined, true, "None of the motors says what it can give, so there is nothing to compare with."],
        [400, true, "Every motor can give what it is asked for; `shoulder` comes closest, with 49.1% of its 400 Nm at the start."],
        [150, false, "`shoulder` is asked for 196 Nm at the start, more than the 150 Nm it can give."],
    ])("says in words how a limit of %s is kept", async (motorForce, ok, message) => {
        const report = await physics.checkLoads({ scene: lever(motorForce) });

        expect(report).toMatchObject({ ok, message, estimated: [] });
    });

    it("adds the damping and the friction of the joint", async () => {
        const arm = lever();
        const rough = { ...arm, joints: arm.joints.map(joint => ({ ...joint, damping: 10, friction: 4 })) };
        const even = motionOf([0, 1], [[0], [180]]);

        const [smooth, slowed] = await Promise.all([arm, rough].map(async scene => physics.checkLoads({ scene, motion: even, gravity: [0, 0, 0], cornerSeconds: 1 })));

        expect(slowed!.loads[0]!.most - smooth!.loads[0]!.most).toBeCloseTo(10 * Math.PI / 2 + 4, 6);
    });

    it.each(FOLLOWERS)("should add the damping and the friction of a joint that follows and %s", async (_case, follower, pace) => {
        // Arrange
        const { damping, friction, ...smooth } = follower;
        const even = motionOf([0, 1], [[0], [180]]);

        // Act
        const [slowed, free] = await Promise.all([follower, smooth].map(async joint => physics.checkLoads({ scene: geared(joint), motion: even, gravity: [0, 0, 0], cornerSeconds: 1 })));

        // Assert
        expect(slowed!.loads[0]!.most - free!.loads[0]!.most).toBeCloseTo(pace ** 2 * damping! * Math.PI / 2 + pace * friction!, 6);
    });

    it.each(FOLLOWERS)("should agree with the physics engine on a rough joint that follows and %s", async (_case, follower) => {
        // Arrange
        const times = Array.from({ length: 201 }, (_, at) => at / 50);
        const given = { scene: geared(follower), motion: motionOf(times, times.map(time => [60 * (1 - Math.cos(Math.PI * time / 2))])), gravity: [0, 0, 0] as [number, number, number] };

        // Act
        const [checked, ran] = await Promise.all([physics.checkLoads(given), physics.run({ ...given, seconds: 4, floor: false })]);

        // Assert
        expect(Math.abs(ran.loads[0]!.most / checked.loads[0]!.most - 1)).toBeLessThan(0.05);
    });

    it("should refuse a motion too long to look through, and say what to change", async () => {
        // Arrange
        const endless = motionOf([0, 1e9], [[0], [90]]);

        // Act
        const checked = physics.checkLoads({ scene: lever(), motion: endless });

        // Assert
        await expect(checked).rejects.toThrow(new InputError("`motion` lasts 1000000000 s, and with a `cornerSeconds` of 0.1 `physics.checkLoads` looks at 10000 s at most; give a shorter part of the motion, or a larger `cornerSeconds`.", "motion"));
    });

    it("should look through a longer motion with a larger `cornerSeconds`", async () => {
        // Arrange
        const slow = motionOf([0, 300], [[0], [90]]);

        // Act
        const [refused, checked] = await Promise.allSettled([0.001, 10].map(async cornerSeconds => physics.checkLoads({ scene: lever(), motion: slow, cornerSeconds })));

        // Assert
        expect([refused!.status, checked!.status]).toStrictEqual(["rejected", "fulfilled"]);
    });

    it("should let the page breathe while it looks through a long motion", async () => {
        // Arrange
        const breath = vi.fn();
        let now = 0;
        vi.spyOn(performance, "now").mockImplementation(() => now += 100);
        setTimeout(breath, 0);

        // Act
        await physics.checkLoads({ scene: lever(), motion: motionOf([0, 1], [[0], [90]]) });

        // Assert
        expect(breath).toHaveBeenCalledOnce();
    });

    it("lets a robot carry what stands on it, loose or not", async () => {
        const robot = robots.sixAxisArm({});
        const carrying = (loose: boolean): Simulation.Cell => cells.create({ objects: [cells.object({ name: "robot", mechanism: robot }), cells.object({ name: "part", mechanism: cells.part({ mass: 30 }), on: "robot", place: "tool", by: "base", loose })] });

        const [bare, held, loose] = await Promise.all([robot, carrying(false), carrying(true)].map(async scene => physics.checkLoads({ scene })));

        expect(held!.loads[1]!.most).toBeGreaterThan(bare!.loads[1]!.most + 100);
        expect(loose!.loads.map(({ most }) => most)).toStrictEqual(held!.loads.map(({ most }) => most));
        expect(held!.loads[1]!.joint).toBe(`robot: ${bare!.loads[1]!.joint}`);
    });

    it("agrees with what the motors give in the physics engine", async () => {
        const arm = robots.sixAxisArm({});
        const times = Array.from({ length: 201 }, (_, at) => at / 50);
        const swing = motionOf(times, times.map(time => Array.from({ length: 6 }, (_, at) => 25 * (1 + at / 6) * (1 - Math.cos(Math.PI * time / 2)))));

        const checked = await physics.checkLoads({ scene: arm, motion: swing });
        const ran = await physics.run({ scene: arm, motion: swing, seconds: 4, floor: false });

        checked.loads.slice(0, 3).forEach(({ most }, at) => { expect(Math.abs(ran.loads[at]!.most / most - 1)).toBeLessThan(0.1); });
    });

    it("gives one number for a ball joint, and weighs nothing that hangs from no motor", async () => {
        const { loads } = await physics.checkLoads({ scene: { ...LAMP, unit: "mm", joints: LAMP.joints.filter(({ name }) => name === "neck") , connectors: LAMP.connectors!.slice(0, 1) }, values: [30, 0, 0], gravity: [0, 0, -PULL] });

        expect(loads).toHaveLength(1);
        expect(loads[0]!.value).toBeUndefined();
        expect(loads[0]!.most).toBeGreaterThan(0);
    });

    it("tells of a ball joint the hardest of its three turns", async () => {
        const hanging = mechanisms.create({
            joints: [mechanisms.joint({ name: "neck", type: jointTypeEnum.ball, child: "head", frame: frameAt([0, 0, 0]) })],
            links: [mechanisms.link({ name: "head", mass: 2, center: [0, 0, 0.5], inertia: { xx: 1, yy: 1, zz: 1, xy: 0, xz: 0, yz: 0 } })],
        });

        const { loads } = await physics.checkLoads({ scene: hanging });

        expect(loads).toStrictEqual([{ joint: "neck", turns: true, most: expect.closeTo(2 * PULL * 0.5, 6) as number, time: 0 }]);
    });

    it("finds what the one motor of a closed linkage carries", async () => {
        const turned = { scene: LINKED_GRIPPER, density: 2700, values: [30, 0, 0] };

        const { loads } = await physics.checkLoads(turned);
        const ran = await physics.run({ ...turned, seconds: 1, floor: false });

        expect(loads).toHaveLength(1);
        expect(Math.abs(ran.loads[0]!.most / loads[0]!.most - 1)).toBeLessThan(0.05);
    });

    it("refuses what stands on its own feet", async () => {
        await expect(physics.checkLoads({ scene: robots.humanoid({}) })).rejects.toThrow("stands on its own feet");
    });
});

describe("the engine", () => {
    beforeAll(async () => { await loadedEngine(); });

    it("is asked for only when something runs", async () => {
        const without = new SimulationService().physics;

        await expect(without.checkLoads({ scene: lever() })).resolves.toMatchObject({ ok: true });
        await expect(without.run({ scene: lever() })).rejects.toThrow("Physics runs on the MuJoCo engine, and none was given");
    });
});
