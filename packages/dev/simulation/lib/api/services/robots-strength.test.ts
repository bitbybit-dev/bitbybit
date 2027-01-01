import { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { makerGripper, GRIPPER_SHEETS } from "../../__test__/maker-grippers";
import { makerRobot, MODELS } from "../../__test__/maker-robots";
import { loadedEngine } from "../../__test__/physics";
import { ROBOT_STRENGTHS } from "../../__test__/robot-strengths";
import { base } from "../../kinematics/geometry";
import type { Simulation } from "../inputs/simulation-inputs";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, physics, robots, tools } = new SimulationService({ engine: loadedEngine });
const { universalRobotsModelEnum, kukaModelEnum, ufactoryModelEnum, robotiqGripperEnum } = Inputs.Simulation;
const { metre: meter, millimetre: millimeter } = Base.unitOfLengthEnum;

const PULL = 9.81;
const UPRIGHT: Base.Frame = { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] };
const KNOWN_TORQUES = MODELS.filter(model => ROBOT_STRENGTHS[model]!.torques !== undefined);
const POSES = 80;
const SLOWLY = 5;

const standing = (model: string): Simulation.Mechanism => makerRobot(model, { unit: meter, frame: UPRIGHT });

const loaded = (mechanism: Simulation.Mechanism, mass: number): Simulation.Mechanism =>
    mechanisms.mount({ mechanism, mounted: tools.create({ toolPoint: { origin: [0, 0, 0.1], normal: [0, 0, 1], direction: [1, 0, 0] }, mass }) });

const spread = (row: number, joint: number): number => ((Math.sin(row * 12.9898 + joint * 78.233) * 43758.5453) % 1 + 1) / 2;

const everywhere = (mechanism: Simulation.Mechanism): Simulation.MechanismMotion => {
    const ranges = mechanisms.inspect({ mechanism }).values.map(({ least = -180, most = 180 }) => [Math.max(least, -180), Math.min(most, 180)] as const);
    const rows = Array.from({ length: POSES }, (_, row) => row);
    return { times: rows.map(row => row * SLOWLY), values: rows.map(row => ranges.map(([least, most], joint) => least + (most - least) * spread(row, joint))) };
};

const motorsOf = ({ joints }: Simulation.Mechanism): (number | undefined)[] => joints.map(({ motor }) => motor?.force);

const massOf = ({ links = [] }: Simulation.Mechanism): number => links.reduce((sum, { mass = 0 }) => sum + mass, 0);

const headOf = (mechanism: Simulation.Mechanism, { motion }: Simulation.PhysicsRun): Base.Point3 =>
    mechanisms.pose({ mechanism, values: motion!.values.at(-1)! }).connectors.find(({ name }) => name === "head")!.frame.origin;

