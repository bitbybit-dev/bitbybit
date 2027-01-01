import { describe, expect, it } from "vitest";
import { onFloor, toolCell } from "../../__test__/cells";
import { blockShape } from "../../__test__/collisions";
import { frameAt } from "../../__test__/mechanisms";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Cell = Inputs.Simulation.Cell;
type Mechanism = Inputs.Simulation.Mechanism;
type Report = Inputs.Simulation.CollisionReport;

const simulation = new SimulationService();
const { cells, collisions, mechanisms, robots, tools } = simulation;

const pairsOf = ({ pairs }: Report): string[] => pairs.map(({ first, second, touching }) => `${first} ${touching ? "touches" : "is near"} ${second}`);

const reportAt = async (cell: Cell, motion?: Inputs.Simulation.CellMotion, time = 0): Promise<Report> => await collisions.check({ poses: [cells.pose({ cell, ...(motion === undefined ? {} : { motion }), time })] });

const seenOver = async (cell: Cell, motion: Inputs.Simulation.CellMotion, [from, to]: readonly [number, number], step = 0.05): Promise<string[]> => {
    const times = Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, at) => from + at * step);
    const reports = await Promise.all(times.map(async time => await reportAt(cell, motion, time)));
    return [...new Set(reports.flatMap(pairsOf))];
};

const withoutWays = (motion: Inputs.Simulation.CellMotion): Inputs.Simulation.CellMotion => ({ ...motion, handovers: motion.handovers.map(({ begins: _begins, ends: _ends, ...handover }) => handover) });

const handling = (gripper: Mechanism, part: Partial<Inputs.Simulation.CellPartDto> = { height: 0.1 }): Cell => cells.create({
    objects: [
        cells.object({ name: "robot", mechanism: mechanisms.mount({ mechanism: robots.kuka({}), mounted: gripper }) }), cells.object({ name: "table", mechanism: cells.table({ length: 1, height: 0.5, frame: onFloor(1.1, 0, [-1, 0, 0]) }) }),
        cells.object({ name: "part", mechanism: cells.part({ length: 0.2, width: 0.08, ...part }), on: "table" }),
    ],
});

describe("what stands in a cell", () => {
    it("should not be compared with what it stands on, nor with anything else that stays where it is", async () => {
        // Arrange
        const table = cells.object({ name: "table", mechanism: cells.table({ length: 1, height: 0.5, columns: 2 }) });
        const part = (name: string, place: string): Inputs.Simulation.CellObject => cells.object({ name, mechanism: cells.part({ length: 0.6 }), on: "table", place });

        // Act
        const report = await reportAt(cells.create({ objects: [table, part("one", "place 1"), part("two", "place 2")] }));

        // Assert
        expect(report).toMatchObject({ pairs: [], unchecked: [] });
    });

    it("should be compared with a robot that moves, and named by its object when that is one piece", async () => {
        // Arrange
        const cell = handling(tools.gripper({}));
        const { frame } = cells.pose({ cell }).connectors.find(({ name }) => name === "part: grip")!;
        const motion = cells.program({ cell, steps: [cells.moveStep({ frame })] });

        // Act
        const report = await reportAt(cell, motion, motion.seconds);

        // Assert
        expect(pairsOf(report)).toEqual(["robot: left finger is near part", "robot: right finger is near part"]);
        expect(report.unchecked).toContain("robot: link 1");
    });
});

