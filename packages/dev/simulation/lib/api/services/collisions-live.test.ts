import type { Base } from "@bitbybit-dev/base";
import { Clock, LiveVariable } from "@bitbybit-dev/base";
import { describe, expect, it, vi } from "vitest";
import type { Block } from "../../__test__/collisions";
import { blockMesh, blockShape, poseOf, slider } from "../../__test__/collisions";
import { frameAt, SIX_AXIS_ARM } from "../../__test__/mechanisms";
import { seeded } from "../../kinematics/__test__/mechanisms";
import { bodyMeshes } from "../../mechanisms/body-meshes";
import { base } from "../../kinematics/geometry";
import type * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Pose = Inputs.Simulation.MechanismPose;
type Report = Inputs.Simulation.CollisionReport;
type Parts = Record<string, Base.IndexedMesh>;

const { collisions, mechanisms, motion } = new SimulationService();

const FILE = "https://example.com/robot.glb";
const BLOCK = blockMesh();

const pairsOf = ({ pairs }: Report): string[] => pairs.map(({ first, second }) => `${first} and ${second}`);

class FilesDouble implements Inputs.Simulation.ShapeFiles {
    readonly asked: string[] = [];
    private readonly loaded = new Map<string, Parts | undefined>();
    private readonly waiting = new Map<string, (() => void)[]>();

    meshesOf(address: string, part: string | undefined): Base.IndexedMesh[] | undefined {
        const parts = this.loaded.get(address);
        const mesh = parts?.[part ?? ""];
        return mesh === undefined ? undefined : [mesh];
    }

    async arrived(address: string): Promise<void> {
        this.asked.push(address);
        await new Promise<void>(resolve => { this.waiting.set(address, [...this.waiting.get(address) ?? [], resolve]); });
    }

    async load(address: string, parts: Parts | undefined): Promise<void> {
        this.loaded.set(address, parts);
        this.waiting.get(address)?.forEach(arrived => { arrived(); });
        this.waiting.delete(address);
        await new Promise<void>(resolve => { setTimeout(resolve, 5); });
    }
}

const inFile = (name: string, scale = 1): Inputs.Simulation.Mechanism => mechanisms.withShapes({ mechanism: slider(name), file: FILE, frame: frameAt([0, 0, 0]), scale });

describe("shapes that come from files", () => {
    it("should be waited for by a check, each file read once, and measured at their scale", async () => {
        // Arrange
        const files = new FilesDouble();
        const { collisions: own } = new SimulationService({ files });
        const poses = [poseOf(inFile("cart", 2)), poseOf(inFile("truck"), [1.75])];

        // Act
        const checking = own.check({ poses, distance: 0.3 });
        await files.load(FILE, { cart: BLOCK, truck: BLOCK });
        const report = await checking;

        // Assert
        expect(report.pairs).toEqual([expect.objectContaining({ first: "cart", second: "truck", distance: expect.closeTo(0.25, 9) })]);
        expect(report.unchecked).toEqual([]);
        expect(new Set(files.asked)).toEqual(new Set([FILE]));
    });

    it("should be turned over where they are mirrored", async () => {
        // Arrange
        const files = new FilesDouble();
        const { collisions: own } = new SimulationService({ files });
        const cart = inFile("cart");
        const mirrored = { ...cart, links: cart.links!.map(link => ({ ...link, shape: { ...link.shape!, mirrored: true } })) };

        // Act
        const checking = own.check({ poses: [poseOf(mirrored), poseOf(slider("low", { at: [0, -3, 0] })), poseOf(slider("high", { at: [0, 3, 0] }))] });
        await files.load(FILE, { cart: blockMesh({ at: [0, 3, 0] }) });

        // Assert
        expect(pairsOf(await checking)).toEqual(["cart and low"]);
    });

    it("should be named as still loading by a live check, which tells once they are there", async () => {
        // Arrange
        const files = new FilesDouble();
        const { collisions: own } = new SimulationService({ files });
        const live = own.live({ poses: [poseOf(inFile("cart")), poseOf(slider("truck"), [0.5])] });
        const told = vi.fn();
        live.subscribe(told);

        // Act
        const before = live.value;
        await files.load(FILE, { cart: BLOCK });

        // Assert
        expect(before).toMatchObject({ pairs: [], unchecked: ["cart"], message: "Not checked yet: the 3D shape of `cart` is still loading." });
        expect(told).toHaveBeenCalled();
        expect(live.value).toMatchObject({ unchecked: [], message: "`cart` touches `truck`." });
    });

    it("should be told as missing when their file fails, and asked for again by the next check only", async () => {
        // Arrange
        const files = new FilesDouble();
        const { collisions: own } = new SimulationService({ files });
        const poses = [poseOf(inFile("cart")), poseOf(slider("truck"), [0.5])];
        const live = own.live({ poses });
        const waited = live.value;

        // Act
        await files.load(FILE, undefined);
        const [failed, askedFor] = [live.value, files.asked.length];
        const again = own.check({ poses });
        await files.load(FILE, { cart: BLOCK });

        // Assert
        expect(waited.unchecked).toEqual(["cart"]);
        expect(failed.message).toBe("Not checked: `cart`, without a 3D shape here.");
        expect(askedFor).toBe(1);
        expect(pairsOf(await again)).toEqual(["cart and truck"]);
    });

    it("should not be asked for again by the next check once they are there", async () => {
        // Arrange
        const files = new FilesDouble();
        const { collisions: own } = new SimulationService({ files });
        const poses = [poseOf(inFile("cart")), poseOf(slider("truck"), [0.5])];
        const first = own.check({ poses });
        await files.load(FILE, { cart: BLOCK });

        // Act
        const second = await own.check({ poses });

        // Assert
        expect([await first, second].map(pairsOf)).toEqual([["cart and truck"], ["cart and truck"]]);
        expect(files.asked).toEqual([FILE]);
    });
});

