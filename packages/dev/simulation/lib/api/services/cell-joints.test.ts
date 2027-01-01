import type { Base } from "@bitbybit-dev/base";
import { Clock, InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { cellWith, frameIn, onFloor, toolCell } from "../../__test__/cells";
import { FOUR_BAR, frameAt, LAMP } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Cell = Inputs.Simulation.Cell;
type Program = Inputs.Simulation.CellProgram;

const { straight } = Inputs.Simulation.cellTravelEnum;
const DOWN = { normal: [0, -1, 0], direction: [1, 0, 0] } satisfies Omit<Base.Frame, "origin">;
const simulation = new SimulationService();
const { cells, mechanisms, robots, tools } = simulation;

const near = (numbers: readonly number[], digits = 6): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const alone = (mechanism: Inputs.Simulation.Mechanism): Cell => cells.create({ objects: [cells.object({ name: "robot", mechanism })] });

const rowsOf = ({ moves }: Program): Inputs.Simulation.MechanismMotion => moves[0]!.motion;

const fastest = (program: Program, joint: number, from = 0): number => {
    const { times, values } = rowsOf(program);
    return Math.max(...times.slice(1).map((time, at) => (times[at]! < from || time === times[at] ? 0 : Math.abs(values[at + 1]![joint]! - values[at]![joint]!) / (time - times[at]!))));
};

describe("fingers that hold something", () => {
    it("should stay closed on it however hard the next place is to find", () => {
        // Arrange
        const lying = cells.part({ width: 0.04, height: 0.1, frame: onFloor(1.2, 0.1, [1, 0, 0]) });
        const cell = cellWith(simulation, mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.gripper({}) }), { mechanism: lying });
        const frame: Base.Frame = { origin: [-0.7421707, 1.4720393, 0.7684184], normal: [-0.1677484, -0.3474268, -0.2023604], direction: [-0.3474268, 0.1677484, 0] };

        // Act
        const program = cells.program({ cell, steps: [cells.takeStep({ object: "object" }), cells.moveStep({ frame })] });

        // Assert
        const { times, values } = rowsOf(program);
        const held = values.filter((_, at) => times[at]! >= program.handovers[0]!.time).map(row => row.at(-1)!);
        expect(program.reached).toBe(true);
        expect(held.every(value => Math.abs(value - 0.02) < 1e-9)).toBe(true);
    });

    it("should let what does not carry a point keep its values while other starts are tried", () => {
        // Arrange
        const mechanism = mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.gripper({}) });
        const target = mechanisms.pointTarget({ connector: "tcp", point: [0, 9, 0] });

        // Act
        const { values, reached } = mechanisms.reach({ mechanism, targets: [target], values: [0, -90, 90, 0, 30, 0, 0.012], attempts: 8 });

        // Assert
        expect(reached).toBe(false);
        expect(values.at(-1)).toBe(0.012);
    });
});

describe("fingers without a limit", () => {
    it("should open no wider than the part they come to", () => {
        // Arrange
        const gripper = tools.gripper({});
        const endless = { ...gripper, joints: gripper.joints.map(({ limits: _limits, ...joint }) => joint) };
        const lying = cells.part({ width: 0.04, height: 0.1, frame: onFloor(1.2, 0.1, [1, 0, 0]) });
        const cell = cellWith(simulation, mechanisms.mount({ mechanism: robots.kuka({}), mounted: endless }), { mechanism: lying });

        // Act
        const program = cells.program({ cell, steps: [cells.setStep({ object: "robot", joint: "left finger", value: 0.01 }), cells.takeStep({ object: "object" })] });

        // Assert
        const { times, values } = rowsOf(program);
        const fingers = values.filter((_, at) => times[at]! >= program.starts[1]!).map(row => row.at(-1)!);
        expect(program.reached).toBe(true);
        expect(program.handovers).toMatchObject([{ object: "object", on: "robot", place: "tcp" }]);
        expect([Math.min(...fingers), Math.max(...fingers), fingers.at(-1)]).toEqual(near([0.01, 0.02, 0.02]));
    });
});

