import { Base, InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { makerRobot, MODELS } from "../../__test__/maker-robots";
import { frameAt, TWO_LINKS } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, robots, tools } = new SimulationService();
const ON_THE_GROUND = { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] };
const FILE = "https://example.com/arm.glb";

const shapesOf = ({ links = [] }: Simulation.Mechanism): (readonly [string, Simulation.LinkShape | undefined])[] => links.map(({ name, shape }) => [name, shape]);

describe("giving links shapes", () => {
    it("should give every link the part of the file that has its name, standing on the ground", () => {
        // Act
        const shaped = mechanisms.withShapes({ mechanism: TWO_LINKS, file: FILE });

        // Assert
        const { links } = mechanisms.inspect({ mechanism: TWO_LINKS });
        expect(Object.fromEntries(shapesOf(shaped))).toEqual(Object.fromEntries(links.map(link => [link, { file: FILE, part: link, frame: ON_THE_GROUND }])));
        expect(mechanisms.check({ mechanism: shaped })).toEqual([]);
    });

    it("should pass by a link that is hidden, for it has no part in the file", () => {
        // Arrange
        const mechanism = mechanisms.create({ ...TWO_LINKS, links: [mechanisms.link({ name: "upper arm", hidden: true })] });

        // Act
        const shaped = mechanisms.withShapes({ mechanism, file: FILE });

        // Assert
        expect(shaped.links).toEqual([{ name: "upper arm", hidden: true }, { name: "forearm", shape: { file: FILE, part: "forearm", frame: ON_THE_GROUND } }]);
    });

    it("should show a hidden link that is given a shape or an add-on by its name", () => {
        // Arrange
        const mechanism = mechanisms.create({ ...TWO_LINKS, links: [mechanisms.link({ name: "upper arm", hidden: true })] });

        // Act
        const shaped = mechanisms.withShapes({ mechanism, link: "upper arm", file: FILE });
        const equipped = mechanisms.withAddOn({ mechanism, link: "upper arm", name: "camera", file: FILE });

        // Assert
        const shape = { file: FILE, frame: ON_THE_GROUND };
        expect([shaped, equipped].map(({ links }) => links)).toStrictEqual([[{ name: "upper arm", shape }], [{ name: "upper arm", addOns: [{ name: "camera", ...shape }] }]]);
        expect([shaped, equipped].map(made => mechanisms.pose({ mechanism: made }).links.find(({ link }) => link === "upper arm"))).toMatchObject([{ shape }, { addOns: [{ name: "camera", ...shape }] }]);
    });

    it("should give one link the whole file or a part of it, and leave the others and what is known of them", () => {
        // Arrange
        const mechanism = mechanisms.create({ ...TWO_LINKS, links: [{ name: "forearm", mass: 2, center: [1, 2, 3] }] });
        const frame = frameAt([1, 0, 0]);

        // Act
        const whole = mechanisms.withShapes({ mechanism, link: "forearm", file: FILE, frame, scale: 1000 });
        const both = mechanisms.withShapes({ mechanism: whole, link: "upper arm", file: "upper.stl", part: "shell" });

        // Assert
        expect(whole.links).toEqual([{ name: "forearm", mass: 2, center: [1, 2, 3], shape: { file: FILE, frame, scale: 1000 } }]);
        expect(both.links).toEqual([...whole.links!, { name: "upper arm", shape: { file: "upper.stl", part: "shell", frame: ON_THE_GROUND } }]);
        expect(mechanism.links).toHaveLength(1);
    });

    it.each([
        ["a link the mechanism lacks", { link: "tail" }, "link", "`forearm`"],
        ["a part without the link that gets it", { part: "shell" }, "part", "name that link"],
        ["no file", { file: "" }, "file", "must be the address"],
        ["a part that is no name", { link: "forearm", part: 7 }, "part", "must name a part"],
        ["no size", { scale: 0 }, "scale", "above 0"],
        ["a frame without a direction", { frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [0, 1, 0] } }, "frame", "direction"],
    ])("should refuse %s", (_, wrong, property, said) => {
        // Act
        const thrown = refusal(() => mechanisms.withShapes({ mechanism: TWO_LINKS, file: FILE, ...wrong } as Simulation.WithShapesDto)) as InputError;

        // Assert
        expect(thrown).toBeInstanceOf(InputError);
        expect(thrown.property).toBe(property);
        expect(thrown.message).toContain(said);
    });

    it("should name what is wrong with a shape written by hand", () => {
        // Arrange
        const check = (shape: unknown) => mechanisms.check({ mechanism: { ...TWO_LINKS, links: [{ name: "forearm", shape }] } as Simulation.Mechanism }).map(({ path }) => path);

        // Act & Assert
        expect(check("arm.glb")).toEqual(["links[0].shape"]);
        expect(check({ file: FILE, frame: ON_THE_GROUND, scale: -1, url: "" })).toEqual(["links[0].shape.url", "links[0].shape.scale"]);
        expect(check({ part: 3 })).toEqual(["links[0].shape.file", "links[0].shape.part", "links[0].shape.frame"]);
    });

    describe("made of bodies", () => {
        const PIN = { type: "revolved", profile: [[0, 0], [2, 0], [2, 9], [0, 9]] };
        const PLATE = { type: "extruded", outline: [[0, 0], [9, 0], [9, 9], [0, 9]], depth: 3 };
        const issues = (body: object): string[] => mechanisms.check({ mechanism: { ...TWO_LINKS, links: [{ name: "forearm", shape: { bodies: [body], frame: ON_THE_GROUND } }] } as Simulation.Mechanism }).map(({ path }) => path.replace("links[0].shape.bodies[0]", ""));

        it("should take turned and raised ones, with all they can carry, and hand them on in the pose", () => {
            // Arrange
            const bodies = [
                { ...PIN, rounding: 0.5, segments: 24, color: "#c0c4c8", metallic: 1, roughness: 0, frames: [ON_THE_GROUND, ON_THE_GROUND] },
                { ...PLATE, holes: [[[2, 2], [4, 2], [4, 4]]], cornerRadius: 1, rounding: 0, twist: -90, scales: [[0, 1], [0.5, 1.2], [1, 0.1]], segments: 1 },
            ] as Simulation.ShapeBody[];
            const mechanism = { ...TWO_LINKS, links: [{ name: "forearm", shape: { bodies, frame: ON_THE_GROUND } }] } as Simulation.Mechanism;

            // Act
            const { links } = mechanisms.pose({ mechanism, values: [30, 40] });

            // Assert
            expect(mechanisms.check({ mechanism })).toEqual([]);
            expect(links.find(({ link }) => link === "forearm")!.shape!.bodies).toEqual(bodies);
        });

        it.each<[string, object, string[]]>([
            ["another kind", { type: "ball" }, [".type"]],
            ["what the other kind has", { ...PIN, depth: 3 }, [".depth"]],
            ["too few corners", { ...PIN, profile: [[0, 0], [1, 1]] }, [".profile"]],
            ["corners on one line", { ...PLATE, outline: [[0, 0], [1, 1], [2, 2]] }, [".outline"]],
            ["a corner past the axis", { ...PIN, profile: [[-1, 0], [2, 0], [2, 9]] }, [".profile"]],
            ["corners that are no pairs", { ...PLATE, outline: [[0, 0, 0], [9, 0, 0], [9, 9, 0]] }, [".outline"]],
            ["no depth", { ...PLATE, depth: 0 }, [".depth"]],
            ["holes that are no list", { ...PLATE, holes: 3 }, [".holes"]],
            ["a hole outside it", { ...PLATE, holes: [[[20, 20], [24, 20], [24, 24]]] }, [".holes[0]"]],
            ["a hole that is no outline", { ...PLATE, holes: [[[2, 2], [4, 2], [4, 4]], [[1, 1]]] }, [".holes[1]"]],
            ["a hole that crosses the outline between its corners", { ...PLATE, outline: [[0, 0], [9, 0], [9, 9], [0, 9], [0, 6], [6, 6], [6, 3], [0, 3]], holes: [[[1, 1], [2, 1], [2, 8], [1, 8]]] }, [".holes[0]"]],
            ["holes inside each other", { ...PLATE, holes: [[[1, 1], [8, 1], [8, 8]], [[5, 2], [7, 2], [7, 4]]] }, [".holes[1]"]],
            ["a hole in a corner that is rounded off", { ...PLATE, cornerRadius: 4, holes: [[[0.2, 0.2], [0.8, 0.2], [0.8, 0.8]]] }, [".holes[0]"]],
            ["an outline that crosses itself", { ...PLATE, outline: [[0, 0], [3, 2], [3, 0], [0, 1]] }, [".outline"]],
            ["a section that crosses itself", { ...PIN, profile: [[0, 0], [3, 2], [3, 0], [0, 1]] }, [".profile"]],
            ["too few sides", { ...PIN, segments: 2 }, [".segments"]],
            ["too many sides", { ...PIN, segments: 1001 }, [".segments"]],
            ["half a piece", { ...PLATE, segments: 1.5 }, [".segments"]],
            ["too many pieces in a corner", { ...PLATE, cornerRadius: 1, segments: 1001 }, [".segments"]],
            ["a twist that is no number", { ...PLATE, twist: "90" }, [".twist"]],
            ["a twist of too many turns", { ...PLATE, twist: 112501 }, [".twist"]],
            ["a twist back of too many turns for its many pieces", { ...PLATE, twist: -1801, segments: 500 }, [".twist"]],
            ["scales that are no list", { ...PLATE, scales: 0.5 }, [".scales"]], ["no scales", { ...PLATE, scales: [] }, [".scales"]], ["scales on a turned body", { ...PIN, scales: [[1, 1]] }, [".scales"]],
            ["scales that are no pairs of a height and a size", { ...PLATE, scales: [[0, 0], [2, 1], ["1", 1], [1], 7] }, [0, 1, 2, 3, 4].map(at => `.scales[${at}]`)],
            ["scales that do not rise", { ...PLATE, scales: [[0.5, 1], [0.5, 2], [0.2, 1], [0.3, 1]] }, [".scales[1]", ".scales[2]"]],
            ["roundings below nothing", { ...PLATE, cornerRadius: -1, rounding: -1 }, [".cornerRadius", ".rounding"]],
            ["more metal than there is", { ...PIN, metallic: 2, roughness: -1 }, [".metallic", ".roughness"]],
            ["a color that is no name", { ...PIN, color: 7 }, [".color"]],
            ["places that are no frames", { ...PIN, frames: [ON_THE_GROUND, "there"] }, [".frames[1]"]],
        ])("should be told of %s", (_, body, paths) => {
            // Act & Assert
            expect(issues(body)).toEqual(paths);
        });

        it("should take as many pieces as it says are the most", () => {
            // Arrange
            const most = [{ ...PIN, segments: 1000 }, { ...PLATE, cornerRadius: 1, segments: 1000, twist: 900 }, { ...PLATE, twist: 112500 }, { ...PLATE, twist: -1800, segments: 500 }];

            // Act & Assert
            expect(most.flatMap(issues)).toEqual([]);
        });

        it("should give either a file or bodies, one body at least", () => {
            // Arrange
            const check = (shape: object) => mechanisms.check({ mechanism: { ...TWO_LINKS, links: [{ name: "forearm", shape: { frame: ON_THE_GROUND, ...shape } }] } as Simulation.Mechanism }).map(({ path }) => path);

            // Act & Assert
            expect(check({ file: FILE, part: "pin", bodies: [PIN] })).toEqual(["links[0].shape.file", "links[0].shape.part"]);
            expect(check({ bodies: [] })).toEqual(["links[0].shape.bodies"]);
            expect(check({ bodies: "pin" })).toEqual(["links[0].shape.bodies"]);
        });
    });
});

