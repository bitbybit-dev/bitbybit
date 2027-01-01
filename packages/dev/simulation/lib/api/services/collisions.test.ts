import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import { describe, expect, it, vi } from "vitest";
import { blockBody, blockMesh, blockShape, poseOf, slider } from "../../__test__/collisions";
import { frameAt, TWO_LINKS, Y } from "../../__test__/mechanisms";
import { base } from "../../kinematics/geometry";
import { seeded } from "../../kinematics/__test__/mechanisms";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Pose = Inputs.Simulation.MechanismPose;
type Report = Inputs.Simulation.CollisionReport;

const { collisions, mechanisms, tools } = new SimulationService();
const { metre, millimetre, inch } = Inputs.Base.unitOfLengthEnum;

const pairsOf = ({ pairs }: Report): string[] => pairs.map(({ first, second }) => `${first} and ${second}`);

const checked = async (poses: Pose[], settings: Omit<Inputs.Simulation.CheckCollisionsDto, "poses"> = {}): Promise<Report> => await collisions.check({ poses, ...settings });

const withBlocks = (mechanism: Mechanism, blocks: Record<string, Inputs.Simulation.LinkShape>): Mechanism => {
    const own = mechanism.links ?? [];
    const names = [...new Set([...own.map(({ name }) => name), ...Object.keys(blocks)])];
    return { ...mechanism, links: names.map(name => ({ name, ...own.find(link => link.name === name), ...(blocks[name] === undefined ? {} : { shape: blocks[name] }) })) };
};

const fastened = (name: string, parent: string, child: string): Inputs.Simulation.MechanismJoint => mechanisms.joint({ name, parent, child, type: Inputs.Simulation.jointTypeEnum.fastened, frame: frameAt([0, 0, 0]) });

const turning = (name: string, parent: string, child: string): Inputs.Simulation.MechanismJoint => mechanisms.joint({ name, parent, child, frame: frameAt([0, 0, 0]) });

const CHAIN = withBlocks(mechanisms.create({
    joints: [
        mechanisms.joint({ name: "first", child: "one", frame: frameAt([0, 0, 0], Y) }), mechanisms.joint({ name: "second", parent: "one", child: "two", frame: frameAt([10, 0, 0], Y) }),
        mechanisms.joint({ name: "third", parent: "two", child: "three", frame: frameAt([20, 0, 0], Y) }),
    ],
}), {
    one: blockShape({ size: [10, 1, 1], at: [5, 0, 0] }), two: blockShape({ size: [10, 1, 1], at: [15, 0, 0] }), three: blockShape({ size: [10, 1, 1], at: [25, 0, 0] }),
});

