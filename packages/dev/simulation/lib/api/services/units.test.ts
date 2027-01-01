import type { Base } from "@bitbybit-dev/base";
import { Base as BaseInputs } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { FOUR_BAR, frameAt, GRIPPER } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { boundsOf } from "../../__test__/tool-bodies";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Unit = Base.unitOfLengthEnum;
type Maker = (inputs: { unit?: Unit; frame?: Base.Frame }) => Mechanism;

const { cells, mechanisms, robots, tools } = new SimulationService();
const { jointTypeEnum } = Inputs.Simulation;
const { millimetre, centimetre, metre, inch } = BaseInputs.unitOfLengthEnum;

const PER_METER: [Unit, number][] = [[millimetre, 1000], [centimetre, 100], [metre, 1], [inch, 1000 / 25.4]];

const ROBOTS: [string, Maker][] = [
    ["six-axis arm", inputs => robots.sixAxisArm(inputs)], ["cobot", inputs => robots.cobot(inputs)], ["SCARA", inputs => robots.scara(inputs)], ["delta", inputs => robots.delta(inputs)],
    ["rail", inputs => robots.rail(inputs)], ["turntable", inputs => robots.turntable(inputs)], ["humanoid", inputs => robots.humanoid(inputs)],
    ["KUKA", inputs => robots.kuka(inputs)], ["ABB SCARA", inputs => robots.abb({ ...inputs, model: Inputs.Simulation.abbModelEnum.irb910sc_3_65 })],
];

const TOOLS: [string, Maker][] = [
    ["gripper", inputs => tools.gripper(inputs)], ["suction cup", inputs => tools.suctionCup(inputs)], ["spindle", inputs => tools.spindle(inputs)], ["mill", inputs => tools.spindle({ ...inputs, cutter: tools.endMill({}) })],
    ["end mill", inputs => tools.endMill(inputs)], ["saw blade", inputs => tools.sawBlade(inputs)], ["hot wire", inputs => tools.hotWire(inputs)], ["diamond wire", inputs => tools.diamondWire(inputs)],
    ["changer", inputs => tools.changer(inputs)], ["gripper on a changer", inputs => tools.onChanger({ ...inputs, tool: tools.gripper({}) })],
    ["tool rack", inputs => cells.toolRack(inputs)], ["rack for cutters", inputs => cells.cutterRack(inputs)],
    ["table", inputs => cells.table(inputs)], ["pedestal", inputs => cells.pedestal(inputs)], ["part", inputs => cells.part(inputs)],
];

const TURNING_FOOT = mechanisms.create({
    links: [mechanisms.link({ name: "foot", mass: 1, center: [0, 0, 0] })], joints: [mechanisms.joint({ name: "wheel", parent: "foot", child: "disc", frame: frameAt([0, 0, 7]) })],
    connectors: [mechanisms.connector({ name: "tool", link: "disc", frame: frameAt([0, 0, 7]) }), mechanisms.connector({ name: "base", link: "foot", frame: frameAt([0, 0, 0]) })],
});

const about = (value: unknown): unknown => {
    if (typeof value === "number") {
        return expect.closeTo(value, 5);
    }
    if (Array.isArray(value)) {
        return value.map(about);
    }
    return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value).map(([name, held]) => [name, about(held)])) : value;
};

const withoutShapes = ({ links = [], ...mechanism }: Mechanism): Mechanism => ({ ...mechanism, links: links.map(({ shape: _shape, ...link }) => link) });

const middleValues = (mechanism: Mechanism): number[] => mechanisms.inspect({ mechanism }).values.map(({ least = -40, most = 40, modelled }) => modelled + 0.3 * (Math.min(most, modelled + 40) - Math.max(least, modelled - 40)) / 2);

const originOf = (mechanism: Mechanism, connector: string, values?: number[]): Base.Point3 =>
    mechanisms.pose({ mechanism, ...(values === undefined ? {} : { values }) }).connectors.find(({ name }) => name === connector)!.frame.origin;

const times = (numbers: readonly number[], factor: number): number[] => numbers.map(number => number * factor);

