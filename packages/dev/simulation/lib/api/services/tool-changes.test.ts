import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { refusal } from "../../__test__/refusal";
import { bodiesOf, boundsOf, FROM_THE_FLANGE, openEdgesOf, meshesOfTool } from "../../__test__/tool-bodies";
import type * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Connector = Inputs.Simulation.MechanismConnector;

const { mechanisms, robots, tools } = new SimulationService();

const frame = FROM_THE_FLANGE;

const connectorOf = ({ connectors = [] }: Mechanism, name: string): Connector => connectors.find(connector => connector.name === name)!;

const massOf = ({ links = [] }: Mechanism): number => links.reduce((sum, { mass = 0 }) => sum + mass, 0);

const partOf = (mechanism: Mechanism, bodies: readonly [number, number]): Base.BoundingBox => boundsOf({ joints: [], links: [{ name: "part", shape: { bodies: bodiesOf(mechanism).slice(...bodies), frame } }] });

const near = (numbers: readonly number[], digits = 9): unknown[] => numbers.map(number => expect.closeTo(number, digits));

describe("a tool changer", () => {
    it("should take the place of the arm's `tool` and name what it fits", () => {
        // Act
        const robot = mechanisms.mount({ mechanism: robots.sixAxisArm({}), mounted: tools.changer({ height: 0.04, frame }) });

        // Assert
        const [bare, changed] = [robots.sixAxisArm({}), robot].map(mechanism => connectorOf(mechanism, "tool"));
        expect(robot.connectors!.filter(({ name }) => name === "tool")).toHaveLength(1);
        expect(changed!.fits).toBe("tool changer");
        expect(Math.hypot(...changed!.frame.origin.map((at, axis) => at - bare!.frame.origin[axis]!))).toBeCloseTo(0.04, 9);
    });

    it.each<[string, (sizes: { diameter?: number; height?: number }) => Mechanism, number]>([["the robot's half", sizes => tools.changer({ ...sizes, frame }), 0.0625], ["the tool's plate", sizes => tools.onChanger({ ...sizes, frame, tool: { joints: [], links: [{ name: "stub" }], connectors: [{ name: "base", link: "stub", frame }] } }), 0.0625]])("should be made of closed bodies as wide as asked: %s", (_, made, radius) => {
        // Act
        const [usual, wide] = [made({}), made({ diameter: 0.25, height: 0.1 })];

        // Assert
        expect(meshesOfTool(usual).flatMap(openEdgesOf)).toEqual([]);
        expect(boundsOf(usual).max[1]).toBeCloseTo(radius, 3);
        expect(boundsOf(wide).max[1]).toBeCloseTo(0.125, 3);
        expect(mechanisms.check({ mechanism: usual })).toEqual([]);
    });
});

