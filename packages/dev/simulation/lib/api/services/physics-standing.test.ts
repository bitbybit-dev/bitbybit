import type { Base } from "@bitbybit-dev/base";
import { Clock } from "@bitbybit-dev/base";
import { describe, expect, it, vi } from "vitest";
import { frameAt, Y } from "../../__test__/mechanisms";
import { loadedEngine } from "../../__test__/physics";
import * as Inputs from "../inputs";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { cells, mechanisms, physics, robots } = new SimulationService({ engine: loadedEngine });
const { jointTypeEnum } = Inputs.Simulation;
const PULL = 9.81;
const AXLE = 1;
const POST_AT = 0.8;

const weighedLink = (name: string): string => `<link name="${name}"><inertial><origin xyz="0.1 0 0"/><mass value="2"/><inertia ixx="0.1" iyy="0.1" izz="0.1" ixy="0" ixz="0" iyz="0"/></inertial></link>`;

const BOLTED_URDF = `<robot name="bolted"><link name="world"/>${weighedLink("base_link")}${weighedLink("arm")}
    <joint name="to_world" type="fixed"><parent link="world"/><child link="base_link"/></joint>
    <joint name="shoulder" type="revolute"><parent link="base_link"/><child link="arm"/><origin xyz="0 0 1"/><axis xyz="0 1 0"/><limit lower="-1" upper="1" effort="100" velocity="1"/></joint></robot>`;

const INERTIA: Base.InertiaTensor = { xx: 1000, yy: 1000, zz: 1000, xy: 0, xz: 0, yz: 0 };

const boxFrom = ([left, low]: Base.Point2, [right, high]: Base.Point2): Simulation.LinkShape => ({
    frame: frameAt([0, 0, 0]), bodies: [{ type: "extruded", outline: [[left, low], [right, low], [right, high], [left, high]], depth: 0.2 }],
});

const placeAt = (name: string, link: string, x: number): Simulation.MechanismConnector => mechanisms.connector({ name, link, frame: frameAt([x, 0, 0], Y) });

const still = (name: string, shape: Simulation.LinkShape, places: readonly Simulation.MechanismConnector[] = [placeAt("base", name, 0)]): Simulation.Mechanism => mechanisms.create({
    joints: [], connectors: [...places], links: [{ name, mass: 50, center: [0, 0, 0], shape }],
});

const fastened = (name: string, shape: Simulation.LinkShape): Simulation.Mechanism => ({
    ...still(name, shape), joints: [mechanisms.joint({ name: `${name} in place`, type: jointTypeEnum.fastened, child: name, frame: frameAt([0, 0, 0]) })],
});

const TABLE = still("table", boxFrom([-1, -0.1], [1, 0]), [placeAt("left", "table", 0), placeAt("right", "table", POST_AT)]);

const BAR = mechanisms.create({
    joints: [mechanisms.joint({ name: "pin", child: "bar", frame: frameAt([0, AXLE, 0]), passive: true })],
    connectors: [placeAt("base", "stand", 0)],
    links: [{ name: "stand" }, { name: "bar", mass: 2, center: [0.5, AXLE, 0.1], shape: boxFrom([0, AXLE - 0.05], [1, AXLE + 0.05]) }],
});

const anglesOver = async (height: number | undefined, seconds = 1): Promise<{ readonly angles: number[]; readonly message: string }> => {
    const post = height === undefined ? [] : [cells.object({ name: "post", mechanism: still("post", boxFrom([-0.1, 0], [0.1, height])), on: "table", place: "right", by: "base" })];
    const scene = cells.create({ objects: [cells.object({ name: "table", mechanism: TABLE }), cells.object({ name: "lever", mechanism: BAR, on: "table", place: "left", by: "base" }), ...post] });
    const { cellMotion, message } = await physics.run({ scene, seconds, floor: false });
    return { angles: cellMotion!.moves.find(({ object }) => object === "lever")!.motion.values.map(([angle]) => angle!), message };
};