describe("a mechanism with shapes", () => {
    it("should hand them on in its pose, as they are modelled", () => {
        // Arrange
        const mechanism = mechanisms.withShapes({ mechanism: TWO_LINKS, link: "forearm", file: FILE });

        // Act
        const { links } = mechanisms.pose({ mechanism, values: [30, 40] });
        const plain = mechanisms.pose({ mechanism: TWO_LINKS, values: [30, 40] });

        // Assert
        expect(links.find(({ link }) => link === "forearm")!.shape).toEqual({ file: FILE, frame: ON_THE_GROUND });
        expect(links.filter(link => "shape" in link)).toHaveLength(1);
        expect(links.map(({ link, matrix, lines }) => ({ link, matrix, lines }))).toEqual(plain.links);
    });

    it("should carry them along when it is mounted on another", () => {
        // Arrange
        const gripper = mechanisms.withShapes({ mechanism: tools.gripper({}), file: "gripper.glb" });
        const arm = robots.sixAxisArm({});
        const tool = arm.connectors!.find(({ name }) => name === "tool")!.frame;

        // Act
        const both = mechanisms.mount({ mechanism: arm, connector: "tool", mounted: gripper, prefix: "left " });

        // Assert
        const shapes = shapesOf(both).flatMap(([name, shape]) => (shape === undefined ? [] : [{ name, ...shape }]));
        expect(shapes.map(({ name }) => name)).toEqual(shapesOf(gripper).map(([name]) => `left ${name}`));
        shapes.forEach(({ name, part, frame }) => {
            expect(name).toBe(`left ${part}`);
            frame.origin.forEach((value, at) => expect(value).toBeCloseTo(tool.origin[at]!, 9));
            frame.normal.forEach((value, at) => expect(value).toBeCloseTo(tool.normal[at]!, 9));
        });
    });
});