describe("a joint that is set", () => {
    it("should turn even when nothing drives it, in the time its speed needs", () => {
        // Arrange
        const cell = alone(tools.spindle({}));

        // Act
        const [own, told] = [undefined, 3].map(seconds => cells.program({ cell, steps: [cells.setStep({ object: "robot", joint: "spindle turn", value: 90, ...(seconds === undefined ? {} : { seconds }) })] }));

        // Assert
        expect([own, told].map(program => rowsOf(program!).values.at(-1))).toEqual([[90], [90]]);
        expect([own!.seconds, told!.seconds]).toEqual(near([Math.PI / 2, 3]));
    });

    it.each<[string, string[]]>([["whose other joints follow by themselves", ["coupling", "rocker"]], ["whose joints may all be driven", []], ["two of whose joints have a motor", ["coupling"]]])("should take a closed loop along without a jump: one %s", (_, passive) => {
        // Arrange
        const mechanism = { ...FOUR_BAR, joints: FOUR_BAR.joints.map(joint => (passive.includes(joint.name) ? { ...joint, passive: true } : joint)) };
        const cell = alone(mechanism);

        // Act
        const program = cells.program({ cell, steps: [cells.setStep({ object: "robot", joint: "crank", value: 180 }), cells.setStep({ object: "robot", joint: "crank", value: 350 })] });

        // Assert
        const poses = Array.from({ length: 201 }, (__, at) => cells.pose({ cell, motion: program, time: program.seconds * at / 200 }));
        const pen = poses.map(pose => frameIn(pose, "robot: pen").origin);
        let last = [0, 0, 0];
        const followed = poses.map(({ values: [crank] }) => {
            last = mechanisms.reach({ mechanism, targets: [mechanisms.valueTarget({ joint: "crank", value: crank!, must: true })], values: last }).values;
            return mechanisms.pose({ mechanism, values: last }).connectors[0]!.frame.origin;
        });
        const furthest = Math.max(...pen.map((origin, at) => Math.hypot(...origin.map((part, axis) => part - followed[at]![axis]!))));
        expect(program.reached).toBe(true);
        expect(poses.every(({ closed }) => closed)).toBe(true);
        expect(poses.at(-1)!.values[0]).toBeCloseTo(350, 6);
        expect(furthest).toBeLessThan(0.05);
        expect(fastest(program, 0)).toBeLessThan(90.001);
    });

    it("should take no time in a closed loop when it has the value already", () => {
        // Arrange
        const turnTo = (value: number): Inputs.Simulation.CellStep => cells.setStep({ object: "robot", joint: "crank", value });

        // Act
        const { starts, reached } = cells.program({ cell: alone(FOUR_BAR), steps: [turnTo(0), turnTo(40), turnTo(40), cells.waitStep({ seconds: 1 })] });

        // Assert
        expect(reached).toBe(true);
        expect(starts[1]).toBe(0);
        expect(starts[2]).toBeGreaterThan(0);
        expect(starts[3]).toBe(starts[2]);
    });

    it("should be told when a loop does not let it get there, and the program go on", () => {
        // Arrange
        const locked: Inputs.Simulation.Mechanism = { ...FOUR_BAR, joints: FOUR_BAR.joints.map(joint => (joint.name === "rocker" ? { ...joint, limits: { angle: [-5, 5] } } : joint)) };

        // Act
        const program = cells.program({ cell: alone(locked), steps: [cells.setStep({ object: "robot", joint: "crank", value: 170 }), cells.waitStep({})] });

        // Assert
        expect(program).toMatchObject({ reached: false, misses: [{ step: 0, message: expect.stringContaining("the joint `crank`") }] });
        expect(program.starts).toHaveLength(2);
    });
});