describe("bodies that come near each other", () => {
    it("should be told with their distance, their nearest points and where each stands", async () => {
        // Act
        const { pairs: [near], bodies, within } = await checked([poseOf(slider("cart")), poseOf(slider("truck"), [1.5])], { distance: 0.6 });

        // Assert
        expect(near).toEqual({ first: "cart", second: "truck", label: "0.5", distance: expect.closeTo(0.5, 9), touching: false, point1: expect.any(Array), point2: expect.any(Array), outline: [] });
        expect([near!.point1[0], near!.point2[0]]).toEqual([0.5, 1]);
        expect(within).toBe(0.6);
        expect(bodies).toEqual([
            { name: "cart", shape: blockShape(), touching: false, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
            { name: "truck", shape: blockShape(), touching: false, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1.5, 0, 0, 1] },
        ]);
    });

    it("should be left out when they are farther apart than asked, without a word", async () => {
        // Act
        const report = await checked([poseOf(slider("cart")), poseOf(slider("truck"), [1.5])], { distance: 0.4 });

        // Assert
        expect(report).toEqual({ within: 0.4, linkLength: 1, pairs: [], bodies: [], unchecked: [], message: "" });
    });

    it("should be outlined where they cross, and marked as touching", async () => {
        // Act
        const { pairs: [crossing], bodies } = await checked([poseOf(slider("cart")), poseOf(slider("pole", { size: [0.2, 0.2, 5] }))]);

        // Assert
        const heights = crossing!.outline.flatMap(({ start, end }) => [start, end]).map(([, , z]) => Math.abs(z));
        expect([crossing!.distance, crossing!.touching]).toEqual([0, true]);
        expect(heights.length).toBeGreaterThan(8);
        expect(heights.every(height => Math.abs(height - 0.5) < 1e-9)).toBe(true);
        expect(bodies.map(({ touching }) => touching)).toEqual([true, true]);
    });

    it("should count one as touching where it lies inside two bodies of one link that run into each other", async () => {
        // Arrange
        const halves = { bodies: [blockBody({ size: [1.5, 2, 2], at: [-0.25, 0, 0] }), blockBody({ size: [1.5, 2, 2], at: [0.25, 0, 0] })], frame: frameAt([0, 0, 0]) };
        const housing = { ...slider("housing"), links: [{ name: "housing", shape: halves }] };
        const pinAt = (x: number): Pose => poseOf(slider("pin", { size: [0.1, 0.1, 0.1], at: [x, 0, 0] }));

        // Act
        const reports = await Promise.all([0, 0.8].map(async x => await checked([poseOf(housing), pinAt(x)])));

        // Assert
        expect(reports.map(({ message }) => message)).toEqual(["`housing` touches `pin`.", "`housing` touches `pin`."]);
    });

    it("should count one that lies wholly inside another as touching it", async () => {
        // Act
        const { pairs: [inside] } = await checked([poseOf(slider("housing", { size: [4, 4, 4] })), poseOf(slider("cart"))]);

        // Assert
        expect(inside).toMatchObject({ distance: 0, touching: true, outline: [] });
    });

    it("should be told when they only share a corner, wherever they stand", async () => {
        // Arrange
        const next = seeded(11);
        const pairs = Array.from({ length: 60 }, () => {
            const [first, second] = [0.05 + next(), 0.05 + next()];
            const corner: Base.Point3 = [4 * next() - 2, 4 * next() - 2, 4 * next() - 2];
            const beside = (size: number, side: number): Base.Point3 => corner.map(along => along + side * size / 2) as Base.Point3;
            return [poseOf(slider("cart", { size: [first, first, first], at: beside(first, -1) })), poseOf(slider("truck", { size: [second, second, second], at: beside(second, 1) }))];
        });

        // Act
        const reports = await Promise.all(pairs.map(async poses => await checked(poses, { distance: 0 })));

        // Assert
        expect(reports.map(({ pairs: found }) => found.length)).toEqual(pairs.map(() => 1));
    });

    it("should be marked one by one, the nearest pair told first", async () => {
        // Arrange
        const poses = [poseOf(slider("cart")), poseOf(slider("truck"), [1.4]), poseOf(slider("train"), [2])];

        // Act
        const { pairs, bodies, message } = await checked(poses, { distance: 0.5 });

        // Assert
        expect(pairs.map(({ first, second, touching }) => [first, second, touching])).toEqual([["cart", "truck", false], ["truck", "train", true]]);
        expect(bodies.map(({ name, touching }) => [name, touching])).toEqual([["cart", false], ["truck", true], ["train", true]]);
        expect(message).toBe("`truck` touches `train`. `cart` is 0.4 from `truck`.");
    });

    it("should tell only the three nearest pairs, and how many more there are", async () => {
        // Arrange
        const poses = ["one", "two", "three", "four"].map(name => poseOf(slider(name)));

        // Act
        const [all, some] = [await checked(poses), await checked(poses.slice(0, 3))];

        // Assert
        expect(all.pairs).toHaveLength(6);
        expect(all.message).toMatch(/^`one` touches `two`\. .* 3 more pairs are too near\.$/);
        expect(some.message).not.toContain("more");
    });

    it("should be told apart when they have the same name", async () => {
        // Act
        const report = await checked([poseOf(slider("cart")), poseOf(slider("cart"), [0.5])]);

        // Assert
        expect(pairsOf(report)).toEqual(["cart and cart (2)"]);
    });
});