describe("a tool on a changer plate", () => {
    it("should keep its own tool point, one plate further out", () => {
        // Arrange
        const tool = tools.gripper({ length: 0.2, frame });

        // Act
        const onPlate = tools.onChanger({ tool, height: 0.05, frame });

        // Assert
        expect(connectorOf(onPlate, "tcp").frame.origin).toEqual(near([0, 0, 0.25]));
        expect(connectorOf(onPlate, "base").frame.origin).toEqual(near([0, 0, 0]));
        expect(massOf(onPlate)).toBeGreaterThan(massOf(tool));
    });

    it("should be held by a rack in the groove of its plate, by the same name as on the robot", () => {
        // Act
        const onPlate = tools.onChanger({ tool: tools.gripper({}), height: 0.05, fits: "big", frame });

        // Assert
        const { origin: [x, y, z] } = connectorOf(onPlate, "seat").frame;
        const neck = partOf(onPlate, [1, 2]);
        expect([x, y]).toEqual(near([0, 0]));
        expect(z).toBeGreaterThan(neck.min[2]);
        expect(z).toBeLessThan(neck.max[2]);
        expect(neck.max[1]).toBeLessThan(boundsOf(onPlate).max[1]);
        expect(["base", "seat"].map(name => connectorOf(onPlate, name).fits)).toEqual(["big", "big"]);
    });

    it("should hold a spindle with a cutter in it, whose own seat is out of reach there", () => {
        // Arrange
        const tool = tools.spindle({ cutter: tools.endMill({}) });

        // Act
        const onPlate = tools.onChanger({ tool, frame });

        // Assert
        expect(onPlate.connectors!.map(({ name }) => name).sort()).toEqual(["base", "holder", "seat", "tcp"]);
        expect(connectorOf(onPlate, "seat").fits).toBe("tool changer");
    });

    it("should not go onto a changer that fits another plate", () => {
        // Arrange
        const mechanism = mechanisms.mount({ mechanism: robots.sixAxisArm({}), mounted: tools.changer({ fits: "small" }) });
        const mounted = tools.onChanger({ tool: tools.gripper({}), fits: "big" });

        // Act
        const refused = refusal(() => mechanisms.mount({ mechanism, mounted }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property: "mounted", message: "`base` of `mounted` fits `big`, and `tool` of `mechanism` fits `small`: they do not go together." });
    });

    it("should keep a flange of the tool's own, for the next thing to go on", () => {
        // Arrange
        const beam = tools.create({ toolPoint: tools.toolPoint({ position: [0, 0, 0.3] }), frame });
        const longer = { ...beam, connectors: beam.connectors!.map(connector => (connector.name === "tcp" ? { ...connector, name: "tool" } : connector)) };

        // Act
        const [kept, usual] = [longer, beam].map(tool => tools.onChanger({ tool, height: 0.04, frame }));

        // Assert
        expect(connectorOf(kept!, "tool").frame.origin).toEqual(near([0, 0, 0.34]));
        expect(usual!.connectors!.map(({ name }) => name)).toEqual(["base", "seat", "tcp"]);
    });

    it.each<[string, () => Mechanism, string]>([
        ["on a plate already", () => tools.onChanger({ tool: tools.gripper({}) }), "`tool` is on a changer plate already."],
        ["without a mounting face", () => mechanisms.create({ joints: [], links: [{ name: "lamp" }], connectors: [{ name: "tcp", link: "lamp", frame }] }), "`tool` does not go onto a changer plate: it needs a connector `base` on a link that stands still."],
    ])("should not be made of a tool %s", (_, made, message) => {
        // Arrange
        const tool = made();

        // Act
        const refused = refusal(() => tools.onChanger({ tool }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property: "tool", message });
    });
});

describe("a name for what something fits that is left empty", () => {
    it.each<[string, () => Mechanism, string]>([
        ["a tool changer", () => tools.changer({ fits: "" }), "tool"], ["a changer plate", () => tools.onChanger({ tool: tools.gripper({}), fits: "" }), "base"], ["a spindle", () => tools.spindle({ fits: "" }), "holder"],
        ["an end mill", () => tools.endMill({ fits: "" }), "base"], ["a saw blade", () => tools.sawBlade({ fits: "" }), "base"],
    ])("should leave it out: %s", (_, made, name) => {
        // Act
        const mechanism = made();

        // Assert
        expect(connectorOf(mechanism, name)).toBeDefined();
        expect(mechanism.connectors!.every(connector => !("fits" in connector))).toBe(true);
        expect(mechanisms.check({ mechanism })).toEqual([]);
    });
});

