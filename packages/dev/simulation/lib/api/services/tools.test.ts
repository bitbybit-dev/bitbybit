import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { refusal } from "../../__test__/refusal";
import { bodiesOf, boundsOf, FROM_THE_FLANGE, meshesOfTool } from "../../__test__/tool-bodies";
import { base } from "../../kinematics/geometry";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Kind = "gripper" | "suctionCup" | "spindle" | "endMill" | "sawBlade" | "hotWire" | "diamondWire";

const { collisions, mechanisms, robots, tools } = new SimulationService();

const frame = FROM_THE_FLANGE;

const make = (kind: Kind, inputs: object = {}): Mechanism => tools[kind]({ frame, ...inputs });

const near = (numbers: readonly number[], digits = 6): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const frameOf = (mechanism: Mechanism, connector: string, values?: number[]): Base.Frame =>
    mechanisms.pose({ mechanism, ...(values === undefined ? {} : { values }) }).connectors.find(({ name }) => name === connector)!.frame;

const massOf = ({ links = [] }: Mechanism): number => links.reduce((sum, { mass = 0 }) => sum + mass, 0);

const LENGTHS: Record<Kind, Record<string, number>> = {
    gripper: { length: 0.15, opening: 0.1 }, suctionCup: { diameter: 0.05, length: 0.12 }, spindle: { length: 0.3, diameter: 0.12 }, endMill: { diameter: 0.012, length: 0.1, collar: 0.063 },
    sawBlade: { diameter: 0.25, thickness: 0.003, collar: 0.063 }, hotWire: { width: 0.6, depth: 0.3, wireDiameter: 0.001 }, diamondWire: { width: 0.7, depth: 0.45, wireDiameter: 0.01 },
};

const KINDS = Object.keys(LENGTHS) as Kind[];

const scaled = (sizes: Record<string, number>, by: number): Record<string, number> => Object.fromEntries(Object.entries(sizes).map(([name, size]) => [name, size * by]));

