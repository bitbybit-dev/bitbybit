import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { FOUR_BAR, frameAt, GRIPPER, LAMP, SIX_AXIS_ARM, TWO_LINKS } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { base } from "../../kinematics/geometry";
import { Simulation } from "../inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, motion } = new SimulationService();
const DOWN: Base.Vector3 = [0, 0, -1];
const HUMANOID = new SimulationService().robots.humanoid({});

const placeAt = (mechanism: Simulation.Mechanism, own: Simulation.MechanismMotion, connector: string, time: number): Base.Frame => {
    const pose = mechanisms.pose({ mechanism, values: motion.valuesAt({ mechanism, motion: own, time }) });
    return pose.connectors.find(({ name }) => name === connector)!.frame;
};

const distance = (startPoint: Base.Point3, endPoint: Base.Point3): number => base.point.distance({ startPoint, endPoint });

const between = (times: readonly number[]): number[] => times.slice(1).map((time, at) => (time + times[at]!) / 2);

const backAndForth = <T>(places: readonly [T, T], count: number): T[] => Array.from({ length: count }, (_, at) => places[at % 2 === 0 ? 0 : 1]);

const plotter = (head: Pick<Simulation.JointDto, "type" | "frame">): Simulation.Mechanism => {
    const slider = (name: string, normal: Base.Vector3, child: string, parent?: string): Simulation.MechanismJoint =>
        mechanisms.joint({ name, type: Simulation.jointTypeEnum.slider, child, frame: frameAt([0, 0, 0], normal), ...(parent === undefined ? {} : { parent }) });
    return mechanisms.create({
        joints: [slider("along", [1, 0, 0], "bridge"), slider("across", [0, 1, 0], "carriage", "bridge"), mechanisms.joint({ name: "head", parent: "carriage", child: "pen", ...head })],
        connectors: [mechanisms.connector({ name: "tip", link: "pen", frame: frameAt([0, 0, -50]) })],
    });
};

describe("motion.create", () => {
    it("should share the poses out evenly over the seconds", () => {
        // Act
        const made = motion.create({ values: [[0, 0], [60, -40], [0, 0]], seconds: 4 });

        // Assert
        expect(made).toEqual({ schemaVersion: 1, times: [0, 2, 4], values: [[0, 0], [60, -40], [0, 0]] });
    });

    it("should keep the times it is given and take 5 seconds without any", () => {
        // Act
        const made = [motion.create({ values: [[1], [2]], times: [1, 3] }), motion.create({ values: [[1], [2]] })].map(({ times }) => times);

        // Assert
        expect(made).toEqual([[1, 3], [0, 5]]);
    });

    it.each<[string, Simulation.CreateMotionDto, string]>([
        ["values", { values: [[1]] }, "at least two poses"],
        ["values", { values: [[1], [NaN]] }, "`values[1]` must be a list of finite numbers"],
        ["values", { values: [[1, 2], [1]] }, "`values[1]` holds 1 of 2 joint values"],
        ["values", { values: JSON.parse("[1, [2]]") }, "`values[0]` must be a list of finite numbers"],
        ["seconds", { values: [[1], [2]], seconds: 0 }, "above 0"],
        ["times", { values: [[1], [2]], times: [0] }, "holds 1 for 2 in `values`"],
        ["times", { values: [[1], [2]], times: [2, 1] }, "never go back"],
        ["times", { values: [[1], [2]], times: [-1, 1] }, "start at 0 or later"],
        ["times", { values: [[1], [2]], times: [0, 0] }, "end later than 0"],
        ["times", { values: [[1], [2]], times: [0, NaN] }, "list of finite numbers"],
    ])("should refuse `%s` that make no motion", (property, inputs, message) => {
        // Act
        const refused = refusal(() => motion.create(inputs));

        // Assert
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });
});

describe("motion.create and what it is given", () => {
    it("should not share its lists with the caller", () => {
        // Arrange
        const [values, times] = [[[0], [60]], [0, 2]];
        const made = motion.create({ values, times });

        // Act
        values[1]![0] = 99;
        times[1] = 99;

        // Assert
        expect(made).toEqual({ schemaVersion: 1, times: [0, 2], values: [[0], [60]] });
    });
});

