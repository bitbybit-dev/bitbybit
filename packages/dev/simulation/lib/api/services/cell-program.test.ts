import { Base, Clock, InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { cellWith, EDGE, onFloor, toolCell } from "../../__test__/cells";
import type { CellNumbers, MadeCell } from "../../__test__/cells";
import { refusal } from "../../__test__/refusal";
import type * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Cell = Inputs.Simulation.Cell;
type Step = Inputs.Simulation.CellStep;
type Pose = Inputs.Simulation.CellPose;
type Program = Inputs.Simulation.CellProgram;

const { leftHanded } = Base.coordinateSystemEnum;
const simulation = new SimulationService();
const { cells, mechanisms, robots, tools } = simulation;

const made = toolCell(simulation);
const program = cells.program(made);

const near = (numbers: readonly number[], digits = 6): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const poseAt = (time: number, { cell }: Pick<MadeCell, "cell"> = made, motion: Program = program): Pose => cells.pose({ cell, motion, time });

const frameOf = ({ connectors }: Pose, name: string): Base.Frame => connectors.find(connector => connector.name === name)!.frame;

const nearFrame = ({ origin, normal, direction }: Base.Frame, digits = 5): unknown => ({ origin: near(origin, digits), normal: near(normal, digits), direction: near(direction, digits) });

const standOf = ({ objects }: Pose, name: string): string => {
    const { on, place } = objects.find(object => object.name === name)!;
    return `${place} of ${on}`;
};

const distance = (first: Base.Frame, second: Base.Frame): number => Math.hypot(...first.origin.map((at, axis) => at - second.origin[axis]!));

const timesOver = ({ seconds }: Program, count: number): number[] => Array.from({ length: count + 1 }, (_, at) => seconds * at / count);

const motionOf = ({ moves }: Program, object: string): Inputs.Simulation.MechanismMotion => moves.find(move => move.object === object)!.motion;

describe("a robot that mills, puts the spindle away, takes the gripper and moves the part", () => {
    it("should do every step and say how long it takes", () => {
        // Assert
        expect(program).toMatchObject({ reached: true, misses: [], message: expect.stringMatching(/^All 5 steps are done in \d+(\.\d+)? seconds\.$/) });
        expect(program.starts).toHaveLength(5);
        expect(program.starts[0]).toBe(0);
        expect([...program.starts].sort((first, second) => first - second)).toEqual(program.starts);
        expect(JSON.parse(JSON.stringify(program))).toEqual(program);
    });

    it("should have everything where the steps say in the end, and where it began at the start", () => {
        // Act
        const [start, end] = [0, program.seconds].map(time => poseAt(time));

        // Assert
        expect(["part", "spindle", "gripper"].map(name => standOf(start!, name))).toEqual(["place 1 of table", "tool of robot", "place 2 of rack"]);
        expect(["part", "spindle", "gripper"].map(name => standOf(end!, name))).toEqual(["place 2 of table", "place 1 of rack", "tool of robot"]);
        expect(frameOf(end!, "part: base")).toEqual(nearFrame(frameOf(end!, "table: place 2"), 9));
        expect(frameOf(end!, "spindle: seat")).toEqual(nearFrame(frameOf(end!, "rack: place 1"), 9));
    });

    it("should pass each object on without a jump", () => {
        // Act
        const jumps = program.handovers.map(({ time, object }) => {
            const [before, after] = [time - 1e-9, time].map(at => poseAt(at));
            const by = after!.connectors.filter(({ name }) => name.startsWith(`${object}: `)).map(({ name }) => name);
            return Math.max(...by.map(name => distance(frameOf(before!, name), frameOf(after!, name))));
        });

        // Assert
        expect(program.handovers.map(({ object, on, place }) => `${object} to ${place} of ${on}`)).toEqual(["spindle to place 1 of rack", "gripper to tool of robot", "part to tcp of gripper", "part to place 2 of table"]);
        expect(program.handovers.map(({ time, object }) => standOf(poseAt(time), object))).toEqual(program.handovers.map(({ on, place }) => `${place} of ${on}`));
        expect(Math.max(...jumps)).toBeLessThan(1e-5);
    });

    it("should never move anything faster than its joints and its speed allow", () => {
        // Arrange
        const count = 600;
        const poses = timesOver(program, count).map(time => poseAt(time));

        // Act
        const steps = ["robot: tool", "gripper: tcp", "part: top", "spindle: tcp"].map(name => Math.max(...poses.slice(1).map((pose, at) => distance(frameOf(pose, name), frameOf(poses[at]!, name)))));

        // Assert
        const { times, values } = motionOf(program, "robot");
        const turning = values.slice(1).flatMap((row, at) => (times[at + 1] === times[at] ? [] : row.map((value, joint) => Math.abs(value - values[at]![joint]!) / (times[at + 1]! - times[at]!))));
        expect(Math.max(...steps)).toBeLessThan(10 * program.seconds / count);
        expect(Math.max(...turning)).toBeLessThan(90.001);
    });

    it("should give the same scene at one moment however it is come to: forwards, backwards or at random", () => {
        // Arrange
        const clock = new Clock({ seconds: program.seconds });
        const live = cells.live({ cell: made.cell, motion: program, clock });
        const moments = timesOver(program, 40);
        const mixed = moments.map((_, at) => moments[at * 17 % moments.length]!);

        // Act
        const shown = [moments, [...moments].reverse(), mixed].map(order => new Map(order.map((time) => {
            clock.seek(time);
            return [time, live.value];
        })));

        // Assert
        for (const time of moments) {
            const expected = poseAt(time);
            shown.forEach(poses => { expect(poses.get(time)).toEqual(expected); });
        }
    });

    it("should follow the edge of the part with the tool point, ten centimeters a second", () => {
        // Arrange
        const parent = frameOf(poseAt(0), "part: top");
        const goals = EDGE.map(({ origin: [x, y] }) => [parent.origin[0] - x, parent.origin[1], parent.origin[2] + y]);
        const end = program.starts[1]!;
        const spread = (from: number, to: number, count: number): number[] => Array.from({ length: count + 1 }, (_, at) => from + (to - from) * at / count);
        const nearest = (goal: number[], times: number[]): { away: number; time: number } => times.map((time) => {
            const { origin } = frameOf(poseAt(time), "spindle: tcp");
            return { time, away: Math.hypot(...goal.map((at, axis) => at - origin[axis]!)) };
        }).reduce((best, pose) => (pose.away < best.away ? pose : best));

        // Act
        const reached = goals.map((goal) => {
            const { time } = nearest(goal, spread(0, end, 100));
            return nearest(goal, spread(Math.max(0, time - end / 100), Math.min(end, time + end / 100), 40));
        });

        // Assert
        expect(Math.max(...reached.map(({ away }) => away))).toBeLessThan(5e-4);
        expect([reached[1]!.time - reached[0]!.time, reached[2]!.time - reached[1]!.time]).toEqual([expect.closeTo(1.6, 1), expect.closeTo(0.4, 1)]);
    });

    it("should lift the gripper out of its fork to the front, no higher and no lower, and come to it from above", () => {
        // Arrange
        const [{ time }] = [program.handovers[1]!];
        const place = frameOf(poseAt(time), "rack: place 2");

        // Act
        const [before, after] = [[-0.62, -0.7, -0.75], [0.05, 0.15, 0.25]].map(moments => moments.map((at) => {
            const { origin } = frameOf(poseAt(time + at), "robot: tool");
            return origin.map((value, axis) => value - frameOf(poseAt(time), "robot: tool").origin[axis]!);
        }));

        // Assert
        const along = (moved: number[]): number => moved.reduce((sum, value, axis) => sum + value * place.direction[axis]!, 0);
        expect(before!.every(moved => Math.abs(along(moved)) < 1e-3 && moved[1]! >= -1e-6)).toBe(true);
        expect(before!.at(-1)![1]).toBeGreaterThan(0.005);
        expect(after!.every(moved => Math.abs(moved[1]!) < 1e-3 && along(moved) > 0)).toBe(true);
    });

    it("should bring the spindle into its fork from the front, no higher and no lower, and leave it upwards", () => {
        // Arrange
        const { time } = program.handovers[0]!;
        const place = frameOf(poseAt(time), "rack: place 1");
        const { origin: rest } = frameOf(poseAt(time), "robot: tool");

        // Act
        const [before, after] = [[-0.05, -0.15, -0.25], [0.7, 0.75, 0.8]].map(moments => moments.map(at => frameOf(poseAt(time + at), "robot: tool").origin.map((value, axis) => value - rest[axis]!)));

        // Assert
        const along = (moved: number[]): number => moved.reduce((sum, value, axis) => sum + value * place.direction[axis]!, 0);
        expect(before!.every(moved => Math.abs(moved[1]!) < 1e-3 && along(moved) > 0)).toBe(true);
        expect(after!.every(moved => Math.abs(along(moved)) < 1e-3 && moved[1]! > 0)).toBe(true);
    });

    it.each<[string, number, number]>([["wide open when they are closer together than the part is wide", 0.01, 0.1], ["as they are when they are wide enough", 0.045, 0.09]])("should come to the part with its fingers %s", (_, value, opening) => {
        // Arrange
        const steps = [...made.steps.slice(1, 3), cells.setStep({ object: "gripper", joint: "left finger", value }), ...made.steps.slice(3)];

        // Act
        const motion = cells.program({ cell: made.cell, steps });

        // Assert
        const [taken, left] = motion.handovers.slice(2);
        const { times, values } = motionOf(motion, "gripper");
        const widthAt = (time: number): number => 2 * values[times.reduce((last, at, index) => (at <= time + 1e-9 ? index : last), 0)]![0]!;
        expect([taken!.time - 0.6, taken!.time, left!.time, left!.time + 0.6].map(widthAt)).toEqual(near([opening, 0.08, 0.08, opening]));
    });

    it("should close its fingers on the part and open them again when it lets go", () => {
        // Arrange
        const [, , taken, left] = program.handovers;
        const fingers = motionOf(program, "gripper");
        const openAt = (time: number): number => mechanisms.pose({ mechanism: made.cell.objects[5]!.mechanism, values: simulation.motion.valuesAt({ mechanism: made.cell.objects[5]!.mechanism, motion: fingers, time }) }).values[0]!;

        // Act
        const widths = [taken!.time - 0.61, taken!.time, left!.time, left!.time + 0.61].map(time => 2 * openAt(time));

        // Assert
        expect(widths).toEqual(near([0.1, 0.08, 0.08, 0.1]));
    });
});

describe("a cell whose numbers change", () => {
    it.each<[string, CellNumbers]>([["a rack with more places", { places: 5, waitsAt: "place 3" }], ["places closer together", { spacing: 0.25 }], ["a rack further off", { rackAt: 1.15 }], ["the gripper at another place", { waitsAt: "place 3" }], ["the rack on the other side", { side: -1 }]])("should do the same steps in %s", (_, numbers) => {
        // Arrange
        const changed = toolCell(simulation, numbers);

        // Act
        const motion = cells.program(changed);

        // Assert
        const end = cells.pose({ cell: changed.cell, motion, time: motion.seconds });
        expect(motion.message).toMatch(/^All 5 steps are done/);
        expect(frameOf(end, "spindle: seat")).toEqual(nearFrame(frameOf(end, "rack: place 1"), 9));
        expect(standOf(end, "part")).toBe("place 2 of table");
    });

    it("should do the same in millimeters, as fast", () => {
        // Arrange
        const { cell, steps } = made;
        const objects = cell.objects.map(({ mechanism, ...object }) => ({ ...object, mechanism: mechanisms.toUnit({ mechanism, unit: Base.unitOfLengthEnum.millimetre }) }));
        const edge = EDGE.map(({ origin, ...frame }) => ({ ...frame, origin: origin.map(at => at * 1000) as Base.Point3 }));

        // Act
        const larger = cells.program({ cell: cells.create({ objects }), steps: [cells.followStep({ frames: edge, on: "part", place: "top" }), ...steps.slice(1)] });

        // Assert
        expect(larger.message).toBe(program.message);
        expect(larger.seconds).toBeCloseTo(program.seconds, 3);
        expect(motionOf(larger, "robot").values.at(-1)).toEqual(near(motionOf(program, "robot").values.at(-1)!, 3));
    });

    it("should move the same way in a left-handed scene that looks the same", () => {
        // Arrange
        const mirrored = new SimulationService({ settings: () => ({ coordinateSystem: leftHanded }) });
        const other = toolCell(mirrored, { side: -1 });
        const [steps, seen] = [made.steps.slice(1), cells.moveStep({ frame: { origin: [0.05, 0.03, -0.1], normal: [0, 0, -1], direction: [0, 1, 0] }, on: "table", place: "place 1" })];

        // Act
        const [here, there] = [cells.program({ cell: made.cell, steps: [...steps, seen] }), mirrored.cells.program({ cell: other.cell, steps: [...steps, seen] })];

        // Assert
        const moments = timesOver(here, 25);
        const [right, left] = [moments.map(time => frameOf(poseAt(time, made, here), "robot: tool").origin), moments.map(time => frameOf(mirrored.cells.pose({ cell: other.cell, motion: there, time }), "robot: tool").origin)];
        expect(there.seconds).toBeCloseTo(here.seconds, 6);
        expect(motionOf(there, "robot").values.at(-1)).toEqual(near(motionOf(here, "robot").values.at(-1)!, 5));
        expect(left.map(([x, y, z]) => [x, y, -z])).toEqual(right.map(origin => near(origin, 5)));
    });

    it("should end where a tool is out of reach, leave it there, and say so", () => {
        // Arrange
        const far = toolCell(simulation, { rackAt: 6 });

        // Act
        const motion = cells.program(far);

        // Assert
        const end = cells.pose({ cell: far.cell, motion, time: motion.seconds });
        expect(motion.reached).toBe(false);
        expect(motion.message).toMatch(/^Step 2 does not get where it should, at .* seconds: Stopped .* away.*more places on the way are not reached\. The program ends there\.$/);
        expect(motion.starts).toHaveLength(2);
        expect(motion.handovers).toEqual([]);
        expect(standOf(end, "spindle")).toBe("tool of robot");
        expect(motion.misses.every(({ step }) => step === 1)).toBe(true);
    });
});

describe("what a robot cannot reach", () => {
    it("should end the program at a take, with the object where it stood", () => {
        // Arrange
        const objects = made.cell.objects.map(object => (object.name === "table" ? { ...object, mechanism: cells.table({ height: 0.5, frame: onFloor(5, 0, [-1, 0, 0]) }) } : object));
        const cell = cells.create({ objects });

        // Act
        const motion = cells.program({ cell, steps: made.steps.slice(1) });

        // Assert
        expect(motion).toMatchObject({ reached: false, message: expect.stringMatching(/^Step 3 does not get where it should.*The program ends there\.$/) });
        expect(motion.starts).toHaveLength(3);
        expect(motion.handovers.map(({ object }) => object)).toEqual(["spindle", "gripper"]);
        expect(standOf(poseAt(motion.seconds, { cell }, motion), "part")).toBe("place 1 of table");
    });

    it("should be told of a move, and the program go on", () => {
        // Act
        const motion = cells.program({ cell: made.cell, steps: [cells.moveStep({ frame: { origin: [9, 1, 0], normal: [1, 0, 0], direction: [0, 1, 0] } }), cells.waitStep({ seconds: 1 })] });

        // Assert
        expect(motion).toMatchObject({ reached: false, misses: [{ step: 0 }] });
        expect(motion.starts).toHaveLength(2);
        expect(motion.message).not.toContain("The program ends there");
    });

    it.each([[1, /[^.]\.$/, "more"], [2, / 1 more place on the way is not reached\.$/, "places"], [3, / 2 more places on the way are not reached\.$/, "is not"]])("should be counted after the first one: %i moves", (count, told, untold) => {
        // Arrange
        const away = cells.moveStep({ frame: { origin: [9, 1, 0], normal: [1, 0, 0], direction: [0, 1, 0] } });

        // Act
        const { message, misses } = cells.program({ cell: made.cell, steps: Array.from({ length: count }, () => away) });

        // Assert
        expect(misses).toHaveLength(count);
        expect(message).toMatch(/^Step 1 does not get where it should, at /);
        expect(message).toMatch(told);
        expect(message).not.toContain(untold);
    });
});

describe("a program in which nothing has to move", () => {
    const start = [10, -80, 100, 0, 60, 0];

    it.each<[string, Step, object, number]>([
        ["the robot is there already", cells.moveStep({ values: poseAt(0).values.slice(0, 6) }), {}, 0], ["the robot is told to start there", cells.moveStep({ values: start }), { values: start }, 1],
        ["the joint has the value already", cells.setStep({ object: "gripper", joint: "left finger", value: 0.05 }), {}, 0],
    ])("should still be one that a clock can play: %s", (_, step, inputs, moves) => {
        // Act
        const motion = cells.program({ cell: made.cell, steps: [step], ...inputs });

        // Assert
        const live = cells.live({ cell: made.cell, motion, clock: new Clock({ seconds: motion.seconds, loops: true, playing: true }) });
        live.clock.advance(16);
        expect(motion).toMatchObject({ reached: true, seconds: 0.001, handovers: [] });
        expect(motion.moves).toHaveLength(moves);
        expect(live.value).toEqual(poseAt(0, made, motion));
    });
});

describe("a part that stands on nothing", () => {
    const grippers: [string, (tool: Inputs.Simulation.Mechanism) => Inputs.Simulation.Mechanism, number[]][] = [
        ["whose fingers open as their value grows", tool => tool, [0.01, 0.05, 0.02]],
        ["whose fingers open as the values of its table grow", tool => ({ ...tool, connectors: tool.connectors!.map(own => (own.name === "tcp" ? { ...own, fingers: { joint: "left finger", table: [[0, 0], [0.1, 0.05]] } } : own)) }), [0.01, 0.05, 0.02]],
        ["whose fingers open as it falls", tool => ({ ...tool, connectors: tool.connectors!.map(own => (own.name === "tcp" ? { ...own, fingers: { joint: "left finger", ratio: -1 / 2, shift: 0.05 } } : own)) }), [0.04, 0, 0.03]],
    ];

    it.each(grippers)("should be taken where it lies, and lifted, by a gripper %s", (_, changed, [narrow, opened, closed]) => {
        // Arrange
        const mounted = changed(tools.gripper({}));
        const robot = cells.object({ name: "robot", mechanism: mechanisms.mount({ mechanism: robots.kuka({}), mounted }) });
        const cell = cells.create({ objects: [robot, cells.object({ name: "part", mechanism: cells.part({ width: 0.04, height: 0.1, frame: onFloor(1, 0.1, [1, 0, 0]) }) })] });

        // Act
        const motion = cells.program({ cell, steps: [cells.setStep({ object: "robot", joint: "left finger", value: narrow! }), cells.takeStep({ object: "part", distance: 0.2 })] });

        // Assert
        const { time } = motion.handovers[0]!;
        const fingersAt = (at: number): number => poseAt(at, { cell }, motion).values.at(-1)!;
        expect(motion.message).toMatch(/^All 2 steps are done/);
        expect([time - 0.6, time].map(fingersAt)).toEqual(near([opened!, closed!], 5));
        expect(frameOf(poseAt(time, { cell }, motion), "part: base").origin).toEqual(near([1, 0, 0.1], 5));
        expect(frameOf(poseAt(motion.seconds, { cell }, motion), "part: base").origin).toEqual(near([1, 0.2, 0.1], 4));
    });
});

describe("a robot that stands on something", () => {
    it.each<[string, Base.Vector3]>([["a pedestal", [1, 0, 0]], ["a turned pedestal", [0.8, 0, -0.6]]])("should do the same as one made to stand there: %s", (_, direction) => {
        // Arrange
        const at = onFloor(0.1, 0.05, direction);
        const others = made.cell.objects.filter(object => object.name !== "robot");
        const arm = (frame?: Base.Frame): Inputs.Simulation.Mechanism => mechanisms.mount({ mechanism: robots.kuka(frame === undefined ? {} : { frame }), mounted: tools.changer({}) });
        const stands = cells.create({ objects: [cells.object({ name: "pedestal", mechanism: cells.pedestal({ height: 0.3, frame: at }) }), cells.object({ name: "robot", mechanism: arm(), on: "pedestal" }), ...others] });
        const placed = cells.create({ objects: [cells.object({ name: "robot", mechanism: arm({ ...at, origin: [0.1, 0.3, 0.05] }) }), ...others] });

        // Act
        const [on, there] = [stands, placed].map(cell => cells.program({ cell, robot: "robot", steps: made.steps }));

        // Assert
        expect(on!.message).toMatch(/^All 5 steps are done/);
        expect(on!.seconds).toBeCloseTo(there!.seconds, 6);
        expect(motionOf(on!, "robot").values.at(-1)).toEqual(near(motionOf(there!, "robot").values.at(-1)!, 5));
        expect(standOf(poseAt(on!.seconds, { cell: stands }, on), "robot")).toBe("top of pedestal");
    });
});

describe("a spindle that changes its cutters", () => {
    const cutterCell = (fits = "HSK-F63"): Cell => cells.create({
        objects: [
            cells.object({ name: "robot", mechanism: mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.spindle({ angle: 0 }) }) }),
            cells.object({ name: "rack", mechanism: cells.cutterRack({ places: 4, frame: onFloor(0.9, 0, [-1, 0, 0]) }) }),
            cells.object({ name: "rough", mechanism: tools.endMill({ diameter: 0.02 }), on: "robot", place: "holder" }),
            cells.object({ name: "fine", mechanism: tools.endMill({ diameter: 0.006, fits }), on: "rack", place: "place 3" }),
        ],
    });

    it("should put one away and take the next, and end with its tool point", () => {
        // Arrange
        const cell = cutterCell();

        // Act
        const motion = cells.program({ cell, steps: [cells.putStep({ object: "rough", on: "rack" }), cells.takeStep({ object: "fine" })] });

        // Assert
        const end = cells.pose({ cell, motion, time: motion.seconds });
        expect(motion.message).toMatch(/^All 2 steps are done/);
        expect([standOf(end, "rough"), standOf(end, "fine")]).toEqual(["place 1 of rack", "holder of robot"]);
        expect(frameOf(end, "fine: base")).toEqual(nearFrame(frameOf(end, "robot: holder"), 9));
    });

    it("should refuse a cutter in another holder before anything plays, and name both", () => {
        // Act
        const refused = refusal(() => cells.program({ cell: cutterCell("ISO 30"), steps: [cells.putStep({ object: "rough", on: "rack" }), cells.takeStep({ object: "fine" })] }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property: "steps", message: "`steps[1].object` does not fit: `base` of `fine` fits `ISO 30`, and `holder` of `robot` `HSK-F63`." });
    });
});

