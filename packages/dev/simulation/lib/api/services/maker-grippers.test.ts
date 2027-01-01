import { Base, InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { onFloor } from "../../__test__/cells";
import { GRIPPER_SHEETS, GRIPPERS, makerGripper } from "../../__test__/maker-grippers";
import { refusal } from "../../__test__/refusal";
import { FROM_THE_FLANGE } from "../../__test__/tool-bodies";
import type * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Pose = Inputs.Simulation.MechanismPose;

const { millimetre: mm, inch } = Base.unitOfLengthEnum;
const { leftHanded } = Base.coordinateSystemEnum;
const { cells, mechanisms, robots, tools } = new SimulationService();

const frame = FROM_THE_FLANGE;

const angleOf = (mechanism: Mechanism): { least: number; most: number; modelled: number } => {
    const [{ least, most, modelled }] = mechanisms.inspect({ mechanism }).values as [Inputs.Simulation.MechanismValue];
    return { least: least!, most: most!, modelled };
};

const near = (numbers: readonly number[], digits = 6): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const frameIn = ({ connectors }: Pick<Pose, "connectors">, name: string): Base.Frame => connectors.find(connector => connector.name === name)!.frame;

const tipsIn = (pose: Pick<Pose, "connectors">, of = ""): Base.Frame[] => ["left tip", "right tip"].map(name => frameIn(pose, `${of}${name}`));

const between = ([first, second]: Base.Frame[]): number => Math.hypot(...first!.origin.map((at, axis) => at - second!.origin[axis]!));

const leftFinger = ({ links }: Pose, name: string): Pose["links"][number] => links.find(({ link }) => link === `left ${name}`)!;

const turnOf = ({ matrix }: Pose["links"][number]): number[] => [0, 1, 2].flatMap(column => matrix.slice(4 * column, 4 * column + 3));

const closedTo = (gripper: Mechanism, width: number): Pose => mechanisms.pose({ mechanism: gripper, values: [tools.fingerValue({ tool: gripper, width })] });

const cellFor = (gripper: Mechanism, width: number): Inputs.Simulation.Cell => cells.create({
    objects: [
        cells.object({ name: "robot", mechanism: mechanisms.mount({ mechanism: robots.kuka({ unit: Base.unitOfLengthEnum.metre }), mounted: gripper }) }),
        cells.object({ name: "part", mechanism: cells.part({ length: 0.04, width, height: 0.08, gripDepth: 0.01, frame: onFloor(1, 0.1, [1, 0, 0]) }) }),
        cells.object({ name: "table", mechanism: cells.table({ length: 0.4, width: 0.3, height: 0.2, frame: onFloor(1, -0.5, [1, 0, 0]) }) }),
    ],
});

describe.each(GRIPPER_SHEETS)("the gripper $model of $info.maker", ({ model, info, tcp, center, flange, joint, closedAt, pins }) => {
    const gripper = makerGripper(model, { frame });
    const { opening } = info;

    it("should tell what its maker publishes, whatever unit it is made in", () => {
        // Act
        const [plain, inInches] = [gripper, makerGripper(model, { unit: inch })].map(mechanism => tools.modelInfo({ mechanism }));

        // Assert
        const { sources, ...told } = plain!;
        expect(told).toEqual({ model, ...info });
        expect(sources.every(source => source.length > 0)).toBe(true);
        expect(inInches).toEqual(plain);
    });

    it("should be a sound tool with one joint to drive, its weight where its maker has it, its tool point where its maker puts it", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: gripper });

        // Assert
        const { freedom, values } = mechanisms.inspect({ mechanism: gripper });
        expect(mechanisms.check({ mechanism: gripper })).toEqual([]);
        expect([freedom, values[0]!.joint]).toEqual([1, joint]);
        expect(gripper.links!.reduce((sum, { mass = 0 }) => sum + mass, 0)).toBeCloseTo(info.mass, 5);
        expect(mechanisms.centerOfMass({ mechanism: gripper })).toEqual(near(center, 4));
        expect(gripper.connectors!.map(({ name }) => name)).toEqual(["base", "tcp", "left tip", "right tip"]);
        expect(frameIn(pose, "base")).toEqual({ origin: near([0, 0, 0]), normal: near([0, 0, 1]), direction: near(flange) });
        expect(frameIn(pose, "tcp")).toEqual({ origin: near([0, 0, tcp]), normal: near([0, 0, 1]), direction: near([1, 0, 0]) });
    });

    it("should have its joints where its maker has them, the right ones across from the left", () => {
        // Act
        const { joints } = gripper;

        // Assert
        const places = Object.entries(pins).flatMap(([name, [out, up]]) => [[`left ${name}`, near([0, out, up], 4)], [`right ${name}`, near([0, -out, up], 4)]]);
        expect(Object.fromEntries(joints.map(own => [own.name, own.frame.origin]))).toEqual(Object.fromEntries(places));
    });

    it("should close where its maker's does, to a degree, and open no further than it is made", () => {
        // Act
        const { least, most, modelled } = angleOf(gripper);

        // Assert
        const closed = closedAt === 0 ? least : most;
        expect(Math.abs(closed - closedAt) < 1).toBe(true);
        expect(modelled).toBe(closedAt === 0 ? most : least);
        expect(tools.fingerValue({ tool: gripper, width: 0 })).toBe(closed);
    });

    it.each([Base.unitOfLengthEnum.metre, mm, inch])("should be asked for just as wide as it stands open (%s)", (unit) => {
        // Arrange
        const tool = makerGripper(model, { unit });
        const wide = between(tipsIn(mechanisms.pose({ mechanism: tool })));

        // Act
        const values = [wide, wide * (1 + 1e-12), wide * (1 - 1e-12)].map(width => tools.fingerValue({ tool, width }));

        // Assert
        const { least, most, modelled } = angleOf(tool);
        expect(values).toEqual(near(values.map(() => modelled), 4));
        expect(values.every(value => value >= least && value <= most)).toBe(true);
    });

    it("should be made open, at least as wide as its maker says and by no more than a few millimeters", () => {
        // Act
        const wide = between(tipsIn(mechanisms.pose({ mechanism: gripper })));

        // Assert
        expect(wide >= opening - 1e-9 && wide < opening + 0.004).toBe(true);
    });

    it.each([0, 0.1, 0.37, 0.5, 0.82, 1])("should stand as wide open as asked, its tips level and the same on both sides (%d of its opening)", (share) => {
        // Act
        const tips = tipsIn(closedTo(gripper, share * opening));

        // Assert
        const [left, right] = tips.map(({ origin }) => origin);
        expect(between(tips)).toBeCloseTo(share * opening, 4);
        expect(right).toEqual(near([left![0], -left![1], left![2]]));
        expect(tips.map(({ normal, direction }) => [normal, direction])).toEqual(tips.map(() => [near([0, 0, 1]), near([1, 0, 0])]));
    });

    it("should bring its tips together on the tool point", () => {
        // Act
        const tips = tipsIn(closedTo(gripper, 0));

        // Assert
        expect(tips.map(({ origin }) => origin)).toEqual(tips.map(() => near([0, 0, tcp])));
    });

    it("should be the same gripper in millimeters", () => {
        // Arrange
        const inMillimeters = makerGripper(model, { frame, unit: mm });

        // Act
        const [small, large] = [closedTo(gripper, 0.03), closedTo(inMillimeters, 30)];

        // Assert
        expect([inMillimeters.unit, inMillimeters.model]).toEqual([mm, model]);
        expect(inMillimeters.links!.map(({ mass }) => mass)).toEqual(gripper.links!.map(({ mass }) => mass));
        expect(large.connectors.map(connector => connector.frame.origin.map(at => at / 1000))).toEqual(small.connectors.map(connector => near(connector.frame.origin)));
    });

    it("should have shapes on every link when asked, and none otherwise", () => {
        // Act
        const [plain, shaped] = [false, true].map(shapes => mechanisms.pose({ mechanism: makerGripper(model, { shapes }) }));

        // Assert
        const file = `bitbybit:robots/${model.toLowerCase().replace(/ /g, "-")}.glb`;
        expect(plain!.links.filter(({ shape }) => shape !== undefined)).toEqual([]);
        expect(shaped!.links.map(({ link, shape }) => [link, shape!.file])).toEqual(plain!.links.map(({ link }) => [link, file]));
    });

    it("should have its shapes stand where it stands", () => {
        // Act
        const { links } = makerGripper(model, { shapes: true, frame });

        // Assert
        expect(links!.map(({ shape }) => shape!.frame)).toEqual(links!.map(() => frame));
        expect(makerGripper(model, { shapes: true }).links![0]!.shape!.frame).not.toEqual(frame);
    });

    it("should be seen with fingers when it is drawn as lines", () => {
        // Act
        const { links } = mechanisms.pose({ mechanism: gripper });

        // Assert
        const fingers = links.filter(({ link }) => link.endsWith("finger"));
        expect(fingers).toHaveLength(2);
        expect(fingers.every(({ lines }) => lines.length === 1)).toBe(true);
    });

    it("should stand mirrored nowhere: in a left-handed scene its left finger is still on its left", () => {
        // Arrange
        const scene = new SimulationService({ settings: () => ({ coordinateSystem: leftHanded }) });
        const ground: Base.Frame = { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] };

        // Act
        const [here, there] = [mechanisms.pose({ mechanism: makerGripper(model, { frame: ground }) }), scene.mechanisms.pose({ mechanism: makerGripper(model, { frame: ground }, scene.tools) })];

        // Assert
        const [mine, mirrored] = [here, there].map(pose => frameIn(pose, "left tip").origin);
        expect(mirrored).toEqual(near([mine![0], mine![1], -mine![2]]));
    });

    it("should take a part from the floor on a robot, close on it, lift it and put it down", () => {
        // Arrange
        const width = opening / 2;
        const cell = cellFor(makerGripper(model), width);

        // Act
        const motion = cells.program({ cell, steps: [cells.takeStep({ object: "part", distance: 0.15 }), cells.putStep({ object: "part", on: "table", distance: 0.15 })] });

        // Assert
        const { time } = motion.handovers[0]!;
        const [open, held] = [time - 0.6, time].map(at => between(tipsIn(cells.pose({ cell, motion, time: at }), "robot: ")));
        expect(motion).toMatchObject({ reached: true, message: expect.stringMatching(/^All 2 steps are done/) });
        expect(held).toBeCloseTo(width, 4);
        expect(open! > opening - 1e-6).toBe(true);
    });

    it.each([mm, undefined])("should hold even its widest part with the tips, as deep as asked, from taking it to putting it down (%s)", (unit) => {
        // Arrange
        const cell = cellFor(makerGripper(model, unit === undefined ? {} : { unit }), opening);
        const above: Base.Frame = { origin: [0.9, 0.5, 0.2], normal: [0, 1, 0], direction: [1, 0, 0] };
        const steps = [cells.takeStep({ object: "part", distance: 0.15 }), cells.moveStep({ frame: above, object: "part", connector: "base" }), cells.waitStep({ seconds: 1 }), cells.putStep({ object: "part", on: "table", distance: 0.15 })];

        // Act
        const motion = cells.program({ cell, steps });

        // Assert
        const [taken, put] = motion.handovers.map(({ time }) => time) as [number, number];
        const held = [taken, taken + 0.3, (taken + put) / 2, put - 1e-6].map(time => cells.pose({ cell, motion, time }));
        const gaps = held.map((pose) => {
            const [left, right] = tipsIn(pose, "robot: ").map(({ origin }) => origin);
            const { origin } = frameIn(pose, "part: grip");
            return Math.hypot(...origin.map((at, axis) => at - (left![axis]! + right![axis]!) / 2));
        });
        expect(motion.reached).toBe(true);
        expect(gaps).toEqual(near(gaps.map(() => 0), 4));
        expect(frameIn(cells.pose({ cell, motion, time: taken }), "part: grip").origin).toEqual(near(frameIn(cells.pose({ cell }), "part: grip").origin, 5));
        expect([put - 1e-6, motion.seconds].map(time => frameIn(cells.pose({ cell, motion, time }), "part: base").origin[1])).toEqual(near([0.2, 0.2], 4));
        expect(frameIn(cells.pose({ cell, motion, time: motion.starts[2]! + 0.5 }), "part: base").origin).toEqual(near(above.origin, 4));
    });
});

