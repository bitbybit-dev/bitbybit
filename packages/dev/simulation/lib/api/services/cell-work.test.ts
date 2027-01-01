import { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { cellWith, EDGE, frameIn, onFloor, standIn, toolCell } from "../../__test__/cells";
import { LINKED_GRIPPER } from "../../__test__/mechanisms";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Cell = Inputs.Simulation.Cell;
type Mechanism = Inputs.Simulation.Mechanism;
type Pose = Inputs.Simulation.CellPose;
type Program = Inputs.Simulation.CellProgram;

const { leftHanded } = Base.coordinateSystemEnum;
const simulation = new SimulationService();
const { cells, mechanisms, robots, tools } = simulation;

const near = (numbers: readonly number[], digits = 6): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const distance = (first: Base.Frame, second: Base.Frame): number => Math.hypot(...first.origin.map((at, axis) => at - second.origin[axis]!));

const posesOf = (cell: Cell, motion: Program, count = 400): Pose[] => Array.from({ length: count + 1 }, (_, at) => cells.pose({ cell, motion, time: motion.seconds * at / count }));

describe("a gripper whose finger is moved by a linkage", () => {
    it("should close on a part and open again, and never come apart", () => {
        // Arrange
        const lying = cells.part({ width: 0.04, height: 0.1, frame: onFloor(1, 0.4, [1, 0, 0]) });
        const cell = cells.create({
            objects: [
                cells.object({ name: "robot", mechanism: mechanisms.mount({ mechanism: robots.kuka({}), mounted: LINKED_GRIPPER }) }), cells.object({ name: "part", mechanism: lying }),
                cells.object({ name: "table", mechanism: cells.table({ frame: onFloor(1, 0.8, [1, 0, 0]) }) }),
            ],
        });

        // Act
        const program = cells.program({ cell, steps: [cells.takeStep({ object: "part" }), cells.putStep({ object: "part", on: "table" })] });

        // Assert
        const crankAt = (time: number): number => {
            const { values } = cells.pose({ cell, motion: program, time });
            return values[robots.kuka({}).joints.length]!;
        };
        const [taken, put] = program.handovers.map(({ time }) => time);
        expect(program.message).toMatch(/^All 2 steps are done/);
        expect([taken! - 0.6, taken!, put!, put! + 0.6].map(crankAt)).toEqual(near([60, 20, 20, 60], 4));
        expect(Math.max(...posesOf(cell, program).map(pose => distance(frameIn(pose, "robot: bar end"), frameIn(pose, "robot: finger pin"))))).toBeLessThan(1e-6);
    });
});

describe("a delta robot", () => {
    it("should take a part from a belt and put it on a tray, its rods closed all the way", () => {
        // Arrange
        const robot = mechanisms.mount({ mechanism: robots.delta({}), mounted: tools.suctionCup({ diameter: 0.03, length: 0.06 }) });
        const [, height] = mechanisms.pose({ mechanism: robot }).connectors.find(({ name }) => name === "tcp")!.frame.origin;
        const partAt = (x: number, below: number): Mechanism => cells.part({ length: 0.05, width: 0.03, height: 0.02, gripDepth: 0, frame: { ...onFloor(x, 0.05, [1, 0, 0]), origin: [x, height - below, 0.05] } });
        const cell = cells.create({ objects: [cells.object({ name: "robot", mechanism: robot }), cells.object({ name: "part", mechanism: partAt(0.1, 0.08) }), cells.object({ name: "tray", mechanism: partAt(-0.1, 0.12) })] });

        // Act
        const program = cells.program({ cell, steps: [cells.takeStep({ object: "part", distance: 0.05 }), cells.putStep({ object: "part", on: "tray", place: "top", distance: 0.05 })] });

        // Assert
        const poses = posesOf(cell, program, 60);
        expect(program.message).toMatch(/^All 2 steps are done/);
        expect(poses.every(({ closed }) => closed)).toBe(true);
        expect(standIn(poses.at(-1)!, "part")).toBe("top of tray");
    });
});

describe("the distance of a step", () => {
    const made = toolCell(simulation);

    it("should be how far off a tool turns towards its fork and leaves it", () => {
        // Arrange
        const steps = [cells.putStep({ object: "spindle", on: "rack", place: "place 1", distance: 0.2 })];

        // Act
        const program = cells.program({ cell: made.cell, steps });

        // Assert
        const { time } = program.handovers[0]!;
        expect(program.reached).toBe(true);
        const end = cells.pose({ cell: made.cell, motion: program, time: program.seconds });
        const place = frameIn(end, "rack: place 1");
        const seats = posesOf(made.cell, program).filter((_, at) => program.seconds * at / 400 < time).map(pose => frameIn(pose, "spindle: seat")).reverse();
        const last = seats.findIndex(({ origin }) => Math.abs(origin[1] - place.origin[1]) > 0.003);
        expect(distance(seats[last]!, place)).toBeGreaterThan(0.195);
        expect(distance(seats[last]!, place)).toBeLessThan(0.23);
        expect(distance(frameIn(end, "robot: tool"), frameIn(end, "spindle: base"))).toBeCloseTo(0.2, 5);
    });

    it("should be how far above the first and the last frame a path is come to and left", () => {
        // Act
        const program = cells.program({ cell: made.cell, steps: [cells.followStep({ frames: EDGE, on: "part", place: "top", distance: 0.25 })] });

        // Assert
        const end = cells.pose({ cell: made.cell, motion: program, time: program.seconds });
        const heights = posesOf(made.cell, program).map(pose => frameIn(pose, "spindle: tcp").origin[1]);
        const top = frameIn(end, "part: top").origin[1];
        expect(heights.at(-1)! - top).toBeCloseTo(0.25, 5);
        expect(Math.min(...heights)).toBeCloseTo(top, 4);
    });
});

describe("a path that is many times longer than the robot", () => {
    it("should be followed as near between the places worked out on it", () => {
        // Arrange
        const robot = mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.spindle({ cutter: tools.endMill({}) }) });
        const cell = cells.create({ objects: [cells.object({ name: "robot", mechanism: robot })] });
        const frames = Array.from({ length: 30 }, (_, row): Base.Frame => ({ origin: [0.9, 0.5, row % 2 === 0 ? -0.5 : 0.5], normal: [0, -1, 0], direction: [1, 0, 0] }));

        // Act
        const program = cells.program({ cell, steps: [cells.moveStep({ frame: { ...frames[0]!, origin: [0.9, 0.6, -0.5] } }), cells.followStep({ frames, distance: 0.1 })] });

        // Assert
        const times = program.moves[0]!.motion.times.filter(time => time >= program.starts[1]!);
        const off = times.slice(1).map((time, at) => frameIn(cells.pose({ cell, motion: program, time: (time + times[at]!) / 2 }), "robot: tcp").origin[0] - 0.9);
        expect(program.reached).toBe(true);
        expect(Math.max(...off.map(Math.abs))).toBeLessThan(0.003);
    });
});