describe("a turntable in a cell", () => {
    const turning = cells.create({
        objects: [
            cells.object({ name: "robot", mechanism: mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.gripper({}) }) }), cells.object({ name: "turntable", mechanism: robots.turntable({ frame: onFloor(1.1, 0, [1, 0, 0]) }) }),
            cells.object({ name: "tray", mechanism: cells.table({ length: 0.5, width: 0.3, height: 0.1, columns: 2 }), on: "turntable", place: "table" }), cells.object({ name: "part", mechanism: cells.part({ width: 0.05 }), on: "tray", place: "place 2" }),
        ],
    });

    it("should carry what stands on it, for the robot to take where it has come to", () => {
        // Arrange
        const steps = [cells.setStep({ value: 90 }), cells.waitStep({ seconds: 0.5 }), cells.takeStep({ object: "part" })];

        // Act
        const motion = cells.program({ cell: turning, steps });

        // Assert
        const [start, turned] = [0, motion.starts[1]!].map(time => frameOf(cells.pose({ cell: turning, motion, time }), "part: base").origin);
        expect(motion.reached).toBe(true);
        expect(motion.starts[2]! - motion.starts[1]!).toBeCloseTo(0.5, 9);
        expect(start).toEqual(near([1.1, start![1], start![2]]));
        expect(Math.abs(start![2])).toBeCloseTo(0.125, 6);
        expect(Math.abs(turned![0] - 1.1)).toBeCloseTo(0.125, 6);
        expect(turned![2]).toBeCloseTo(0, 6);
        expect(motion.handovers).toMatchObject([{ object: "part", on: "robot", place: "tcp", by: "grip" }]);
    });

    it("should take as long as it is told to", () => {
        // Act
        const [own, told] = [undefined, 5].map(seconds => cells.program({ cell: turning, steps: [cells.setStep({ value: 90, ...(seconds === undefined ? {} : { seconds }) })] }).seconds);

        // Assert
        expect(own).toBeCloseTo(Math.PI / 2, 6);
        expect(told).toBeCloseTo(5, 9);
    });
});

