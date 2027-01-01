import { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt, SIX_AXIS_ARM } from "../../__test__/mechanisms";
import { FROM_THE_FLANGE, meshesOfTool } from "../../__test__/tool-bodies";
import { HAND_URDF, jointText, linkText, robotText, visualText } from "../../__test__/urdf";
import { base } from "../../kinematics/geometry";
import type * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;

const { leftHanded, rightHanded } = Base.coordinateSystemEnum;
const serviceIn = (coordinateSystem?: Base.coordinateSystemEnum): SimulationService => new SimulationService({ settings: () => (coordinateSystem === undefined ? {} : { coordinateSystem }) });
const [left, right] = [serviceIn(leftHanded), serviceIn(rightHanded)];

const ROBOTS: [string, (service: SimulationService) => Mechanism][] = [
    ["sixAxisArm", ({ robots }) => robots.sixAxisArm({})], ["cobot", ({ robots }) => robots.cobot({})], ["scara", ({ robots }) => robots.scara({})], ["delta", ({ robots }) => robots.delta({})],
    ["rail", ({ robots }) => robots.rail({})], ["turntable", ({ robots }) => robots.turntable({})], ["humanoid", ({ robots }) => robots.humanoid({})],
    ["universalRobots", ({ robots }) => robots.universalRobots({})], ["franka", ({ robots }) => robots.franka({})], ["kuka", ({ robots }) => robots.kuka({})], ["abb", ({ robots }) => robots.abb({})], ["ufactory", ({ robots }) => robots.ufactory({})],
    ["fromAxisTable", ({ robots }) => robots.fromAxisTable({ axes: [robots.axis({ name: "lift", d: 1, a: 0.3, alpha: -90, slides: true, limits: [0, 1] }), robots.axis({ name: "turn", d: 0.2, a: 0.5 })] })],
    ["fromUrdf", ({ robots }) => robots.fromUrdf({ urdf: HAND_URDF })],
    ["gripper", ({ tools }) => tools.gripper({})], ["suctionCup", ({ tools }) => tools.suctionCup({})], ["hotWire", ({ tools }) => tools.hotWire({})], ["diamondWire", ({ tools }) => tools.diamondWire({})],
    ["spindle with a saw", ({ tools }) => tools.spindle({ angle: 30, cutter: tools.sawBlade({}) })], ["spindle with a mill", ({ tools }) => tools.spindle({ cutter: tools.endMill({}) })],
    ["own tool", ({ tools }) => tools.create({ toolPoint: tools.toolPoint({ position: [0.1, 0.2, 0.3], angles: [20, 40, 60] }), center: [0.01, 0.02, 0.03] })],
    ["changer", ({ tools }) => tools.changer({})], ["mill on a changer", ({ tools }) => tools.onChanger({ tool: tools.spindle({ angle: 40, cutter: tools.endMill({}) }) })],
    ["toolRack", ({ cells }) => cells.toolRack({ places: 2 })], ["table", ({ cells }) => cells.table({})], ["pedestal", ({ cells }) => cells.pedestal({})], ["part", ({ cells }) => cells.part({ width: 0.12 })],
    ["an arm with a spindle", ({ mechanisms, robots, tools }) => mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.spindle({ cutter: tools.sawBlade({}) }) })],
    ["an arm on a rail", ({ mechanisms, robots }) => mechanisms.mount({ mechanism: robots.rail({}), connector: "carriage", mounted: robots.kuka({}) })],
];

const mirrored = ([x, y, z]: Base.Point3): Base.Point3 => [x, y, -z];

const centersOf = ({ links = [] }: Mechanism): Base.Point3[] => links.flatMap(({ center }) => (center === undefined ? [] : [center]));

const cornersOf = (mechanism: Mechanism): Base.Point3[] => (mechanism.links ?? []).flatMap(({ shape }) => {
    const frame = shape?.frame;
    return frame === undefined ? [] : meshesOfTool({ joints: [], links: [{ name: "own", shape: { ...shape!, frame: FROM_THE_FLANGE } }] }).flatMap(({ positions }) => Array.from({ length: positions.length / 3 }, (_, at): Base.Point3 => {
        const [x, y, z] = positions.slice(at * 3, at * 3 + 3) as Base.Point3;
        return base.frame.pointToWorld({ frame, point: [x, shape!.mirrored === true ? -y : y, z] });
    }));
});

const near = (point: Base.Point3): unknown[] => point.map(part => expect.closeTo(part, 9));

const turnedValues = ({ mechanisms }: SimulationService, mechanism: Mechanism): number[] =>
    mechanisms.inspect({ mechanism }).values.map(({ joint, kind, modelled, least = -90, most = 90 }, at) => (joint === "body" || joint === "quill" && kind === "angle" ? modelled : least + (most - least) * (0.2 + 0.6 * ((at * 0.37) % 1))));