describe("a check of shapes that need no loading", () => {
    it("should measure every pair once", async () => {
        // Arrange
        const measured = vi.spyOn(base.mesh, "clearance");

        // Act
        const report = await checked([poseOf(slider("cart")), poseOf(slider("truck"), [0.5])]);

        // Assert
        const count = measured.mock.calls.length;
        measured.mockRestore();
        expect([pairsOf(report), count]).toEqual([["cart and truck"], 1]);
    });

    it("should prepare a shape once for all checks, and anew only after five hundred others", async () => {
        // Arrange
        const prepared = vi.spyOn(base.mesh, "prepare");
        const { collisions: own } = new SimulationService();
        const first = (): Pose[] => [poseOf(slider("cart"))];
        const others = Array.from({ length: 500 }, (_, at) => poseOf(slider(`box ${at}`, { size: [1, 1, 2 + at / 100], at: [10 * (at + 1), 0, 0] })));
        const countOf = async (poses: Pose[]): Promise<number> => {
            prepared.mockClear();
            await own.check({ poses });
            return prepared.mock.calls.length;
        };

        // Act
        const counts = [await countOf(first()), await countOf(first()), await countOf(others), await countOf(first())];

        // Assert
        prepared.mockRestore();
        expect(counts).toEqual([1, 0, 500, 1]);
    });

    it("should measure a mesh at every frame it stands on", async () => {
        // Arrange
        const fence: Inputs.Simulation.LinkShape = { frame: frameAt([0, 0, 0]), bodies: [{ type: "mesh", mesh: blockMesh(), frames: [frameAt([5, 0, 0]), frameAt([9, 0, 0], [1, 0, 0])] }] };
        const posts = mechanisms.create({ joints: slider("fence").joints, links: [{ name: "fence", shape: fence }] });

        // Act
        const [between, beyond, before] = await Promise.all([7, 9.6, 3.8].map(async at => checked([poseOf(posts), poseOf(slider("cart", { size: [1, 1, 1] }), [at])], { distance: 1.1 })));

        // Assert
        expect([between, beyond, before].map(report => report!.pairs.map(({ distance }) => distance))).toEqual([[expect.closeTo(1, 9)], [0], [expect.closeTo(0.2, 9)]]);
    });
});