describe.each([...ROBOTS, ...TOOLS])("a %s", (_, make) => {
    it.each(PER_METER)("should be the same one in %s, its usual sizes included, and say so", (unit, perMeter) => {
        // Arrange
        const frame = frameAt([2 * perMeter, 0, perMeter], [0, 1, 0]);
        const inMeters = make({ frame: frameAt([2, 0, 1], [0, 1, 0]) });

        // Act
        const made = make({ unit, frame });

        // Assert
        expect(inMeters.unit).toBe("m");
        expect(made.unit).toBe(unit);
        expect(withoutShapes(made)).toEqual(about(withoutShapes(mechanisms.toUnit({ mechanism: inMeters, unit }))));
    });

    it("should come back to itself from another unit and back", () => {
        // Arrange
        const mechanism = make({});

        // Act
        const there = mechanisms.toUnit({ mechanism, unit: inch });
        const back = mechanisms.toUnit({ mechanism: there, unit: metre });

        // Assert
        expect(mechanisms.check({ mechanism: there })).toEqual([]);
        expect(back).toEqual(about(mechanism));
    });
});

describe.each(TOOLS)("the shape of a %s", (_, make) => {
    it("should be as large, whether made in millimeters or converted to them", () => {
        // Act
        const [made, converted] = [make({ unit: millimetre }), mechanisms.toUnit({ mechanism: make({}), unit: millimetre })].map(mechanism => boundsOf(mechanism));

        // Assert
        expect([...made!.min, ...made!.max].map(length => Math.abs(length)).reduce((most, length) => Math.max(most, length))).toBeGreaterThan(40);
        expect([...converted!.min, ...converted!.max]).toEqual([...made!.min, ...made!.max].map(length => expect.closeTo(length, 1)));
    });
});

describe("the usual size of a robot", () => {
    it("should be the one its settings tell, in meters", () => {
        // Act
        const [table, person, rail] = [robots.turntable({}), robots.humanoid({}), robots.rail({})];

        // Assert
        const heights = [table, person].map(mechanism => mechanisms.pose({ mechanism }).connectors.map(({ frame }) => frame.origin[1]));
        expect(heights[0]).toContainEqual(expect.closeTo(0.2, 9));
        expect(Math.max(...heights[1]!)).toBeCloseTo(1.75, 9);
        expect(mechanisms.inspect({ mechanism: rail }).values[0]).toMatchObject({ least: 0, most: 2 });
    });
});