describe("add-ons on the links of a mechanism", () => {
    const BOX = { name: "valve box", file: "box.glb", frame: ON_THE_GROUND };

    it("should be fastened beside a link's own shape, one after another, and leave the mechanism handed over as it is", () => {
        // Arrange
        const mechanism = mechanisms.withShapes({ mechanism: mechanisms.create({ ...TWO_LINKS, links: [] }), link: "forearm", file: FILE });

        // Act
        const one = mechanisms.withAddOn({ mechanism, link: "forearm", name: "valve box", file: "box.glb" });
        const two = mechanisms.withAddOn({ mechanism: one, link: "forearm", name: "hose", file: "hoses.glb", part: "long", frame: frameAt([1, 2, 3]), scale: 1000 });

        // Assert
        expect(two.links).toEqual([{ name: "forearm", shape: { file: FILE, frame: ON_THE_GROUND }, addOns: [BOX, { name: "hose", file: "hoses.glb", part: "long", frame: frameAt([1, 2, 3]), scale: 1000 }] }]);
        expect(mechanisms.check({ mechanism: two })).toEqual([]);
        expect(mechanism.links).toEqual([{ name: "forearm", shape: { file: FILE, frame: ON_THE_GROUND } }]);
    });

    it("should be handed on in the pose of the link they are on, with a shape or without", () => {
        // Arrange
        const mechanism = mechanisms.withAddOn({ mechanism: TWO_LINKS, link: "forearm", name: "valve box", file: "box.glb" });

        // Act
        const { links } = mechanisms.pose({ mechanism, values: [30, 40] });

        // Assert
        expect(links.filter(link => "addOns" in link || "shape" in link)).toMatchObject([{ link: "forearm", addOns: [BOX] }]);
        expect(links.some(link => "shape" in link)).toBe(false);
    });

    it("should come off by name or all at once, and nothing else with them", () => {
        // Arrange
        const shaped = mechanisms.withShapes({ mechanism: TWO_LINKS, file: FILE });
        const one = mechanisms.withAddOn({ mechanism: shaped, link: "forearm", name: "valve box", file: "box.glb" });
        const two = mechanisms.withAddOn({ mechanism: one, link: "upper arm", name: "hose", file: "hoses.glb" });

        // Act & Assert
        expect(mechanisms.withoutAddOns({ mechanism: two, names: ["hose"] })).toEqual(one);
        expect(mechanisms.withoutAddOns({ mechanism: two })).toEqual(shaped);
        expect(mechanisms.withoutAddOns({ mechanism: TWO_LINKS })).toEqual(TWO_LINKS);
    });

    it("should leave a mechanism that lists no links as it is when they come off", () => {
        // Arrange
        const mechanism: Simulation.Mechanism = { schemaVersion: 1, joints: TWO_LINKS.joints };

        // Act
        const bare = mechanisms.withoutAddOns({ mechanism });

        // Assert
        expect(bare).toStrictEqual(mechanism);
    });

    it("should go along when their mechanism is mounted, under its prefix, and be told apart there", () => {
        // Arrange
        const gripper = mechanisms.withAddOn({ mechanism: tools.gripper({}), link: "left finger", file: "pad.glb", name: "pad" });
        const arm = mechanisms.withAddOn({ mechanism: robots.sixAxisArm({}), link: "flange", file: "box.glb", name: "tool pad" });

        // Act
        const both = mechanisms.mount({ mechanism: arm, connector: "tool", mounted: gripper, prefix: "left " });
        const same = refusal(() => mechanisms.mount({ mechanism: arm, connector: "tool", mounted: gripper, prefix: "tool " })) as InputError;

        // Assert
        expect(both.links!.flatMap(({ name, addOns = [] }) => addOns.map(addOn => [name, addOn.name]))).toEqual([["flange", "tool pad"], ["left left finger", "left pad"]]);
        expect(same).toMatchObject({ property: "prefix", message: expect.stringContaining("both have an add-on named `tool pad`") });
    });

    it.each([
        ["a link the mechanism lacks", { link: "tail" }, "link", "`forearm`"],
        ["no link", { link: undefined }, "link", "must name the link it is fastened to: the mechanism has `upper arm` and `forearm`"],
        ["a name that is taken", { name: "valve box" }, "name", "a name of its own"],
        ["no file", { file: "" }, "file", "must be the address"],
        ["no size", { scale: 0 }, "scale", "above 0"],
    ])("should not be fastened with %s", (_, wrong, property, said) => {
        // Arrange
        const mechanism = mechanisms.withAddOn({ mechanism: TWO_LINKS, link: "forearm", name: "valve box", file: "box.glb" });

        // Act
        const thrown = refusal(() => mechanisms.withAddOn({ mechanism, link: "forearm", file: "box.glb", ...wrong } as Simulation.WithAddOnDto)) as InputError;

        // Assert
        expect(thrown).toBeInstanceOf(InputError);
        expect(thrown.property).toBe(property);
        expect(thrown.message).toContain(said);
    });

    it("should be taken off by a list of names, not by one text", () => {
        // Arrange
        const mechanism = mechanisms.withAddOn({ mechanism: TWO_LINKS, link: "forearm", name: "valve box", file: "box.glb" });

        // Act
        const wrong: unknown[] = ["valve box", [7]];
        const thrown = wrong.map(names => refusal(() => mechanisms.withoutAddOns({ mechanism, names } as Simulation.WithoutAddOnsDto)));

        // Assert
        thrown.forEach(error => expect(error).toMatchObject({ property: "names", message: "`names` must be a list of names, such as [\"add-on\"]." }));
        thrown.forEach(error => expect(error).toBeInstanceOf(InputError));
    });

    it("should be named when they are not on the mechanism, or written wrongly by hand", () => {
        // Arrange
        const links: unknown = [{ name: "forearm", addOns: [{ ...BOX, size: 2 }, BOX, { file: "a.glb", frame: ON_THE_GROUND }] }, { name: "upper arm", addOns: "box" }];
        const mechanism = { ...TWO_LINKS, links } as Simulation.Mechanism;

        // Act
        const dressed = mechanisms.withAddOn({ mechanism: TWO_LINKS, link: "forearm", name: "valve box", file: "box.glb" });
        const [thrown, other] = [TWO_LINKS, dressed].map(from => refusal(() => mechanisms.withoutAddOns({ mechanism: from, names: ["hose"] })) as InputError);

        // Assert
        expect(thrown).toMatchObject({ property: "names", message: "`names` holds `hose`, which is no add-on of the mechanism: it has none." });
        expect(other).toMatchObject({ property: "names", message: "`names` holds `hose`, which is no add-on of the mechanism: it has `valve box`." });
        expect(mechanisms.check({ mechanism }).map(({ path }) => path)).toEqual(["links[0].addOns[0].size", "links[0].addOns[1].name", "links[0].addOns[2].name", "links[1].addOns"]);
    });
});