describe("a move", () => {
    const goal: Base.Frame = { origin: [1, 0.9, 0.2], normal: [0, -1, 0], direction: [1, 0, 0] };

    it("should bring the tool point to a frame, by the joints or straight", () => {
        // Arrange
        const high: Base.Frame = { ...goal, origin: [1, 1.2, -0.3] };

        // Act
        const motion = cells.program({ cell: made.cell, steps: [cells.moveStep({ frame: goal }), cells.moveStep({ frame: high, travel: "straight" as Inputs.Simulation.cellTravelEnum })] });

        // Assert
        const [there, end] = [motion.starts[1]!, motion.seconds].map(time => frameOf(poseAt(time, made, motion), "spindle: tcp"));
        const away = timesOver(motion, 300).filter(time => time > motion.starts[1]!).map((time) => {
            const { origin } = frameOf(poseAt(time, made, motion), "spindle: tcp");
            const share = (origin[1] - 0.9) / 0.3;
            return Math.abs(origin[2] - (0.2 - 0.5 * share)) + Math.abs(origin[0] - 1);
        });
        expect([there!.origin, end!.origin]).toEqual([near(goal.origin, 5), near(high.origin, 5)]);
        expect(Math.max(...away)).toBeLessThan(1e-3);
    });

    it("should go straight no faster than the joints may turn, however fast the tool point may go", () => {
        // Act
        const motion = cells.program({ cell: made.cell, speed: 50, turnSpeed: 30, steps: [cells.moveStep({ frame: goal }), cells.moveStep({ frame: { ...goal, origin: [1, 1.3, -0.5] }, travel: "straight" as Inputs.Simulation.cellTravelEnum })] });

        // Assert
        const { times, values } = motionOf(motion, "robot");
        const turning = values.slice(1).flatMap((row, at) => (times[at + 1] === times[at] ? [] : row.map((value, joint) => Math.abs(value - values[at]![joint]!) / (times[at + 1]! - times[at]!))));
        expect(motion.reached).toBe(true);
        expect(Math.max(...turning)).toBeLessThan(30.001);
        expect(motion.seconds).toBeGreaterThan(motion.starts[1]!);
    });

    it("should bring the robot to joint values from where it is told to start", () => {
        // Arrange
        const [from, to] = [[10, -80, 100, 0, 60, 0], [-20, -60, 80, 10, 40, 30]];

        // Act
        const motion = cells.program({ cell: made.cell, values: from, steps: [cells.moveStep({ values: to })] });

        // Assert
        const { values } = motionOf(motion, "robot");
        expect([values[0], values.at(-1)]).toEqual([from, to]);
        expect(motion.moves).toHaveLength(1);
        expect(motion.seconds).toBeCloseTo(Math.PI / 2 * 30 / 90, 6);
    });

    it("should bring a connector of what the robot holds, named by hand", () => {
        // Act
        const motion = cells.program({ cell: made.cell, steps: [cells.moveStep({ frame: goal, object: "robot", connector: "tool" })] });

        // Assert
        expect(frameOf(poseAt(motion.seconds, made, motion), "robot: tool").origin).toEqual(near(goal.origin, 5));
    });
});