describe("a part that is taken and put down", () => {
    const cell = handling(tools.gripper({}));
    const program = cells.program({ cell, steps: [cells.takeStep({ object: "part" }), cells.waitStep({}), cells.putStep({ object: "part", on: "table", place: "place 1" })] });

    it("should touch fingers and table on the straight way to and from them, without a warning", async () => {
        // Act
        const [seen, held] = [await seenOver(cell, program, [0, program.seconds]), await reportAt(cell, program, program.starts[1])];

        // Assert
        expect(seen).toEqual([]);
        expect(pairsOf(held)).toEqual([]);
        expect(program.handovers).toEqual([
            { time: expect.any(Number), object: "part", on: "robot", place: "tcp", by: "grip", begins: expect.any(Number), ends: expect.any(Number) },
            { time: expect.any(Number), object: "part", on: "table", place: "place 1", by: "base", begins: expect.any(Number), ends: program.seconds },
        ]);
        expect(program.handovers.every(({ begins, time, ends }) => begins! < time && time < ends!)).toBe(true);
    });

    it("should pass without a warning when it is made of links fastened to each other", async () => {
        // Arrange
        const whole = cells.part({ length: 0.2, width: 0.08, height: 0.1 });
        const [link] = whole.links!;
        const half = (at: number): Inputs.Simulation.LinkShape => blockShape({ size: [0.2, 0.1, 0.04], at: [0, 0.05, at] });
        const glued = { ...whole, joints: [...whole.joints, mechanisms.joint({ name: "glue", type: Inputs.Simulation.jointTypeEnum.fastened, parent: link!.name, child: "lid", frame: frameAt([0, 0, 0]) })], links: [{ name: link!.name, shape: half(-0.02) }, { name: "lid", shape: half(0.02) }] };
        const { objects } = cell;
        const own = cells.create({ objects: [...objects.filter(({ name }) => name !== "part"), cells.object({ name: "part", mechanism: glued, on: "table" })] });
        const motion = cells.program({ cell: own, steps: [cells.takeStep({ object: "part" }), cells.putStep({ object: "part", on: "table", place: "place 1" })] });

        // Act
        const seen = await seenOver(own, motion, [0, motion.seconds]);

        // Assert
        expect(seen).toEqual([]);
    });

    it("should still be told when the hand itself comes near the table to take something thin", async () => {
        // Arrange
        const lifting = handling(tools.suctionCup({}), { height: 0.004, gripDepth: 0 });
        const taking = cells.program({ cell: lifting, steps: [cells.takeStep({ object: "part" })] });

        // Act
        const seen = await seenOver(lifting, taking, [0, taking.seconds]);

        // Assert
        expect(seen).toEqual(["robot: suction cup is near table"]);
    });

    it("should be told when nothing says that it is on its way", async () => {
        // Act
        const seen = await seenOver(cell, withoutWays(program), [0, program.seconds]);

        // Assert
        expect(seen).toEqual(["robot: left finger is near part", "robot: right finger is near part", "table is near part"]);
    });

    it("should say in its pose which place it passes, before and after it changes hands", () => {
        // Arrange
        const [{ time, begins, ends }] = program.handovers as [Inputs.Simulation.CellHandover];
        const passingAt = (at: number): unknown => cells.pose({ cell, motion: program, time: at }).objects.find(({ name }) => name === "part")!.passing;

        // Act
        const [before, to, from, after] = [begins! - 0.01, time - 0.01, time, ends! + 0.01].map(passingAt);

        // Assert
        expect([before, after]).toEqual([undefined, undefined]);
        expect([to, from]).toEqual([{ on: "robot", place: "tcp", by: "grip" }, { on: "table", place: "place 1", by: "base" }]);
    });

    it("should be compared with everything else while it is held", async () => {
        // Arrange
        const post = collisions.obstacle({ name: "post", mesh: blockMeshAt(cell, program) });

        // Act
        const report = await collisions.check({ poses: [cells.pose({ cell, motion: program, time: program.starts[1]! }), post] });

        // Assert
        expect(pairsOf(report)).toContain("part touches post");
    });
});

const blockMeshAt = (cell: Cell, program: Inputs.Simulation.CellProgram): Inputs.Base.IndexedMesh => {
    const { frame: { origin: [x, y, z] } } = cells.pose({ cell, motion: program, time: program.starts[1]! }).connectors.find(({ name }) => name === "part: base")!;
    return { positions: [x - 0.01, y - 1, z, x + 0.01, y - 1, z, x, y + 0.05, z], indices: [0, 1, 2] };
};

describe("a tool change", () => {
    const { cell, steps } = toolCell(simulation, { places: 5, waitsAt: "place 5" });
    const program = cells.program({ cell, steps: steps.slice(1, 3) });

    it("should let the plate sit in its fork and on the changer, and the changer come close to the fork", async () => {
        // Arrange
        const [put, take] = program.handovers as [Inputs.Simulation.CellHandover, Inputs.Simulation.CellHandover];

        // Act
        const [putting, taking] = [await seenOver(cell, program, [put.begins!, put.ends!]), await seenOver(cell, program, [take.begins!, take.ends!])];

        // Assert
        expect([putting, taking]).toEqual([[], []]);
    });

    it("should be told when the robot carries a tool into the rack on its way to its place", async () => {
        // Arrange
        const crowded = toolCell(simulation);
        const crossing = cells.program({ cell: crowded.cell, steps: crowded.steps.slice(1, 2) });

        // Act
        const seen = await seenOver(crowded.cell, crossing, [0, crossing.seconds]);

        // Assert
        expect(seen).toEqual(expect.arrayContaining(["rack touches spindle: spindle body", "spindle: spindle body is near gripper: changer plate"]));
    });
});