describe("a maker's robot with shapes", () => {
    it("should be the same robot, each link shown by its part of one file in Bitbybit's library, in the robot's size and place", () => {
        // Arrange
        const model = Simulation.kukaModelEnum.lbrIiwa14;
        const frame = frameAt([5, 6, 7]);

        // Act
        const plain = robots.kuka({ model, unit: Base.unitOfLengthEnum.millimetre, frame });
        const shaped = robots.kuka({ model, unit: Base.unitOfLengthEnum.millimetre, frame, shapes: true });

        // Assert
        expect(shaped.joints).toEqual(plain.joints);
        expect(shaped.links).toHaveLength(8);
        shaped.links!.forEach(({ name, shape }) => expect(shape).toEqual({ file: "bitbybit:robots/lbr-iiwa-14-r820.glb", part: name, frame, scale: 1000 }));
        expect(plain.links!.some(link => "shape" in link)).toBe(false);
    });

    it("should have an address of its own for every model, made of small letters, digits and dashes", () => {
        // Act
        const files = MODELS.map(model => makerRobot(model, { shapes: true }).links![0]!.shape!.file);

        // Assert
        expect(new Set(files).size).toBe(files.length);
        files.forEach(file => expect(file).toMatch(/^bitbybit:robots\/[a-z\d]+(-[a-z\d]+)*\.glb$/));
    });
});