describe("every tool", () => {
    it.each<[Kind, number]>([["gripper", 1], ["suctionCup", 0], ["spindle", 1], ["endMill", 0], ["sawBlade", 0], ["hotWire", 2], ["diamondWire", 2]])("should be a sound mechanism: %s, which moves in %i ways", (kind, ways) => {
        // Act
        const mechanism = make(kind);

        // Assert
        expect(mechanisms.check({ mechanism })).toEqual([]);
        expect(mechanisms.inspect({ mechanism }).freedom).toBe(ways);
        expect(mechanism.connectors!.map(({ name }) => name)).toEqual(["base", ...(kind === "endMill" || kind === "sawBlade" ? ["seat"] : []), kind === "spindle" ? "holder" : "tcp"]);
        expect(frameOf(mechanism, "base")).toEqual({ origin: near([0, 0, 0]), normal: near([0, 0, 1]), direction: near([1, 0, 0]) });
    });

    it.each(KINDS)("should leave nothing of itself out of a check for collisions: %s", async kind => {
        // Act
        const { unchecked } = await collisions.check({ poses: [mechanisms.pose({ mechanism: make(kind) })] });

        // Assert
        expect(unchecked).toEqual([]);
    });

    it.each<[Kind, number]>([["gripper", 1.2], ["suctionCup", 0.3], ["spindle", 9], ["endMill", 0.8], ["sawBlade", 2], ["hotWire", 1.5], ["diamondWire", 35]])("should weigh what it is given, on one link: %s", (kind, usual) => {
        // Act
        const [plain, typed] = [make(kind), make(kind, { mass: 4.5 })];

        // Assert
        expect([massOf(plain), massOf(typed), plain.links!.filter(({ mass }) => mass !== undefined).length]).toEqual([usual, 4.5, 1]);
    });

    it.each(KINDS)("should have bodies that turn and raise into meshes, a few thousand triangles in all: %s", (kind) => {
        // Act
        const meshes = meshesOfTool(make(kind));

        // Assert
        const triangles = meshes.map(({ indices }) => indices.length / 3);
        expect(Math.min(...triangles)).toBeGreaterThan(0);
        expect(triangles.reduce((sum, count) => sum + count, 0)).toBeLessThan(40_000);
        expect(meshes.every(({ positions }) => positions.every(Number.isFinite))).toBe(true);
    });

    it.each(KINDS)("should look the same when every size is a thousand times larger: %s", (kind) => {
        // Arrange
        const [meters, millimeters] = [1, 1000].map(by => make(kind, scaled(LENGTHS[kind], by)));

        // Act
        const [small, large] = [meters!, millimeters!].map(mechanism => boundsOf(mechanism));

        // Assert
        expect(meters).toEqual(make(kind));
        expect(bodiesOf(millimeters!).length).toBe(bodiesOf(meters!).length);
        expect([...large!.min, ...large!.max].map(length => length / 1000)).toEqual(near([...small!.min, ...small!.max], 5));
    });

    it.each(KINDS)("should stand on the ground, on the frame it is given: %s", (kind) => {
        // Arrange
        const there: Base.Frame = { origin: [5, 6, 7], normal: [0, 1, 0], direction: [0, 0, 1] };

        // Act
        const [here, moved] = [make(kind), make(kind, { frame: there })];

        // Assert
        const own = here.connectors!.map(connector => base.frame.frameToWorld({ child: connector.frame, parent: there }).origin);
        expect(moved.connectors!.map(connector => connector.frame.origin)).toEqual(own.map(origin => near(origin)));
        expect(tools[kind]({}).connectors![0]!.frame).toEqual({ origin: near([0, 0, 0]), normal: near([0, 1, 0]), direction: near([1, 0, 0]) });
    });

    it.each<[Kind, string, object]>([
        ["gripper", "length", { length: 0 }], ["gripper", "opening", { opening: -1 }], ["gripper", "mass", { mass: 0 }], ["suctionCup", "diameter", { diameter: NaN }], ["suctionCup", "length", { length: 0 }],
        ["spindle", "length", { length: Infinity }], ["spindle", "diameter", { diameter: 0 }], ["spindle", "angle", { angle: 91 }], ["spindle", "angle", { angle: -1 }], ["endMill", "diameter", { diameter: 0 }], ["endMill", "length", { length: "long" }],
        ["sawBlade", "thickness", { thickness: 0 }], ["sawBlade", "diameter", { diameter: 0 }], ["hotWire", "width", { width: 0 }], ["hotWire", "depth", { depth: 0 }], ["hotWire", "wireDiameter", { wireDiameter: 0 }],
        ["diamondWire", "width", { width: 0 }], ["diamondWire", "depth", { depth: -2 }], ["diamondWire", "mass", { mass: -2 }], ["diamondWire", "frame", { frame: { origin: [0, 0, 0] } }],
    ])("should refuse a %s whose `%s` makes no sense", (kind, property, inputs) => {
        // Act
        const refused = refusal(() => make(kind, inputs));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property, message: expect.stringContaining(`\`${property}\``) });
    });
});

describe("how a tool is built", () => {
    const digitsOf = (text: string): number => text.replace(/e.*$/, "").replace(/^-?0?\.?0*/, "").replace(".", "").replace(/0+$/, "").length;

    it.each(KINDS)("should write the numbers of its bodies with six digits at most: %s", (kind) => {
        // Act
        const written = JSON.stringify(bodiesOf(make(kind, scaled(LENGTHS[kind], 1 / 3)))).match(/-?\d+(\.\d+)?(e[+-]\d+)?/g)!;

        // Assert
        expect(Math.max(...written.map(digitsOf))).toBe(6);
    });

    it.each<[Kind, Base.Point3]>([
        ["gripper", [0, 0, 0.075]], ["suctionCup", [0, 0, 0.06]], ["endMill", [0, 0, 0.05]], ["sawBlade", [0, 0, 0.04]], ["hotWire", [0, 0, 0.15]], ["diamondWire", [0, 0, 0.225]], ["spindle", [0, 0, 0.0912]],
    ])("should have its weight where most of it is: %s", (kind, center) => {
        // Act
        const [link] = make(kind).links!.filter(({ mass }) => mass !== undefined);

        // Assert
        expect(link!.center).toEqual(near(center));
    });
});