describe("a straight move to where the robot stands", () => {
    it("should take no time", () => {
        // Arrange
        const cart = mechanisms.create({
            joints: [mechanisms.joint({ name: "track", type: Inputs.Simulation.jointTypeEnum.slider, child: "cart", frame: frameAt([0, 0, 0]) })],
            connectors: [mechanisms.connector({ name: "tip", link: "cart", frame: frameAt([0, 0, 0]) })],
        });
        const moveTo = (height: number): Inputs.Simulation.CellStep => cells.moveStep({ frame: frameAt([0, 0, height]), connector: "tip", travel: straight });

        // Act
        const { starts, seconds, reached } = cells.program({ cell: alone(cart), steps: [moveTo(0), moveTo(1), cells.waitStep({ seconds: 1 })] });

        // Assert
        expect(reached).toBe(true);
        expect(starts[1]).toBe(0);
        expect(starts[2]).toBeGreaterThan(0.1);
        expect(seconds - starts[2]!).toBeCloseTo(1, 9);
    });
});

describe("joint values a robot cannot have", () => {
    const values = [0, 500, 0, 0, 0, 0];

    it.each<[string, () => unknown, string, string]>([
        ["a move", () => cells.program({ cell: alone(robots.kuka({})), steps: [cells.moveStep({ values })] }), "steps", "`steps[0].values[1]` is 500, and `axis 2` goes from "],
        ["a start", () => cells.program({ cell: alone(robots.kuka({})), values, steps: [cells.waitStep({})] }), "values", "`values[1]` is 500, and `axis 2` goes from "],
        ["a ball joint", () => cells.program({ cell: alone({ joints: [LAMP.joints[0]!] }), steps: [cells.moveStep({ values: [60, 0, 0] })] }), "steps", "`steps[0].values` swing `neck` further than it goes"],
    ])("should be refused in words before it plays: %s", (_, act, property, message) => {
        // Act
        const refused = refusal(act);

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });

    it("should be taken at the very limit", () => {
        // Arrange
        const mechanism = robots.kuka({});
        const [least] = mechanism.joints[1]!.limits!.angle!;

        // Act
        const program = cells.program({ cell: alone(mechanism), steps: [cells.moveStep({ values: [0, least, 0, 0, 0, 0] })] });

        // Assert
        expect(rowsOf(program).values.at(-1)![1]).toBe(least);
    });
});

describe("a robot on a rail", () => {
    const railed = (length: number): Inputs.Simulation.Mechanism =>
        mechanisms.mount({ mechanism: mechanisms.mount({ mechanism: robots.rail({ length }), connector: "carriage", mounted: robots.kuka({}) }), mounted: tools.spindle({ cutter: tools.endMill({}) }) });

    it("should not slide faster than the program's speed when it only turns its tool", () => {
        // Arrange
        const frame: Base.Frame = { origin: [1.2, 0.9, -0.5], ...DOWN };
        const steps = [cells.moveStep({ frame }), cells.moveStep({ frame: { ...frame, normal: [0.7, -0.7, 0.3], direction: [1, 1, 0] }, travel: straight })];

        // Act
        const program = cells.program({ cell: alone(railed(4)), speed: 0.01, steps });

        // Assert
        expect(program.reached).toBe(true);
        expect(fastest(program, 0, program.starts[1])).toBeLessThan(0.010001);
    });

    it.each([4, 60])("should go as straight on a rail of %i meters as on a short one", length => {
        // Arrange
        const steps = [cells.moveStep({ frame: { origin: [1.2, 0.9, -0.7], ...DOWN } }), cells.moveStep({ frame: { origin: [1.2, 0.9, 0.7], ...DOWN }, travel: straight })];
        const cell = alone(railed(length));

        // Act
        const program = cells.program({ cell, steps });

        // Assert
        const start = program.starts[1]!;
        const away = Array.from({ length: 401 }, (_, at) => frameIn(cells.pose({ cell, motion: program, time: start + (program.seconds - start) * at / 400 }), "robot: tcp").origin).map(([x, y]) => Math.hypot(x - 1.2, y - 0.9));
        expect(program.reached).toBe(true);
        expect(Math.max(...away)).toBeLessThan(0.001);
    });
});

