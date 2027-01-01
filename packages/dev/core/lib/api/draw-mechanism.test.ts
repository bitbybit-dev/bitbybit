import { glbFileOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb";
import { GLTF_FLOAT } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb.constants";
import { stlOfTriangles } from "@bitbybit-dev/base/lib/api/services/helpers/files/stl";
import { SimulationService } from "@bitbybit-dev/simulation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MechanismLineWidths } from "./draw-markers-types";
import { MechanismDrawings } from "./draw-mechanism";
import type { LinkMeshOptions, MechanismDrawing, MechanismScene, MechanismStyle } from "./draw-mechanism-types";
import * as Inputs from "./inputs";
import { MeshFiles } from "./mesh-files";
import { SHAPES_WAITED_FOR_MS } from "./mesh-files.constants";

type Mechanism = Inputs.Simulation.Mechanism;
type Pose = Inputs.Simulation.MechanismPose;

interface ProbeNode {
    name: string;
    width: number;
    options?: LinkMeshOptions;
    mesh?: Inputs.Base.IndexedMesh;
    matrix?: Inputs.Base.TransformMatrix;
    children: ProbeNode[];
    parent?: ProbeNode;
    isRemoved: boolean;
}

const WIDTHS: MechanismLineWidths = { linkWidth: 3, markWidth: 1, followsLinkLength: false };
const STYLE: MechanismStyle = {
    colorLinks: "#111111", colorJoints: "#222222", colorStopped: "#333333", colorX: "#ff0000", colorY: "#00ff00", colorZ: "#0000ff",
    drawShapes: true, drawJoints: true, drawConnectors: true, updatable: true,
};
const TRIANGLE = stlOfTriangles([[0, 0, 0, 1, 0, 0, 0, 1, 0]]);
const FILE = "arm.stl";

const { mechanisms } = new SimulationService();

const up = (origin: Inputs.Base.Point3): Inputs.Base.Frame => ({ origin, normal: [0, 0, 1], direction: [1, 0, 0] });

const ARM = mechanisms.create({
    joints: [mechanisms.joint({ name: "shoulder", child: "upper", frame: up([0, 0, 0]) }), mechanisms.joint({ name: "elbow", parent: "upper", child: "lower", frame: up([5, 0, 0]) })],
    connectors: [mechanisms.connector({ name: "tip", link: "lower", frame: up([10, 0, 0]) })],
});
const SHAPED = mechanisms.withShapes({ mechanism: ARM, link: "lower", file: FILE, frame: up([5, 0, 0]), scale: 2 });

const poseOf = (mechanism: Mechanism, values: number[] = [0, 0]): Pose => mechanisms.pose({ mechanism, values });

const nodeOf = (name: string, more: Partial<ProbeNode> = {}): ProbeNode => ({ name, width: 0, children: [], isRemoved: false, ...more });

const attached = (node: ProbeNode, parent: ProbeNode): ProbeNode => {
    parent.children.push(node);
    node.parent = parent;
    return node;
};

describe("mechanisms drawn as one object", () => {
    let drawings: MechanismDrawings<ProbeNode, ProbeNode>;
    let finished: number;
    let framesAskedFor: number;
    let answer: (response: Response) => void;

    const scene: MechanismScene<ProbeNode, ProbeNode> = {
        newRoot: () => nodeOf("root"),
        childrenOf: root => root.children,
        drawLines: ({ width }, updatable, earlier) => updatable && earlier !== undefined ? Object.assign(earlier, { width }) : nodeOf("lines", { width }),
        drawMesh: (mesh, options) => nodeOf("mesh", { options, mesh }),
        attach: attached,
        place: (root, matrix) => { root.matrix = matrix; },
        remove: node => {
            node.isRemoved = true;
            node.parent?.children.splice(node.parent.children.indexOf(node), 1);
        },
        isGone: ({ isRemoved }) => isRemoved,
        askForFrame: () => { framesAskedFor++; },
    };

    const drawing = (pose: Pose, more: Partial<MechanismStyle> = {}, earlier?: ProbeNode): MechanismDrawing<ProbeNode> =>
        ({ pose, style: { ...STYLE, ...more }, widths: WIDTHS, earlier, finish: () => { finished++; } });
    const linesIn = (drawn: ProbeNode | undefined): number[] => drawn!.children.filter(({ name }) => name === "lines").map(({ width }) => width);
    const bodiesIn = (drawn: ProbeNode | undefined): ProbeNode[] => drawn!.children.filter(({ name }) => name === "root");
    const arrive = async (drawn: ProbeNode | undefined, status = 200, file: Uint8Array = TRIANGLE): Promise<void> => {
        answer(new Response(new Uint8Array(file), { status }));
        await drawings.shapesArrived(drawn);
    };

    beforeEach(() => {
        finished = 0;
        framesAskedFor = 0;
        vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { answer = resolve; })));
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const files = new MeshFiles();
        drawings = new MechanismDrawings(scene, () => files);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it("should draw one line object for the links and one for the marks", () => {
        // Act
        const drawn = drawings.draw(drawing(poseOf(ARM)));

        // Assert
        expect(linesIn(drawn)).toEqual([3, 1]);
        expect(finished).toBe(1);
    });

    it("should redraw an updatable drawing into the same objects", () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(ARM)));
        const lines = [...drawn!.children];

        // Act
        const redrawn = drawings.draw(drawing(poseOf(ARM, [30, 10]), { linkWidth: 5 }, drawn));

        // Assert
        expect(redrawn).toBe(drawn);
        expect(redrawn!.children.map((line, at) => line === lines[at])).toEqual([true, true]);
        expect(linesIn(redrawn)).toEqual([5, 1]);
    });

    it("should leave what else is fastened to the drawing, also when the groups become fewer or more", () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(ARM)))!;
        const camera = attached(nodeOf("camera"), drawn);

        // Act
        const widths = [true, false, true].map(marks => linesIn(drawings.draw(drawing(poseOf(ARM), { drawJoints: marks, drawConnectors: marks }, drawn))));

        // Assert
        expect(widths).toEqual([[3, 1], [3], [3, 1]]);
        expect(camera.isRemoved).toBe(false);
    });

    it("should clear a drawing of another kind that it is handed", () => {
        // Arrange
        const other = scene.newRoot();
        const points = ["points", "tag"].map(name => attached(nodeOf(name), other));

        // Act
        const drawn = drawings.draw(drawing(poseOf(ARM), {}, other));

        // Assert
        expect(drawn).toBe(other);
        expect(points.map(({ isRemoved }) => isRemoved)).toEqual([true, true]);
        expect(linesIn(drawn)).toEqual([3, 1]);
    });

    it("should remove an updatable drawing that has nothing left to show, and only an updatable one", () => {
        // Arrange
        const nothing: Pose = { ...poseOf(ARM), links: [], joints: [], connectors: [] };
        const both = [true, false].map(updatable => ({ updatable, drawn: drawings.draw(drawing(poseOf(ARM), { updatable }))! }));

        // Act
        const redrawn = both.map(({ updatable, drawn }) => drawings.draw(drawing(nothing, { updatable }, drawn)));

        // Assert
        expect(redrawn).toEqual([undefined, undefined]);
        expect(both.map(({ drawn }) => drawn.isRemoved)).toEqual([true, false]);
    });

    it("should draw anew beside a drawing that is not updatable", () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(ARM), { updatable: false }))!;

        // Act
        const second = drawings.draw(drawing(poseOf(ARM), { updatable: false, drawJoints: false, drawConnectors: false }, drawn));

        // Assert
        expect(second).not.toBe(drawn);
        expect([linesIn(drawn), linesIn(second)]).toEqual([[3, 1], [3]]);
    });

    it("should draw lines at once and a link's shape in their place when its file is there, at the pose drawn last", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)));
        const atOnce = { lines: linesIn(drawn), bodies: bodiesIn(drawn).length };
        drawings.draw(drawing(poseOf(SHAPED, [90, 0]), {}, drawn));

        // Act
        await arrive(drawn);

        // Assert
        expect(atOnce).toEqual({ lines: [3, 1], bodies: 0 });
        const [body, ...others] = bodiesIn(drawn);
        expect(others).toEqual([]);
        expect(body!.children.map(({ name }) => name)).toEqual(["mesh"]);
        expect(body!.matrix!.map(value => Math.round(value * 1e6) / 1e6 + 0)).toEqual([0, 2, 0, 0, -2, 0, 0, 0, 0, 0, 2, 0, 0, 5, 0, 1]);
        expect({ finished, framesAskedFor }).toEqual({ finished: 3, framesAskedFor: 1 });
    });

    it("should keep a link's shape and only place it anew, and load and draw nothing again", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)));
        await arrive(drawn);
        const [body] = bodiesIn(drawn);
        const meshes = [...body!.children];
        const before = body!.matrix;

        // Act
        drawings.draw(drawing(poseOf(SHAPED, [0, 45]), {}, drawn));

        // Assert
        expect(bodiesIn(drawn)).toEqual([body]);
        expect(body!.children).toEqual(meshes);
        expect(body!.matrix).not.toEqual(before);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("should go back to lines when shapes are switched off, and take the shape off a link that has none any more", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)));
        await arrive(drawn);
        const [first] = bodiesIn(drawn);

        // Act
        drawings.draw(drawing(poseOf(SHAPED), { drawShapes: false }, drawn));
        const off = bodiesIn(drawn).length;
        drawings.draw(drawing(poseOf(SHAPED), {}, drawn));
        const on = bodiesIn(drawn).length;
        drawings.draw(drawing(poseOf(ARM), {}, drawn));

        // Assert
        expect([off, on, bodiesIn(drawn).length]).toEqual([0, 1, 0]);
        expect(first!.isRemoved).toBe(true);
        expect(linesIn(drawn)).toEqual([3, 1]);
    });

    it("should draw a mirrored shape turned over from side to side, its front still in front, and anew when that changes", async () => {
        // Arrange
        const mirrored = new SimulationService({ settings: () => ({ coordinateSystem: Inputs.Base.coordinateSystemEnum.leftHanded }) }).mechanisms.withShapes({ mechanism: ARM, link: "lower", file: FILE, frame: up([5, 0, 0]), scale: 2 });
        const drawn = drawings.draw(drawing(poseOf(SHAPED)));
        await arrive(drawn);
        const [plain] = bodiesIn(drawn);

        // Act
        const [turned] = bodiesIn(drawings.draw(drawing(poseOf(mirrored), {}, drawn)));

        // Assert
        const cornersOf = (body: ProbeNode | undefined): number[][] => {
            const { positions, indices } = body!.children[0]!.mesh!;
            return indices.map(at => positions.slice(at * 3, (at + 1) * 3));
        };
        expect(cornersOf(plain)).toEqual([[0, 0, 0], [1, 0, 0], [0, 1, 0]]);
        expect(cornersOf(turned).map(corner => corner.map(part => part + 0))).toEqual([[0, 0, 0], [0, -1, 0], [1, 0, 0]]);
        expect(turned!.matrix).toEqual(plain!.matrix);
        expect([plain!.isRemoved, turned!.isRemoved]).toEqual([true, false]);
    });

    it("should draw a shape without a look of its own in the color of the links, and anew when that changes", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)));
        await arrive(drawn);
        const optionsNow = (): LinkMeshOptions | undefined => bodiesIn(drawn)[0]!.children[0]!.options;
        const first = optionsNow();

        // Act
        drawings.draw(drawing(poseOf(SHAPED), { colorLinks: "#abcdef" }, drawn));

        // Assert
        expect(first).toEqual({ faceColour: "#111111", backFaceColour: "#111111", backFaceOpacity: 1, drawTwoSided: true });
        expect(optionsNow()).toEqual({ ...first, faceColour: "#abcdef", backFaceColour: "#abcdef" });
        expect(bodiesIn(drawn)).toHaveLength(1);
    });

    it("should draw a shape in the look its file gives it, its back only when the file asks for it", async () => {
        // Arrange
        const corners = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]);
        const glb = glbFileOf({
            asset: { version: "2.0" },
            bufferViews: [{ byteLength: corners.byteLength }],
            accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 3, type: "VEC3" }],
            materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1], metallicFactor: 0.5, roughnessFactor: 0.25 } }, { doubleSided: true, alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.25] } }],
            meshes: [0, 1].map(material => ({ primitives: [{ attributes: { POSITION: 0 }, material }] })),
            nodes: [{ mesh: 0 }, { mesh: 1 }],
        }, [new Uint8Array(corners.buffer)]);
        const drawn = drawings.draw(drawing(poseOf(SHAPED)));

        // Act
        await arrive(drawn, 200, glb);

        // Assert
        const [first, second] = bodiesIn(drawn)[0]!.children.map(({ options }) => options);
        expect(first).toEqual({
            faceColour: "#ff0000", backFaceColour: "#ff0000", backFaceOpacity: 1, drawTwoSided: false,
            look: { color: "#ff0000", metallic: 0.5, roughness: 0.25, opacity: 1, faces: [] },
        });
        expect(second).toMatchObject({ drawTwoSided: true, backFaceOpacity: 0.25, look: { opacity: 0.25 } });
    });

    it("should draw what is fastened to a link beside its lines, move it along, and take off only what is gone", async () => {
        // Arrange
        const one = mechanisms.withAddOn({ mechanism: ARM, link: "lower", name: "box", file: FILE, frame: up([5, 0, 0]) });
        const two = mechanisms.withAddOn({ mechanism: one, link: "lower", name: "hose", file: FILE, frame: up([8, 0, 0]) });
        const drawn = drawings.draw(drawing(poseOf(two)));

        // Act
        await arrive(drawn);
        const [box, hose] = bodiesIn(drawn);
        const lines = linesIn(drawn);
        drawings.draw(drawing(poseOf(one, [90, 0]), {}, drawn));

        // Assert
        expect(lines).toEqual([3, 1]);
        expect([box!.isRemoved, hose!.isRemoved]).toEqual([false, true]);
        expect(bodiesIn(drawn)).toEqual([box]);
        expect(box!.matrix!.slice(12, 15).map(value => Math.round(value * 1e6) / 1e6 + 0)).toEqual([0, 5, 0]);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("should draw a shape made of bodies at once, one mesh for each look, and wait for nothing", async () => {
        // Arrange
        const steel = { color: "#888888", metallic: 1, roughness: 0.25 };
        const pin = { type: "revolved" as const, profile: [[0, 0], [1, 0], [1, 2], [0, 2]] as Inputs.Base.Point2[], segments: 4 };
        const block = { type: "extruded" as const, outline: [[0, 0], [2, 0], [2, 1], [0, 1]] as Inputs.Base.Point2[], depth: 3 };
        const shape = { bodies: [block, { ...pin, ...steel }, { ...pin, ...steel, frames: [up([5, 0, 0]), up([9, 0, 0])] }], frame: up([5, 0, 0]) };
        const made = mechanisms.create({ ...ARM, links: [{ name: "lower", shape }] });

        // Act
        const drawn = drawings.draw(drawing(poseOf(made)));
        await drawings.shapesArrived(drawn);

        // Assert
        const [plain, pins] = bodiesIn(drawn)[0]!.children;
        expect(bodiesIn(drawn)).toHaveLength(1);
        expect(plain!.options).toEqual({
            faceColour: "#c0c4c8", backFaceColour: "#c0c4c8", backFaceOpacity: 1, drawTwoSided: false,
            look: { color: "#c0c4c8", metallic: 0, roughness: 0.6, opacity: 1, faces: [] },
        });
        expect(pins!.options!.look).toEqual({ ...steel, opacity: 1, faces: [] });
        expect([plain, pins].map(node => Math.max(...node!.mesh!.positions.filter((_, at) => at % 3 === 0)))).toEqual([2, 10]);
        expect(plain!.mesh!.normals).toHaveLength(plain!.mesh!.positions.length);
        expect(fetch).not.toHaveBeenCalled();
        expect({ finished, framesAskedFor }).toEqual({ finished: 1, framesAskedFor: 0 });
    });

    it("should keep the meshes of bodies while they say the same, also from a copy, and draw them anew when they change", () => {
        // Arrange
        const madeOf = (depth: number, mirrored: boolean): Mechanism => mechanisms.create({
            ...ARM, links: [{ name: "lower", shape: { bodies: [{ type: "extruded", outline: [[0, 0], [2, 0], [2, 1]], depth }], frame: up([5, 0, 0]), mirrored } }],
        });
        const drawn = drawings.draw(drawing(poseOf(madeOf(3, false))));
        const [first] = bodiesIn(drawn);

        // Act
        drawings.draw(drawing(poseOf(structuredClone(madeOf(3, false)), [0, 90]), {}, drawn));
        const [copied] = bodiesIn(drawn);
        drawings.draw(drawing(poseOf(madeOf(4, false)), {}, drawn));
        const [deeper] = bodiesIn(drawn);
        drawings.draw(drawing(poseOf(madeOf(4, true)), {}, drawn));
        const [mirrored] = bodiesIn(drawn);

        // Assert
        const sidesOf = (body: ProbeNode | undefined): number[] => body!.children[0]!.mesh!.positions.filter((_, at) => at % 3 === 1).map(side => side + 0);
        expect(copied).toBe(first);
        expect([first!.isRemoved, deeper!.isRemoved, mirrored!.isRemoved]).toEqual([true, true, false]);
        expect(deeper).not.toBe(first);
        expect([Math.max(...sidesOf(deeper)), Math.min(...sidesOf(mirrored))]).toEqual([1, -1]);
    });

    describe("holding a body that cannot be made", () => {
        const pin: Inputs.Simulation.RevolvedBody = { type: "revolved", profile: [[0, 0], [1, 0], [1, 2], [0, 2]], segments: 4 };
        const poseWith = (upper: Inputs.Simulation.ShapeBody, lower: Inputs.Simulation.ShapeBody): Pose => {
            const pose = poseOf(mechanisms.create({ ...ARM, links: [{ name: "upper", shape: { bodies: [pin], frame: up([0, 0, 0]) } }, { name: "lower", shape: { bodies: [pin], frame: up([5, 0, 0]) } }] }));
            const made = new Map([["upper", upper], ["lower", lower]]);
            return { ...pose, links: pose.links.map(link => ({ ...link, shape: { ...link.shape!, bodies: [made.get(link.link)!] } })) };
        };
        const flat: Inputs.Simulation.ShapeBody = { type: "extruded", outline: [], depth: 1 };

        it("should say so and leave nothing in the scene", () => {
            // Act
            const roots = vi.spyOn(scene, "newRoot");
            const refused = (): unknown => drawings.draw(drawing(poseWith(pin, flat)));

            // Assert
            expect(refused).toThrow("`outline` must be a list");
            expect(roots).not.toHaveBeenCalled();
        });

        it("should leave an earlier drawing as it was, however often it is tried, and go on from it", () => {
            // Arrange
            const drawn = drawings.draw(drawing(poseWith(pin, pin)))!;
            const before = [...drawn.children];
            const wider: Inputs.Simulation.ShapeBody = { ...pin, profile: [[0, 0], [3, 0], [3, 2], [0, 2]] };
            const refused = (): unknown => drawings.draw(drawing(poseWith(wider, flat), {}, drawn));

            // Act & Assert
            expect(refused).toThrow("`outline` must be a list");
            expect(refused).toThrow("`outline` must be a list");
            expect(drawn.children).toEqual(before);
            expect(drawings.draw(drawing(poseWith(wider, pin), {}, drawn))).toBe(drawn);
            expect(bodiesIn(drawn)).toHaveLength(2);
        });
    });

    it("should not make a body again and again that is to stand nowhere", () => {
        // Arrange
        const nowhere: Inputs.Simulation.ShapeBody = { type: "revolved", profile: [[0, 0], [1, 0], [1, 2], [0, 2]], segments: 1000, frames: [] };
        const pose = poseOf(mechanisms.create({ ...ARM, links: [{ name: "lower", shape: { bodies: [nowhere], frame: up([5, 0, 0]) } }] }));

        // Act
        const start = performance.now();
        const drawn = drawings.draw(drawing(pose));
        Array.from({ length: 200 }, (_, at) => drawings.draw(drawing({ ...pose, values: [at, 0] }, {}, drawn)));

        // Assert
        expect(performance.now() - start).toBeLessThan(1000);
        expect(bodiesIn(drawn)).toEqual([]);
        expect(linesIn(drawn)).toEqual([3, 1]);
    });

    it("should stay with lines when the file cannot be loaded, and keep moving", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)));

        // Act
        await arrive(drawn, 404);
        const redrawn = drawings.draw(drawing(poseOf(SHAPED, [10, 0]), {}, drawn));

        // Assert
        expect(redrawn).toBe(drawn);
        expect(linesIn(drawn)).toEqual([3, 1]);
        expect(bodiesIn(drawn)).toEqual([]);
        expect(framesAskedFor).toBe(0);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("should draw nothing into a drawing that was removed while its shapes were loading", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)))!;
        drawn.isRemoved = true;
        const children = [...drawn.children];

        // Act
        await arrive(drawn);

        // Assert
        expect(drawn.children).toEqual(children);
        expect(finished).toBe(1);
    });

    it("should stay with lines when a file's numbers make no sense, say so, and keep moving", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)));

        // Act
        await arrive(drawn, 200, stlOfTriangles([[0, 0, 0, 1, 0, 0, 0, NaN, 0]]));
        const redrawn = drawings.draw(drawing(poseOf(SHAPED, [10, 0]), {}, drawn));

        // Assert
        expect(redrawn).toBe(drawn);
        expect([linesIn(drawn), bodiesIn(drawn)]).toEqual([[3, 1], []]);
        expect(console.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("not finite numbers"));
    });

    it("should take away a drawing emptied while its shapes load, and leave it so when they are there", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)))!;

        // Act
        const emptied = drawings.draw(drawing({ values: [], closed: true, linkLength: 0, links: [], connectors: [], joints: [] }, {}, drawn));
        await arrive(drawn);

        // Assert
        expect(emptied).toBeUndefined();
        expect(drawn.isRemoved).toBe(true);
        expect({ children: drawn.children, finished, framesAskedFor }).toEqual({ children: [], finished: 1, framesAskedFor: 0 });
    });

    it("should draw a shape once when it is taken away and put back while it loads", async () => {
        // Arrange
        const drawn = drawings.draw(drawing(poseOf(SHAPED)))!;
        drawings.draw(drawing(poseOf(ARM), {}, drawn));
        drawings.draw(drawing(poseOf(SHAPED), {}, drawn));

        // Act
        await arrive(drawn);

        // Assert
        expect(bodiesIn(drawn)).toHaveLength(1);
        expect({ finished, framesAskedFor }).toEqual({ finished: 4, framesAskedFor: 1 });
    });

    it("should wait for a file a while and no longer, however often it is drawn, and not at all where none is on its way", async () => {
        // Arrange
        vi.useFakeTimers();
        const [slow, plain] = [SHAPED, ARM].map(mechanism => drawings.draw(drawing(poseOf(mechanism))));
        const over: string[] = [];
        void drawings.shapesArrived(slow).then(() => { over.push("slow"); });

        // Act
        await Promise.all([drawings.shapesArrived(plain), drawings.shapesArrived(undefined)]);
        await vi.advanceTimersByTimeAsync(SHAPES_WAITED_FOR_MS - 1);
        const early = [...over];
        await vi.advanceTimersByTimeAsync(1);
        void drawings.shapesArrived(drawings.draw(drawing(poseOf(SHAPED, [10, 0]), {}, slow))).then(() => { over.push("redrawn"); });
        await vi.advanceTimersByTimeAsync(0);

        // Assert
        expect(early).toEqual([]);
        expect(over).toEqual(["slow", "redrawn"]);
    });
});