describe("which bodies are compared", () => {
    it("should be all but the two links of a joint, which always touch", async () => {
        // Act
        const [straight, folded] = [await checked([poseOf(CHAIN)]), await checked([poseOf(CHAIN, [0, 150, 100])])];

        // Assert
        expect(straight.pairs).toEqual([]);
        expect(pairsOf(folded)).toEqual(["one and three"]);
    });

    it("should leave out the two links that a joint holds together to close a loop", async () => {
        // Arrange
        const joints = [
            mechanisms.joint({ name: "left", child: "crank", frame: frameAt([0, 0, 0]) }), mechanisms.joint({ name: "top", parent: "crank", child: "bar", frame: frameAt([0, 4, 0]) }),
            mechanisms.joint({ name: "right", child: "rocker", frame: frameAt([8, 0, 0]) }), mechanisms.joint({ name: "closing", parent: "bar", child: "rocker", frame: frameAt([8, 4, 0]), closesLoop: true }),
        ];
        const linkage = withBlocks(mechanisms.create({ joints }), { crank: blockShape({ size: [1, 4, 1], at: [0, 2, 0] }), bar: blockShape({ size: [8, 1, 1], at: [4, 4, 0] }), rocker: blockShape({ size: [1, 4, 1], at: [8, 2, 0] }) });

        // Act
        const report = await checked([poseOf(linkage)]);

        // Assert
        expect(report).toMatchObject({ pairs: [], unchecked: [] });
    });

    it("should leave out links that are fastened to each other, over any number of joints", async () => {
        // Arrange
        const welded = withBlocks(mechanisms.create({ joints: [...slider("cart").joints, fastened("a", "cart", "frame"), fastened("b", "frame", "box")] }), { cart: blockShape(), frame: blockShape(), box: blockShape() });

        // Act
        const report = await checked([poseOf(welded), poseOf(slider("truck"), [0.9])]);

        // Assert
        expect(pairsOf(report)).toEqual(["cart and truck", "frame and truck", "box and truck"]);
    });

    it("should keep what is fastened to a link that turns freely but carries on, against the link it turns on", async () => {
        // Arrange
        const swing = mechanisms.create({
            joints: [
                ...slider("cart").joints, { ...mechanisms.joint({ name: "hinge", parent: "cart", child: "arm", frame: frameAt([0, 0, 0], Y) }), passive: true },
                mechanisms.joint({ name: "weld", parent: "arm", child: "plate", type: Inputs.Simulation.jointTypeEnum.fastened, frame: frameAt([0, 0, 0]) }), mechanisms.joint({ name: "wrist", parent: "arm", child: "hand", frame: frameAt([9, 0, 0], Y) }),
            ],
        });

        // Act
        const report = await checked([poseOf(withBlocks(swing, { cart: blockShape(), arm: blockShape({ size: [8, 0.2, 0.2], at: [4, 0, 0] }), plate: blockShape({ at: [0.9, 0, 0] }), hand: blockShape({ at: [9, 0, 0] }) }))]);

        // Assert
        expect(pairsOf(report)).toEqual(["cart and plate"]);
    });

    it.each<[string, Inputs.Simulation.MechanismJoint[], string[]]>([
        ["before a joint", [fastened("weld", "cart", "flange"), turning("spin", "flange", "cutter")], []],
        ["after a joint", [turning("spin", "cart", "flange"), fastened("weld", "flange", "cutter")], []],
        ["before a joint, with more fastened to it", [fastened("camera weld", "flange", "camera"), fastened("weld", "cart", "flange"), turning("spin", "flange", "cutter")], ["camera and cutter"]],
        ["before a joint, but two links away", [fastened("weld", "cart", "flange"), fastened("camera weld", "flange", "camera"), fastened("end weld", "camera", "end"), turning("spin", "end", "cutter")], ["cart and cutter"]],
        ["before a wheel that spins freely and carries a tire", [fastened("weld", "cart", "flange"), { ...turning("spin", "flange", "cutter"), passive: true }, fastened("tire weld", "cutter", "camera")], []],
    ])("should compare the nearest link fastened to an empty one as if it were at the joint: %s", async (_, joints, pairs) => {
        // Arrange
        const mechanism = mechanisms.create({ joints: [...slider("cart").joints, ...joints] });
        const shapes = { cart: blockShape(), cutter: blockShape(), ...(joints.some(({ child }) => child === "camera") ? { camera: blockShape() } : {}) };

        // Act
        const report = await checked([poseOf(withBlocks(mechanism, shapes))]);

        // Assert
        expect(pairsOf(report)).toEqual(pairs);
    });

    it("should leave out the fingers of one hand, which close on each other", async () => {
        // Arrange
        const gripper = tools.gripper({});
        const closed = gripper.joints.filter(({ follows }) => follows === undefined).map(() => 0);

        // Act
        const report = await checked([poseOf(gripper, closed)]);

        // Assert
        expect(report.pairs).toEqual([]);
    });

    it.each<[string, { piece?: true }, string[]]>([
        ["a further piece of it", { piece: true }, ["cart and cutter"]],
        ["an add-on", {}, ["cap and cutter"]],
    ])("should count an empty link as the body at its joint only when what it carries is its own: %s", async (_, own, pairs) => {
        // Arrange
        const mechanism = mechanisms.create({ joints: [...slider("cart").joints, fastened("weld", "cart", "flange"), turning("spin", "flange", "cutter")] });
        const shaped = withBlocks(mechanism, { cart: blockShape(), cutter: blockShape({ at: [0.8, 0, 0] }) });
        const cap = { ...blockShape({ at: [0.5, 0, 0] }), name: "cap", ...own };

        // Act
        const report = await checked([poseOf({ ...shaped, links: [...shaped.links!, { name: "flange", addOns: [cap] }] })]);

        // Assert
        expect(pairsOf(report)).toEqual(pairs);
    });

    it("should leave out links that are fastened to each other all around a ring", async () => {
        // Arrange
        const ring = mechanisms.create({ joints: [...slider("one").joints, fastened("first", "one", "two"), fastened("second", "two", "three"), { ...fastened("third", "one", "three"), closesLoop: true }] });

        // Act
        const report = await checked([poseOf(withBlocks(ring, { one: blockShape(), two: blockShape(), three: blockShape() })), poseOf(slider("cart", { at: [0.5, 0, 0] }))]);

        // Assert
        expect(pairsOf(report).sort()).toEqual(["one and cart", "three and cart", "two and cart"]);
    });

    it("should leave out what is fastened to the ground against what stands on it", async () => {
        // Arrange
        const post = mechanisms.create({ joints: [mechanisms.joint({ name: "bolts", child: "post", type: Inputs.Simulation.jointTypeEnum.fastened, frame: frameAt([0, 0, 0]) })] });
        const floor = collisions.obstacle({ name: "floor", mesh: blockMesh({ size: [20, 20, 1], at: [0, 0, -0.5] }) });

        // Act
        const report = await checked([floor, poseOf(withBlocks(post, { post: blockShape() })), poseOf(slider("cart"), [0.5])]);

        // Assert
        expect(pairsOf(report).sort()).toEqual(["floor and cart", "post and cart"]);
    });

    it("should leave out what stands still on the ground, in one pose and across them, and keep what moves over it", async () => {
        // Arrange
        const [floor, wall] = [{ size: [20, 20, 1], at: [0, 0, -1] }, { size: [1, 20, 5], at: [4, 0, 0] }].map((block, at) => collisions.obstacle({ name: at === 0 ? "floor" : "wall", mesh: blockMesh(block as object) }));

        // Act
        const report = await checked([floor!, wall!, poseOf(slider("cart"), [3.2])]);

        // Assert
        expect(pairsOf(report)).toEqual(["floor and cart", "wall and cart"]);
    });

    it("should leave out what the caller allows, in either order", async () => {
        // Arrange
        const poses = [poseOf(slider("cutter")), poseOf(slider("part")), poseOf(slider("clamp"))];

        // Act
        const report = await checked(poses, { allowed: [collisions.mayTouch({ first: "part", second: "cutter" })] });

        // Assert
        expect(pairsOf(report)).toEqual(["cutter and clamp", "part and clamp"]);
    });

    it("should keep what is allowed to the one that is named, of several with one name", async () => {
        // Arrange
        const poses = [poseOf(slider("cutter")), poseOf(slider("cutter")), poseOf(slider("part"))];
        const allowing = async (first: string): Promise<string[]> => pairsOf(await checked(poses, { allowed: [collisions.mayTouch({ first, second: "part" })] }));

        // Act
        const [one, other] = [await allowing("cutter"), await allowing("cutter (2)")];

        // Assert
        expect(one).toEqual(["cutter and cutter (2)", "cutter (2) and part"]);
        expect(other).toEqual(["cutter and cutter (2)", "cutter and part"]);
    });

    it("should allow the further pieces of a link with it, and not those of another link of its name", async () => {
        // Arrange
        const pieced = { ...slider("arm"), links: [{ name: "arm", shape: blockShape(), addOns: [{ ...blockShape({ at: [0, 0, 2] }), name: "arm 2", piece: true as const }] }] };
        const post = poseOf(slider("post", { size: [0.2, 0.2, 9] }));

        // Act
        const report = await checked([poseOf(pieced), poseOf(pieced, [0.2]), post], { allowed: [{ first: "arm (2)", second: "post" }] });

        // Assert
        expect(pairsOf(report).filter(pair => pair.endsWith("post"))).toEqual(["arm and post", "arm 2 and post"]);
    });

    it("should refuse to allow a name that nothing has", async () => {
        // Act
        const wrong = checked([poseOf(slider("cutter"))], { allowed: [{ first: "cutter", second: "prt" }] });

        // Assert
        await expect(wrong).rejects.toThrow(new InputError("`allowed[0]` names `prt`, which is no link, add-on or object of the poses.", "allowed"));
    });

    it("should count an add-on as a body of its own: never against its link, always against the next one", async () => {
        // Arrange
        const hose = { ...blockShape({ size: [2, 1, 1], at: [10, 0, 1.2] }), name: "hose" };
        const dressed = { ...CHAIN, links: CHAIN.links!.map(link => (link.name === "one" ? { ...link, addOns: [hose] } : link)) };

        // Act
        const report = await checked([poseOf(dressed)], { distance: 0.25 });

        // Assert
        expect(report.pairs).toEqual([expect.objectContaining({ first: "hose", second: "two", distance: expect.closeTo(0.2, 9) })]);
        expect(report.bodies.map(({ name }) => name)).toEqual(["hose", "two"]);
    });

    it("should hold a further piece of a link to the rules of that link", async () => {
        // Arrange
        const lid = { ...blockShape({ size: [2, 1, 1], at: [10, 0, 1.2] }), name: "one 2", piece: true };
        const poses = [poseOf({ ...CHAIN, links: CHAIN.links!.map(link => (link.name === "one" ? { ...link, addOns: [lid] } : link)) }), poseOf(slider("post", { at: [10, 0, 2.3] }))];

        // Act
        const [all, allowed] = [await checked(poses, { distance: 0.25 }), await checked(poses, { distance: 0.25, allowed: [{ first: "one", second: "post" }] })];

        // Assert
        expect(pairsOf(all)).toEqual(["one 2 and post"]);
        expect(pairsOf(allowed)).toEqual([]);
    });
});