describe("a program that cannot be", () => {
    const { putStep, takeStep, moveStep, setStep, followStep } = { putStep: cells.putStep.bind(cells), takeStep: cells.takeStep.bind(cells), moveStep: cells.moveStep.bind(cells), setStep: cells.setStep.bind(cells), followStep: cells.followStep.bind(cells) };

    it.each<[string, () => Step[], string]>([
        ["a taken place", () => [putStep({ object: "spindle", on: "rack", place: "place 2" })], "`steps[0].place` is taken: `gripper` is at `place 2` of `rack`"],
        ["a tool held already", () => [takeStep({ object: "spindle" })], "`steps[0].object` names `spindle`, which the robot holds already"],
        ["a second tool on a full changer", () => [takeStep({ object: "gripper", hand: "tool" })], "`steps[0].hand` names `tool` of `robot`, which holds `spindle`"],
        ["a tool with no hand for it", () => [putStep({ object: "spindle", on: "rack" }), takeStep({ object: "gripper" }), takeStep({ object: "part" }), takeStep({ object: "spindle" })], "`steps[3].object` cannot be taken: the robot holds `part`, which has nothing to take it with; put that down first"],
        ["a spindle between fingers", () => [putStep({ object: "spindle", on: "rack" }), takeStep({ object: "gripper" }), takeStep({ object: "spindle" })], "`steps[2].object` does not fit: `base` of `spindle` fits `tool changer`, and `tcp` of `gripper` nothing by name"],
        ["a tool in the wrong hand", () => [putStep({ object: "spindle", on: "rack" }), takeStep({ object: "part" })], "`steps[1].object` does not fit: `grip` of `part` fits nothing by name, and `tool` of `robot` `tool changer`"],
        ["an object not held", () => [putStep({ object: "part", on: "table", place: "place 2" })], "`steps[0].object` names `part`, which the robot does not hold at this step"],
        ["an object put on the robot", () => [putStep({ object: "spindle", on: "robot", place: "base" })], "`steps[0].on` names `robot`, which is the robot or something it holds"],
        ["an object nobody knows", () => [takeStep({ object: "saw" })], "`steps[0].object` names `saw`, which is no object of the cell"],
        ["the robot itself", () => [takeStep({ object: "robot" })], "`steps[0].object` names the robot itself"],
        ["a hand it does not have", () => [takeStep({ object: "gripper", hand: "claw" })], "`steps[0].hand` names `claw`, which is no connector of the robot or of what it holds"],
        ["a point it does not hold", () => [moveStep({ frame: EDGE[0]!, object: "gripper" })], "`steps[0].object` names `gripper`, which the robot does not hold at this step"],
        ["a place without its object", () => [followStep({ frames: EDGE, place: "top" })], "`steps[0].place` needs `on`, the object the frames are seen from"],
        ["too few joint values", () => [moveStep({ values: [1, 2] })], "`steps[0].values` holds 2 numbers; `robot` has 6 joint values"],
        ["a joint of an object nobody knows", () => [setStep({ object: "saw" })], "`steps[0].object` names `saw`, which is no object of the cell"],
        ["a joint nobody has", () => [setStep({ object: "gripper", joint: "thumb" })], "`steps[0].joint` names `thumb`, which is no joint of `gripper` with a value: it has `left finger`"],
        ["a joint beyond its limit", () => [setStep({ object: "gripper", joint: "left finger", value: 0.2 })], "`steps[0].value` is 0.2, and `left finger` goes from 0 to 0.05"],
        ["a joint of an object without any", () => [setStep({ object: "table", joint: "leg" })], "`steps[0].joint` names `leg`, which is no joint of `table` with a value: it has none"],
        ["frames seen from nothing known", () => [followStep({ frames: EDGE, on: "saw" })], "`steps[0].on` names `saw`, which is no object of the cell"],
        ["frames seen from a place nobody has", () => [followStep({ frames: EDGE, on: "part", place: "side" })], "`steps[0].place` names `side`, which is no connector of `part`: it has `base`, `grip` and `top`"],
        ["a move of an object nobody knows", () => [moveStep({ frame: EDGE[0]!, object: "saw" })], "`steps[0].object` names `saw`, which is no object of the cell"],
        ["a move of a point nobody has", () => [moveStep({ frame: EDGE[0]!, connector: "nose" })], "`steps[0].connector` names `nose`, which is no connector of `robot`: it has `base` and `tool`"],
        ["joint values that are words", () => [moveStep({ values: ["a"] as never })], "`steps[0].values` must be a list of finite numbers"],
        ["a path that goes nowhere", () => [followStep({ frames: [EDGE[0]!, EDGE[0]!], on: "part", place: "top" })], "`steps[0].frames` needs at least two places that differ"],
    ])("should be refused in words before it plays: %s", (_, steps, message) => {
        // Act
        const refused = refusal(() => cells.program({ cell: made.cell, steps: steps() }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ message: expect.stringContaining(message) });
    });

    it("should not take what the robot stands on", () => {
        // Arrange
        const stands = cells.create({ objects: [cells.object({ name: "pedestal", mechanism: cells.pedestal({}) }), ...made.cell.objects.map(object => (object.name === "robot" ? { ...object, on: "pedestal" } : object))] });

        // Act
        const refused = refusal(() => cells.program({ cell: stands, steps: [takeStep({ object: "pedestal" })] }));

        // Assert
        expect(refused).toMatchObject({ property: "steps", message: "`steps[0].object` names `pedestal`, which the robot stands on." });
    });

    it("should not set a joint with more than one value", () => {
        // Arrange
        const post: Inputs.Simulation.Mechanism = { joints: [{ name: "post", type: "cylindrical", child: "arm", frame: onFloor(3, 0, [1, 0, 0]) }] };
        const cell = cells.create({ objects: [made.cell.objects[0]!, cells.object({ name: "lift", mechanism: post })] });

        // Act
        const refused = refusal(() => cells.program({ cell, steps: [setStep({ object: "lift", joint: "post" })] }));

        // Assert
        expect(refused).toMatchObject({ property: "steps", message: "`steps[0].joint` names `post`, which has more than one value; only joints with one are set." });
    });

    it("should say when a part is too wide for the fingers", () => {
        // Arrange
        const wide = cells.create({ objects: made.cell.objects.map(object => (object.name === "part" ? { ...object, mechanism: cells.part({ width: 0.12, height: 0.1 }) } : object)) });

        // Act
        const refused = refusal(() => cells.program({ cell: wide, steps: made.steps }));

        // Assert
        expect(refused).toMatchObject({ property: "steps", message: "`steps[3].object` is 0.12 wide at `grip`, which the fingers of `gripper` do not close on." });
    });

    it("should say when a part is too thin for fingers that stop before they meet", () => {
        // Arrange
        const gripper = tools.gripper({});
        const stopping = { ...gripper, joints: gripper.joints.map(joint => (joint.name === "left finger" ? { ...joint, limits: { offset: [0.01, 0.05] as [number, number] } } : joint)) };
        const cell = cellWith(simulation, mechanisms.mount({ mechanism: robots.kuka({}), mounted: stopping }), { mechanism: cells.part({ width: 0.015, height: 0.1, frame: onFloor(1, 0.1, [1, 0, 0]) }) });

        // Act
        const refused = refusal(() => cells.program({ cell, steps: [cells.takeStep({ object: "object" })] }));

        // Assert
        expect(refused).toMatchObject({ property: "steps", message: "`steps[0].object` is 0.015 wide at `grip`, which the fingers of `robot` do not close on." });
    });

    it.each<[string, object, string]>([["no steps", { steps: [] }, "steps"], ["a robot nobody has", { robot: "arm" }, "robot"], ["a robot that does not move", { robot: "rack" }, "robot"], ["no speed", { speed: 0 }, "speed"], ["a wrong start", { values: [1] }, "values"], ["a start in words", { values: "home" }, "values"], ["no time to change", { changeSeconds: -1 }, "changeSeconds"]])("should name the input: %s", (_, inputs, property) => {
        // Act
        const refused = refusal(() => cells.program({ ...made, ...inputs }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property });
    });
});