describe("fingers on a linkage", () => {
    it.each(["2F-85", "2F-140", "xArm Gripper"])("should swing with their inner bars alongside, so that a tip stays level: %s", (model) => {
        // Arrange
        const gripper = makerGripper(model, { frame });

        // Act
        const [open, half] = [mechanisms.pose({ mechanism: gripper }), closedTo(gripper, 0.03)];

        // Assert
        const turnedTo = (name: string): unknown[] => near(turnOf(leftFinger(half, name)));
        expect(turnOf(leftFinger(half, "bar"))).toEqual(turnedTo("knuckle"));
        expect(turnOf(leftFinger(half, "bar"))).not.toEqual(near(turnOf(leftFinger(open, "bar"))));
        expect(turnOf(leftFinger(half, "finger"))).toEqual(near(turnOf(leftFinger(open, "finger"))));
    });
});

describe("the fingers of a gripper that is on something", () => {
    it.each(GRIPPERS)("should be found on a robot and on a changer plate: %s", (model) => {
        // Arrange
        const gripper = makerGripper(model);
        const onRobot = mechanisms.mount({ mechanism: robots.universalRobots({}), mounted: gripper });

        // Act
        const values = [gripper, onRobot, tools.onChanger({ tool: gripper })].map(tool => tools.fingerValue({ tool, width: 0.02 }));

        // Assert
        expect(values).toEqual(values.map(() => values[0]));
        expect(mechanisms.inspect({ mechanism: onRobot }).freedom).toBe(7);
    });

    it("should be asked by the name of the tool point, for the generic gripper too", () => {
        // Arrange
        const gripper = tools.gripper({ opening: 100, length: 150, unit: mm });
        const renamed = { ...gripper, connectors: gripper.connectors!.map(connector => (connector.name === "tcp" ? { ...connector, name: "grip" } : connector)) };

        // Act
        const [usual, named] = [tools.fingerValue({ tool: gripper, width: 60 }), tools.fingerValue({ tool: renamed, width: 60, connector: "grip" })];

        // Assert
        expect([usual, named]).toEqual([30, 30]);
    });

    it.each<[string, () => unknown, string, string]>([
        ["wider than they go", () => tools.fingerValue({ tool: makerGripper("2F-85"), width: 0.2 }), "width", "`width` is 0.2, and the fingers do not go that far apart or together."],
        ["a width below nothing", () => tools.fingerValue({ tool: makerGripper("Hand-E"), width: -0.01 }), "width", "`width` must be a finite number, 0 or more."],
        ["a width that is no number", () => tools.fingerValue({ tool: makerGripper("Hand-E"), width: NaN }), "width", "`width` must be a finite number, 0 or more."],
        ["a tool that is no mechanism", () => tools.fingerValue({ tool: { joints: 3 } as never, width: 0.01 }), "tool", "`tool` cannot be used: `joints` must be a list of joints."],
        ["the numbers of what is no mechanism", () => tools.modelInfo({ mechanism: { joints: 3 } as never }), "mechanism", "`mechanism` cannot be used: `joints` must be a list of joints."],
        ["the numbers of a robot", () => tools.modelInfo({ mechanism: robots.kuka({}) }), "mechanism", "`mechanism` is `KR 210 R3100-2`, which is no gripper this version knows."],
        ["a unit nobody measures in", () => tools.robotiq({ unit: "yard" as never }), "unit", "`unit` must be one of mm, cm, m, in."],
        ["a frame that is none", () => tools.robotiq({ frame: 3 as never }), "frame", "`frame` must be a frame: an `origin`, a `normal` and a `direction`, three finite numbers each."],
        ["a tool without fingers", () => tools.fingerValue({ tool: tools.suctionCup({}), width: 0.01 }), "connector", "`connector` names `tcp`, which is no tool point with fingers."],
        ["a gripper nobody makes", () => tools.robotiq({ model: "3F" as never }), "model", "`model` must be one of these: 2F-85, 2F-140, Hand-E."],
        ["the gripper of another maker", () => tools.franka({ model: "2F-85" as never }), "model", "`model` must be Franka Hand."],
        ["the numbers of a gripper of no maker", () => tools.modelInfo({ mechanism: tools.gripper({}) }), "mechanism", "`mechanism` is no maker's gripper, or one that is mounted on something or has something mounted on it, or one that was made larger or smaller; hand over the gripper as its maker's command returns it."],
    ])("should say what is wrong: %s", (_, act, property, message) => {
        // Act
        const refused = refusal(act);

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property, message });
    });
});

describe("what a maker publishes", () => {
    it("should stay the same whatever is done with an answer", () => {
        // Arrange
        const mechanism = makerGripper("Hand-E");
        const first = tools.modelInfo({ mechanism });
        const told = structuredClone(first);

        // Act
        first.sources.length = 0;

        // Assert
        expect(tools.modelInfo({ mechanism })).toEqual(told);
    });
});

describe("the weight of a maker's gripper", () => {
    it("should count against what a robot carries", () => {
        // Act
        const { left } = tools.checkLoad({ robot: robots.universalRobots({}), tool: makerGripper("2F-140") });

        // Assert
        expect(left).toBeCloseTo(5 - 1.025, 9);
    });
});