describe("what could not be checked", () => {
    it("should be named, whether something else is near or not, and never hidden links", async () => {
        // Arrange
        const seen = poseOf(TWO_LINKS);
        const halfHidden = poseOf(mechanisms.create({ ...TWO_LINKS, links: [{ name: "forearm", hidden: true }] }));

        // Act
        const [both, one] = [await checked([seen, poseOf(slider("cart"))]), await checked([halfHidden])];

        // Assert
        expect([both, one].map(({ unchecked }) => unchecked)).toEqual([["upper arm", "forearm"], ["upper arm"]]);
        expect(both.message).toBe("Not checked: `upper arm` and `forearm`, without a 3D shape here.");
    });

    it("should be told apart when they have the same name, also from what was checked", async () => {
        // Arrange
        const bare = poseOf(mechanisms.create({ joints: slider("cart").joints }));

        // Act
        const report = await checked([bare, bare, poseOf(slider("cart")), poseOf(slider("truck"))]);

        // Assert
        expect(report.message).toBe("`cart (3)` touches `truck`. Not checked: `cart` and `cart (2)`, without a 3D shape here.");
    });

    it("should be named for the last link of a chain too, where nothing is drawn", async () => {
        // Arrange
        const arm = mechanisms.create({ joints: [mechanisms.joint({ name: "shoulder", child: "arm", frame: frameAt([0, 0, 0]) }), mechanisms.joint({ name: "knuckle", parent: "arm", child: "finger", frame: frameAt([9, 0, 0]) })] });

        // Act
        const { unchecked, message } = await checked([poseOf(withBlocks(arm, { arm: blockShape() }))]);

        // Assert
        expect(unchecked).toEqual(["finger"]);
        expect(message).toBe("Not checked: `finger`, without a 3D shape here.");
    });

    it("should be counted when there are many", async () => {
        // Arrange
        const names = ["a", "b", "c", "d", "e"];
        const bare = mechanisms.create({ joints: names.map((child, at) => mechanisms.joint({ name: `joint ${child}`, child, frame: frameAt([at, 0, 0]), ...(at === 0 ? {} : { parent: names[at - 1]! }) })), connectors: [mechanisms.connector({ name: "end", link: "e", frame: frameAt([9, 0, 0]) })] });

        // Act
        const { message } = await checked([poseOf(bare)]);

        // Assert
        expect(message).toBe("Not checked: `a`, `b`, `c` and 2 others, without a 3D shape here.");
    });

    it("should take in a shape of a file when nobody can read files here", async () => {
        // Act
        const report = await checked([poseOf(mechanisms.withShapes({ mechanism: slider("cart"), file: "https://example.com/cart.glb" }))]);

        // Assert
        expect(report).toMatchObject({ unchecked: ["cart"], message: "Not checked: `cart`, without a 3D shape here." });
    });
});