describe("motion.valuesAt", () => {
    const swing = motion.create({ values: [[0, 0], [60, -40], [20, 0]], times: [1, 2, 4] });

    it("should change every value evenly between two times and stand still outside them", () => {
        // Act
        const values = [0, 1, 1.5, 2, 3, 4, 9].map(time => motion.valuesAt({ mechanism: TWO_LINKS, motion: swing, time }));

        // Assert
        expect(values).toEqual([[0, 0], [0, 0], [30, -20], [60, -40], [40, -20], [20, 0], [20, 0]]);
    });

    it("should jump where two poses share a time", () => {
        // Arrange
        const jump = motion.create({ values: [[0, 0], [10, 0], [50, 0], [60, 0]], times: [0, 1, 1, 2] });

        // Act
        const values = [0.5, 1, 1.5].map(time => motion.valuesAt({ mechanism: TWO_LINKS, motion: jump, time })[0]);

        // Assert
        expect(values).toEqual([5, 50, 55]);
    });

    it("should take a ball joint the shorter way round, about one axis at an even pace", () => {
        // Arrange
        const [first, second] = [170, -170].map(turnX => mechanisms.inspect({ mechanism: LAMP }).values.map(({ joint, kind }) => (joint === "fly" && kind === "turnX" ? turnX : 0)));
        const turn = motion.create({ values: [first!, second!], seconds: 2 });
        const at = mechanisms.inspect({ mechanism: LAMP }).values.findIndex(({ joint, kind }) => joint === "fly" && kind === "turnX");

        // Act
        const turned = [0.5, 1, 1.5].map(time => motion.valuesAt({ mechanism: LAMP, motion: turn, time }).slice(at, at + 3));

        // Assert
        expect(Math.abs(turned[1]![0]!)).toBeCloseTo(180, 6);
        expect(turned[0]![0]).toBeCloseTo(175, 6);
        expect(turned[2]![0]).toBeCloseTo(-175, 6);
        expect(turned.flatMap(([, y, z]) => [y, z]).every(part => Math.abs(part!) < 1e-6)).toBe(true);
    });

    it("should leave the motion it was given as it is", () => {
        // Arrange
        const before = structuredClone(swing);

        // Act
        motion.valuesAt({ mechanism: TWO_LINKS, motion: swing, time: 0 })[0] = 99;

        // Assert
        expect(swing).toEqual(before);
    });

    it.each<[string, Partial<Simulation.MotionTimeDto>, string]>([
        ["motion", { motion: { times: [0, 1], values: [[0], [1]] } }, "`values[0]` holds 1 of 2 joint values"],
        ["motion", { motion: { ...swing, schemaVersion: 2 as 1 } }, "newer than this version of the package reads"],
        ["motion", { motion: { ...swing, times: [0, 1] } }, "holds 2 for 3 in `values`"],
        ["time", { time: NaN }, "finite number of seconds"],
        ["motion", { motion: JSON.parse("null") as Simulation.MechanismMotion }, "it must be a motion"],
        ["motion", { motion: JSON.parse("7") as Simulation.MechanismMotion }, "it must be a motion"],
    ])("should refuse a `%s` it cannot play", (property, inputs, message) => {
        // Act
        const refused = refusal(() => motion.valuesAt({ mechanism: TWO_LINKS, motion: swing, ...inputs }));

        // Assert
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });
});