describe("files that nobody can read", () => {
    it.each<[string, Partial<Inputs.Simulation.ShapeFiles>]>([
        ["cannot be asked for", { arrived: async () => await Promise.reject(new Error("offline")) }],
        ["hold triangles of points they lack", { meshesOf: () => [{ positions: [0, 0, 0], indices: [0, 1, 2] }] }],
        ["fail as they are handed over", { meshesOf: () => { throw new Error("broken"); } }],
        ["hold no triangles", { meshesOf: () => [{ positions: [], indices: [] }] }],
    ])("should leave a link unchecked when they %s, and be asked for again by the next check", async (_, broken) => {
        // Arrange
        const sound: Inputs.Simulation.ShapeFiles = { arrived: async () => { await Promise.resolve(); }, meshesOf: () => [BLOCK] };
        let files: Inputs.Simulation.ShapeFiles = { ...sound, ...broken };
        const { collisions: own } = new SimulationService({ files: { arrived: async address => { await files.arrived(address); }, meshesOf: (address, part) => files.meshesOf(address, part) } });
        const poses = [poseOf(inFile("cart")), poseOf(slider("truck"), [1.25])];

        // Act
        const failed = await own.check({ poses, distance: 0.3 });
        files = sound;
        const mended = await own.check({ poses, distance: 0.3 });

        // Assert
        expect(failed).toMatchObject({ pairs: [], unchecked: ["cart"], message: "Not checked: `cart`, without a 3D shape here." });
        expect(pairsOf(mended)).toEqual(["cart and truck"]);
    });
});

describe("a live check", () => {
    it("should measure a body anew once it is given as another object", () => {
        // Arrange
        const wall = new LiveVariable<Pose>(collisions.obstacle({ name: "wall", mesh: blockMesh({ at: [9, 0, 0] }) }));
        const watched = collisions.live({ poses: [poseOf(slider("cart")), wall], distance: 0.6 });
        const before = pairsOf(watched.value);

        // Act
        wall.value = collisions.obstacle({ name: "wall", mesh: blockMesh({ at: [1.5, 0, 0] }) });

        // Assert
        expect([before, pairsOf(watched.value)]).toEqual([[], ["cart and wall"]]);
    });

    it("should follow a moving mechanism, and be worked out only when something moved", () => {
        // Arrange
        const clock = new Clock();
        const cart = motion.live({ mechanism: slider("cart"), motion: motion.create({ times: [0, 10], values: [[0], [10]] }), clock });
        const live = collisions.live({ poses: [cart, collisions.obstacle({ name: "wall", mesh: blockMesh({ at: [6, 0, 0] }) })], distance: 0.25 });
        const told = vi.fn();
        live.subscribe(told);

        // Act
        const seen = [0, 4.8, 5.5, 7.1, 9].map(time => {
            clock.seek(time);
            return live.value.message;
        });

        // Assert
        expect(seen).toEqual(["", "`cart` is 0.2 from `wall`.", "`cart` touches `wall`.", "`cart` is 0.1 from `wall`.", ""]);
        expect(live.value).toBe(live.value);
        expect(told).toHaveBeenCalled();
    });

    it("should take poses that are a live value, or a live list of them", () => {
        // Arrange
        const both = new LiveVariable<Pose[]>([poseOf(slider("cart")), poseOf(slider("truck"), [3])]);
        const live = collisions.live({ poses: both as never });

        // Act
        const before = live.value;
        both.value = [poseOf(slider("cart")), poseOf(slider("truck"), [0.5])];

        // Assert
        expect(before.pairs).toEqual([]);
        expect(pairsOf(live.value)).toEqual(["cart and truck"]);
    });
});