describe("the lengths of a report", () => {
    const [near, far] = [slider("cart", { size: [100, 100, 100] }, "mm"), slider("truck", { size: [100, 100, 100] }, "mm")];

    it("should be in the unit of the poses, the distance converted from its own", async () => {
        // Arrange
        const poses = [poseOf(near), poseOf(far, [108.5])];

        // Act
        const [untouched, inInches, inMillimeters, tooNear] = [await checked(poses), await checked(poses, { distance: 0.5, unit: inch }), await checked(poses, { unit: millimetre }), await checked(poses, { distance: 0.008, unit: metre })];

        // Assert
        expect([untouched, inInches, inMillimeters, tooNear].map(({ within }) => within)).toEqual([10, 12.7, 10, 8]);
        expect(untouched).toMatchObject({ unit: "mm", message: "`cart` is 8.5 mm from `truck`." });
        expect(untouched.pairs[0]!.distance).toBeCloseTo(8.5, 9);
        expect(tooNear.pairs).toEqual([]);
    });

    it("should be refused when the poses are in different units", async () => {
        // Act
        const mixed = checked([poseOf(near), poseOf(slider("table", {}, "m"))]);

        // Assert
        await expect(mixed).rejects.toThrow(new InputError("`poses` are in mm and in m; bring their mechanisms to one unit with `mechanisms.toUnit` first.", "poses"));
    });

    it("should go with obstacles, which name no unit", async () => {
        // Act
        const report = await checked([poseOf(near), collisions.obstacle({ mesh: blockMesh({ size: [100, 100, 100], at: [105, 0, 0] }) })]);

        // Assert
        expect(report.message).toBe("`cart` is 5 mm from `obstacle`.");
    });
});

