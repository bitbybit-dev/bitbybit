import { describe, expect, it } from "vitest";
import { SimulationService } from "@bitbybit-dev/simulation";
import { DrawCore } from "./draw-core";
import { mechanismLines } from "./draw-markers";
import type { DrawableKind } from "./draw-core";
import type { MarkerLineGroup, MechanismLineWidths, MechanismMarkerStyle } from "./draw-markers-types";
import * as Inputs from "./inputs";

type Pose = Inputs.Simulation.MechanismPose;
type Point = Inputs.Base.Point3;

const OWN_WIDTHS: MechanismLineWidths = { linkWidth: 9, markWidth: 3, followsLinkLength: false };

class ProbeCore extends DrawCore {
    kinds(): readonly DrawableKind[] { return this.drawableKinds(); }
    resolve(entity: unknown): string | undefined { return this.resolveDrawableKind(entity, "sync", () => true); }
    poseOf(entity: unknown): Pose { return this.mechanismPoseOf(entity); }
    matrixOf(pose: unknown, link: string, body: unknown = {}): number[] { return this.linkMatrix({ body, pose: pose as Pose, link }); }
}

const probe = new ProbeCore();
const { mechanisms } = new SimulationService();
const { jointTypeEnum } = Inputs.Simulation;

const groupsOf = (pose: Pose, style: MechanismMarkerStyle, own = OWN_WIDTHS): MarkerLineGroup[] => mechanismLines(pose, style, own);

const STYLE: MechanismMarkerStyle = {
    markSize: 1, linkWidth: 7, markWidth: 2, colorLinks: "#111111", colorJoints: "#222222", colorStopped: "#333333", colorX: "#ff0000", colorY: "#00ff00", colorZ: "#0000ff",
    drawJoints: true, drawConnectors: true,
};

const up = (origin: Point): Inputs.Base.Frame => ({ origin, normal: [0, 0, 1], direction: [1, 0, 0] });

const mechanismOf = (type: Inputs.Simulation.jointTypeEnum): Inputs.Simulation.Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: "joint", type, child: "arm", frame: up([0, 0, 0]) })],
    connectors: [mechanisms.connector({ name: "tip", link: "arm", frame: up([10, 0, 0]) })],
});

const poseOf = (type: Inputs.Simulation.jointTypeEnum, values?: number[]): Pose => mechanisms.pose({ mechanism: mechanismOf(type), values });

const linesOf = (pose: Pose, style: MechanismMarkerStyle, color: string): Point[][] =>
    groupsOf(pose, style).flatMap(({ polylines, colours }) => polylines.filter((_, at) => colours[at] === color).map(({ points }) => points));

const expectPoints = (received: Point[], expected: Point[]): void => {
    expect(received).toHaveLength(expected.length);
    received.forEach((point, at) => point.forEach((value, axis) => expect(value).toBeCloseTo(expected[at]![axis]!, 9)));
};

