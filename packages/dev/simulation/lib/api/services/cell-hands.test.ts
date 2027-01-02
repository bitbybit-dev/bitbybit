import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { cellWith, EDGE, frameIn, onFloor, standIn, toolCell } from "../../__test__/cells";
import { refusal } from "../../__test__/refusal";
import type * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Connector = Inputs.Simulation.MechanismConnector;

const simulation = new SimulationService();
const { cells, mechanisms, robots, tools } = simulation;
const made = toolCell(simulation);
const lying = cells.part({ width: 0.04, height: 0.1, frame: onFloor(1, 0, [1, 0, 0]) });

const near = (numbers: readonly number[], digits = 6): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const withTool = (mounted: Mechanism): Mechanism => mechanisms.mount({ mechanism: robots.kuka({}), mounted });

const twoHands = (): Mechanism => {
    const { frame } = robots.kuka({}).connectors!.find(({ name }) => name === "tool")!;
    const hand = (name: string, across: number): Connector => ({ name, link: "beam", frame: { ...frame, origin: [frame.origin[0], frame.origin[1], across] } });
    const beam: Mechanism = { joints: [], links: [{ name: "beam" }], connectors: [{ name: "base", link: "beam", frame }, hand("left", -0.2), hand("right", 0.2)] };
    const robot = withTool(beam);
    return { ...robot, connectors: robot.connectors!.filter(({ name }) => name !== "tool") };
};

describe("a loose object that the robot holds", () => {
    const upright: Base.Frame = { origin: [1, 0.9, 0.3], normal: [0, 1, 0], direction: [1, 0, 0] };
    const downward: Base.Frame = { ...upright, normal: [0, -1, 0] };
    const block = cells.part({ width: 0.04, height: 0.1, frame: onFloor(1, 0, [1, 0, 0]) });
    const grips = withTool(tools.gripper({}));

    it.each<[string, Inputs.Simulation.CellStep]>([
        ["brought to a frame by its top", cells.moveStep({ frame: upright, object: "object", connector: "top" })],
        ["led along frames by its top", cells.followStep({ frames: [upright, { ...upright, origin: [1, 0.9, 0.2] }], object: "object", connector: "top" })],
    ])("should be %s as one that is not loose is", (_case, step) => {
        // Arrange
        const steps = [cells.takeStep({ object: "object" }), step];
        const programFor = (loose: boolean): Inputs.Simulation.CellProgram => cells.program({ cell: cellWith(simulation, grips, { mechanism: block, loose }), steps });

        // Act
        const [loose, plain] = [programFor(true), programFor(false)];

        // Assert
        const ends = [[true, loose], [false, plain]] as const;
        const [top, same] = ends.map(([isLoose, motion]) => frameIn(cells.pose({ cell: cellWith(simulation, grips, { mechanism: block, loose: isLoose }), motion, time: motion.seconds }), "object: top").origin);
        expect([loose.reached, loose.seconds]).toStrictEqual([true, expect.closeTo(plain.seconds, 6)]);
        expect(top).toEqual(near(same!, 5));
    });

    it("should be a gripper on a changer that takes a part", () => {
        // Arrange
        const gripper = tools.onChanger({ tool: tools.gripper({}) });
        const cell = cells.create({ objects: [
            cells.object({ name: "robot", mechanism: withTool(tools.changer({})) }), cells.object({ name: "gripper", mechanism: gripper, on: "robot", place: "tool", loose: true }), cells.object({ name: "object", mechanism: block }),
        ] });

        // Act
        const program = cells.program({ cell, steps: [cells.takeStep({ object: "object" }), cells.moveStep({ frame: downward })] });

        // Assert
        const end = cells.pose({ cell, motion: program, time: program.seconds });
        expect(program.reached).toBe(true);
        expect(standIn(end, "object")).toBe("tcp of gripper");
        expect(frameIn(end, "gripper: tcp").origin).toEqual(near(downward.origin, 5));
    });
});