describe("a cell that plays", () => {
    it("should stand still before the start and after the end, or start over when it loops", () => {
        // Act
        const [early, start, late, end] = [-3, 0, program.seconds + 4, program.seconds].map(time => poseAt(time));
        const [again, last] = [program.seconds + 4, program.seconds].map(time => cells.pose({ cell: made.cell, motion: program, time, loops: true }));

        // Assert
        expect(early).toEqual(start);
        expect(late).toEqual(end);
        expect(again).toEqual(poseAt(4));
        expect(last).toEqual(end);
    });

    it("should follow its clock and tell who watches", () => {
        // Arrange
        const clock = new Clock({ seconds: program.seconds, loops: true, playing: true });
        const live = cells.live({ cell: made.cell, motion: program, clock });
        const seen: Pose[] = [];
        const leave = live.subscribe(() => { seen.push(live.pose); });

        // Act
        clock.advance(2000);
        clock.advance(500);
        leave();
        clock.advance(500);

        // Assert
        expect(seen).toEqual([poseAt(2), poseAt(2.5)]);
        expect(live.clock).toBe(clock);
        expect(live.value).toBe(live.value);
    });

    it("should not follow changes made to the cell or the motion afterwards", () => {
        // Arrange
        const [cell, motion] = structuredClone([made.cell, program]);
        const live = cells.live({ cell, motion, clock: new Clock({ seconds: motion.seconds }) });

        // Act
        motion.handovers.length = 0;
        cell.objects.length = 1;
        live.clock.seek(program.seconds);

        // Assert
        expect(live.value).toEqual(poseAt(program.seconds));
    });

    it.each<[string, (motion: Program) => unknown, string]>([
        ["nothing", () => 7, "it must be a motion as `cells.program` returns it"], ["a later format", motion => ({ ...motion, schemaVersion: 2 }), "`schemaVersion` is 2"], ["no length", motion => ({ ...motion, seconds: 0 }), "`seconds` must be"],
        ["an object nobody knows", motion => ({ ...motion, handovers: [{ ...motion.handovers[0]!, object: "saw" }] }), "`handovers[0].object` names `saw`"], ["handovers out of order", motion => ({ ...motion, handovers: [...motion.handovers].reverse() }), "`handovers[1].time` is before the handover ahead of it"],
        ["a taken place", motion => ({ ...motion, handovers: [{ ...motion.handovers[0]!, place: "place 2" }] }), "`handovers[0].place` is taken"], ["two moves of one object", motion => ({ ...motion, moves: [motion.moves[0]!, motion.moves[0]!] }), "`moves[1].object` is `robot`, which another move moves already"],
        ["values of another robot", motion => ({ ...motion, moves: [{ object: "robot", motion: { times: [0, 1], values: [[1], [2]] } }] }), "`moves[0].motion.values[0]` holds 1 of 6 joint values"],
        ["a move of an object nobody knows", motion => ({ ...motion, moves: [{ ...motion.moves[0]!, object: "saw" }] }), "`moves[0].object` names `saw`"], ["a move that is none", motion => ({ ...motion, moves: [{ object: "robot", motion: 7 }] }), "`moves[0].motion` must be a motion as the methods of `motion` return it"],
    ])("should refuse a motion with %s", (_, wrong, message) => {
        // Act
        const refused = refusal(() => cells.pose({ cell: made.cell, motion: wrong(program) as Program }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property: "motion", message: expect.stringContaining(message) });
    });

    it.each<[string, () => unknown, string]>([["a time that is none", () => cells.pose({ cell: made.cell, time: Number.NaN }), "time"], ["a clock that is none", () => cells.live({ cell: made.cell, clock: 7 as never }), "clock"]])("should name what is wrong with %s", (_, act, property) => {
        // Act
        const refused = refusal(act);

        // Assert
        expect(refused).toMatchObject({ name: "InputError", property });
    });
});