describe("the lines a mechanism's pose is drawn with", () => {
    it("should draw the links and the marks as two groups, each with its own width", () => {
        // Act
        const groups = groupsOf(poseOf(jointTypeEnum.revolute), STYLE);

        // Assert
        expect(groups.map(({ width }) => width)).toEqual([7, 2]);
        expectPoints(groups[0]!.polylines[0]!.points, [[0, 0, 0], [10, 0, 0]]);
        expect(groups[0]!.colours).toEqual(["#111111"]);
        expect(groups[1]!.colours).toEqual(["#222222", "#222222", "#222222", "#ff0000", "#00ff00", "#0000ff"]);
    });

    it("should mark a joint that would have to turn faster than it can as one a limit holds back", () => {
        // Arrange
        const pose = poseOf(jointTypeEnum.revolute);
        const [stopped, hurried] = [{ stopped: true }, { tooFast: true }].map(more => ({ ...pose, joints: pose.joints.map(joint => ({ ...joint, ...more })) }));

        // Act
        const drawn = groupsOf(hurried!, STYLE);

        // Assert
        expect(drawn.map(({ name }) => name)).toContain("stopped");
        expect(drawn).toEqual(groupsOf(stopped!, STYLE));
    });

    it("should mark the joint a limit holds back in its own color, and no other line", () => {
        // Arrange
        const [first, second] = ["first", "second"].map((name, at) => mechanisms.joint({ name, parent: at === 0 ? undefined : "one", child: at === 0 ? "one" : "two", frame: up([at * 5, 0, 0]), angleLimits: [-10, 10] }));
        const mechanism = mechanisms.create({ joints: [first!, second!], connectors: [mechanisms.connector({ name: "tip", link: "two", frame: up([10, 0, 0]) })] });
        const free = mechanisms.pose({ mechanism, values: [5, 5] });

        // Act
        const [usual, held] = [free, { ...free, joints: free.joints.map(joint => ({ ...joint, stopped: joint.name === "second" })) }].map(pose => groupsOf(pose, STYLE));

        // Assert
        const [marks, own] = [usual![1]!, held![1]!];
        expect(usual!.map(({ name }) => name)).toEqual(["links", "marks"]);
        expect(held!.map(({ name, isOver }) => [name, isOver])).toEqual([["links", false], ["marks", false], ["stopped", true]]);
        expect(held![0]).toEqual(usual![0]);
        expect(own.polylines).toEqual(marks.polylines.filter((_, at) => at < 3 || at >= 6));
        expect(own.colours).toEqual(marks.colours.filter((_, at) => at < 3 || at >= 6));
        expect(held![2]).toEqual({ name: "stopped", isOver: true, width: 4, colours: Array.from({ length: 3 }, () => "#333333"), polylines: marks.polylines.slice(3, 6) });
    });

    it("should draw the mark of a joint a limit holds back larger where links show their shapes, so it stands out of them", () => {
        // Arrange
        const pose = poseOf(jointTypeEnum.revolute);
        const held = { ...pose, joints: pose.joints.map(joint => ({ ...joint, stopped: true })) };

        // Act
        const [bare, shaped] = [new Set<string>(), new Set(["arm"])].map(links => mechanismLines(held, STYLE, OWN_WIDTHS, links).at(-1)!.polylines[0]!.points[1]!);

        // Assert
        expect(bare).toEqual([0, 0, 1]);
        expect(shaped).toEqual([0, 0, 3.2]);
    });

    it("should leave out the mark of a joint a limit holds back when no joints are drawn", () => {
        // Arrange
        const pose = poseOf(jointTypeEnum.revolute);

        // Act
        const groups = groupsOf({ ...pose, joints: pose.joints.map(joint => ({ ...joint, stopped: true })) }, { ...STYLE, drawJoints: false });

        // Assert
        expect(groups.map(({ name }) => name)).toEqual(["links", "marks"]);
    });

    it("should leave out the lines of a link that shows its shape, and keep every mark", () => {
        // Arrange
        const pose = poseOf(jointTypeEnum.revolute);

        // Act
        const groups = mechanismLines(pose, STYLE, OWN_WIDTHS, new Set(["arm"]));

        // Assert
        expect(groups).toEqual(groupsOf(pose, STYLE).slice(1));
    });

    it("should keep its colours and its lines when a target is out of reach", () => {
        // Arrange
        const mechanism = mechanismOf(jointTypeEnum.revolute);
        const { reached, values } = mechanisms.reach({ mechanism, targets: [mechanisms.pointTarget({ connector: "tip", point: [0, 30, 0] })] });

        // Act
        const stopped = groupsOf(mechanisms.pose({ mechanism, values }), STYLE);

        // Assert
        expect(reached).toBe(false);
        expect(stopped.map(({ colours }) => colours)).toEqual(groupsOf(poseOf(jointTypeEnum.revolute), STYLE).map(({ colours }) => colours));
    });

    it("should show how far a joint has turned: a circle round its axis with a hand that turns along", () => {
        // Act
        const [axis, circle, hand] = linesOf(poseOf(jointTypeEnum.revolute, [90]), STYLE, "#222222");

        // Assert
        expectPoints(axis!, [[0, 0, -1], [0, 0, 1]]);
        expect(circle).toHaveLength(25);
        circle!.forEach(([x, y, z]) => expect([Math.hypot(x, y), z]).toEqual([expect.closeTo(0.45, 9), expect.closeTo(0, 9)]));
        expectPoints(hand!, [[0, 0, 0], [0, 0.45, 0]]);
    });

    it.each([0, 17, 90, 211])("should close a joint's circle on the very point it starts from, turned by %d degrees", (angle) => {
        // Act
        const circle = linesOf(poseOf(jointTypeEnum.revolute, [angle]), STYLE, "#222222")[1]!;

        // Assert
        expect(circle.at(-1)).toEqual(circle[0]);
    });

    it("should move a slider's square along with its link and leave its axis where the joint is", () => {
        // Act
        const [axis, square] = linesOf(poseOf(jointTypeEnum.slider, [4]), STYLE, "#222222");

        // Assert
        expectPoints(axis!, [[0, 0, -1], [0, 0, 1]]);
        expectPoints(square!, [[-0.45, -0.45, 4], [0.45, -0.45, 4], [0.45, 0.45, 4], [-0.45, 0.45, 4], [-0.45, -0.45, 4]]);
    });

    it.each([
        { type: jointTypeEnum.cylindrical, points: [2, 25, 2] },
        { type: jointTypeEnum.planar, points: [2, 5, 2] },
        { type: jointTypeEnum.ball, points: [25, 25, 25] },
        { type: jointTypeEnum.free, points: [] },
        { type: jointTypeEnum.fastened, points: [] },
    ])("should mark a $type joint by its own lines", ({ type, points }) => {
        // Act
        const marks = linesOf(poseOf(type), STYLE, "#222222");

        // Assert
        expect(marks.map(line => line.length)).toEqual(points);
    });

    it("should draw a ball joint's circles across its three axes", () => {
        // Act
        const circles = linesOf(poseOf(jointTypeEnum.ball), STYLE, "#222222");

        // Assert
        const flatAxes = circles.map(circle => [0, 1, 2].filter(axis => circle.every(point => Math.abs(point[axis]!) < 1e-9)));
        expect(flatAxes).toEqual([[2], [0], [1]]);
        expect(Math.max(...circles.flat(2))).toBeCloseTo(0.25, 9);
    });

    it("should size the marks by the length of the links when no size is given", () => {
        // Arrange
        const pose = poseOf(jointTypeEnum.revolute);

        // Act
        const [axis] = linesOf(pose, { ...STYLE, markSize: undefined }, "#222222");

        // Assert
        expect(pose.linkLength).toBe(10);
        expect(axis![1]![2] - axis![0]![2]).toBeGreaterThan(1);
        expect(axis![1]![2] - axis![0]![2]).toBeLessThan(pose.linkLength);
    });

    it.each([
        { left: "the joints", style: { ...STYLE, drawJoints: false }, colours: ["#ff0000", "#00ff00", "#0000ff"] },
        { left: "the connectors", style: { ...STYLE, drawConnectors: false }, colours: ["#222222", "#222222", "#222222"] },
    ])("should leave out $left when asked to", ({ style, colours }) => {
        // Act
        const groups = groupsOf(poseOf(jointTypeEnum.revolute), style);

        // Assert
        expect(groups[1]!.colours).toEqual(colours);
    });

    it.each([
        { measure: "its own measure", followsLinkLength: false, widths: [9, 3] },
        { measure: "shares of the length of the links", followsLinkLength: true, widths: [90, 30] },
    ])("should be as wide as the renderer says, in $measure, unless the style names a width", ({ followsLinkLength, widths }) => {
        // Arrange
        const pose = poseOf(jointTypeEnum.revolute);
        const own = { ...OWN_WIDTHS, followsLinkLength };

        // Act
        const [unnamed, named] = [{ linkWidth: undefined, markWidth: undefined }, { linkWidth: undefined, markWidth: 2 }]
            .map(style => groupsOf(pose, { ...STYLE, ...style }, own).map(({ width }) => width));

        // Assert
        expect(unnamed).toEqual(widths);
        expect(named).toEqual([widths[0], 2]);
    });

    it("should give no group that has no line", () => {
        // Act
        const groups = groupsOf(poseOf(jointTypeEnum.revolute), { ...STYLE, drawJoints: false, drawConnectors: false });

        // Assert
        expect(groups.map(({ width }) => width)).toEqual([7]);
    });
});