describe("a gripper", () => {
    it("should reach from its flange to its tool point, with room for its fingers", () => {
        // Act
        const mechanism = make("gripper", { length: 0.2, opening: 0.08 });

        // Assert
        const { min, max } = boundsOf(mechanism);
        expect([min[2], max[2]]).toEqual(near([0, 0.2]));
        expect(frameOf(mechanism, "tcp")).toEqual({ origin: near([0, 0, 0.2]), normal: near([0, 0, 1]), direction: near([1, 0, 0]) });
    });

    it("should be as wide open between its fingers as asked, and close them on the tool point together", () => {
        // Arrange
        const mechanism = make("gripper", { opening: 0.08 });
        const [left, right] = ["left finger", "right finger"].map(link => boundsOf(mechanism, link));

        // Act
        const moves = [0.04, 0.01, 0].map(half => ["left finger", "right finger"].map(link => mechanisms.pose({ mechanism, values: [half] }).links.find(own => own.link === link)!.matrix[13]));

        // Assert
        expect([left!.min[1], right!.max[1]]).toEqual(near([0.04, -0.04]));
        expect(moves).toEqual([[0, 0], [-0.03, 0.03], [-0.04, 0.04]].map(pair => near(pair)));
        expect(mechanisms.inspect({ mechanism }).values).toMatchObject([{ joint: "left finger", least: 0, most: 0.04, modelled: 0.04 }]);
    });
});

describe("a suction cup", () => {
    it("should reach from its flange to its lip, as wide there as asked", () => {
        // Act
        const mechanism = make("suctionCup", { diameter: 0.08, length: 0.2 });

        // Assert
        const { min, max } = boundsOf(mechanism);
        const cup = boundsOf({ joints: [], links: [{ name: "cup", shape: { bodies: bodiesOf(mechanism).slice(-1), frame } }] });
        expect([min[2], max[2]]).toEqual(near([0, 0.2]));
        expect([cup.min[1], cup.max[1], cup.max[2]]).toEqual(near([-0.04, 0.04, 0.2], 2));
        expect(frameOf(mechanism, "tcp").origin).toEqual(near([0, 0, 0.2]));
    });

    it("should stay as slim as its cup asks for when it is long", () => {
        // Arrange
        const widthAt = (length: number, height: number): number => {
            const points = meshesOfTool(make("suctionCup", { diameter: 0.02, length })).flatMap(({ positions }) => Array.from({ length: positions.length / 3 }, (_, at) => positions.slice(at * 3, at * 3 + 3)));
            return 2 * Math.max(...points.filter(([, , z]) => z! > height).map(([, y]) => Math.abs(y!)));
        };

        // Act & Assert
        expect(widthAt(0.6, 0.02)).toBeLessThan(0.0201);
        expect(widthAt(0.6, 0)).toBe(widthAt(0.06, 0));
    });

    it("should keep its stem when the cup is as wide as it is long", () => {
        // Act
        const { min, max } = boundsOf(make("suctionCup", { diameter: 0.4, length: 0.1 }));

        // Assert
        expect([min[2], max[2]]).toEqual(near([0, 0.1]));
    });
});