describe("the check of an arm at random poses", () => {
    const LINKS: Record<string, Block> = {
        "column": { size: [180, 180, 400], at: [0, 0, 200] }, "upper arm": { size: [120, 110, 560], at: [100, 0, 625] }, "forearm": { size: [400, 100, 100], at: [300, 0, 850] },
        "hand": { size: [80, 90, 90], at: [590, 0, 850] }, "flange": { size: [200, 140, 60], at: [700, 0, 850] },
    };
    const arm = { ...SIX_AXIS_ARM, links: Object.entries(LINKS).map(([name, block]) => ({ name, shape: blockShape(block) })) };
    const wall = blockMesh({ size: [100, 1200, 900], at: [560, 0, 450] });
    const { joints } = mechanisms.pose({ mechanism: arm });
    const WITHIN = 25;

    const random = seeded(41);
    const { values: limits } = mechanisms.inspect({ mechanism: arm });
    const poses = Array.from({ length: 400 }, () => mechanisms.pose({ mechanism: arm, values: limits.map(({ least = -180, most = 180 }) => least + random() * (most - least)) }));

    const placed = ({ links }: Pose): [string, Base.Mesh3][] => links.filter(({ shape }) => shape !== undefined).map(({ link, matrix, shape }) => {
        const [mesh] = bodyMeshes(shape!.bodies!);
        const triangles = base.mesh.fromIndexed({ mesh: mesh! });
        return [link, triangles.map(triangle => base.point.transformPoints({ points: triangle, transformation: [matrix] }) as Base.Triangle3)];
    });

    const expected = (pose: Pose): string[] => {
        const bodies = placed(pose);
        const neighbours = new Set(joints.flatMap(({ parent, child }) => [`${parent} and ${child}`, `${child} and ${parent}`]));
        const isClose = (mesh1: Base.Mesh3, mesh2: Base.Mesh3): boolean => base.mesh.meshesWithin({ mesh1, mesh2, distance: WITHIN });
        const own = bodies.flatMap(([first, mesh], at) => bodies.slice(at + 1).filter(([second, other]) => !neighbours.has(`${first} and ${second}`) && isClose(mesh, other)).map(([second]) => `${first} and ${second}`));
        return [...own, ...bodies.filter(([, mesh]) => isClose(mesh, base.mesh.fromIndexed({ mesh: wall }))).map(([link]) => `${link} and wall`)].sort();
    };

    it("should miss nothing and invent nothing, whether it starts anew or goes on from the pose before", async () => {
        // Arrange
        const obstacle = collisions.obstacle({ name: "wall", mesh: wall });
        const now = new LiveVariable(poses[0]!);
        const live = collisions.live({ poses: [now, obstacle], distance: WITHIN });

        // Act
        const followed = poses.map(pose => {
            now.value = pose;
            return pairsOf(live.value).sort();
        });
        const anew = await Promise.all(poses.slice(0, 100).map(async pose => pairsOf(await collisions.check({ poses: [pose, obstacle], distance: WITHIN })).sort()));

        // Assert
        const right = poses.map(expected);
        expect(followed).toEqual(right);
        expect(anew).toEqual(right.slice(0, 100));
        expect(right.filter(pairs => pairs.length > 0).length).toBeGreaterThan(50);
        expect(right.filter(pairs => pairs.length === 0).length).toBeGreaterThan(50);
    });
});

describe("how long a live check takes", () => {
    it("should stay far below a frame for a cell of many detailed bodies that move", () => {
        // Arrange
        const ball = base.mesh.revolve({ profile: Array.from({ length: 41 }, (_, at): Base.Point2 => [Math.sin(at / 40 * Math.PI) + 0, -Math.cos(at / 40 * Math.PI)]), segments: 60 });
        const shape = { bodies: [{ type: "mesh", mesh: { positions: ball.positions, indices: ball.indices } } as const], frame: frameAt([0, 0, 0]) };
        const names = Array.from({ length: 24 }, (_, at) => `ball ${at}`);
        const row = mechanisms.create({ joints: names.map(name => mechanisms.joint({ name: `slide ${name}`, child: name, frame: frameAt([0, 0, 0], [1, 0, 0]), type: "slider" as never })), links: names.map(name => ({ name, shape })) });
        const now = new LiveVariable(poseOf(row, names.map((_, at) => at * 2.05)));
        const live = collisions.live({ poses: [now], distance: 0.1 });
        const first = live.value;

        // Act
        const times = Array.from({ length: 60 }, (_, step) => {
            now.value = poseOf(row, names.map((_name, at) => at * 2.05 + Math.sin(step / 10 + at) * 0.02));
            const start = performance.now();
            void live.value;
            return performance.now() - start;
        }).sort((one, other) => one - other);

        // Assert
        expect(first.pairs).toHaveLength(23);
        expect(times[30]).toBeLessThan(30);
    });
});
