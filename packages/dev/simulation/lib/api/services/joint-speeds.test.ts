import { Base, Clock } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { cellWith } from "../../__test__/cells";
import { frameAt, SIX_AXIS_ARM, TWO_LINKS } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { Simulation } from "../inputs";
import { SimulationService } from "../simulation-service";

const { jointTypeEnum } = Simulation;
const simulation = new SimulationService();
const { cells, mechanisms, motion, robots, tools } = simulation;

const slowElbow = (angleSpeed: number): Simulation.Mechanism => mechanisms.create({
    joints: [
        mechanisms.joint({ name: "shoulder", child: "upper arm", frame: frameAt([0, 0, 0]) }),
        mechanisms.joint({ name: "elbow", parent: "upper arm", child: "forearm", frame: frameAt([60, 0, 0]), speedLimit: angleSpeed }),
    ],
    connectors: [mechanisms.connector({ name: "hand", link: "forearm", frame: frameAt([110, 0, 0]) })],
});

const slide = (speedLimit: number | undefined, unit?: Base.unitOfLengthEnum): Simulation.Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: "carriage", type: jointTypeEnum.slider, child: "sled", frame: frameAt([0, 0, 0], [1, 0, 0]), ...(speedLimit === undefined ? {} : { speedLimit }) })],
    ...(unit === undefined ? {} : { unit }),
});

const hurried = ({ joints }: Simulation.MechanismPose): string[] => joints.filter(({ tooFast }) => tooFast === true).map(({ name }) => name);

const turnedIn = (seconds: number, speed: number, at: number): Simulation.LiveMechanism => {
    const clock = new Clock({ seconds });
    const played = motion.live({ mechanism: slowElbow(speed), motion: motion.create({ values: [[0, 0], [10, 90]], seconds }), clock });
    clock.seek(at);
    return played;
};

describe("a joint's speed limit", () => {
    it("should be told by what is known about its value, and only when it has one", () => {
        // Act
        const [limited, free] = [slowElbow(120), TWO_LINKS].map(mechanism => mechanisms.inspect({ mechanism }).values.map(({ fastest }) => fastest));

        // Assert
        expect([limited, free]).toEqual([[undefined, 120], [undefined, undefined]]);
    });

    it("should hold for the joint others follow when one of those is slower", () => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "motor", child: "pinion", frame: frameAt([0, 0, 0]), speedLimit: 300 }),
                mechanisms.joint({ name: "wheel", child: "gear", frame: frameAt([10, 0, 0]), follows: "motor", ratio: -2, speedLimit: 100 }),
            ],
        });

        // Act
        const [motor] = mechanisms.inspect({ mechanism }).values;

        // Assert
        expect(motor).toMatchObject({ joint: "motor", fastest: 50 });
    });

    it("should grow and change its unit with the mechanism when it slides, and stay when it turns", () => {
        // Arrange
        const sled = slide(1.5, Base.unitOfLengthEnum.metre);

        // Act
        const [inMillimeters, twice, turned] = [
            mechanisms.toUnit({ mechanism: sled, unit: Base.unitOfLengthEnum.millimetre }), mechanisms.scale({ mechanism: sled, factor: 2 }), mechanisms.scale({ mechanism: slowElbow(120), factor: 2 }),
        ].map(mechanism => mechanism.joints.at(-1)!.limits!.speed);

        // Assert
        expect([inMillimeters, twice, turned]).toEqual([1500, 3, 120]);
    });

    it.each([0, -5, Number.NaN])("should be refused when it is %s", (speed) => {
        // Act
        const said = refusal(() => slowElbow(speed));

        // Assert
        expect(String(said)).toContain("speed");
    });

    it("should be refused on a joint without a value of its own to limit", () => {
        // Act
        const said = refusal(() => mechanisms.create({ joints: [mechanisms.joint({ name: "neck", type: jointTypeEnum.ball, child: "head", frame: frameAt([0, 0, 0]), speedLimit: 10 })] }));

        // Assert
        expect(String(said)).toContain("speed");
    });

    it("should come with an axis of a printed table, sliding or turning", () => {
        // Act
        const { joints } = robots.fromAxisTable({ axes: [robots.axis({ name: "swing", d: 0.2, speed: 90 }), robots.axis({ name: "lift", a: 0.3, slides: true, limits: [0, 0.4], speed: 0.5 })] });

        // Assert
        expect(joints.map(({ limits }) => limits)).toEqual([{ speed: 90 }, { offset: [0, 0.4], speed: 0.5 }]);
    });

    it("should be the maker's own for each axis of a maker's arm", () => {
        // Arrange
        const mechanism = robots.kuka({});

        // Act
        const fastest = mechanisms.inspect({ mechanism }).values.map(value => value.fastest);

        // Assert
        expect(fastest).toEqual(robots.modelInfo({ mechanism }).speeds);
    });
});