describe("a spindle", () => {
    it.each([[0, [0, 0, 1]], [45, [Math.SQRT1_2, 0, Math.SQRT1_2]], [90, [1, 0, 0]]] as const)("should lean its axis to the front by %i degrees, clear of its plate", (angle, axis) => {
        // Act
        const mechanism = make("spindle", { angle });

        // Assert
        const { origin, normal } = frameOf(mechanism, "holder");
        const plate = 0.1 * 0.12;
        const motor = boundsOf({ joints: [], links: [{ name: "motor", shape: { bodies: bodiesOf(mechanism, "spindle body").slice(3, 7), frame } }] });
        expect(normal).toEqual(near(axis));
        expect(boundsOf(mechanism, "spindle body").min[2]).toBeCloseTo(0, 6);
        expect(motor.min[2]).toBeGreaterThan(plate);
        expect(origin[0]).toBeCloseTo(0.15 * axis[0], 6);
        expect(mechanisms.inspect({ mechanism }).values).toMatchObject([{ joint: "spindle turn", passive: true }]);
    });

    it("should put a cutter into its holder, whose tool point becomes its own and turns freely with it", () => {
        // Arrange
        const cutter = tools.sawBlade({ diameter: 0.3 });

        // Act
        const mechanism = make("spindle", { angle: 0, cutter });

        // Assert
        const holder = frameOf(mechanism, "holder").origin;
        const [here, turned] = [[0], [90]].map(values => frameOf(mechanism, "tcp", values));
        const height = cutter.connectors!.find(({ name }) => name === "tcp")!.frame.origin[1];
        expect(mechanism.connectors!.map(({ name }) => name)).toEqual(["base", "holder", "tcp"]);
        expect(here!.origin).toEqual(near([-0.15, 0, holder[2] + height]));
        expect(turned!.origin).toEqual(near([0, -0.15, holder[2] + height]));
        expect([here!.normal, turned!.normal]).toEqual([near([-1, 0, 0]), near([0, -1, 0])]);
        expect(massOf(mechanism)).toBe(11);
    });

    it("should hold its cutter the same way round however little it leans", () => {
        // Arrange
        const cutter = tools.sawBlade({});

        // Act
        const [straight, leaning] = [0, 1e-6].map(angle => frameOf(make("spindle", { angle, cutter }), "tcp"));

        // Assert
        expect(straight!.origin).toEqual(near(leaning!.origin));
        expect(straight!.normal).toEqual(near(leaning!.normal));
    });

    it("should take a cutter of one's own", () => {
        // Arrange
        const own = tools.create({ toolPoint: tools.toolPoint({ position: [0, 0, 0.07] }) });

        // Act
        const mechanism = make("spindle", { angle: 0, cutter: own });

        // Assert
        expect(frameOf(mechanism, "tcp").origin[2] - frameOf(mechanism, "holder").origin[2]).toBeCloseTo(0.07, 9);
    });

    it.each<[string, () => unknown]>([
        ["has no `base`", () => ({ joints: [], links: [{ name: "stub" }], connectors: [{ name: "shaft", link: "stub", frame }] })], ["is a spindle itself", () => tools.spindle({})],
        ["has a `base` that moves", () => ({ ...tools.gripper({}), connectors: [{ name: "base", link: "left finger", frame }] })],
    ])("should say what goes into it when a cutter %s", (_, cutter) => {
        // Act
        const refused = refusal(() => make("spindle", { cutter: cutter() }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property: "cutter", message: "`cutter` does not fit into a spindle; give one that `tools.endMill`, `tools.sawBlade` or `tools.create` makes." });
    });

    it("should name what is wrong with a cutter that is no mechanism", () => {
        // Act
        const refused = refusal(() => make("spindle", { cutter: { joints: 7 } }));

        // Assert
        expect(refused).toMatchObject({ name: "InputError", property: "cutter", message: expect.stringContaining("`cutter` cannot be used") });
    });
});