describe("fingers that hold an object from the start", () => {
    it("should open to let go of it where it is put, as they do for one they took", () => {
        // Arrange
        const gripper = tools.gripper({});
        const robot = withTool(gripper);
        const cell = cells.create({ objects: [
            cells.object({ name: "robot", mechanism: robot }), cells.object({ name: "table", mechanism: cells.table({ length: 0.6, height: 0.4, columns: 2, frame: onFloor(1.1, 0, [-1, 0, 0]) }) }),
            cells.object({ name: "object", mechanism: cells.part({ width: 0.04, height: 0.1 }), on: "robot", place: "tcp" }),
        ] });
        const closed = [...mechanisms.pose({ mechanism: robot }).values.slice(0, -1), 0.02];

        // Act
        const program = cells.program({ cell, values: closed, steps: [cells.putStep({ object: "object", on: "table", place: "place 1" })] });

        // Assert
        const fingers = program.moves.find(({ object }) => object === "robot")!.motion.values.map(row => row.at(-1)!);
        expect(program.reached).toBe(true);
        expect(fingers[0]).toBeCloseTo(0.02, 9);
        expect(fingers.at(-1)).toBeGreaterThan(0.03);
    });
});

describe("what an object hangs or stands by when nobody says", () => {
    it("should be its mounting face on a robot, and its seat only in a rack", () => {
        // Arrange
        const program = cells.program({ cell: made.cell, steps: made.steps.slice(1, 2) });

        // Act
        const [start, end] = [0, program.seconds].map(time => cells.pose({ cell: made.cell, motion: program, time }));

        // Assert
        expect(made.cell.objects.map(({ name, by }) => [name, by])).toEqual([["robot", undefined], ["rack", undefined], ["table", undefined], ["part", "base"], ["spindle", "base"], ["gripper", "seat"]]);
        expect(frameIn(start!, "spindle: base").origin).toEqual(near(frameIn(start!, "robot: tool").origin));
        expect(frameIn(end!, "spindle: seat").origin).toEqual(near(frameIn(end!, "rack: place 1").origin));
    });

    it("should be the grip of a part that starts between fingers, whose joint stays as it is", () => {
        // Act
        const cell = cellWith(simulation, withTool(tools.gripper({})), { mechanism: cells.part({}), on: "robot", place: "tcp" });

        // Assert
        const pose = cells.pose({ cell });
        expect(cell.objects[1]!.by).toBe("grip");
        expect(frameIn(pose, "object: grip").origin).toEqual(near(frameIn(pose, "robot: tcp").origin));
        expect(pose.values.at(-1)).toBe(0.05);
    });

    it("should be the mounting face of a cutter in a spindle, and of a tool put down on a table", () => {
        // Act
        const [mill, laid] = [
            cellWith(simulation, withTool(tools.spindle({})), { mechanism: tools.endMill({}), on: "robot", place: "holder" }),
            cellWith(simulation, cells.table({}), { mechanism: tools.onChanger({ tool: tools.gripper({}) }), on: "robot" }),
        ];

        // Assert
        expect([mill, laid].map(cell => cell.objects[1]!.by)).toEqual(["base", "base"]);
    });
});

describe("what can hold", () => {
    it("should be a tool point with fingers, one that is told to hold, and no other", () => {
        // Arrange
        const toolPoint = tools.toolPoint({ position: [0, 0, 0.2] });
        const takenBy = (mounted: Mechanism): Inputs.Simulation.CellProgram => cells.program({ cell: cellWith(simulation, withTool(mounted), { mechanism: lying }), steps: [cells.takeStep({ object: "object" })] });

        // Act
        const [cup, magnet] = [tools.suctionCup({}), tools.create({ toolPoint, holds: true })].map(takenBy);
        const [torch, mill] = [tools.create({ toolPoint }), tools.spindle({ cutter: tools.endMill({}) })].map(tool => refusal(() => takenBy(tool)));

        // Assert
        expect([cup, magnet].map(program => program!.handovers.map(({ place }) => place))).toEqual([["tcp"], ["tcp"]]);
        expect(torch).toMatchObject({ property: "steps", message: "`steps[0].object` cannot be taken: `robot` has nothing to take it with; mount a gripper or a tool changer on it, or name its connector in `hand`." });
        expect(mill).toBeInstanceOf(InputError);
        expect(tools.create({ toolPoint }).connectors!.some(connector => "holds" in connector)).toBe(false);
    });

    it.each<[string, () => unknown, string, string]>([
        ["as a place", () => cellWith(simulation, withTool(tools.spindle({ cutter: tools.endMill({}) })), { mechanism: lying, on: "robot", place: "tcp" }), "objects", "`objects[1].place` is `tcp` of `robot`, which works on things and holds none: only a `tcp` with `fingers` or `holds` does"],
        ["as a hand", () => cells.program({ cell: made.cell, steps: [cells.takeStep({ object: "part", hand: "tcp" })] }), "steps", "`steps[0].hand` is `tcp` of `spindle`, which works on things and holds none"],
    ])("should not be the point of a cutter: %s", (_, act, property, message) => {
        // Act
        const refused = refusal(act);

        // Assert
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });

    it("should be told to a connector, and refused when it is no switch", () => {
        // Arrange
        const plain = { name: "magnet", link: "plate", frame: onFloor(0, 0, [1, 0, 0]) };

        // Act
        const [on, off] = [true, false].map(holds => mechanisms.connector({ ...plain, holds }));
        const refused = refusal(() => mechanisms.connector({ ...plain, holds: "yes" as never }));

        // Assert
        expect([on, off]).toEqual([{ ...plain, holds: true }, plain]);
        expect(refused).toMatchObject({ property: "holds" });
    });
});

