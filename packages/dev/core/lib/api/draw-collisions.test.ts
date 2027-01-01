import { stlOfTriangles } from "@bitbybit-dev/base/lib/api/services/helpers/files/stl";
import { SimulationService } from "@bitbybit-dev/simulation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nearLabels, nearLines, warnedShapes } from "./draw-collisions";
import { DrawCore } from "./draw-core";
import { MechanismDrawings } from "./draw-mechanism";
import type { CollisionDrawing, CollisionStyle, LinkMeshOptions, MechanismScene } from "./draw-mechanism-types";
import * as Inputs from "./inputs";
import { MeshFiles } from "./mesh-files";

type Report = Inputs.Simulation.CollisionReport;

interface ProbeNode {
    name: string;
    options?: LinkMeshOptions;
    isRaised?: boolean;
    matrix?: Inputs.Base.TransformMatrix;
    children: ProbeNode[];
    isRemoved: boolean;
}

class ProbeCore extends DrawCore {
    reportOf(entity: unknown): Report { return this.collisionReportOf(entity); }
    labelsOf(entity: unknown): Inputs.Tag.TagDto[] { return this.collisionLabelsOf(entity, () => ({ colorTouching: "#ff0000", colorNear: "#ffaa00", labelSize: 12, drawLabels: true })); }
}

const STYLE: CollisionStyle = { colorTouching: "#ff0000", colorNear: "#ffaa00", opacity: 0.5, drawBodies: true, drawLines: true };
const OWN = { linkWidth: 9, markWidth: 2, followsLinkLength: false };
const UP: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };

const { collisions } = new SimulationService();

const boxAt = (name: string, x: number, size = 1): Inputs.Simulation.MechanismPose => {
    const corners: Inputs.Base.Point3[] = [0, size].flatMap(up => [[x, 0, up], [x + size, 0, up], [x + size, size, up], [x, size, up]] as Inputs.Base.Point3[]);
    const sides = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
    return { ...collisions.obstacle({ name, mesh: { positions: corners.flat(), indices: sides.flat() } }), joints: [{ name: `slide of ${name}`, child: name, type: "slider", frame: UP, moved: UP, stopped: false }], linkLength: 4 };
};

const reportOf = async (...poses: Inputs.Simulation.MechanismPose[]): Promise<Report> => collisions.check({ poses, distance: 0.6, unit: Inputs.Base.unitOfLengthEnum.metre });

const nodeOf = (name: string, more: Partial<ProbeNode> = {}): ProbeNode => ({ name, children: [], isRemoved: false, ...more });

const sceneOf = (): MechanismScene<ProbeNode, ProbeNode> => ({
    newRoot: () => nodeOf("root"),
    childrenOf: root => root.children,
    drawLines: ({ name }, updatable, earlier) => (updatable && earlier !== undefined ? earlier : nodeOf(name)),
    drawMesh: (_, options, isRaised) => nodeOf("mesh", { options, isRaised }),
    attach: (node, root) => { root.children.push(node); },
    place: (root, matrix) => { root.matrix = matrix; },
    remove: node => { node.isRemoved = true; },
    isGone: ({ isRemoved }) => isRemoved,
    askForFrame: () => undefined,
});