describe("cutters", () => {
    it("should mill at the middle of the tip, the whole of it as long as asked", () => {
        // Act
        const mechanism = make("endMill", { diameter: 0.02, length: 0.14 });

        // Assert
        expect(boundsOf(mechanism).max[2]).toBeCloseTo(0.14, 6);
        expect(frameOf(mechanism, "tcp")).toEqual({ origin: near([0, 0, 0.14]), normal: near([0, 0, 1]), direction: near([1, 0, 0]) });
    });

    it("should have a holder no wider than its cutter asks for when it is long", () => {
        // Act
        const [usual, long] = [0.1, 0.3].map(length => make("endMill", { diameter: 0.012, length }));

        // Assert
        const [short, wide] = [usual!, long!].map(mechanism => boundsOf({ joints: [], links: [{ name: "nut", shape: { bodies: bodiesOf(mechanism).slice(1, 3), frame } }] }).max[0]);
        expect(wide).toBeLessThan(1.25 * short!);
        expect(wide).toBeGreaterThan(0.012);
        expect(boundsOf(long!).max[2]).toBeCloseTo(0.3, 6);
    });

    it.each([[0.25, 0.003], [0.25, 0.02], [0.05, 0.03]])("should saw at half the height of a blade %d wide and %d thick, clear of its hub", (diameter, thickness) => {
        // Act
        const mechanism = make("sawBlade", { diameter, thickness });

        // Assert
        const blade = boundsOf({ joints: [], links: [{ name: "blade", shape: { bodies: bodiesOf(mechanism).slice(3, 4), frame } }] });
        const height = frameOf(mechanism, "tcp").origin[2];
        expect([blade.min[2], blade.max[2]]).toEqual(near([height - thickness / 2, height + thickness / 2], 5));
        expect(blade.min[2]).toBeGreaterThan(thickness);
    });

    it("should saw at the rim, facing out of the blade and along the cut", () => {
        // Act
        const mechanism = make("sawBlade", { diameter: 0.4 });

        // Assert
        const { min, max } = boundsOf(mechanism);
        const { origin, normal, direction } = frameOf(mechanism, "tcp");
        expect([max[0], max[1], min[0]].map(reach => Math.abs(reach))).toEqual(near([0.2, 0.2, 0.2], 3));
        expect([origin[0], origin[1]]).toEqual(near([0.2, 0]));
        expect([normal, direction]).toEqual([near([1, 0, 0]), near([0, 1, 0])]);
        expect(origin[2]).toBeGreaterThan(0);
        expect(origin[2]).toBeLessThan(max[2]);
    });
});

describe.each<[string, Kind, number]>([["a hot wire", "hotWire", 0.6], ["a diamond wire", "diamondWire", 0.7]])("%s", (_, kind, width) => {
    it("should work on its wire, facing out of the bow, its direction along the wire", () => {
        // Act
        const mechanism = make(kind, { depth: 0.5 });

        // Assert
        expect(frameOf(mechanism, "tcp")).toEqual({ origin: near([0, 0, 0.5]), normal: near([0, 0, 1]), direction: near([0, 1, 0]) });
        expect(boundsOf(mechanism, "bow").min[2]).toBeCloseTo(0, 6);
        expect(boundsOf(mechanism, "wire slide").max[2]).toBeCloseTo(0.5, 1);
    });

    it("should slide along the wire inside the bow and turn about it, both freely", () => {
        // Arrange
        const mechanism = make(kind);
        const depth = frameOf(mechanism, "tcp").origin[2];

        // Act
        const { origin, normal } = frameOf(mechanism, "tcp", [0.2, 30]);

        // Assert
        const { values } = mechanisms.inspect({ mechanism });
        expect(values).toMatchObject([{ joint: "wire slide", passive: true }, { joint: "wire turn", least: -80, most: 80, passive: true }]);
        expect(values[0]!.most).toBeLessThan(width / 2);
        expect(values[0]!.most).toBeGreaterThan(width * 0.4);
        expect(values[0]!.least).toBe(-values[0]!.most!);
        expect([origin, normal]).toEqual([near([0, 0.2, depth]), near([0.5, 0, Math.sqrt(3) / 2])]);
    });

    it("should leave the wire free between the ends of its bow, however wide or deep", () => {
        // Act
        const bows = [{ width: 2, depth: 0.3 }, { width: 0.3, depth: 1 }].map(sizes => boundsOf(make(kind, sizes), "bow"));

        // Assert
        expect(bows.map(({ min }) => min[2])).toEqual(near([0, 0]));
        expect(bows.map(({ max }, at) => max[1] > [1, 0.15][at]!)).toEqual([true, true]);
    });
});