describe("robots in a left-handed scene", () => {
    it.each(ROBOTS)("should look and move as in a right-handed one: %s", (_, make) => {
        // Arrange
        const [there, here] = [make(left), make(right)];
        const values = turnedValues(right, here);

        // Act
        const [shown, meant] = [left.mechanisms.pose({ mechanism: there, values }), right.mechanisms.pose({ mechanism: here, values })];

        // Assert
        expect(shown.connectors.map(({ frame: { origin, normal, direction } }) => [origin, normal, direction])).toEqual(meant.connectors.map(({ frame: { origin, normal, direction } }) => [origin, normal, direction].map(part => near(mirrored(part)))));
        expect(shown.joints.map(({ frame }) => frame.origin)).toEqual(meant.joints.map(({ frame }) => near(mirrored(frame.origin))));
        expect(left.mechanisms.check({ mechanism: there })).toEqual([]);
    });

    it.each(ROBOTS)("should have its weights and its shape where they are in a right-handed one: %s", (_, make) => {
        // Act
        const [there, here] = [make(left), make(right)];

        // Assert
        expect(centersOf(there)).toEqual(centersOf(here).map(center => near(mirrored(center))));
        expect(cornersOf(there)).toEqual(cornersOf(here).map(corner => near(mirrored(corner))));
    });

    it("should look at the bodies of every tool, and see one that is not turned over", () => {
        // Act
        const [there, here] = [left, right].map(({ tools }) => tools.diamondWire({}));

        // Assert
        const unturned = { ...there!, links: there!.links!.map(({ shape, ...link }) => (shape === undefined ? link : { ...link, shape: { ...shape, mirrored: false } })) };
        expect(cornersOf(here!).length).toBeGreaterThan(1000);
        expect(cornersOf(unturned)).not.toEqual(cornersOf(here!).map(corner => near(mirrored(corner))));
    });

    it("should carry their shapes and add-ons turned over with them, wherever the robot goes", () => {
        // Arrange
        const shapesOf = ({ mechanisms, robots }: SimulationService): (boolean | undefined)[] => {
            const arm = mechanisms.withAddOn({ mechanism: robots.universalRobots({ shapes: true }), link: "link 6", file: "hand.glb" });
            const mechanism = mechanisms.mount({ mechanism: robots.rail({}), connector: "carriage", mounted: arm });
            return mechanisms.pose({ mechanism }).links.flatMap(({ shape, addOns = [] }) => [shape, ...addOns].flatMap(own => (own === undefined ? [] : [own.mirrored])));
        };

        // Act
        const [there, here, plain] = [left, right, new SimulationService()].map(shapesOf);

        // Assert
        expect(there!.length).toBeGreaterThan(1);
        expect(new Set(there)).toEqual(new Set([true]));
        expect(new Set([...here!, ...plain!])).toEqual(new Set([undefined]));
    });

    it("should turn over every piece of a link that a URDF draws by several, and its inertia with them", () => {
        // Arrange
        const inertial = "<inertial><mass value=\"1\"/><inertia ixx=\"2\" iyy=\"2\" izz=\"2\" ixy=\"0.1\" ixz=\"0\" iyz=\"0\"/></inertial>";
        const pieces = ["one.stl", "two.stl"].map(file => visualText(`<mesh filename="${file}"/>`)).join("");
        const urdf = robotText(linkText("a"), linkText("b", inertial + pieces), jointText("j", "continuous", "a", "b"));

        // Act
        const [there, here] = [left, right].map(({ robots }) => robots.fromUrdf({ urdf, folder: "https://robots.test", frame: FROM_THE_FLANGE }).links!.find(({ name }) => name === "b")!);

        // Assert
        const piecesOf = ({ shape, addOns = [] }: Inputs.Simulation.MechanismLink): unknown[] => [shape!, ...addOns].map(({ file, mirrored: isMirrored }) => [file, isMirrored]);
        expect(piecesOf(there!)).toEqual([["https://robots.test/one.stl", true], ["https://robots.test/two.stl", true]]);
        expect(piecesOf(here!)).toEqual([["https://robots.test/one.stl", undefined], ["https://robots.test/two.stl", undefined]]);
        expect([there, here].map(link => link!.inertia)).toMatchObject([{ xy: expect.closeTo(-0.1, 9) as number, yz: 0 }, { xy: expect.closeTo(0.1, 9) as number, yz: 0 }]);
    });

    it("should leave a mechanism of one's own as its numbers say", () => {
        // Arrange
        const connector = left.mechanisms.connector({ name: "tip", link: "hand", frame: frameAt([1, 2, 3]) });

        // Act
        const [there, here] = [left, right].map(({ mechanisms }) => mechanisms.pose({ mechanism: mechanisms.create({ joints: SIX_AXIS_ARM.joints, connectors: [{ ...connector, link: SIX_AXIS_ARM.joints[0]!.child }] }) }));

        // Assert
        expect(there).toEqual(here);
    });
});
