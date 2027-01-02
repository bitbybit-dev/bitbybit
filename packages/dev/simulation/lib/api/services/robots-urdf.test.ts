import { Base, InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { refusal } from "../../__test__/refusal";
import { HAND_URDF, jointText, linkText, robotText, TURN_LIMITS, urdfOf, visualText } from "../../__test__/urdf";
import { base } from "../../kinematics/geometry";
import { seeded } from "../../kinematics/__test__/mechanisms";
import { Simulation } from "../inputs";
import { SimulationService } from "../simulation-service";

const { abbModelEnum } = Simulation;
const { collisions, mechanisms, robots } = new SimulationService();

const Z_UP: Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
const FOLDER = "https://robots.test/files";

const read = (urdf: string, more: Partial<Simulation.FromUrdfDto> = {}): Simulation.Mechanism => robots.fromUrdf({ urdf, frame: Z_UP, ...more });

const near = (numbers: readonly number[] = []): unknown[] => numbers.map(number => expect.closeTo(number, 9));

const jointOf = ({ joints }: Simulation.Mechanism, name: string): Simulation.MechanismJoint => joints.find(joint => joint.name === name)!;

const linkOf = ({ links = [] }: Simulation.Mechanism, name: string): Simulation.MechanismLink => links.find(link => link.name === name)!;

const toolAt = (mechanism: Simulation.Mechanism, values: number[]): Base.Frame => mechanisms.pose({ mechanism, values }).connectors.find(({ name }) => name === "tool")!.frame;

const meshed = (scale: string, file = "package://my_robot/meshes/arm.stl", place = ""): string => robotText(linkText("a"), linkText("b", visualText(`<mesh filename="${file}" ${scale}/>`, place)), jointText("j", "continuous", "a", "b"));

const shapeIn = (urdf: string): Simulation.LinkShape | undefined => linkOf(read(urdf, { folder: FOLDER }), "b").shape;

describe("a robot from a URDF", () => {
    it.each([
        ["a cobot", robots.universalRobots({ frame: Z_UP })], ["an arm that cannot stand at 0", robots.franka({ frame: Z_UP })], ["a SCARA with a quill", robots.abb({ model: abbModelEnum.irb910sc_3_65, frame: Z_UP })],
        ["a heavy arm", robots.kuka({ frame: Z_UP })],
    ])("should stand at every pose as the robot it was written from: %s", (_, robot) => {
        // Arrange
        const next = seeded(7);
        const mechanism = read(urdfOf(mechanisms, robot));
        const ranges = mechanisms.inspect({ mechanism }).values.map(({ least = -180, most = 180 }) => [least, most] as const);

        // Act
        const poses = Array.from({ length: 40 }, () => ranges.map(([least, most]) => least + (most - least) * next())).map(values => [toolAt(mechanism, values), toolAt(robot, values)] as const);

        // Assert
        poses.forEach(([own, given]) => {
            expect([own.origin, own.normal, own.direction]).toEqual([near(given.origin), near(given.normal), near(given.direction)]);
        });
    });

    it("should keep the limits and the speed of each joint, in degrees and in the unit it is made in", () => {
        // Act
        const mechanism = read(HAND_URDF, { unit: Base.unitOfLengthEnum.millimetre });

        // Assert
        expect(jointOf(mechanism, "shoulder").limits).toEqual({ angle: near([-57.29577951308232, 114.59155902616465]), speed: expect.closeTo(171.88733853924697, 9) });
        expect(jointOf(mechanism, "grip").limits).toEqual({ offset: near([10, 40]), speed: expect.closeTo(100, 9) });
        expect(mechanism.unit).toBe("mm");
    });

    it("should rest as near to 0 as the limits let it, with what follows along", () => {
        // Act
        const mechanism = read(HAND_URDF);
        const { values } = mechanisms.pose({ mechanism });
        const [left, right] = ["left", "right"].map(name => mechanisms.pose({ mechanism, values: [0, 0.03] }).connectors.find(connector => connector.name === name)!.frame.origin);

        // Assert
        expect(values).toEqual([0, 0.01]);
        expect(jointOf(mechanism, "other grip")).toMatchObject({ offset: 0.01, follows: { joint: "grip", ratio: 1 } });
        expect(base.point.distance({ startPoint: left!, endPoint: right! })).toBeCloseTo(0.06, 9);
    });

    it("should follow through a chain of joints, turning by a slide", () => {
        // Arrange
        const urdf = robotText(
            ...["a", "b", "c", "d"].map(name => linkText(name)), jointText("slide", "prismatic", "a", "b", "<limit lower=\"0\" upper=\"1\"/>"),
            jointText("wheel", "continuous", "b", "c", "<mimic joint=\"slide\" multiplier=\"2\" offset=\"0.5\"/>"), jointText("gear", "revolute", "c", "d", `${TURN_LIMITS}<mimic joint="wheel" multiplier="-3" offset="1"/>`),
        );

        // Act
        const mechanism = read(urdf);

        // Assert
        const degrees = 57.29577951308232;
        expect(jointOf(mechanism, "wheel").follows).toEqual({ joint: "slide", ratio: expect.closeTo(2 * degrees, 9), shift: expect.closeTo(0.5 * degrees, 9) });
        expect(jointOf(mechanism, "gear").follows).toEqual({ joint: "slide", ratio: expect.closeTo(-6 * degrees, 9), shift: expect.closeTo(-0.5 * degrees, 9) });
        expect(jointOf(mechanism, "gear").limits).toBeUndefined();
    });

    it("should turn without end where the joint is continuous, whatever its limit has beside the speed", () => {
        // Arrange
        const urdf = robotText(linkText("a"), linkText("b"), linkText("c"), jointText("wheel", "continuous", "a", "b", "<limit effort=\"5\" velocity=\"3\"/>"), jointText("roll", "continuous", "b", "c", "<limit lower=\"0\" upper=\"0\"/>"));

        // Act
        const { joints: [wheel, roll] } = read(urdf);

        // Assert
        expect(wheel!.limits).toEqual({ speed: expect.closeTo(171.88733853924697, 9) });
        expect(roll!.limits).toBeUndefined();
    });

    it("should know every kind of joint", () => {
        // Arrange
        const kinds = ["revolute", "continuous", "prismatic", "fixed", "planar", "floating", "spherical"];
        const urdf = robotText(linkText("a"), ...kinds.map((_, at) => linkText(`l${at}`)), ...kinds.map((kind, at) => jointText(kind, kind, "a", `l${at}`)));

        // Act
        const { joints } = read(urdf);

        // Assert
        expect(joints.map(({ type }) => type)).toEqual(["revolute", "revolute", "slider", "fastened", "planar", "free", "ball"]);
    });

    it("should carry its weights at the middle of each", () => {
        // Act
        const arm = linkOf(read(HAND_URDF), "arm");

        // Assert
        const [x, y, z] = arm.center!;
        expect([arm.mass, base.point.distance({ startPoint: [0, 0, 0.2], endPoint: [x, y, z] })]).toEqual([2, expect.closeTo(0.15, 9)]);
    });

    describe("its tool point", () => {
        const branches = (...ends: string[]): string => robotText(linkText("a"), ...ends.map(end => linkText(end)), ...ends.map(end => jointText(end, "fixed", "a", end)));

        it.each([
            ["the link called tool0", branches("camera", "left_tool0"), undefined, "left_tool0"], ["the only end", branches("hand"), undefined, "hand"], ["the link that is asked for", branches("tool0", "camera"), "camera", "camera"],
            ["none where there are several ends", branches("thumb", "finger"), undefined, undefined],
        ])("should be %s", (_, urdf, tip, link) => {
            // Act
            const { connectors = [] } = read(urdf, { tip });

            // Assert
            expect(connectors.find(({ name }) => name === "tool")?.link).toBe(link);
        });

        it("should leave a connector at every other end", () => {
            // Act
            const { connectors = [] } = read(HAND_URDF);

            // Assert
            expect(connectors.map(({ name }) => name)).toEqual(["base", "tool", "left", "right"]);
        });
    });

    describe("its shapes", () => {
        it("should be bodies for what is written by sizes, where they stand and in their color", () => {
            // Act
            const [foot, arm] = ["base_link", "arm"].map(name => linkOf(read(HAND_URDF), name).shape!.bodies!);

            // Assert
            expect(foot).toEqual([{ type: "revolved", profile: [[0, -0.1], [0.1, -0.1], [0.1, 0.1], [0, 0.1]], color: "#808080", frames: [{ origin: near([0, 0, 0.1]), normal: near([0, 0, 1]), direction: near([1, 0, 0]) }] }]);
            expect(arm!.map(({ type }) => type)).toEqual(["extruded", "revolved"]);
        });

        it("should have round ends where a capsule is written, beyond its length", () => {
            // Act
            const shape = shapeIn(robotText(linkText("a"), linkText("b", visualText("<capsule radius=\"0.1\" length=\"0.4\"/>")), jointText("j", "fixed", "a", "b")));

            // Assert
            expect(shape!.bodies).toMatchObject([{ type: "revolved", profile: [[0, near([-0.3])[0]], [0.1, near([-0.3])[0]], [0.1, near([0.3])[0]], [0, near([0.3])[0]]], rounding: 0.1 }]);
        });

        it("should come from the folder of its packages, or from their own address", () => {
            // Act
            const files = ["package://my_robot/meshes/a.stl", "model://my_robot/a.DAE", "./meshes/a.obj", "https://elsewhere.test/a.glb?v=2", "file:///home/me/a.stl", "/home/me/a.stl", "C:/a.stl"].map(file => shapeIn(meshed("", file))?.file);

            // Assert
            expect(files).toEqual([`${FOLDER}/my_robot/meshes/a.stl`, `${FOLDER}/my_robot/a.DAE`, `${FOLDER}/meshes/a.obj`, "https://elsewhere.test/a.glb?v=2", undefined, undefined, undefined]);
        });

        it.each([
            ["as it is", "", {}, [0, 0, 1], [1, 0, 0]], ["smaller", "scale=\"0.001 0.001 0.001\"", { scale: 0.001 }, [0, 0, 1], [1, 0, 0]],
            ["turned over in Y", "scale=\"1 -1 1\"", { mirrored: true }, [0, 0, 1], [1, 0, 0]], ["turned over in X", "scale=\"-2 2 2\"", { mirrored: true, scale: 2 }, [0, 0, 1], [-1, 0, 0]],
            ["turned over in Z", "scale=\"1 1 -1\"", { mirrored: true }, [0, 0, -1], [1, 0, 0]], ["turned about Z", "scale=\"-1 -1 1\"", {}, [0, 0, 1], [-1, 0, 0]],
        ])("should stand %s", (_, scale, own, normal, direction) => {
            // Act
            const shape = shapeIn(meshed(scale));

            // Assert
            expect(shape).toEqual({ ...own, file: `${FOLDER}/my_robot/meshes/arm.stl`, frame: { origin: [0, 0, 0], normal: near(normal), direction: near(direction) } });
        });

        it("should keep the axes of a glb as they are written, although its Y is taken for up elsewhere", () => {
            // Act
            const shape = shapeIn(meshed("", "a.glb", "<origin xyz=\"1 2 3\" rpy=\"0 0 1.5707963267948966\"/>"));

            // Assert
            expect(shape!.frame).toEqual({ origin: near([1, 2, 3]), normal: near([-1, 0, 0]), direction: near([0, 1, 0]) });
        });

        it("should take several files for pieces of one link", () => {
            // Arrange
            const urdf = robotText(linkText("a"), linkText("b", ["one.stl", "two.stl"].map(file => visualText(`<mesh filename="${file}"/>`)).join("") + visualText("<sphere radius=\"1\"/>")), jointText("j", "continuous", "a", "b"));

            // Act
            const { shape, addOns } = linkOf(read(urdf, { folder: `${FOLDER}/` }), "b");

            // Assert
            expect(shape!.file).toBe(`${FOLDER}/one.stl`);
            expect(addOns!.map(({ name, piece, file, bodies }) => [name, piece, file, bodies?.length])).toEqual([["b 2", true, `${FOLDER}/two.stl`, undefined], ["b 3", true, undefined, 1]]);
        });

        it("should be what collisions are checked with where nothing else can be read, and nothing where it is hidden", () => {
            // Arrange
            const spare = visualText("<sphere radius=\"1\"/>", "", "collision");
            const clear = "<material name=\"clear\"><color rgba=\"1 1 1 0\"/></material>";
            const urdf = robotText(linkText("a", visualText("<mesh filename=\"a.stl\"/>") + spare), linkText("b", visualText("<sphere radius=\"2\"/>", clear) + spare), linkText("c"), jointText("j", "continuous", "a", "b"), jointText("k", "continuous", "b", "c"));

            // Act
            const links = read(urdf).links!.map(({ name, shape, hidden }) => [name, shape?.bodies?.length, hidden]);

            // Assert
            expect(links).toEqual([["a", 1, undefined], ["b", undefined, undefined], ["c", undefined, true]]);
        });

        it.each([
            ["is of a kind that is not read", "<mesh filename=\"arm.ply\"/>", { folder: FOLDER }], ["is in a folder that is not given", "<mesh filename=\"arm.stl\"/>", {}],
        ])("should be what collisions are checked with where a part of what is drawn %s", (_, geometry, more) => {
            // Arrange
            const inside = visualText(geometry) + visualText("<box size=\"0.01 0.01 0.01\"/>");
            const urdf = robotText(linkText("a"), linkText("b", inside + visualText("<sphere radius=\"1\"/>", "", "collision")), linkText("c", inside), jointText("j", "continuous", "a", "b"), jointText("k", "continuous", "b", "c"));

            // Act
            const mechanism = read(urdf, more);

            // Assert
            expect(["b", "c"].map(name => linkOf(mechanism, name).shape!.bodies!.map(({ type }) => type))).toEqual([["revolved"], ["extruded"]]);
        });

        it("should have room for a camera on a link that has nothing of its own, and be checked with it", async () => {
            // Arrange
            const wall = collisions.obstacle({ name: "wall", mesh: base.mesh.toIndexed({ mesh: base.mesh.frustum({ center: [0.5, 0, 0.2], bottomRadius: 0.4, topRadius: 0.4, height: 0.9 }) }) });
            const robot = robots.fromUrdf({ urdf: HAND_URDF });

            // Act
            const equipped = mechanisms.withAddOn({ mechanism: robot, link: "tool0", name: "camera", file: "camera.glb" });
            const { unchecked } = await collisions.check({ poses: [mechanisms.pose({ mechanism: equipped }), wall] });

            // Assert
            expect(linkOf(robot, "tool0").hidden).toBe(true);
            expect(unchecked).toContain("camera");
        });

        it.each([
            ["under the name of a material of the robot", "<material name=\"clear\"><color rgba=\"1 1 1 0\"/></material>", "<material name=\"clear\"/>"],
            ["with commas between its numbers", "", "<material name=\"own\"><color rgba=\"1,1,1,0\"/></material>"],
        ])("should not show what is transparent %s", (_, shared, material) => {
            // Arrange
            const urdf = robotText(shared, linkText("a"), linkText("b", visualText("<sphere radius=\"1\"/>", material) + visualText("<box size=\"1 1 1\"/>")), jointText("j", "fixed", "a", "b"));

            // Act
            const { bodies } = shapeIn(urdf)!;

            // Assert
            expect(bodies!.map(({ type }) => type)).toEqual(["extruded"]);
        });

        it("should take a color written from 0 to 255 for what it means", () => {
            // Arrange
            const urdf = robotText(linkText("a"), linkText("b", visualText("<sphere radius=\"1\"/>", "<material name=\"\"><color rgba=\"255 128 0 1\"/></material>")), jointText("j", "fixed", "a", "b"));

            // Act
            const shape = shapeIn(urdf);

            // Assert
            expect(shape?.bodies?.map(({ color }) => color)).toEqual(["#ff8000"]);
        });

        it.each([
            ["the material has only a name", "<material name=\"steel\"/>", "<material name=\"steel\"/>"], ["nothing has the name of the material", "", "<material name=\"steel\"/>"],
            ["a material without a name has one", "<material><color rgba=\"1 0 0 1\"/></material>", ""], ["another link has a material without a name", "", ""],
        ])("should have no color of their own where %s", (_, shared, material) => {
            // Arrange
            const red = "<material><color rgba=\"1 0 0 1\"/></material>";
            const urdf = robotText(shared, linkText("a", visualText("<sphere radius=\"1\"/>", red)), linkText("b", visualText("<sphere radius=\"1\"/>", material)), jointText("j", "fixed", "a", "b"));

            // Act
            const [body] = shapeIn(urdf)!.bodies!;

            // Assert
            expect(body).not.toHaveProperty("color");
        });

        it("should share a color that another link names", () => {
            // Arrange
            const red = "<material name=\"red\"><color rgba=\"1 0 0 1\"/></material>";
            const urdf = robotText(linkText("a", visualText("<mesh filename=\"a.stl\"/>", "<material name=\"red\"/>")), linkText("b", visualText("<mesh filename=\"b.stl\"/>", red)), jointText("j", "continuous", "a", "b"));

            // Act
            const colors = read(urdf, { folder: FOLDER }).links!.map(({ shape }) => shape!.color);

            // Assert
            expect(colors).toEqual(["#ff0000", "#ff0000"]);
        });
    });
});

describe("what a URDF holds", () => {
    it("should not ask for a file that lies on somebody's computer, and say so", () => {
        // Arrange
        const files = ["file:///opt/ros/arm.stl", "/home/me/arm.stl", "C:\\robots\\arm.stl", "./arm.stl"];
        const urdf = robotText(linkText("a", files.map(file => visualText(`<mesh filename="${file}"/>`)).join("")), linkText("b"), jointText("j", "fixed", "a", "b"));

        // Act
        const { files: asked, notes } = robots.urdfInfo({ urdf });

        // Assert
        expect(asked).toEqual(["./arm.stl"]);
        expect(notes).toEqual([
            ...files.slice(0, 3).map(file => `\`${file}\` is a place on one computer; write it from the folder of the robot, or as a web address.`),
            "`link \"a\"` is read only in part: what is missing is neither drawn nor checked for collisions.",
        ]);
        expect(linkOf(read(urdf, { folder: FOLDER }), "a")).toMatchObject({ shape: { file: `${FOLDER}/arm.stl` } });
    });

    it.each([
        "package://../arm.stl", "../robot/../../arm.stl", "package://robot/meshes/../../../arm.stl", "./robot/../../arm.stl", "robot/..\\..\\arm.stl", "%2e%2e/arm.stl", "package://robot/.%2E/%2e./arm.stl", "robot%2f..%2F..%5carm.stl",
        "%252e%252e/arm.stl", "robot%252f..%25252f..%2farm.stl", "robot//../../arm.stl", ".&#9;./arm.stl",
    ])("should not take a file from outside its folder, and say so: %s", file => {
        // Arrange
        const urdf = meshed("", file);

        // Act
        const { files, notes } = robots.urdfInfo({ urdf });

        // Assert
        expect(files).toEqual([]);
        expect(notes).toEqual([`\`${file.replace("&#9;", "\t")}\` leads out of the folder of the robot; write it from that folder, or as a web address.`]);
        expect(shapeIn(urdf)).toBeUndefined();
    });

    it.each([".//elsewhere.test/arm.glb", "./\\elsewhere.test/arm.glb", "package://\\elsewhere.test/arm.glb", "package://&#9;//elsewhere.test/arm.glb", "./&#10;/./elsewhere.test/arm.glb"])("should stay in its folder when that is the root of the site: %s", file => {
        // Act
        const shape = linkOf(read(meshed("", file), { folder: "/" }), "b").shape;

        // Assert
        expect(shape?.file).toBe("/elsewhere.test/arm.glb");
    });

    it("should take a file from beside the folder when its path begins there", () => {
        // Arrange
        const files = ["../meshes/arm.stl", "../../arm.stl"];

        // Act
        const shapes = files.map(file => shapeIn(meshed("", file))?.file);

        // Assert
        expect(shapes).toEqual([`${FOLDER}/../meshes/arm.stl`, `${FOLDER}/../../arm.stl`]);
        expect(robots.urdfInfo({ urdf: meshed("", files[0]) })).toMatchObject({ files: [files[0]], notes: [] });
    });

    it("should take a file that goes up and stays in its folder", () => {
        // Act
        const [inside, dotted] = ["package://robot/urdf/../meshes/arm.stl", "robot/v1..2/..arm.stl"].map(file => shapeIn(meshed("", file))?.file);

        // Assert
        expect([inside, dotted]).toEqual([`${FOLDER}/robot/urdf/../meshes/arm.stl`, `${FOLDER}/robot/v1..2/..arm.stl`]);
    });

    it("should name every file that comes from a web address of its own, once", () => {
        // Arrange
        const files = ["https://elsewhere.test/arm.stl", "arm.stl", "https://elsewhere.test/arm.stl", "data:model/stl;base64,c29saWQ="];
        const urdf = robotText(linkText("a", files.map(file => visualText(`<mesh filename="${file}"/>`)).join("")), linkText("b"), jointText("j", "fixed", "a", "b"));

        // Act
        const info = robots.urdfInfo({ urdf });

        // Assert
        expect(info.files).toEqual([files[0], files[1], files[3]]);
        expect(info.notes).toEqual(["`https://elsewhere.test/arm.stl` comes from its own web address, not from the folder of the robot."]);
    });

    it.each([
        ["farther", "<limit lower=\"0\" upper=\"1\"/>", "<limit lower=\"0\" upper=\"1.5\"/>", ["`joint \"b\"` follows \"a\" past its own limits, which are not kept."]],
        ["farther, as that one turns without end", "", "<limit lower=\"0\" upper=\"1.5\"/>", ["`joint \"b\"` follows \"a\" past its own limits, which are not kept."]],
        ["faster", "<limit lower=\"0\" upper=\"1\" velocity=\"1\"/>", "<limit lower=\"0\" upper=\"2\" velocity=\"1.5\"/>", ["`joint \"b\"` follows \"a\" faster than its own speed limit, which is not kept."]],
        ["just as far and fast", "<limit lower=\"0\" upper=\"1\" velocity=\"1\"/>", "<limit lower=\"0\" upper=\"2\" velocity=\"2\"/>", []],
    ])("should be told when a joint is taken %s than its own limits let it by the one it follows", (_, limits, own, told) => {
        // Arrange
        const urdf = robotText(
            linkText("ground"), linkText("one"), linkText("two"), jointText("a", limits === "" ? "continuous" : "revolute", "ground", "one", limits),
            jointText("b", "revolute", "ground", "two", `<mimic joint="a" multiplier="2"/>${own}`),
        );

        // Act
        const { notes } = robots.urdfInfo({ urdf });

        // Assert
        expect(notes).toEqual(told);
    });

    it.each([
        ["turns without end itself", "continuous", "multiplier=\"2\"", ""],
        ["is held still by it, within its own limits", "revolute", "multiplier=\"0\" offset=\"0.5\"", "<limit lower=\"0\" upper=\"1\"/>"],
    ])("should have nothing to say of a joint that follows one without limits and %s", (_, type, follows, limits) => {
        // Arrange
        const urdf = robotText(linkText("ground"), linkText("one"), linkText("two"), jointText("a", "continuous", "ground", "one"), jointText("b", type, "ground", "two", `<mimic joint="a" ${follows}/>${limits}`));

        // Act
        const { notes } = robots.urdfInfo({ urdf });

        // Assert
        expect(notes).toEqual([]);
    });

    it("should be told without a name when the robot has none, and ask for no file where its bodies are written by sizes", () => {
        // Arrange
        const urdf = `<robot>${linkText("a", visualText("<mesh filename=\"a.wrl\"/>") + visualText("<sphere radius=\"1\"/>", "", "collision"))}${linkText("b")}${jointText("j", "fixed", "a", "b")}</robot>`;

        // Act
        const info = robots.urdfInfo({ urdf });

        // Assert
        expect(info).toEqual({ name: "", links: ["a", "b"], joints: ["j"], files: [], notes: ["`a.wrl` is none of the files that are read: .glb, .stl, .dae, .obj."] });
    });

    it("should be told where only a part of a link is read, and ask only for the files that are used", () => {
        // Arrange
        const inside = ["a.ply", "a.stl"].map(file => visualText(`<mesh filename="${file}"/>`)).join("");
        const urdf = robotText(linkText("a", inside), linkText("b", inside + visualText("<mesh filename=\"b.stl\"/>", "", "collision")), jointText("j", "fixed", "a", "b"));

        // Act
        const { files, notes } = robots.urdfInfo({ urdf });

        // Assert
        expect(files).toEqual(["a.stl", "b.stl"]);
        expect(notes).toEqual(["`a.ply` is none of the files that are read: .glb, .stl, .dae, .obj.", "`link \"a\"` is read only in part: what is missing is neither drawn nor checked for collisions."]);
    });

    it("should be told by name, with the files it asks for and what is not read", () => {
        // Arrange
        const urdf = robotText(
            linkText("a", visualText("<mesh filename=\"package://p/a.stl\"/>") + visualText("<mesh filename=\"package://p/a.wrl\"/>", "", "collision")), linkText("b", visualText("<mesh filename=\"b.ply\"/>") + visualText("<mesh filename=\"b.stl\" scale=\"1 2 1\"/>")),
            jointText("j", "fixed", "a", "b"),
        );

        // Act
        const info = robots.urdfInfo({ urdf });

        // Assert
        expect(info).toEqual({
            name: "test", links: ["a", "b"], joints: ["j"], files: ["package://p/a.stl"],
            notes: ["`b.ply` is none of the files that are read: .glb, .stl, .dae, .obj.", "`b.stl` is scaled by 1, 2, 1, and only one scale for all directions is read."],
        });
    });
});

const rowOf = (count: number, more: (at: number) => string = () => ""): string => robotText(linkText("l0"), ...Array.from({ length: count }, (_, at) => `${linkText(`l${at + 1}`)}${jointText(`j${at}`, "continuous", `l${at}`, `l${at + 1}`, more(at))}`));

const ringOf = (count: number): string => rowOf(count, at => `<mimic joint="j${(at + 1) % count}"/>`);

describe("a URDF that cannot be read", () => {
    const [a, b, c] = ["a", "b", "c"].map(name => linkText(name));
    const joint = jointText("j", "continuous", "a", "b");

    it.each([
        ["is no XML", "arm", "`urdf` cannot be read. The XML has no element"],
        ["is another file", "<sdf/>", "`urdf` must be the text of a URDF file, whose outermost element is <robot>; this one starts with <sdf>."],
        ["is a xacro file", robotText("<xacro:include filename=\"arm.xacro\"/>", a!), "`urdf` is a xacro file"],
        ["has no link", robotText(joint), "`robot` has no <link>"],
        ["has a link without a name", robotText("<link/>", b!, joint), "`link 1` has no `name`"],
        ["has a joint that carries nothing", robotText(a!, b!, "<joint name=\"j\" type=\"continuous\"><parent link=\"a\"/></joint>"), "`joint \"j\"` has no `link`"],
        ["has no joint", robotText(a!), "`robot` has no <joint>"],
        ["has a joint of another kind", robotText(a!, b!, jointText("j", "hinge", "a", "b")), "`joint \"j\"` has the type \"hinge\"; URDF has revolute, continuous"],
        ["names a link it does not have", robotText(a!, joint), "`joint \"j\"` names the link \"b\", which the robot does not have"],
        ["has a link carried twice", robotText(a!, b!, c!, joint, jointText("k", "fixed", "c", "b")), "`link \"b\"` is the child of two joints"],
        ["has two links on the ground", robotText(a!, b!, c!, joint), "`robot` has 2 links that no joint carries, \"a\" and \"c\"; only one can stand on the ground"],
        ["has many links on the ground", robotText(a!, b!, ...["c", "d", "e"].map(name => linkText(name)), joint), "`robot` has 4 links that no joint carries, \"a\", \"c\", \"d\" and others; only one can stand on the ground"],
        ["goes round in a loop", robotText(a!, b!, joint, jointText("k", "fixed", "b", "a")), "its joints go round in a loop"],
        ["goes round in a loop above its ground", robotText(a!, b!, c!, joint, jointText("k", "fixed", "b", "c"), jointText("l", "fixed", "c", "b")), "`link \"b\"` is the child of two joints"],
        ["has a loop beside it", robotText(a!, b!, c!, linkText("d"), joint, jointText("k", "fixed", "c", "d"), jointText("l", "fixed", "d", "c")), "has links that hold only each other, \"c\" and \"d\""],
        ["uses a name twice", robotText(a!, b!, c!, joint, jointText("j", "fixed", "b", "c")), "`joint \"j\"` is there twice"],
        ["has words for numbers", robotText(a!, b!, jointText("j", "continuous", "a", "b", "<origin xyz=\"0 up 1\"/>")), "`joint \"j\"` has `xyz=\"0 up 1\"` in <origin>, where 3 numbers should be"],
        ["has a comma with no number behind it", robotText(a!, b!, jointText("j", "continuous", "a", "b", "<origin xyz=\"0 1,\"/>")), "`joint \"j\"` has `xyz=\"0 1,\"` in <origin>, where 3 numbers should be"],
        ["has limits the wrong way round", robotText(a!, b!, jointText("j", "revolute", "a", "b", "<limit lower=\"2\" upper=\"1\"/>")), "goes from 2 to 1"],
        ["turns about nothing", robotText(a!, b!, jointText("j", "continuous", "a", "b", "<axis xyz=\"0 0 0\"/>")), "has an <axis> without a direction"],
        ["follows what is not there", robotText(a!, b!, jointText("j", "continuous", "a", "b", "<mimic joint=\"k\"/>")), "`joint \"j\"` follows \"k\", which is no joint of the robot that turns or slides"],
        ["follows without a value of its own", robotText(a!, b!, c!, joint, jointText("k", "fixed", "b", "c", "<mimic joint=\"j\"/>")), "`joint \"k\"` has a <mimic>, and no single value that could follow another joint"],
        ["follows itself", robotText(a!, b!, jointText("j", "continuous", "a", "b", "<mimic joint=\"j\"/>")), "`joint \"j\"` follows \"j\", which follows it in turn"],
        ["has thousands of joints that follow each other in a ring", ringOf(12000), "`joint \"j0\"` follows \"j1\", which follows it in turn"],
        ["has more joints that move than can be worked out", rowOf(5001), "`robot` has 5001 joints that move; 5000 are the most"],
        ["has a body without a size", robotText(linkText("a", visualText("<sphere/>")), b!, joint), "`link \"a\"` has a <sphere> without a `radius` above 0"],
        ["has a box flat as paper", robotText(linkText("a", visualText("<box size=\"1 2 0\"/>")), b!, joint), "`link \"a\"` has a <box> without three sizes above 0"],
        ["has a box of no size", robotText(linkText("a", visualText("<box/>")), b!, joint), "`link \"a\"` has a <box> without three sizes above 0"],
        ["has a word for a number", robotText(linkText("a", visualText("<sphere radius=\"big\"/>")), b!, joint), "`link \"a\"` has `radius=\"big\"` in <sphere>, where a number should be"],
        ["has a visual that is nothing", robotText(linkText("a", "<visual/>"), b!, joint), "`link \"a\"` has a <visual> without a <geometry>"],
        ["has a geometry that is empty", robotText(linkText("a", visualText("")), b!, joint), "`link \"a\"` has an empty <geometry>, where a <box>, <cylinder>, <sphere>, <capsule> or <mesh> should be"],
        ["has a body it does not know", robotText(linkText("a", visualText("<cone/>")), b!, joint), "`link \"a\"` has a <cone> in its <geometry>"],
    ])("should be refused in words when it %s", (_, urdf, message) => {
        // Act
        const refused = refusal(() => read(urdf));

        // Assert
        expect(refused).toMatchObject({ name: "InputError", property: "urdf", message: expect.stringContaining(message) });
    });

    it("should be refused when it is a file and not its text", () => {
        // Act
        const refused = refusal(() => robots.fromUrdf({ urdf: new Uint8Array([60, 47, 62]) as never }));

        // Assert
        expect(refused).toStrictEqual(new InputError("`urdf` must be the text of a URDF file.", "urdf"));
    });

    it.each([["tip", { tip: "nose" }, "`tip` must be a link of the robot; it has \"a\" and \"b\""], ["folder", { folder: " " }, "`folder` must be the web address of a folder"], ["unit", { unit: "ell" as Base.unitOfLengthEnum }, "`unit`"]])("should be refused for its %s", (property, more, message) => {
        // Act
        const refused = refusal(() => read(robotText(a!, b!, joint), more));

        // Assert
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });
});