describe("a mechanism in another unit", () => {
    it.each(ROBOTS)("should stand where it stood at the same angles: %s", (_, make) => {
        // Arrange
        const mechanism = make({});
        const values = middleValues(mechanism);
        const slides = mechanisms.inspect({ mechanism }).values.map(({ kind }) => ["offset", "x", "y", "z"].includes(kind));

        // Act
        const converted = mechanisms.toUnit({ mechanism, unit: millimetre });

        // Assert
        const { connectors } = mechanisms.pose({ mechanism, values });
        const pose = mechanisms.pose({ mechanism: converted, values: values.map((value, at) => (slides[at] ? value * 1000 : value)) });
        pose.connectors.forEach(({ frame: { origin, normal } }, at) => {
            expect(origin).toEqual(about(times(connectors[at]!.frame.origin, 1000)));
            expect(normal).toEqual(about(connectors[at]!.frame.normal));
        });
    });

    it("should reach the same place by the same joints", () => {
        // Arrange
        const point: Base.Point3 = [0.5, 0.6, 0.3];

        // Act
        const [meters, millimeters] = [1, 1000].map(by => mechanisms.reach({ mechanism: robots.sixAxisArm({ unit: by === 1 ? metre : millimetre }), targets: [mechanisms.pointTarget({ connector: "tool", point: times(point, by) as Base.Point3 })] }));

        // Assert
        expect([meters!.reached, millimeters!.reached]).toEqual([true, true]);
        expect(millimeters!.values).toEqual(meters!.values.map(value => expect.closeTo(value, 3)));
    });

    it("should keep what has no length: turns, weights, names and which maker's robot it is", () => {
        // Arrange
        const mechanism = robots.kuka({ shapes: true });

        // Act
        const converted = mechanisms.toUnit({ mechanism, unit: millimetre });

        // Assert
        expect(converted.joints.map(({ name, limits }) => ({ name, limits }))).toEqual(mechanism.joints.map(({ name, limits }) => ({ name, limits })));
        expect(robots.modelInfo({ mechanism: converted })).toEqual(robots.modelInfo({ mechanism }));
        expect(converted).toEqual(about(robots.kuka({ shapes: true, unit: millimetre })));
    });

    it("should convert how far a joint slides in every direction, and leave how far it turns", () => {
        // Arrange
        const mechanism = mechanisms.create({
            unit: metre,
            joints: [
                mechanisms.joint({ name: "table", type: jointTypeEnum.planar, child: "plate", frame: frameAt([0, 0, 0]), xLimits: [-1, 2], yLimits: [0, 3], angleLimits: [-90, 90] }),
                mechanisms.joint({ name: "float", type: jointTypeEnum.free, parent: "plate", child: "box", frame: frameAt([0, 0, 1]), xLimits: [-4, 0], yLimits: [-5, 5], zLimits: [0, 6] }),
            ],
        });

        // Act
        const [table, float] = mechanisms.toUnit({ mechanism, unit: centimetre }).joints;

        // Assert
        expect(table!.limits).toEqual({ x: [-100, 200], y: [0, 300], angle: [-90, 90] });
        expect(float!.limits).toEqual({ x: [-400, 0], y: [-500, 500], z: [0, 600] });
    });

    it("should be the same one in a left-handed scene, shapes and add-ons included", () => {
        // Arrange
        const scene = new SimulationService({ settings: () => ({ coordinateSystem: BaseInputs.coordinateSystemEnum.leftHanded }) });
        const made = (unit: Unit): Mechanism => scene.mechanisms.withAddOn({ mechanism: scene.robots.kuka({ unit, shapes: true }), link: "link 3", file: "hose.glb" });

        // Act
        const converted = scene.mechanisms.toUnit({ mechanism: made(metre), unit: millimetre });

        // Assert
        expect(converted).toEqual(about(made(millimetre)));
        expect(converted.links!.find(({ name }) => name === "link 3")!.addOns![0]).toMatchObject({ scale: 1000, mirrored: true });
    });

    it("should carry its add-ons along", () => {
        // Arrange
        const mechanism = mechanisms.withAddOn({ mechanism: robots.cobot({}), link: "forearm", file: "camera.glb", frame: frameAt([0.1, 0.2, 0.3]) });

        // Act
        const { links } = mechanisms.toUnit({ mechanism, unit: centimetre });

        // Assert
        const [addOn] = links!.find(({ name }) => name === "forearm")!.addOns!;
        expect(addOn).toEqual({ name: "add-on", file: "camera.glb", frame: about(frameAt([10, 20, 30])), scale: 100 });
    });

    it("should change nothing it was given", () => {
        // Arrange
        const mechanism = mechanisms.withAddOn({ mechanism: robots.rail({}), link: "carriage", file: "box.glb" });
        const before = structuredClone(mechanism);

        // Act
        mechanisms.toUnit({ mechanism, unit: inch });
        mechanisms.scale({ mechanism, factor: 3 });

        // Assert
        expect(mechanism).toEqual(before);
    });

    it("should be refused when it does not say what unit it is in now, or when the unit is none", () => {
        // Act
        const refused = [() => mechanisms.toUnit({ mechanism: FOUR_BAR }), () => mechanisms.toUnit({ mechanism: robots.rail({}), unit: "feet" as Unit }), () => robots.scara({ unit: "meter" as Unit }), () => tools.gripper({ unit: "" as Unit })].map(act => refusal(act));

        // Assert
        expect(refused).toMatchObject([
            { name: "InputError", property: "mechanism", message: expect.stringContaining("does not say which unit it is in") }, { name: "InputError", property: "unit", message: expect.stringContaining("mm, cm, m, in") },
            { name: "InputError", property: "unit" }, { name: "InputError", property: "unit" },
        ]);
    });

    it("should be a mechanism whose unit is one of four, or left out", () => {
        // Act
        const [stated, wrong] = [mechanisms.create({ joints: FOUR_BAR.joints, unit: centimetre }), mechanisms.check({ mechanism: { ...FOUR_BAR, unit: "km" as "m" } })];

        // Assert
        expect(stated).toMatchObject({ unit: "cm" });
        expect("unit" in FOUR_BAR).toBe(false);
        expect(wrong).toEqual([{ path: "unit", message: "must be one of mm, cm, m, in, or be left out" }]);
    });
});