describe("a straight way far beyond an arm", () => {
    it("should be told without working out more places than a drawing can show", () => {
        // Arrange
        const steps = [cells.moveStep({ frame: { origin: [90000, 0.9, 0], ...DOWN }, travel: straight })];

        // Act
        const program = cells.program({ cell: alone(robots.kuka({})), steps });

        // Assert
        expect(program.reached).toBe(false);
        expect(rowsOf(program).times.length).toBeLessThan(600);
    });
});

describe("a step or a motion that is written wrong", () => {
    const { cell, steps } = toolCell(simulation);
    const program = cells.program({ cell, steps: steps.slice(1, 2) });
    const handover = program.handovers[0]!;
    const values = [0, -90, 90, 0, 0, 0];

    it.each<[string, () => unknown, string, string]>([
        ["joint values seen from an object", () => cells.moveStep({ values, on: "rack" }), "on", "`on` does not go with joint `values`"],
        ["joint values along a line", () => cells.moveStep({ values, travel: straight }), "travel", "`travel` cannot be `straight` with joint `values`"],
        ["a kind of step that only sounds like one", () => cells.program({ cell, steps: [{ type: "toString" } as never] }), "steps", "`steps[0].type` must be one of take, put"],
        ["a path that goes nowhere", () => cells.program({ cell, steps: [cells.followStep({ frames: [frameIn(cells.pose({ cell }), "part: top"), frameIn(cells.pose({ cell }), "part: top")] })] }), "steps", "`steps[0].frames` needs at least two places that differ"],
        ["a handover without the object's own connector", () => cells.pose({ cell, motion: { ...program, handovers: [{ ...handover, by: undefined as never }] } }), "motion", "`handovers[0].by` must be a name"],
        ["a handover without a place", () => cells.pose({ cell, motion: { ...program, handovers: [{ ...handover, place: undefined as never }] } }), "motion", "`handovers[0].place` must be a name"],
        ["a handover before the start", () => cells.pose({ cell, motion: { ...program, handovers: [{ ...handover, time: -1 }] } }), "motion", "`handovers[0].time` must be a number of seconds, 0 or more"],
        ["a handover after the end", () => cells.pose({ cell, motion: { ...program, handovers: [{ ...handover, time: program.seconds + 1 }] } }), "motion", "`handovers[0].time` is after the motion's end"],
        ["handovers in the wrong order", () => cells.pose({ cell, motion: { ...program, handovers: [handover, { ...handover, time: 0 }] } }), "motion", "`handovers[1].time` is before the handover ahead of it"],
        ["a live cell of something else", () => cells.live({ cell: { objects: () => undefined } as never, clock: new Clock({}) }), "cell", "`objects` must be a list of objects"],
    ])("should be told in words: %s", (_, act, property, message) => {
        // Act
        const refused = refusal(act);

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });
});

describe("a cell that has no links to draw", () => {
    it("should still have a pose of plain numbers", () => {
        // Act
        const pose = cells.pose({ cell: alone({ joints: [] }) });

        // Assert
        expect(pose).toMatchObject({ links: [], values: [], linkLength: 1 });
    });
});

describe("a live cell", () => {
    it("should start over with its motion when it loops", () => {
        // Arrange
        const { cell, steps } = toolCell(simulation);
        const program = cells.program({ cell, steps });
        const clock = new Clock({ playing: false });
        const [loops, ends] = [true, false].map(over => cells.live({ cell, motion: program, clock, loops: over }));

        // Act
        clock.seek(program.seconds + 1);

        // Assert
        const [again, last] = [1, program.seconds].map(time => cells.pose({ cell, motion: program, time }).values);
        expect(loops!.value.values).toEqual(near(again!));
        expect(ends!.value.values).toEqual(near(last!));
    });

    it("should stand still as long as it is told to when something changes hands", () => {
        // Arrange
        const { cell, steps } = toolCell(simulation);

        // Act
        const [usual, slow] = [{}, { changeSeconds: 2.6 }].map(more => cells.program({ cell, steps: steps.slice(1, 2), ...more }).seconds);

        // Assert
        expect(slow! - usual!).toBeCloseTo(2, 6);
    });
});