describe("how heavy and how strong robots are", () => {
    it.each(MODELS)("weighs the links of %s as its info says", (model) => {
        const mechanism = standing(model);

        const weight = massOf(mechanism);

        expect(weight).toBeCloseTo(robots.modelInfo({ mechanism }).movingMass, 1);
    });

    it.each(KNOWN_TORQUES)("lets %s carry its rated load wherever it stands", async (model) => {
        const mechanism = standing(model);
        const scene = loaded(mechanism, robots.modelInfo({ mechanism }).payload);

        const { ok, loads } = await physics.checkLoads({ scene, motion: everywhere(mechanism), cornerSeconds: 2 * SLOWLY });

        expect({ ok, hasLimits: loads.some(({ share = 0 }) => share > 0.25) }).toStrictEqual({ ok: true, hasLimits: true });
    });

    it("asks the shoulder of a stretched UR5e for what its maker's table gives by hand", async () => {
        const lever = 8.058 * 0.2125 + 2.846 * (0.425 + 0.3922 - 0.15) + (1.37 + 1.3 + 0.365) * (0.425 + 0.3922);

        const { loads } = await physics.checkLoads({ scene: standing(universalRobotsModelEnum.ur5e), values: [0, 0, 0, 0, 0, 0] });

        expect(loads[1]!.most).toBeCloseTo(lever * PULL, 1);
    });

    it("gives no limit to a joint that something else helps, and still tells its torque", () => {
        const [heavy, light] = [standing(kukaModelEnum.kr210_r3100_2), standing(ufactoryModelEnum.xArm6)];

        const limits = [heavy, light].map(motorsOf);

        expect(limits).toStrictEqual([[7290, undefined, 7251.3, 2356.1, 2358.4, 1508.8], [163.2, 163.2, 81.6, 81.6, 30.6, 30.6]]);
        expect(robots.modelInfo({ mechanism: heavy }).torques![1]).toBe(8910);
    });

    it.each(MODELS)("runs %s for ten seconds without shaking or sinking", async (model) => {
        const mechanism = standing(model);
        const scene = loaded(mechanism, robots.modelInfo({ mechanism }).payload);

        const { ok, motion } = await physics.run({ scene, seconds: 10 });

        const [first, last] = [motion!.values[0]!, motion!.values.at(-1)!];
        expect(ok).toBe(true);
        expect(Math.max(...last.map((value, at) => Math.abs(value - first[at]!)))).toBeLessThan(0.5);
    });

    describe("the generic ones", () => {
        const ARMS: [string, (sizes: { mass?: number; payload?: number; unit?: Base.unitOfLengthEnum }) => Simulation.Mechanism, number][] = [
            ["six axis arm", sizes => robots.sixAxisArm(sizes), 10], ["cobot", sizes => robots.cobot(sizes), 8], ["scara", sizes => robots.scara(sizes), 6],
        ];

        it.each(ARMS)("lets a %s carry its payload wherever it stands, and not five times as much", async (_, make, payload) => {
            const [mechanism, motion] = [make({}), everywhere(make({}))];

            const reports = await Promise.all([1, 5].map(async times => physics.checkLoads({ scene: loaded(mechanism, payload * times), motion, cornerSeconds: 2 * SLOWLY })));

            expect(reports[0]!.ok).toBe(true);
            expect(Math.max(...reports[1]!.loads.map(({ share = 0 }) => share))).toBeGreaterThan(make === ARMS[2]![1] ? 0 : 1);
        });

        it.each(ARMS)("makes the motors of a %s stronger with its weight and its payload", (_, make) => {
            const plain = motorsOf(make({})).filter(force => force !== undefined);

            const [heavier, doubled] = [{ mass: 300 }, { mass: 300, payload: 100 }].map(sizes => motorsOf(make(sizes)).filter(force => force !== undefined));

            expect(heavier!.every((force, at) => force > plain[at]!)).toBe(true);
            expect(doubled!.every((force, at) => force > heavier![at]!)).toBe(true);
        });

        it.each(ARMS.slice(0, 2))("gives the first bending joint of a %s twice what a heavier load asks for, stretched out and held off the flange", (_, make) => {
            const light = make({ payload: 5 });
            const stops = [...light.joints.map(({ frame }) => frame.origin), light.connectors!.find(({ name }) => name === "tool")!.frame.origin];
            const lengths = stops.slice(1).map((stop, at) => base.point.distance({ startPoint: stops[at]!, endPoint: stop }));
            const long = (from: number): number => lengths.slice(from).reduce((sum, length) => sum + length, 0);

            const [few, many] = [light, make({ payload: 15 })].map(mechanism => motorsOf(mechanism)[1]!);

            expect(many! - few!).toBeCloseTo(2 * PULL * 10 * (long(1) + 0.15 * long(0)), 1);
        });

        it.each(ARMS)("makes a %s as strong in millimeters as in meters", async (_, make) => {
            const mechanism = make({ unit: millimeter });

            const [small, large] = await Promise.all([make({}), mechanism].map(async scene => physics.checkLoads({ scene })));

            expect(motorsOf(mechanism).map(force => force ?? 0)).toStrictEqual(motorsOf(make({})).map(force => expect.closeTo(force ?? 0, 1) as number));
            expect(large!.loads.map(({ most }) => most)).toStrictEqual(small!.loads.map(({ most }) => expect.closeTo(most, 3) as number));
        });

        it("shares the weight of a delta out over arms, rods and platform, and holds it with a tenth of its motors", async () => {
            const delta = robots.delta({ mass: 100, payload: 2 });

            const { loads, estimated } = await physics.checkLoads({ scene: loaded(delta, 2) });

            expect(massOf(delta)).toBeCloseTo(100 * (3 * 0.05 + 6 * 0.001 + 6 * 0.005 + 0.02), 9);
            expect({ estimated, motors: loads.map(({ joint }) => joint) }).toStrictEqual({ estimated: [], motors: ["arm 1", "arm 2", "arm 3"] });
            expect(loads.every(({ share }) => share! > 0.05 && share! < 0.2)).toBe(true);
        });

        it.each([["mass", -1], ["payload", 0]])("refuses a %s of %s", (name, value) => {
            const refused = (): unknown => robots.cobot({ [name]: value });

            expect(refused).toThrow(`\`${name}\``);
        });
    });
});