describe("what stands still in physics", () => {
    it("should run a URDF whose base is fixed to the world", async () => {
        // Arrange
        const robot = robots.fromUrdf({ urdf: BOLTED_URDF });

        // Act
        const { ok, loads } = await physics.run({ scene: robot, seconds: 1 });

        // Assert
        expect(ok).toBe(true);
        expect(loads[0]!.most).toBeCloseTo(2 * PULL * 0.1, 2);
    });

    it("should play that URDF live", async () => {
        // Arrange
        const robot = robots.fromUrdf({ urdf: BOLTED_URDF });
        const fastMachine = vi.spyOn(performance, "now").mockReturnValue(0);

        // Act
        const live = physics.live({ scene: robot, clock: new Clock({ playing: true }) });
        await vi.waitFor(() => { expect(live.started).toBe(true); });
        live.clock.advance(100);

        // Assert
        expect([live.message, live.clock.time]).toStrictEqual(["", 0.1]);
        live.dispose();
        fastMachine.mockRestore();
    });

    it("should run a design's assembly, in which a part is fastened in place and another turns on it", async () => {
        // Arrange
        const assembly = mechanisms.create({
            unit: "mm",
            joints: [
                mechanisms.joint({ name: "plate in place", type: jointTypeEnum.fastened, child: "plate", frame: frameAt([0, 0, 0]) }),
                mechanisms.joint({ name: "hinge", parent: "plate", child: "arm", frame: frameAt([0, 100, 0]) }),
            ],
            links: [mechanisms.link({ name: "plate", mass: 5, center: [0, 0, 0], inertia: INERTIA }), mechanisms.link({ name: "arm", mass: 1, center: [50, 100, 0], inertia: INERTIA })],
        });

        // Act
        const { ok, loads } = await physics.run({ scene: assembly, seconds: 1, floor: false });

        // Assert
        expect(ok).toBe(true);
        expect(loads).toMatchObject([{ joint: "hinge", most: expect.closeTo(PULL * 0.05, 2) as number }]);
    });

    it("should run a cell with a post that is fastened to the ground", async () => {
        // Arrange
        const part = cells.part({ length: 0.1, width: 0.1, height: 0.1, frame: { origin: [0, 0.7, 0.1], normal: Y, direction: [1, 0, 0] } });
        const scene = cells.create({ objects: [cells.object({ name: "post", mechanism: fastened("post", boxFrom([-0.1, 0], [0.1, 0.5])) }), cells.object({ name: "part", mechanism: part, loose: true })] });

        // Act
        const { ok, cellMotion } = await physics.run({ scene, seconds: 1 });

        // Assert
        expect(ok).toBe(true);
        expect(cellMotion!.moves.find(({ object }) => object === "part")!.motion.values.at(-1)![1]!).toBeCloseTo(-0.2, 3);
    });

    it("should not count a fastened base without a weight among the links it weighed by their shape", async () => {
        // Arrange
        const robot = robots.fromUrdf({ urdf: BOLTED_URDF });
        const bare = { ...robot, links: robot.links!.filter(({ name }) => name !== "base_link") };

        // Act
        const { estimated } = await physics.run({ scene: bare, seconds: 0.1 });

        // Assert
        expect(estimated).toStrictEqual([]);
    });
});

describe("two objects on one table", () => {
    it("should touch: a bar comes to rest on a post", async () => {
        // Arrange
        const [height, reach] = [0.5, POST_AT + 0.1];

        // Act
        const { angles } = await anglesOver(height, 3);

        // Assert
        const lying = -Math.atan((AXLE - height) / reach) * 180 / Math.PI;
        expect(Math.min(...angles)).toBeGreaterThan(lying - 3);
        expect(angles.at(-1)!).toBeLessThan(-20);
    });

    it("should hold each other where they touch from the start", async () => {
        // Act
        const { angles } = await anglesOver(AXLE - 0.05);

        // Assert
        expect(Math.min(...angles)).toBeGreaterThan(-0.5);
    });

    it("should not be thrown apart when they stand inside each other", async () => {
        // Act
        const [{ angles, message }, { angles: alone }] = await Promise.all([anglesOver(AXLE), anglesOver(undefined)]);

        // Assert
        expect(Math.max(...angles)).toBeLessThanOrEqual(0);
        expect(angles.at(-1)!).toBeCloseTo(alone.at(-1)!, 6);
        expect(message).toBe("It ran for 1 s.");
    });

    it("should pass through what it stands on itself", async () => {
        // Act
        const { angles } = await anglesOver(undefined);

        // Assert
        expect(Math.min(...angles)).toBeLessThan(-150);
    });
});