describe("motion.alongPoints", () => {
    const points: Base.Point3[] = [[500, -200, 500], [500, 200, 500], [500, 200, 700]];

    it("should keep the connector on the lines between the points, at an even speed", () => {
        // Act
        const path = motion.alongPoints({ mechanism: SIX_AXIS_ARM, connector: "tool", points, seconds: 6 });

        // Assert
        const places = [0, 1, 2, 4, 5, 6].map(time => placeAt(SIX_AXIS_ARM, path, "tool", time).origin);
        const wanted: Base.Point3[] = [[500, -200, 500], [500, -100, 500], [500, 0, 500], [500, 200, 500], [500, 200, 600], [500, 200, 700]];
        expect(path).toMatchObject({ reached: true, message: "Every place on the path is reached.", misses: [] });
        expect(Math.max(...places.map((place, at) => distance(place, wanted[at]!)))).toBeLessThan(0.1);
    });

    it("should pass every place it worked out exactly, no farther apart than the spacing", () => {
        // Act
        const path = motion.alongPoints({ mechanism: SIX_AXIS_ARM, connector: "tool", points, seconds: 6, spacing: 150 });

        // Assert
        const places = path.times.map(time => placeAt(SIX_AXIS_ARM, path, "tool", time).origin);
        expect(path.times.map(time => base.math.roundToDecimals({ number: time, decimalPlaces: 6 }))).toEqual([0, 1.333333, 2.666667, 4, 5, 6]);
        expect(places.map(place => place.map(part => Math.round(part * 1e4) / 1e4 + 0))).toEqual([[500, -200, 500], [500, -66.6667, 500], [500, 66.6667, 500], [500, 200, 500], [500, 200, 600], [500, 200, 700]]);
    });

    it("should hold what `targets` ask for all the way", () => {
        // Act
        const path = motion.alongPoints({ mechanism: SIX_AXIS_ARM, connector: "tool", points, targets: [mechanisms.directionTarget({ connector: "tool", direction: DOWN })] });

        // Assert
        const normals = [0, 1.7, 3.3, 5].map(time => placeAt(SIX_AXIS_ARM, path, "tool", time).normal);
        expect(path.reached).toBe(true);
        expect(Math.max(...normals.map(normal => distance(normal, DOWN)))).toBeLessThan(1e-3);
    });

    it("should say when and why a place is out of reach, and go as near as it can", () => {
        // Act
        const path = motion.alongPoints({ mechanism: TWO_LINKS, connector: "hand", points: [[80, 0, 0], [140, 0, 0]], seconds: 6, spacing: 10 });

        // Assert
        expect(path.reached).toBe(false);
        expect(path.misses.map(({ time }) => time)).toEqual([4, 5, 6]);
        expect(path.misses[2]!.message).toContain("30 away");
        expect(path.message).toMatch(/^3 of 7 places on the path are not reached. The first is at 4 seconds: Stopped 10 away from target 1/);
        expect(distance(placeAt(TWO_LINKS, path, "hand", 6).origin, [110, 0, 0])).toBeLessThan(0.01);
    });

    it("should name the one place it misses", () => {
        // Act
        const path = motion.alongPoints({ mechanism: TWO_LINKS, connector: "hand", points: [[100, 0, 0], [111, 0, 0]], spacing: 20 });

        // Assert
        expect(path.message).toMatch(/^1 of 2 places on the path is not reached. The first is at 5 seconds: /);
    });

    it("should keep the balance it is given all the way", () => {
        // Arrange
        const { support } = new SimulationService().robots.humanoidStance({ mechanism: HUMANOID });
        const path = { mechanism: HUMANOID, connector: "left hand", points: [[0.3, 0.9, -0.3], [1.3, 0.9, -0.3]] satisfies Base.Point3[], spacing: 0.2 };

        // Act
        const [held, free] = [motion.alongPoints({ ...path, support }), motion.alongPoints(path)];

        // Assert
        const farthest = [held, free].map(({ values }) => Math.max(...values.map(pose => mechanisms.centerOfMass({ mechanism: HUMANOID, values: pose })[0])));
        const toes = Math.max(...support.map(([front]) => front));
        expect(farthest[0]).toBeLessThan(toes + 1e-3);
        expect(farthest[1]).toBeGreaterThan(toes);
    });

    it("should keep the loops of a linkage closed on the way", () => {
        // Arrange
        const start = mechanisms.pose({ mechanism: FOUR_BAR, values: [0, 0, 0] });
        const end = mechanisms.pose({ mechanism: FOUR_BAR, values: [-40, 0, 0] });
        const pens = [start, end].map(({ connectors }) => connectors[0]!.frame.origin);

        // Act
        const path = motion.alongPoints({ mechanism: FOUR_BAR, connector: "pen", points: pens, values: start.values });

        // Assert
        expect(path.values.every(values => mechanisms.pose({ mechanism: FOUR_BAR, values }).closed)).toBe(true);
        expect(distance(placeAt(FOUR_BAR, path, "pen", 5).origin, pens[1]!)).toBeLessThan(0.01);
    });

    it("should keep as near to the lines between its places on a path many times longer than the arm", () => {
        // Arrange
        const corners = backAndForth<Base.Point3>([[500, -200, 500], [500, 200, 500]], 26);

        // Act
        const path = motion.alongPoints({ mechanism: SIX_AXIS_ARM, connector: "tool", points: corners });

        // Assert
        const off = between(path.times).map(time => placeAt(SIX_AXIS_ARM, path, "tool", time).origin).map(([x, , z]) => Math.hypot(x - 500, z - 500));
        expect(path.reached).toBe(true);
        expect(Math.max(...off)).toBeLessThan(0.2);
    });

    it.each<[string, Simulation.Mechanism, number]>([
        ["only slides", plotter({ type: Simulation.jointTypeEnum.fastened, frame: frameAt([0, 0, 0]) }), 101],
        ["slides and turns its head", plotter({ type: Simulation.jointTypeEnum.revolute, frame: frameAt([0, 0, 0]) }), 1001],
    ])("should not divide a long path by the small size of a machine that %s", (_, mechanism, places) => {
        // Act
        const path = motion.alongPoints({ mechanism, connector: "tip", points: backAndForth<Base.Point3>([[0, 0, -50], [2000, 0, -50]], 11) });

        // Assert
        expect([path.reached, path.times.length]).toEqual([true, places]);
    });

    it.each<[string, Partial<Simulation.AlongPointsDto>, string]>([
        ["points", { points: [[0, 0, 0]] }, "at least two points"],
        ["points", { points: [[0, 0, 0], [1, 2, NaN]] }, "`points[1]` must be a point"],
        ["points", { points: [[80, 0, 0], [80, 0, 0]] }, "at least two places that differ"],
        ["connector", { connector: "foot" }, "names `foot`"],
        ["seconds", { seconds: -1 }, "above 0"],
        ["spacing", { spacing: 0 }, "above 0"],
        ["spacing", { spacing: 0.001 }, "divides the path into 20000 pieces; 9999 are the most"],
        ["targets", { targets: [mechanisms.pointTarget({ connector: "foot", point: [0, 0, 0] })] }, "names `foot`"],
        ["points", { points: [[80, 0, 0], [1e200, 0, 0]] }, "`points[1]` lies too far away"],
        ["points", { points: backAndForth<Base.Point3>([[80, 0, 0], [100, 0, 0]], 1201) }, "`points` divides the path into 12000 pieces; 9999 are the most"],
    ])("should refuse a `%s` that makes no path", (property, inputs, message) => {
        // Act
        const refused = refusal(() => motion.alongPoints({ mechanism: TWO_LINKS, connector: "hand", points: [[80, 0, 0], [100, 0, 0]], ...inputs }));

        // Assert
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });
});