describe("what is no pose", () => {
    it("should have nothing to draw", () => {
        // Act
        const [none, own] = [[0, 0, 0], poseOf(jointTypeEnum.revolute)].map(entity => mechanismLines(probe.poseOf(entity), STYLE, OWN_WIDTHS).length);

        // Assert
        expect([none, own]).toEqual([0, 2]);
    });
});

describe("a mechanism's pose is drawn as one", () => {
    const pose = poseOf(jointTypeEnum.revolute, [30]);

    it("should be found by its shape, and before a scene node is looked for", () => {
        // Act
        const kinds = [pose, structuredClone(pose)].map(entity => probe.resolve(entity));

        // Assert
        expect(kinds).toEqual(["mechanismPose", "mechanismPose"]);
    });

    it("should carry shapes from files and shapes made of bodies", () => {
        // Arrange
        const frame = up([0, 0, 0]);
        const shapes = [{ file: "arm.glb", frame }, { bodies: [{ type: "revolved", profile: [] }, { type: "extruded", outline: [], depth: 1 }], frame }];

        // Act
        const found = shapes.map(shape => probe.detectMechanismPose({ ...pose, links: [{ ...pose.links[0]!, shape, addOns: [shape] }] }));

        // Assert
        expect(found).toEqual([true, true]);
    });

    it.each([
        ["no length of its links", { ...pose, linkLength: undefined }],
        ["a link without a matrix", { ...pose, links: [{ link: "arm", lines: [] }] }],
        ["a link without lines", { ...pose, links: [{ link: "arm", matrix: pose.links[0]!.matrix }] }],
        ["a shape without a file", { ...pose, links: [{ ...pose.links[0]!, shape: { frame: up([0, 0, 0]) } }] }],
        ["a shape of bodies of no known kind", { ...pose, links: [{ ...pose.links[0]!, shape: { bodies: [{ type: "ball" }], frame: up([0, 0, 0]) } }] }],
        ["bodies without a frame", { ...pose, links: [{ ...pose.links[0]!, shape: { bodies: [{ type: "revolved" }] } }] }],
        ["an add-on without a frame", { ...pose, links: [{ ...pose.links[0]!, addOns: [{ name: "box", file: "box.glb" }] }] }],
        ["a shape without a frame", { ...pose, links: [{ ...pose.links[0]!, shape: { file: "arm.glb" } }] }],
        ["a joint without a type", { ...pose, joints: [{ ...pose.joints[0]!, type: undefined }] }],
        ["a joint that is no frame", { ...pose, joints: [{ ...pose.joints[0]!, moved: [0, 0, 0] }] }],
        ["a connector that is no frame", { ...pose, connectors: [{ name: "tip", frame: undefined }] }],
        ["joints that are no list", { ...pose, joints: undefined }],
    ])("should not be taken for a pose with %s", (_name, entity) => {
        // Act
        const isPose = probe.detectMechanismPose(entity);

        // Assert
        expect(isPose).toBe(false);
    });
});

describe("the matrix of a link", () => {
    const pose = poseOf(jointTypeEnum.slider, [4]);

    it("should be the one the pose holds for that link", () => {
        // Act
        const matrix = probe.matrixOf(pose, "arm");

        // Assert
        expect(matrix).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 4, 1]);
    });

    it.each([
        { wrong: "pose", pose: { links: [] }, body: {} },
        { wrong: "body", pose, body: null },
        { wrong: "body", pose, body: "box" },
    ])("should name `$wrong` when that is not one", ({ wrong, pose: given, body }) => {
        // Act
        const ask = (): number[] => probe.matrixOf(given, "arm", body);

        // Assert
        expect(ask).toThrow(expect.objectContaining({ name: "InputError", property: wrong }));
    });

    it("should name the links there are when it is asked for another", () => {
        // Act
        const ask = (): number[] => probe.matrixOf(pose, "leg");

        // Assert
        expect(ask).toThrow(expect.objectContaining({
            name: "InputError", property: "link", message: expect.stringMatching(/"leg", which is no link of the pose; its links are .*"arm"\.$/),
        }));
    });
});
