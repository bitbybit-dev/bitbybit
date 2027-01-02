import { BaseBitByBit, Clock } from "@bitbybit-dev/base";
import { describe, expect, it, vi } from "vitest";
import { TWO_LINKS } from "../../__test__/mechanisms";
import { loadedEngine } from "../../__test__/physics";
import type * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

const FILE = "https://example.com/part.glb";
const service = new SimulationService({ engine: loadedEngine });
const { cells, collisions, mechanisms, motion, physics, robots, tools } = service;
const { mesh } = new BaseBitByBit();

const arm = (): Inputs.Simulation.Mechanism => structuredClone(TWO_LINKS);

const partsOf = (value: unknown, path = ""): [object, string][] =>
    (typeof value === "object" && value !== null ? [[value, path], ...Object.entries(value).flatMap(([name, part]) => partsOf(part, path === "" ? name : `${path}.${name}`))] : []);

const shownContact = async (): Promise<unknown> => {
    const live = physics.live({ scene: cells.part({}), clock: new Clock(), showContact: true });
    await vi.waitFor(() => { expect(live.started).toBe(true); });
    const { pose } = live;
    live.dispose();
    return pose;
};

describe("what a method gives back", () => {
    it.each<[string, () => unknown]>([
        ["a mechanism with shapes", () => mechanisms.withShapes({ mechanism: arm(), file: FILE })],
        ["a mechanism with an add-on", () => mechanisms.withAddOn({ mechanism: arm(), link: "forearm", name: "lamp", file: FILE })],
        ["a mechanism of a design", () => mechanisms.fromDesign({ mechanism: arm(), file: FILE })],
        ["a pose", () => mechanisms.pose({ mechanism: arm() })],
        ["a joint", () => mechanisms.joint({ name: "pin", child: "rod", frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } })],
        ["a motion along points", () => motion.alongPoints({ mechanism: arm(), connector: "hand", points: [[70, 50, 0], [60, 50, 0]] })],
        ["an obstacle", () => collisions.obstacle({ name: "box", mesh: mesh.toIndexed({ mesh: mesh.frustum({ center: [0, 0, 0], bottomRadius: 1, topRadius: 1, height: 1 }) }) })],
        ["a loose object", () => cells.object({ name: "box", mechanism: cells.part({}), loose: true })],
        ["what touches in a live scene", shownContact],
        ["a push", () => physics.push({ link: "box" })],
        ["a part", () => cells.part({})],
        ["a table", () => cells.table({})],
        ["a pedestal", () => cells.pedestal({})],
        ["a tool rack", () => cells.toolRack({})],
        ["a cutter rack", () => cells.cutterRack({})],
        ["a gripper", () => tools.gripper({})],
        ["a suction cup", () => tools.suctionCup({})],
        ["a changer", () => tools.changer({})],
        ["a spindle with a cutter", () => tools.onChanger({ tool: tools.spindle({ cutter: tools.endMill({}) }) })],
        ["a spindle with a saw blade", () => tools.spindle({ cutter: tools.sawBlade({}) })],
        ["a hot wire", () => tools.hotWire({})],
        ["a diamond wire", () => tools.diamondWire({})],
        ["a tool of one's own", () => tools.create({ toolPoint: { origin: [0, 0, 1], normal: [0, 0, 1], direction: [1, 0, 0] } })],
        ["Robotiq's gripper", () => tools.robotiq({})],
        ["Franka's gripper", () => tools.franka({})],
        ["UFACTORY's gripper", () => tools.ufactory({})],
        ["what is known of a gripper", () => tools.modelInfo({ mechanism: tools.robotiq({}) })],
        ["an arm with six axes", () => robots.sixAxisArm({})],
        ["a cobot", () => robots.cobot({})],
        ["a scara", () => robots.scara({})],
        ["a delta robot", () => robots.delta({})],
        ["a rail", () => robots.rail({})],
        ["a turntable", () => robots.turntable({})],
        ["a humanoid", () => robots.humanoid({})],
        ["Universal Robots' arm", () => robots.universalRobots({})],
        ["Franka's arm", () => robots.franka({})],
        ["KUKA's arm", () => robots.kuka({ shapes: true })],
        ["ABB's arm", () => robots.abb({})],
        ["UFACTORY's arm", () => robots.ufactory({})],
        ["what is known of an arm", () => robots.modelInfo({ mechanism: robots.kuka({}) })],
        ["an arm from a table of axes", () => robots.fromAxisTable({ axes: [robots.axis({ name: "base", d: 0.3 }), robots.axis({ name: "elbow", a: 0.2 })] })],
    ])("should be the caller's own, so changing it changes no later one: %s", async (_case, made) => {
        // Arrange
        const first = new Set(partsOf(await made()).map(([part]) => part));

        // Act
        const shared = partsOf(await made()).filter(([part]) => first.has(part)).map(([, path]) => path);

        // Assert
        expect(shared).toStrictEqual([]);
    });
});