describe("an obstacle", () => {
    it("should be a pose of one link that stands where its triangles are, and can be drawn", () => {
        // Arrange
        const mesh = blockMesh({ at: [3, 0, 0] });

        // Act
        const { links, joints, connectors } = collisions.obstacle({ name: "machine", mesh });

        // Assert
        expect(links).toEqual([{ link: "machine", lines: [], matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], shape: { bodies: [{ type: "mesh", mesh }], frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } } }]);
        expect([joints, connectors]).toEqual([[], []]);
    });

    it.each<[string, unknown]>([
        ["no triangle", { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [] }], ["half a point", { positions: [0, 0, 0, 1], indices: [0, 0, 0] }], ["a corner that is not there", { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 3] }],
        ["a number that is none", { positions: [0, 0, 0, 1, 0, NaN, 0, 1, 0], indices: [0, 1, 2] }], ["nothing at all", undefined], ["triangles as points", [[[0, 0, 0], [1, 0, 0], [0, 1, 0]]]],
    ])("should refuse a mesh with %s", (_, mesh) => {
        expect(() => collisions.obstacle({ mesh: mesh as Base.IndexedMesh })).toThrow(/^`mesh` must hold `positions` as finite numbers, three for each point, and `indices`/);
    });

    it("should refuse a name that is none", () => {
        expect(() => collisions.obstacle({ name: "", mesh: blockMesh() })).toThrow("`name` must be a name");
    });
});

describe("what a check refuses", () => {
    it.each<[string, object, string]>([
        ["no poses", { poses: [] }, "`poses` must hold poses as `mechanisms.pose` or `cells.pose` returns them"], ["a mechanism instead of its pose", { poses: [slider("cart")] }, "`poses` must hold poses"],
        ["a negative distance", { distance: -1 }, "`distance` must"], ["a unit nobody knows", { unit: "yard" }, "`unit` must"], ["a pair without a name", { allowed: [{ first: "cart" }] }, "`allowed[0].second` must be a name"],
    ])("should be %s", async (_, wrong, message) => {
        await expect(checked([poseOf(slider("cart"))], wrong)).rejects.toThrow(message);
    });

    it("should be a pair to allow without two names", () => {
        expect(() => collisions.mayTouch({ first: "cutter" } as Inputs.Simulation.MayTouchDto)).toThrow("`second` must be a name");
        expect(collisions.mayTouch({ first: "cutter", second: "part" })).toEqual({ first: "cutter", second: "part" });
    });

    it("should be a body of a kind nobody knows", () => {
        // Arrange
        const round = { ...blockBody(), type: "round" } as object as Inputs.Simulation.ShapeBody;
        const wrong = { ...slider("cart"), links: [{ name: "cart", shape: { ...blockShape(), bodies: [round] } }] };

        // Act & Assert
        expect(mechanisms.check({ mechanism: wrong })).toEqual([expect.objectContaining({ message: expect.stringContaining("must be `revolved`, `extruded` or `mesh`") })]);
    });
});