describe("a mechanism made larger", () => {
    it.each(ROBOTS)("should reach that much farther at the same angles, in the same unit: %s", (_, make) => {
        // Arrange
        const mechanism = make({});

        // Act
        const larger = mechanisms.scale({ mechanism, factor: 2.5 });

        // Assert
        expect(larger.unit).toBe("m");
        const [was, is] = [mechanism, larger].map(made => mechanisms.pose({ mechanism: made }).connectors.map(({ frame }) => frame.origin));
        expect(is).toEqual(about(was!.map(origin => times(origin, 2.5))));
    });

    it("should grow about the point that stays, by default the origin", () => {
        // Arrange
        const mechanism = robots.sixAxisArm({ frame: frameAt([4, 0, 3], [0, 1, 0]) });

        // Act
        const [aboutOrigin, aboutFoot] = [mechanisms.scale({ mechanism }), mechanisms.scale({ mechanism, factor: 2, center: [4, 0, 3] })];

        // Assert
        expect([originOf(aboutOrigin, "base"), originOf(aboutFoot, "base")]).toEqual([about([8, 0, 6]), about([4, 0, 3])]);
        expect(aboutFoot.joints.map(({ frame }) => frame.normal)).toEqual(mechanism.joints.map(({ frame }) => frame.normal));
    });

    it("should grow about that point with its weights, its shapes and its add-ons", () => {
        // Arrange
        const center: Base.Point3 = [1, 2, 3];
        const shaped = mechanisms.withShapes({ mechanism: TURNING_FOOT, link: "foot", file: "foot.glb", frame: frameAt([2, 2, 3]) });
        const mechanism = mechanisms.withAddOn({ mechanism: shaped, link: "foot", file: "bolt.glb", frame: frameAt([1, 4, 3]), scale: 0.5 });

        // Act
        const [foot] = mechanisms.scale({ mechanism, factor: 3, center }).links!;

        // Assert
        expect(foot).toMatchObject({ mass: 1, center: [-2, -4, -6], shape: { frame: { origin: [4, 2, 3] }, scale: 3 }, addOns: [{ frame: { origin: [1, 8, 3] }, scale: 1.5 }] });
    });

    it("should no longer be the robot of a maker, and work without a unit", () => {
        // Act
        const [arm, linkage] = [robots.kuka({}), FOUR_BAR].map(mechanism => mechanisms.scale({ mechanism, factor: 3 }));

        // Assert
        expect("model" in arm!).toBe(false);
        expect(refusal(() => robots.modelInfo({ mechanism: arm! }))).toMatchObject({ message: expect.stringContaining("or one that was made larger or smaller") });
        expect("unit" in linkage!).toBe(false);
        expect(linkage!.joints[3]!.frame.origin).toEqual([120, 90, 0]);
    });

    it("should slide as much farther, a joint that follows included", () => {
        // Act
        const [left, right] = mechanisms.scale({ mechanism: GRIPPER, factor: 10 }).joints;

        // Assert
        expect(left).toMatchObject({ offset: 20, limits: { offset: [0, 80] } });
        expect(right).toMatchObject({ offset: -20, limits: { offset: [-60, 0] }, follows: { joint: "left", ratio: -1, shift: 0 } });
    });

    it.each<[string, Inputs.Simulation.jointTypeEnum, Inputs.Simulation.jointTypeEnum, object]>([
        ["a slide after a slide", jointTypeEnum.slider, jointTypeEnum.slider, { ratio: 0.5, shift: 20 }], ["a turn after a turn", jointTypeEnum.revolute, jointTypeEnum.revolute, { ratio: 0.5, shift: 2 }],
        ["a slide after a turn, like a rack", jointTypeEnum.revolute, jointTypeEnum.slider, { ratio: 5, shift: 20 }], ["a turn after a slide, like a pinion", jointTypeEnum.slider, jointTypeEnum.revolute, { ratio: 0.05, shift: 2 }],
    ])("should keep geared joints in step: %s", (_, first, second, follows) => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [mechanisms.joint({ name: "driver", type: first, child: "one", frame: frameAt([0, 0, 0]) }), mechanisms.joint({ name: "driven", type: second, child: "two", frame: frameAt([1, 0, 0]), follows: "driver", ratio: 0.5, shift: 2 })],
            connectors: [mechanisms.connector({ name: "tip", link: "two", frame: frameAt([2, 0, 0]) })],
        });

        // Act
        const larger = mechanisms.scale({ mechanism, factor: 10 });

        // Assert
        const driven = first === jointTypeEnum.slider ? 30 : 3;
        expect(larger.joints[1]!.follows).toEqual(about({ joint: "driver", ...follows }));
        expect(originOf(larger, "tip", [driven])).toEqual(about(times(originOf(mechanism, "tip", [3]), 10)));
    });

    it.each<[string, Inputs.Simulation.jointTypeEnum, Partial<Inputs.Simulation.FingerJoint>, object]>([
        ["slide", jointTypeEnum.slider, { ratio: 0.5, shift: 2 }, { ratio: 0.5, shift: 20 }], ["turn", jointTypeEnum.revolute, { ratio: 0.5, shift: 2 }, { ratio: 0.05, shift: 2 }],
        ["slide by a table", jointTypeEnum.slider, { table: [[0, 1], [4, 3]], behind: [[0, 0], [4, 2]] }, { table: [[0, 10], [40, 30]], behind: [[0, 0], [40, 20]] }],
        ["turn by a table", jointTypeEnum.revolute, { table: [[0, 1], [4, 3]], behind: [[0, 0], [4, 2]] }, { table: [[0, 1], [40, 3]], behind: [[0, 0], [40, 20]] }],
    ])("should close fingers that %s on a part as much larger", (_, type, given, fingers) => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [mechanisms.joint({ name: "finger", type, child: "one", frame: frameAt([0, 0, 0]) })],
            connectors: [mechanisms.connector({ name: "tcp", link: "one", frame: frameAt([2, 0, 0]), width: 3, holds: true, fingers: { joint: "finger", ...given } })],
        });

        // Act
        const larger = mechanisms.scale({ mechanism, factor: 10 });

        // Assert
        expect(larger.connectors).toEqual(about([{ ...mechanism.connectors![0], frame: frameAt([20, 0, 0]), width: 30, holds: true, fingers: { joint: "finger", ...fingers } }]));
    });

    it("should be refused by no size and about no point", () => {
        // Act
        const refused = [{ factor: 0 }, { factor: NaN }, { center: [0, 0] }].map(wrong => refusal(() => mechanisms.scale({ mechanism: FOUR_BAR, ...wrong } as Inputs.Simulation.ScaleMechanismDto)));

        // Assert
        expect(refused).toMatchObject([{ name: "InputError", property: "factor" }, { property: "factor" }, { property: "center" }]);
    });
});