describe("a mechanism that plays a motion too fast for a joint", () => {
    it("should tell the joint and its speed while it runs", () => {
        // Act
        const played = turnedIn(0.5, 120, 0.25);

        // Assert
        expect(hurried(played.value)).toEqual(["elbow"]);
        expect(played.message).toBe("`elbow` would have to turn 180 degrees a second; 120 is the fastest it can.");
    });

    it("should say how far a sliding joint would have to move", () => {
        // Arrange
        const clock = new Clock({ seconds: 1 });
        const played = motion.live({ mechanism: slide(2), motion: motion.create({ values: [[0], [5]], seconds: 1 }), clock });

        // Act
        clock.seek(0.5);

        // Assert
        expect(played.message).toBe("`carriage` would have to move 5 a second; 2 is the fastest it can.");
    });

    it.each([["exactly as fast as it can", 0.5, 180, 0.25], ["slower", 2, 120, 1], ["before it starts", 0.5, 1000, 0], ["after its end", 0.5, 120, 0.5]])("should say nothing when it runs %s", (_, seconds, speed, at) => {
        // Act
        const played = turnedIn(seconds, speed, at);

        // Assert
        expect([hurried(played.value), played.message]).toEqual([[], ""]);
    });

    it("should tell it again and take it back as the clock moves", () => {
        // Arrange
        const clock = new Clock({ seconds: 3 });
        const played = motion.live({ mechanism: slowElbow(120), motion: { ...motion.create({ values: [[0, 0], [0, 90]], seconds: 3 }), times: [0, 1, 1.5, 3], values: [[0, 0], [0, 60], [0, 150], [0, 90]] }, clock });

        // Act
        const told = [0.5, 1.2, 2, 1.4].map(time => {
            clock.seek(time);
            return hurried(played.value);
        });

        // Assert
        expect(told).toEqual([[], ["elbow"], [], ["elbow"]]);
    });
});

describe("a cell that plays a motion too fast for a joint", () => {
    const cell = cellWith(simulation, slowElbow(120), { mechanism: cells.part({}) });
    const own = motion.create({ values: [[0, 0], [10, 90]], seconds: 0.5 });
    const asked = { schemaVersion: 1, seconds: 0.5, moves: [{ object: "robot", motion: own }], handovers: [] } satisfies Simulation.CellMotion;

    it("should name the joint with the object it belongs to", () => {
        // Arrange
        const clock = new Clock({ seconds: 0.5 });
        const played = cells.live({ cell, motion: asked, clock });

        // Act
        clock.seek(0.25);

        // Assert
        expect(played.value.joints.filter(({ tooFast }) => tooFast === true).map(({ name }) => name)).toEqual(["robot: elbow"]);
        expect(played.message).toBe("`robot: elbow` would have to turn 180 degrees a second; 120 is the fastest it can.");
    });

    it("should never plan a joint faster than it can go, whatever speed is asked", () => {
        // Arrange
        const kuka = robots.kuka({});
        const limits = robots.modelInfo({ mechanism: kuka }).speeds;
        const made = cellWith(simulation, kuka, { mechanism: cells.part({}) });

        // Act
        const { moves } = cells.program({ cell: made, steps: [cells.moveStep({ values: [120, -60, 60, 90, 45, 200] })], turnSpeed: 10000 });

        // Assert
        const { times, values } = moves[0]!.motion;
        const most = limits.map((limit, joint) => Math.max(...times.slice(1).map((time, at) => Math.abs(values[at + 1]![joint]! - values[at]![joint]!) / (time - times[at]!) / limit)));
        expect(Math.max(...most)).toBeLessThanOrEqual(1 + 1e-9);
        expect(Math.max(...most)).toBeGreaterThan(0.95);
    });
});

describe("a hand whose fingers are slow", () => {
    it("should take as long to close and to open as they need, and as long as is asked when that is longer", () => {
        // Arrange
        const gripper = tools.gripper({});
        const limited = (speed: number): Simulation.Mechanism => ({ ...gripper, joints: gripper.joints.map(joint => (joint.type === "slider" ? { ...joint, limits: { ...joint.limits, speed } } : joint)) });
        const robot = (speed: number): Simulation.Mechanism => mechanisms.mount({ mechanism: robots.kuka({}), mounted: limited(speed) });
        const handling = (speed: number): Simulation.Cell => cells.create({ objects: [
            cells.object({ name: "robot", mechanism: robot(speed) }), cells.object({ name: "table", mechanism: cells.table({ length: 1, height: 0.5, frame: { origin: [1.1, 0, 0], normal: [0, 0, 1], direction: [-1, 0, 0] } }) }),
            cells.object({ name: "part", mechanism: cells.part({ length: 0.2, width: 0.08, height: 0.1 }), on: "table" }),
        ] });

        // Act
        const [slow, quick] = [0.001, 1].map(speed => {
            const cell = handling(speed);
            const program = cells.program({ cell, steps: [cells.takeStep({ object: "part" }), cells.putStep({ object: "part", on: "table", place: "place 1" })] });
            const seen = Array.from({ length: 200 }, (_, at) => cells.pose({ cell, motion: program, time: program.seconds * at / 200 }));
            return { seconds: program.seconds, hurried: [...new Set(seen.flatMap(hurried))] };
        });

        // Assert
        expect([slow!.hurried, quick!.hurried]).toEqual([[], []]);
        expect(slow!.seconds).toBeGreaterThan(quick!.seconds + 10);
    });
});

describe("a tool that comes close to a pose where it loses a way", () => {
    const stretched = [0, 0, -90, 0, 0, 0];

    it("should be told while it is pulled there, and taken back when it leaves", () => {
        // Arrange
        const live = motion.live({ mechanism: SIX_AXIS_ARM, values: [0, 20, 30, 0, 40, 0] });

        // Act
        const told = [0, 60].map(angle => {
            live.commit({ "bend.angle": angle });
            return live.message;
        });

        // Assert
        expect(told).toEqual(["The target is met. The connector cannot move along [0, 1, 0] from here, whatever the joints do.", "The target is met."]);
    });

    it("should be told while a motion passes it", () => {
        // Arrange
        const clock = new Clock({ seconds: 2 });
        const played = motion.live({ mechanism: SIX_AXIS_ARM, motion: motion.create({ values: [[0, 20, 30, 0, 60, 0], stretched, [0, 20, 30, 0, -60, 0]], seconds: 2 }), clock });

        // Act
        const told = [0.1, 1, 1.9].map(time => {
            clock.seek(time);
            return played.message !== "";
        });

        // Assert
        expect(told).toEqual([false, true, false]);
    });
});