describe("a cutter in its holder", () => {
    it.each<[string, (collar: number) => Mechanism]>([["an end mill", collar => tools.endMill({ length: 0.16, collar, frame })], ["a saw blade", collar => tools.sawBlade({ diameter: 0.4, collar, frame })]])("should have a collar as wide as asked, its groove at the seat: %s", (_, made) => {
        // Act
        const [usual, small] = [made(0.063), made(0.04)];

        // Assert
        const [wide, narrow] = [usual, small].map(mechanism => partOf(mechanism, [0, 1]));
        expect([wide!.max[1], narrow!.max[1]]).toEqual(near([0.0315, 0.02], 4));
        expect(connectorOf(usual, "seat").frame.origin[2]).toBeGreaterThan(0);
        expect(connectorOf(usual, "seat").frame.origin[2]).toBeLessThan(wide!.max[2]);
        expect(meshesOfTool(usual).flatMap(openEdgesOf)).toEqual([]);
    });

    it.each([[0.02, 0.05], [0.08, 0.1], [0.04, 0.02]])("should be sound when the cutter is wide for its holder: %d wide and %d long", (diameter, length) => {
        // Act
        const mechanism = tools.endMill({ diameter, length, frame });

        // Assert
        expect(mechanisms.check({ mechanism })).toEqual([]);
        expect(partOf(mechanism, [0, 1]).max[0]).toBeGreaterThan(diameter / 2);
    });

    it("should reach with its cone into the hole of the spindle it fits", () => {
        // Arrange
        const spindle = tools.spindle({ angle: 0, frame });
        const face = connectorOf(spindle, "holder").frame.origin[2];

        // Act
        const cone = partOf(tools.endMill({ frame }), [0, 1]).min[2];

        // Assert
        const profile = bodiesOf(spindle, "spindle rotor").flatMap(body => (body.type === "revolved" ? body.profile : []));
        const [[wide, top], [tip, bottom]] = profile.slice(3, 5) as [Base.Point2, Base.Point2];
        const middle = face - top;
        expect(cone).toBeLessThan(0);
        expect(face + cone).toBeGreaterThan(middle + bottom);
        expect(tip).toBeLessThan(wide);
        expect(wide).toBeGreaterThan(0.6 * 0.0315);
    });

    it("should refuse a cutter in a holder the spindle does not take, and name both", () => {
        // Act
        const refused = refusal(() => tools.spindle({ fits: "ISO 30", cutter: tools.endMill({}) }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property: "cutter", message: "`cutter` is in a `HSK-F63` holder, and the spindle takes `ISO 30`: name the same in both." });
    });
});

describe("a gripper's fingers", () => {
    it.each([[1, "m"], [1000, "mm"]] as const)("should be told by its tool point how to close on a width, also in another unit", (by, unit) => {
        // Arrange
        const gripper = mechanisms.toUnit({ mechanism: tools.gripper({ opening: 0.1, frame }), unit: unit as Inputs.Base.unitOfLengthEnum });

        // Act
        const { joint, ratio = 1, shift = 0 } = connectorOf(gripper, "tcp").fingers!;
        const values = [0.06 * by * ratio + shift];

        // Assert
        const { links } = mechanisms.pose({ mechanism: gripper, values });
        const inner = ["left finger", "right finger"].map(link => links.find(({ link: name }) => name === link)!.matrix[13]);
        const open = mechanisms.pose({ mechanism: gripper, values: [0.05 * by] }).links;
        const wide = ["left finger", "right finger"].map(link => open.find(({ link: name }) => name === link)!.matrix[13]);
        expect(joint).toBe("left finger");
        expect(wide[0]! - inner[0]!).toBeCloseTo(0.02 * by, 9);
        expect(inner[1]! - wide[1]!).toBeCloseTo(0.02 * by, 9);
    });

    it.each<[string, object, string]>([
        ["a width below nothing", { width: -1 }, "width"], ["a joint nobody has", { fingers: { joint: "thumb" } }, "fingers"], ["a joint that follows another", { fingers: { joint: "right finger" } }, "fingers"], ["an empty name for what it fits", { fits: "" }, "fits"],
    ])("should name what is wrong with a connector: %s", (_, fields, path) => {
        // Arrange
        const gripper = tools.gripper({});

        // Act
        const issues = mechanisms.check({ mechanism: { ...gripper, connectors: gripper.connectors!.map(connector => (connector.name === "tcp" ? { ...connector, ...fields } : connector)) } });

        // Assert
        expect(issues).toHaveLength(1);
        expect(issues[0]!.path.startsWith(`connectors[1].${path}`)).toBe(true);
    });
});