describe("a mechanism mounted on one in another unit", () => {
    it.each<[string, Mechanism, Mechanism]>([
        ["a gripper in meters on an arm in millimeters", robots.sixAxisArm({ unit: millimetre }), tools.gripper({})], ["a gripper in inches on an arm in millimeters", robots.sixAxisArm({ unit: millimetre }), tools.gripper({ unit: inch })],
        ["both in millimeters", robots.sixAxisArm({ unit: millimetre }), tools.gripper({ unit: millimetre })],
    ])("should take the unit of what carries it: %s", (_, mechanism, mounted) => {
        // Act
        const made = mechanisms.mount({ mechanism, mounted });

        // Assert
        const [tool, tcp] = [originOf(mechanism, "tool"), originOf(made, "tcp")];
        expect(made.unit).toBe("mm");
        expect(tool[1] - tcp[1]).toBeCloseTo(150, 6);
        expect(made.joints.find(({ name }) => name === "left finger")!.limits).toEqual(about({ offset: [0, 50] }));
    });

    it("should be taken to be in the unit of the other one when one of them does not say, and to say none when neither does", () => {
        // Act
        const [onPlain, onArm, onEachOther] = [
            mechanisms.mount({ mechanism: TURNING_FOOT, mounted: tools.suctionCup({ unit: millimetre }) }), mechanisms.mount({ mechanism: robots.cobot({ unit: millimetre }), mounted: TURNING_FOOT, prefix: "own " }),
            mechanisms.mount({ mechanism: TURNING_FOOT, mounted: TURNING_FOOT, prefix: "upper " }),
        ];

        // Assert
        expect(originOf(onPlain, "tcp")).toEqual(about([0, 0, 127]));
        expect([onPlain.unit, onArm.unit, "unit" in onEachOther]).toEqual(["mm", "mm", false]);
    });

    it("should come out alike whichever is mounted first, on something that does not say its unit", () => {
        // Arrange
        const [arm, gripper] = [robots.cobot({ unit: millimetre }), tools.gripper({})];

        // Act
        const [armFirst, gripperFirst] = [mechanisms.mount({ mechanism: mechanisms.mount({ mechanism: TURNING_FOOT, mounted: arm }), mounted: gripper }), mechanisms.mount({ mechanism: TURNING_FOOT, mounted: mechanisms.mount({ mechanism: arm, mounted: gripper }) })];

        // Assert
        expect([armFirst.unit, gripperFirst.unit]).toEqual(["mm", "mm"]);
        expect(originOf(armFirst, "tcp")).toEqual(about(originOf(gripperFirst, "tcp")));
    });

    it("should let a spindle in millimeters hold a cutter made in meters", () => {
        // Act
        const mill = tools.spindle({ unit: millimetre, angle: 0, cutter: tools.endMill({ length: 0.08 }) });

        // Assert
        const long = tools.spindle({ unit: millimetre, angle: 0, cutter: tools.endMill({ unit: millimetre, length: 80 }) });
        expect(originOf(mill, "tcp")).toEqual(about(originOf(long, "tcp")));
    });
});