describe("a robot with two hands", () => {
    const gripper = tools.gripper({});
    const cell = cells.create({
        objects: [
            cells.object({ name: "robot", mechanism: twoHands() }), cells.object({ name: "left gripper", mechanism: gripper, on: "robot", place: "left" }), cells.object({ name: "right gripper", mechanism: gripper, on: "robot", place: "right" }),
            cells.object({ name: "part", mechanism: lying }),
        ],
    });

    it.each(["left", "right"])("should take a part with the tool named as its hand: %s", side => {
        // Act
        const program = cells.program({ cell, steps: [cells.takeStep({ object: "part", hand: `${side} gripper` })] });

        // Assert
        expect(program.reached).toBe(true);
        expect(standIn(cells.pose({ cell, motion: program, time: program.seconds }), "part")).toBe(`tcp of ${side} gripper`);
    });

    it("should be asked which one when none is named", () => {
        // Act
        const refused = refusal(() => cells.program({ cell, steps: [cells.takeStep({ object: "part" })] }));

        // Assert
        expect(refused).toMatchObject({ property: "steps", message: expect.stringContaining("`robot` has nothing to take it with") });
    });
});

describe("the point a robot brings somewhere", () => {
    it("should be the very connector something is held by, when it is named", () => {
        // Arrange
        const frame: Base.Frame = { origin: [1, 0.9, 0.1], normal: [0, -1, 0], direction: [1, 0, 0] };

        // Act
        const program = cells.program({ cell: made.cell, steps: [cells.moveStep({ frame, object: "spindle", connector: "base" })] });

        // Assert
        expect(program.reached).toBe(true);
        expect(frameIn(cells.pose({ cell: made.cell, motion: program, time: program.seconds }), "spindle: base").origin).toEqual(near(frame.origin, 5));
    });
});

describe("the name of an object", () => {
    it("should not hold what sets the names of its links apart", () => {
        // Arrange
        const object = { name: "robot: tool", mechanism: lying };

        // Act
        const [made, written] = [() => cells.object(object), () => cells.create({ objects: [object] })].map(refusal);

        // Assert
        expect(made).toMatchObject({ property: "name", message: "`name` must not hold `: `, which stands between an object and its links." });
        expect(written).toMatchObject({ property: "objects", message: expect.stringContaining("`objects[0].name` must not hold `: `") });
    });
});

describe("frames seen from an object", () => {
    it("should be seen from the only place it has", () => {
        // Act
        const program = cells.program({ cell: made.cell, steps: [cells.moveStep({ frame: { ...EDGE[0]!, origin: [0, 0.2, 0] }, on: "part" })] });

        // Assert
        const pose = cells.pose({ cell: made.cell, motion: program, time: program.seconds });
        const [point, top] = [frameIn(pose, "spindle: tcp").origin, frameIn(pose, "part: top").origin];
        expect(Math.hypot(...point.map((at, axis) => at - top[axis]!))).toBeCloseTo(0.2, 5);
    });
});