describe("motion.alongFrames", () => {
    const frames: Base.Frame[] = [
        { origin: [500, -100, 500], normal: [0, 0, -1], direction: [1, 0, 0] },
        { origin: [500, 100, 500], normal: [0, 0, -1], direction: [0, 1, 0] },
    ];

    it("should move straight and turn evenly from frame to frame", () => {
        // Act
        const path = motion.alongFrames({ mechanism: SIX_AXIS_ARM, connector: "tool", frames, seconds: 2 });

        // Assert
        const { origin, normal, direction } = placeAt(SIX_AXIS_ARM, path, "tool", 1);
        const half = Math.SQRT1_2;
        expect(path.reached).toBe(true);
        expect([distance(origin, [500, 0, 500]) < 0.05, distance(normal, [0, 0, -1]) < 1e-3, distance(direction, [half, half, 0]) < 1e-3]).toEqual([true, true, true]);
    });

    it("should hold the tool in place while it tilts on a path many times longer than the arm", () => {
        // Arrange
        const tilted: Base.Frame = { ...frames[0]!, normal: [Math.SQRT1_2, 0, -Math.SQRT1_2], direction: [Math.SQRT1_2, 0, Math.SQRT1_2] };
        const far = backAndForth<Base.Point3>([[500, -100, 500], [500, 100, 500]], 50);

        // Act
        const path = motion.alongFrames({ mechanism: SIX_AXIS_ARM, connector: "tool", frames: [tilted, ...far.map(origin => ({ ...frames[0]!, origin }))] });

        // Assert
        const places = between(path.times).map(time => placeAt(SIX_AXIS_ARM, path, "tool", time));
        const off = places.filter(({ normal }) => normal[0] > 1e-3).map(({ origin }) => distance(origin, frames[0]!.origin));
        expect([path.reached, off.length > 1]).toEqual([true, true]);
        expect(Math.max(...off)).toBeLessThan(0.05);
    });

    it("should give turning on the spot its own time", () => {
        // Arrange
        const [first, second] = frames;
        const turned = { ...second!, origin: first!.origin };

        // Act
        const path = motion.alongFrames({ mechanism: SIX_AXIS_ARM, connector: "tool", frames: [first!, turned, second!], seconds: 10, spacing: 1000 });

        // Assert
        const { linkLength } = mechanisms.pose({ mechanism: SIX_AXIS_ARM });
        const arc = Math.PI / 2 * linkLength;
        expect(path.times[1]).toBeCloseTo(10 * arc / (arc + 200), 6);
    });

    it("should refuse a frame without a direction", () => {
        // Act
        const refused = refusal(() => motion.alongFrames({ mechanism: SIX_AXIS_ARM, connector: "tool", frames: [frames[0]!, { ...frames[1]!, normal: [0, 0, 0] }] }));

        // Assert
        expect(refused).toMatchObject({ property: "frames", message: expect.stringContaining("`frames[1].normal` has no length") });
    });

    it("should move a gripper's fingers, the following one included", () => {
        // Act
        const path = motion.alongPoints({ mechanism: GRIPPER, connector: "left pad", points: [[-5, 0, 0], [-1, 0, 0]] });

        // Assert
        expect([path.reached, path.values.at(-1)![0]]).toEqual([true, expect.closeTo(6, 6)]);
        expect(distance(placeAt(GRIPPER, path, "right pad", 5).origin, frameAt([1, 0, 0]).origin)).toBeLessThan(1e-6);
    });
});