describe("what a collision check found, drawn", () => {
    let files: MeshFiles;
    let drawings: MechanismDrawings<ProbeNode, ProbeNode>;

    const drawing = (report: Report, more: Partial<CollisionStyle> = {}, earlier?: ProbeNode): CollisionDrawing<ProbeNode> => ({ report, style: { ...STYLE, ...more }, widths: OWN, earlier, finish: () => undefined });
    const meshesOf = (drawn: ProbeNode | undefined): ProbeNode[] => drawn!.children.filter(({ name, isRemoved }) => name === "root" && !isRemoved).flatMap(({ children }) => children);

    beforeEach(() => {
        files = new MeshFiles();
        drawings = new MechanismDrawings(sceneOf(), () => files);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("should lay the color of a warning over the bodies, in front of what is drawn there already", async () => {
        // Arrange
        const report = await reportOf(boxAt("cart", 0), boxAt("wall", 0.5), boxAt("post", 2));

        // Act
        const drawn = drawings.drawCollisions(drawing(report));

        // Assert
        expect(meshesOf(drawn).map(({ options, isRaised }) => [options?.look?.color, options?.look?.opacity, isRaised])).toEqual([["#ff0000", 0.5, true], ["#ff0000", 0.5, true], ["#ffaa00", 0.5, true]]);
        expect(drawn!.children.map(({ name }) => name)).toEqual(["root", "root", "root", "near"]);
    });

    it("should keep the bodies that are still too near, color anew those that now touch, and take away the rest", async () => {
        // Arrange
        const [near, touching] = await Promise.all([reportOf(boxAt("cart", 0), boxAt("wall", 1.5)), reportOf(boxAt("cart", 0), boxAt("wall", 1))]);
        const drawn = drawings.drawCollisions(drawing(near));
        const [cart] = meshesOf(drawn);

        // Act
        const same = drawings.drawCollisions(drawing(near, {}, drawn));
        const kept = meshesOf(same)[0] === cart;
        const colored = meshesOf(drawings.drawCollisions(drawing(touching, {}, drawn))).map(({ options }) => options?.look?.color);
        const free = drawings.drawCollisions(drawing(await reportOf(boxAt("cart", 0), boxAt("wall", 9)), {}, drawn));

        // Assert
        expect([same === drawn, kept]).toEqual([true, true]);
        expect(colored).toEqual(["#ff0000", "#ff0000"]);
        expect([free, drawn!.isRemoved]).toEqual([undefined, true]);
    });

    it("should color a body of a file by the one file everything is drawn from", async () => {
        // Arrange
        const load = vi.fn(() => Promise.resolve(new Response(new Uint8Array(stlOfTriangles([[0, 0, 0, 1, 0, 0, 0, 1, 0]])))));
        vi.stubGlobal("fetch", load);
        const { collisions: checked } = new SimulationService({ files });
        const pose: Inputs.Simulation.MechanismPose = { ...boxAt("cart", 0), links: [{ link: "sheet", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], lines: [], shape: { file: "sheet.stl", frame: UP } }] };

        // Act
        const report = await checked.check({ poses: [pose, boxAt("wall", 0.2)] });
        const drawn = drawings.drawCollisions(drawing(report));

        // Assert
        expect(report.pairs.map(({ first, second }) => [first, second])).toEqual([["sheet", "wall"]]);
        expect(meshesOf(drawn)).toHaveLength(2);
        expect(load).toHaveBeenCalledTimes(1);
    });

    it("should leave out the bodies or the lines when they are switched off", async () => {
        // Arrange
        const report = await reportOf(boxAt("cart", 0), boxAt("wall", 0.5));

        // Act
        const drawn = [{ drawBodies: false }, { drawLines: false }].map(off => drawings.drawCollisions(drawing(report, off))!.children.map(({ name }) => name));

        // Assert
        expect(drawn).toEqual([["near"], ["root", "root"]]);
    });
});

describe("the lines of a collision report", () => {
    it("should be the outline of what crosses and the shortest way between what is near", async () => {
        // Arrange
        const [crossing, near] = await Promise.all([reportOf(boxAt("cart", 0), boxAt("wall", 0.5)), reportOf(boxAt("cart", 0), boxAt("wall", 1.5))]);

        // Act
        const [outline, gap] = [crossing, near].map(report => nearLines(report, STYLE, OWN)[0]);

        // Assert
        expect(outline!.polylines).toHaveLength(crossing.pairs[0]!.outline.length);
        expect([...new Set(outline!.colours)]).toEqual(["#ffffff"]);
        expect(gap!.polylines).toEqual([{ points: [near.pairs[0]!.point1, near.pairs[0]!.point2] }]);
        expect([gap!.colours, gap!.isOver]).toEqual([["#000000"], true]);
    });

    it("should have the color of a warning themselves when no body has it", async () => {
        // Arrange
        const reports = await Promise.all([reportOf(boxAt("cart", 0), boxAt("wall", 0.5)), reportOf(boxAt("cart", 0), boxAt("wall", 1.5))]);

        // Act
        const colors = reports.map(report => [...new Set(nearLines(report, { ...STYLE, drawBodies: false }, OWN)[0]!.colours)]);

        // Assert
        expect(colors).toEqual([["#ff0000"], ["#ffaa00"]]);
    });

    it("should be as wide as asked, else as wide as the renderer draws marks, by the length of the links where it measures in the model", async () => {
        // Arrange
        const report = await reportOf(boxAt("cart", 0), boxAt("wall", 1.5));

        // Act
        const widths = [nearLines(report, { ...STYLE, lineWidth: 7 }, OWN), nearLines(report, STYLE, OWN), nearLines(report, STYLE, { ...OWN, followsLinkLength: true })].map(([group]) => group!.width);

        // Assert
        expect(widths).toEqual([7, 5, 20]);
    });
});

describe("the labels of a collision report", () => {
    const LABELS = { colorTouching: "#ff0000", colorNear: "#ffaa00", labelSize: 12, drawLabels: true };

    it("should stand between the two bodies and say how near they are", async () => {
        // Arrange
        const report = await reportOf(boxAt("cart", 0), boxAt("wall", 1.5));

        // Act
        const [label] = nearLabels(report, LABELS);

        // Assert
        expect(label).toMatchObject({ text: "0.5", colour: "#000000", background: "#ffaa00", size: 12, adaptDepth: false });
        expect(label!.position![0]).toBeCloseTo(1.25, 9);
    });

    it("should be one for each place, the nearest pair before the others there", async () => {
        // Arrange
        const at = (label: string, distance: number, x: number): Inputs.Simulation.NearBodies => ({ first: "cart", second: label, label, distance, touching: distance === 0, point1: [x, 0, 0], point2: [x, 0, distance], outline: [] });
        const report = { ...await reportOf(boxAt("cart", 0)), linkLength: 1, pairs: [at("near", 0.02, 0), at("nearer", 0.01, 0.1), at("touching", 0, 0.05), at("apart", 0.03, 0.9)] };

        // Act
        const labels = nearLabels(report, LABELS);

        // Assert
        expect(labels.map(({ text, colour, background }) => [text, colour, background])).toEqual([["touching", "#ffffff", "#ff0000"], ["apart", "#000000", "#ffaa00"]]);
    });

    it("should not be there when they are switched off", async () => {
        // Arrange
        const report = await reportOf(boxAt("cart", 0), boxAt("wall", 1.5));

        // Act
        const labels = nearLabels(report, { ...LABELS, drawLabels: false });

        // Assert
        expect(labels).toEqual([]);
    });
});

describe("what counts as a collision report", () => {
    const kindOf = (entity: unknown): boolean => new DrawCore().detectCollisionReport(entity);

    it("should be what the check gives, with something near or not", async () => {
        // Arrange
        const reports = await Promise.all([reportOf(boxAt("cart", 0), boxAt("wall", 0.5)), reportOf(boxAt("cart", 0), boxAt("wall", 9))]);

        // Act
        const found = reports.map(kindOf);

        // Assert
        expect(found).toEqual([true, true]);
    });

    it("should be nothing that only looks a little like one", async () => {
        // Arrange
        const report = await reportOf(boxAt("cart", 0), boxAt("wall", 0.5));

        // Act
        const found = [undefined, [], {}, { ...report, within: "near" }, { ...report, pairs: [{}] }, { ...report, bodies: [{ matrix: [], shape: {} }] }, boxAt("cart", 0)].map(kindOf);

        // Assert
        expect(found).toEqual([false, false, false, false, false, false, false]);
    });

    it("should have nothing to draw when it is something else", () => {
        // Arrange
        const probe = new ProbeCore();

        // Act
        const report = probe.reportOf({ within: 1 });

        // Assert
        expect([warnedShapes(report, STYLE), nearLines(report, STYLE, OWN), probe.labelsOf([1, 2, 3])]).toEqual([[], [], []]);
    });
});