describe("a file on a mechanism", () => {
    const shapeScale = ({ links }: Mechanism): number | undefined => links!.find(({ name }) => name === "arm foot")!.shape!.scale;

    it.each<[string, Mechanism, number | undefined]>([
        ["in meters", robots.cobot({}), undefined], ["in millimeters", robots.cobot({ unit: millimetre }), 1000], ["that says no unit", mechanisms.create({ joints: robots.cobot({}).joints, links: robots.cobot({}).links! }), undefined],
    ])("should count as meters, or as model units, for one %s, unless its scale is given", (_, mechanism, scale) => {
        // Act
        const [plain, given] = [{}, { scale: 0.001 }].map(more => mechanisms.withShapes({ mechanism, link: "arm foot", file: "foot.glb", ...more }));

        // Assert
        expect([shapeScale(plain!), shapeScale(given!)]).toEqual([scale, 0.001]);
    });

    it("should count as meters for a tool of one's own, whose bodies are in its unit", () => {
        // Arrange
        const toolPoint = frameAt([0, 0, 400]);

        // Act
        const [file, modelled] = [{ file: "torch.glb" }, { bodies: [{ type: "revolved", profile: [[0, 0], [20, 0], [20, 400], [0, 400]] }] satisfies Inputs.Simulation.ShapeBody[] }].map(source => tools.create({ toolPoint, unit: millimetre, ...source }));

        // Assert
        expect([file!.links![0]!.shape!.scale, modelled!.links![0]!.shape!.scale]).toEqual([1000, undefined]);
    });
});