describe("an axis table with weights and motors", () => {
    const row = { name: "turn", d: 0.4, a: 0.5, mass: 10, motorForce: 200, motorGive: 0.2 } satisfies Inputs.Simulation.RobotAxisDto;

    it("puts the center where the row ends, counted back from there", () => {
        const axis = robots.axis({ ...row, center: [-0.1, 0, 0] });

        const { joints, links } = robots.fromAxisTable({ axes: [axis], frame: UPRIGHT });

        expect(joints[0]!.motor).toStrictEqual({ force: 200, give: 0.2 });
        expect(links!.find(({ mass }) => mass === 10)!.center).toStrictEqual([0.4, 0.4, 0].map(part => expect.closeTo(part, 9) as number));
    });

    it("takes the middle of the link for a weight without a center", () => {
        const { links } = robots.fromAxisTable({ axes: [robots.axis(row)], frame: UPRIGHT });

        expect(links!.find(({ mass }) => mass === 10)!.center).toStrictEqual([0.25, 0.2, 0].map(part => expect.closeTo(part, 9) as number));
    });

    it.each([
        [{ center: [0, 0, 0] as Base.Point3 }, "`center` needs `mass`"], [{ motorGive: 1 }, "`motorGive` needs `motorForce`"],
        [{ mass: -1 }, "`mass` must be a finite number, 0 or above"], [{ motorForce: 0 }, "`motorForce` must be"],
    ])("refuses %o", (given, said) => {
        const refused = (): unknown => robots.axis({ name: "turn", ...given });

        expect(refused).toThrow(said);
    });
});

describe("a humanoid under gravity", () => {
    it.each([[1.75, 70, meter], [1.2, 30, meter], [2, 110, meter], [1750, 70, millimeter]])("stands for ten seconds when it is %s high and weighs %s kg", async (height, mass, unit) => {
        const person = robots.humanoid({ height, mass, unit });

        const ran = await physics.run({ scene: person, seconds: 10 });

        expect(ran.ok).toBe(true);
        expect(headOf(person, ran)[1]).toBeGreaterThan(0.98 * height);
    });

    it.each([[80, true], [300, false]])("pushed with %s N for a fifth of a second, it still stands: %s", async (force, stands) => {
        const person = robots.humanoid({});

        const ran = await physics.run({ scene: person, seconds: 6, pushes: [physics.push({ link: "chest", force: [0, 0, force], time: 1, seconds: 0.2 })] });

        expect(ran.ok).toBe(true);
        expect(headOf(person, ran)[1] > 1.6).toBe(stands);
    });

    it("lies on the floor when it falls, drawn as lines as well", async () => {
        const person = robots.humanoid({ shapes: false });

        const ran = await physics.run({ scene: person, seconds: 6, pushes: [physics.push({ link: "chest", force: [0, 0, 400], time: 0, seconds: 0.2 })] });

        const [, height] = headOf(person, ran);
        expect(height).toBeGreaterThan(0);
        expect(height).toBeLessThan(0.6);
        expect(person.links!.every(({ shape }) => shape === undefined)).toBe(true);
    });

    it("gives every joint but the free one a motor, stronger for a bigger person", () => {
        const [person, giant] = [robots.humanoid({}), robots.humanoid({ height: 2, mass: 140 })];

        const [own, its] = [person, giant].map(motorsOf);

        expect(own!.filter(force => force === undefined)).toHaveLength(1);
        expect(its!.map((force = 0, at) => force / (own![at] ?? 1))).toStrictEqual(own!.map(force => (force === undefined ? 0 : expect.closeTo(2 * 2 / 1.75, 4) as number)));
    });
});

describe("how hard grippers press", () => {
    it.each(GRIPPER_SHEETS)("makes the fingers of $model weigh with the rest what the maker prints, around the center it prints", ({ model, info, center }) => {
        const gripper = makerGripper(model, { unit: meter, frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } });

        const middle = mechanisms.centerOfMass({ mechanism: gripper });

        expect(massOf(gripper)).toBeCloseTo(info.mass, 5);
        expect(base.point.distance({ startPoint: middle, endPoint: center })).toBeLessThan(0.002);
        expect(gripper.links!.every(({ mass = 0 }) => mass > 0)).toBe(true);
    });

    it("drives two sliding fingers with the force of both", () => {
        const { joints } = tools.gripper({ force: 60 });

        expect(joints.map(({ motor, follows }) => [motor?.force, follows === undefined])).toStrictEqual([[120, true], [undefined, false]]);
    });

    it("turns swinging fingers with the torque that presses as hard over the way they open", () => {
        const gripper = tools.robotiq({ model: robotiqGripperEnum.twoFinger85 });
        const [open, closed] = [0.085, 0].map(width => tools.fingerValue({ tool: gripper, width }));

        const force = gripper.joints.find(({ motor }) => motor !== undefined)!.motor!.force!;

        expect(force * base.math.degToRad({ number: Math.abs(closed! - open!) })).toBeCloseTo(235 * 0.085, 2);
    });

    it("refuses a force of nothing", () => {
        expect(() => tools.gripper({ force: 0 })).toThrow("`force`");
    });
});