describe("a cutter that is an object of its own", () => {
    it("should be what a path is followed with, by itself or by name", () => {
        // Arrange
        const cell = cellWith(simulation, mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.spindle({}) }), { mechanism: tools.endMill({}), on: "robot", place: "holder" });
        const frame: Base.Frame = { origin: [1, 0.8, 0.1], normal: [0, -1, 0], direction: [1, 0, 0] };

        // Act
        const [own, named] = [{}, { object: "object", connector: "tcp" }].map(point => cells.program({ cell, steps: [cells.moveStep({ frame, ...point })] }));

        // Assert
        expect(own!.reached).toBe(true);
        expect(frameIn(cells.pose({ cell, motion: own!, time: own!.seconds }), "object: tcp").origin).toEqual(near(frame.origin, 5));
        expect(named).toEqual(own);
    });
});

describe("a program that starts at joint values", () => {
    it("should start there in a left-handed scene too, seen in the mirror", () => {
        // Arrange
        const mirrored = new SimulationService({ settings: () => ({ coordinateSystem: leftHanded }) });
        const values = [20, -70, 100, 10, 40, 5];
        const startOf = ({ cells: own, robots: arms }: SimulationService): Base.Point3 => {
            const cell = own.create({ objects: [own.object({ name: "robot", mechanism: arms.kuka({}) })] });
            const motion = own.program({ cell, values, steps: [own.waitStep({ seconds: 1 })] });
            return frameIn(own.pose({ cell, motion, time: 0 }), "robot: tool").origin;
        };

        // Act
        const [right, left] = [simulation, mirrored].map(startOf);

        // Assert
        const [x, y, z] = right!;
        expect(left).toEqual(near([x, y, -z]));
        expect(Math.abs(z)).toBeGreaterThan(0.1);
    });
});

describe("the speed of a program", () => {
    it.each([0.2, 0.5])("should be the most any tool point has on a straight way: %d meters a second", speed => {
        // Arrange
        const { cell } = toolCell(simulation);
        const seenFrom = { on: "part", place: "top" };
        const [start, end] = [EDGE[0]!, { ...EDGE[0]!, origin: [0.4, 0.3, 0.2] satisfies Base.Point3 }];

        // Act
        const program = cells.program({ cell, speed, turnSpeed: 720, steps: [cells.moveStep({ frame: start, ...seenFrom }), cells.moveStep({ frame: end, ...seenFrom, travel: Inputs.Simulation.cellTravelEnum.straight })] });

        // Assert
        const from = program.starts[1]!;
        const [count, seconds] = [500, program.seconds - from];
        const points = Array.from({ length: count + 1 }, (_, at) => frameIn(cells.pose({ cell, motion: program, time: from + seconds * at / count }), "spindle: tcp"));
        const fastest = Math.max(...points.slice(1).map((point, at) => distance(point, points[at]!) * count / seconds));
        expect(fastest).toBeGreaterThan(0.9 * speed);
        expect(fastest).toBeLessThan(1.02 * speed);
    });
});