describe("the free part of a wire", () => {
    const WIRES = new Set(["#ff5a1f", "#8a7a55"]);

    const crossingsAt = (height: number, corners: readonly number[][]): number[] => corners.flatMap(([, y, z], at) => {
        const [, nextY, nextZ] = corners[(at + 1) % corners.length]!;
        return (z! - height) * (nextZ! - height) < 0 ? [Math.abs(y! + (nextY! - y!) * (height - z!) / (nextZ! - z!))] : [];
    });

    const hardwareOn = (mechanism: Mechanism, height: number): number => {
        const wheelsOrPosts = bodiesOf(mechanism, "bow").filter(({ type, color }) => type === "revolved" && !WIRES.has(color!) && color !== "#4b4f55");
        return Math.min(...meshesOfTool({ joints: [], links: [{ name: "bow", shape: { bodies: wheelsOrPosts, frame } }] }).flatMap(({ positions, indices }) => Array.from({ length: indices.length / 3 }, (_, at) =>
            crossingsAt(height, [0, 1, 2].map(corner => positions.slice(indices[at * 3 + corner]! * 3, indices[at * 3 + corner]! * 3 + 3)))).flat()));
    };

    it.each<[Kind, number, number, number]>([
        ["hotWire", 0.6, 0.3, 0.001], ["hotWire", 2, 0.3, 0.002], ["hotWire", 0.3, 1, 0.001], ["diamondWire", 0.7, 0.45, 0.01], ["diamondWire", 2, 0.4, 0.01], ["diamondWire", 0.4, 1, 0.005],
    ])("should end before the hardware that holds it: a %s %d wide and %d deep", (kind, width, depth, wireDiameter) => {
        // Arrange
        const mechanism = make(kind, { width, depth, wireDiameter });

        // Act
        const most = mechanisms.inspect({ mechanism }).values[0]!.most;

        // Assert
        expect(most).toBeLessThan(hardwareOn(mechanism, depth));
        expect(most).toBeGreaterThan(0.35 * width);
    });
});

describe("a tool of one's own", () => {
    const toolPoint: Base.Frame = { origin: [0, 0.1, 0.4], normal: [0, 0, 1], direction: [1, 0, 0] };

    it("should be drawn from a file, from bodies or as lines, its weight halfway to its tool point unless said otherwise", () => {
        // Arrange
        const bodies: Inputs.Simulation.ShapeBody[] = [{ type: "revolved", profile: [[0, 0], [0.02, 0], [0.02, 0.4], [0, 0.4]] }];

        // Act
        const [lines, file, modelled] = [{}, { file: "torch.glb", part: "torch", scale: 1000, mass: 3, center: [0, 0, 0.1] satisfies Base.Point3 }, { bodies }].map(more => tools.create({ toolPoint, frame, ...more }));

        // Assert
        expect(lines!.links).toEqual([{ name: "tool body", mass: 1, center: near([0, 0.05, 0.2]) }]);
        expect(file!.links).toEqual([{ name: "tool body", mass: 3, center: near([0, 0, 0.1]), shape: { file: "torch.glb", part: "torch", scale: 1000, frame: expect.anything() } }]);
        expect(modelled!.links![0]!.shape!.bodies).toEqual(bodies);
        expect([lines, file, modelled].map(tool => frameOf(tool!, "tcp").origin)).toEqual([1, 2, 3].map(() => near([0, 0.1, 0.4])));
    });

    it.each<[string, object, string]>([
        ["no tool point", { toolPoint: undefined }, "toolPoint"], ["a weight below nothing", { mass: -1 }, "mass"], ["a middle that is no point", { center: [0, 1] }, "center"], ["no size", { file: "a.glb", scale: 0 }, "scale"],
        ["a size that is no number, also without a shape", { scale: NaN }, "scale"],
        ["a part without its file", { part: "torch" }, "file"], ["a file and bodies", { file: "a.glb", bodies: [{ type: "revolved", profile: [[0, 0], [1, 0], [1, 1]] }] }, "file"], ["no bodies", { bodies: [] }, "bodies"],
        ["a body that is no body", { bodies: [{ type: "ball" }] }, "bodies"], ["a frame that is none", { frame: "here" }, "frame"],
    ])("should refuse %s", (_, wrong, property) => {
        // Act
        const refused = refusal(() => tools.create({ toolPoint, ...wrong }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property });
    });
});