describe("a cutter in its spindle", () => {
    const spindle = tools.spindle({ cutter: tools.endMill({}) });
    const cartWith = (tool: Mechanism): Mechanism => mechanisms.mount({ mechanism: mechanisms.create({ joints: [mechanisms.joint({ name: "slide", type: Inputs.Simulation.jointTypeEnum.slider, child: "cart", frame: frameAt([0, 0, 0], [1, 0, 0]) })], connectors: [mechanisms.connector({ name: "tool", link: "cart", frame: frameAt([0, 0, 0]) })] }), mounted: tool });

    it("should not be near the housing it turns in, mounted or changed", async () => {
        // Arrange
        const changed = cells.create({ objects: [cells.object({ name: "robot", mechanism: cartWith(tools.spindle({})) }), cells.object({ name: "cutter", mechanism: tools.endMill({}), on: "robot", place: "holder" })] });

        // Act
        const [mounted, held] = [await collisions.check({ poses: [mechanisms.pose({ mechanism: cartWith(spindle) })] }), await reportAt(changed)];

        // Assert
        expect([mounted.pairs, held.pairs]).toEqual([[], []]);
    });

    it("should still be compared with a housing that a driven joint turns it in", async () => {
        // Arrange
        const driven = { ...spindle, joints: spindle.joints.map(({ passive: _passive, ...joint }) => joint) };

        // Act
        const { pairs } = await collisions.check({ poses: [mechanisms.pose({ mechanism: cartWith(driven) })] });

        // Assert
        expect(pairs).toEqual([expect.objectContaining({ first: "spindle body", second: "cutter" })]);
    });
});

describe("what the caller allows in a cell", () => {
    it("should go by the name of an object for all its links, by one link, and by the bare name of an add-on", async () => {
        // Arrange
        const cart = (name: string, x: number): Inputs.Simulation.CellObject => {
            const joints = [mechanisms.joint({ name: "slide", type: Inputs.Simulation.jointTypeEnum.slider, child: "bed", frame: frameAt([x, 0, 0], [1, 0, 0]) }), mechanisms.joint({ name: "turn", parent: "bed", child: "crane", frame: frameAt([x, 0, 5]) })];
            return cells.object({ name, mechanism: { joints, links: [{ name: "bed", shape: blockShape({ at: [x, 0, 0] }), addOns: [{ ...blockShape({ at: [x, 3, 0] }), name: "lamp" }] }, { name: "crane", shape: blockShape({ at: [x, 0, 5] }) }] } });
        };
        const poses = [cells.pose({ cell: cells.create({ objects: [cart("one", 0), cart("two", 0.5)] }) })];
        const allowing = async (first: string, second: string): Promise<string[]> => pairsOf(await collisions.check({ poses, allowed: [collisions.mayTouch({ first, second })] }));

        // Act
        const [all, link, lamp, own] = [await allowing("one", "two"), await allowing("one: bed", "two: bed"), await allowing("lamp", "two: lamp"), await allowing("one: bed", "one: crane")];

        // Assert
        expect(all).toEqual([]);
        expect(link).toEqual(["one: lamp touches two: lamp", "one: crane touches two: crane"]);
        expect(lamp).toEqual(["one: bed touches two: bed", "one: crane touches two: crane"]);
        expect(own).toHaveLength(3);
    });
});

describe("the ways of a handover", () => {
    const { cell, steps } = toolCell(simulation);
    const motion = cells.program({ cell, steps: steps.slice(1, 2) });

    it.each<[string, object, string]>([
        ["begins after it happens", { begins: motion.handovers[0]!.time + 1 }, "`handovers[0].begins` must be a number of seconds, 0 or more and not after `time`"], ["begins before the motion", { begins: -1 }, "`handovers[0].begins` must"],
        ["ends before it happens", { ends: motion.handovers[0]!.time - 1 }, "`handovers[0].ends` must be a number of seconds, not before `time`"], ["is no number", { ends: "soon" }, "`handovers[0].ends` must"],
    ])("should be refused when one %s", (_, wrong, message) => {
        expect(() => cells.pose({ cell, motion: { ...motion, handovers: [{ ...motion.handovers[0]!, ...wrong }] } })).toThrow(message);
    });
});