describe("a tool point from the numbers on a robot's screen", () => {
    it.each<[string, Base.Vector3, Base.Vector3, Base.Vector3]>([
        ["no turn", [0, 0, 0], [0, 0, 1], [1, 0, 0]],
        ["a turn about X", [90, 0, 0], [0, -1, 0], [1, 0, 0]],
        ["a turn about Y", [0, 90, 0], [1, 0, 0], [0, 0, -1]],
        ["a turn about Z", [0, 0, 90], [0, 0, 1], [0, 1, 0]],
        ["X before Y", [90, 90, 0], [0, -1, 0], [0, 0, -1]],
        ["Y before Z", [0, 90, 90], [0, 1, 0], [0, 0, -1]],
        ["X before Z", [90, 0, 90], [1, 0, 0], [0, 1, 0]],
    ])("should take %s as the robot does", (_, angles, normal, direction) => {
        // Act
        const point = tools.toolPoint({ position: [0.1, 0.2, 0.3], angles });

        // Assert
        expect(point).toEqual({ origin: [0.1, 0.2, 0.3], normal: near(normal), direction: near(direction) });
    });

    it("should refuse what are no numbers", () => {
        // Act
        const refused = [{ position: [0, 0] }, { position: [0, 0, 1], angles: [0, "45", 0] }].map(wrong => refusal(() => tools.toolPoint(wrong as Inputs.Simulation.ToolPointDto)));

        // Assert
        expect(refused).toMatchObject([{ name: "InputError", property: "position" }, { name: "InputError", property: "angles" }]);
    });
});

describe("a tool's weight on a robot", () => {
    const { ur3e, ur10e } = Inputs.Simulation.universalRobotsModelEnum;

    it("should be taken off what its maker says the robot carries, everything on the tool included", () => {
        // Act
        const load = tools.checkLoad({ robot: robots.universalRobots({ model: ur10e }), tool: tools.spindle({ cutter: tools.endMill({}) }) });

        // Assert
        expect(load).toMatchObject({ mass: expect.closeTo(9.8, 9), payload: 12.5, left: 2.7 });
        expect(load.message).toBe("The tool weighs 9.8 kg, which leaves 2.7 kg of the 12.5 kg the maker says the UR10e carries. Its load diagram may allow less, by how far out the weight is.");
    });

    it("should be told when it is too much, and when nothing is known of the robot", () => {
        // Act
        const [heavy, unknown] = [robots.universalRobots({ model: ur3e }), robots.sixAxisArm({})].map(robot => tools.checkLoad({ robot, tool: tools.diamondWire({}) }));

        // Assert
        expect(heavy).toMatchObject({ mass: 35, payload: 3, left: -32, message: expect.stringContaining("The tool weighs 35 kg, 32 kg more than the 3 kg the maker says the UR3e carries.") });
        expect(unknown).toEqual({ mass: 35, message: expect.stringContaining("What the robot carries is not known") });
    });

    it("should add up small weights without what is rounded off a number", () => {
        // Arrange
        const links = ["a", "b"].map((name, at) => mechanisms.link({ name, mass: [0.1, 0.2][at]!, center: [0, 0, 0] }));
        const tool = mechanisms.create({ joints: [], links, connectors: links.map(({ name }) => ({ name: `on ${name}`, link: name, frame })) });

        // Act
        const { mass, left } = tools.checkLoad({ robot: robots.universalRobots({ model: ur3e }), tool });

        // Assert
        expect([mass, left]).toEqual([0.3, 2.7]);
    });

    it("should refuse what is no robot and what is no tool", () => {
        // Act
        const wrongs: unknown[] = [{ robot: undefined, tool: tools.gripper({}) }, { robot: robots.cobot({}), tool: { links: [] } }];
        const refused = wrongs.map(wrong => refusal(() => tools.checkLoad(wrong as Inputs.Simulation.ToolLoadDto)));

        // Assert
        expect(refused).toMatchObject([{ property: "robot" }, { property: "tool" }]);
    });
});
