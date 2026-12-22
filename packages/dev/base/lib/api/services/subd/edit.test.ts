import { describe, expect, it } from "vitest";
import type * as Inputs from "../../inputs";
import { Subd } from "./subd";

const subd = new Subd();

const pointNamed = (cage: Inputs.Base.SubdCage, id: string): number[] => cage.points[cage.pointIds!.indexOf(id)]!;

describe("subd.edit", () => {
    it("should move every point up by 1 when no ids and no offset are given, and soften a move around the origin by default", () => {
        // Arrange
        const box = subd.create.box({});
        const plane = subd.create.plane({ width: 4, length: 4, widthSpans: 4, lengthSpans: 4 });

        // Act
        const moved = subd.edit.movePoints({ cage: box });
        const soft = subd.edit.softMove({ cage: plane });

        // Assert
        expect(moved.points.map((point) => point[1])).toEqual(box.points.map((point) => point[1] + 1));
        expect(pointNamed(soft, "p12")).toEqual([0, 1, 0]);
        expect(pointNamed(soft, "p0")).toEqual(pointNamed(plane, "p0"));
    });

    it("should transform the points named by a matrix", () => {
        // Arrange
        const box = subd.create.box({});
        const move: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 2, 0, 1];

        // Act
        const moved = subd.edit.transformPoints({ cage: box, ids: ["p0"], transformation: [move] });

        // Assert
        expect(moved.points[0]![1]).toBe(box.points[0]![1] + 2);
        expect(moved.points.slice(1)).toEqual(box.points.slice(1));
    });

    it("should place points where they are given, and keep fixed points through a soft transform", () => {
        // Arrange
        const plane = subd.create.plane({ width: 4, length: 4, widthSpans: 4, lengthSpans: 4 });
        const move: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1];

        // Act
        const moved = subd.edit.softTransformPoints({ cage: plane, ids: ["p12"], transformation: [move], radius: 1.5, fixed: ["p13"] });
        const back = subd.edit.placePoints({ cage: moved, ids: subd.inspect.pointIds({ cage: plane }), points: plane.points });

        // Assert
        expect(pointNamed(moved, "p12")).toEqual([0, 1, 0]);
        expect(pointNamed(moved, "p13")).toEqual(pointNamed(plane, "p13"));
        expect(pointNamed(moved, "p11")[1]).toBeCloseTo(0.25, 15);
        expect(back).toEqual(plane);
    });

    it("should transform only the points named when no radius or symmetries are given, and carry a move across a mirror", () => {
        // Arrange
        const plane = subd.create.plane({ width: 4, length: 4, widthSpans: 4, lengthSpans: 4 });
        const move: Inputs.Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, 1, 0, 1];
        const mirror: Inputs.Base.TransformMatrix = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

        // Act
        const plain = subd.edit.softTransformPoints({ cage: plane, ids: ["p17"], transformation: [move] });
        const mirrored = subd.edit.softTransformPoints({ cage: plane, ids: ["p17"], transformation: [move], radius: 1.5, symmetries: [[mirror]] });

        // Assert
        expect(plain).toEqual(subd.edit.transformPoints({ cage: plane, ids: ["p17"], transformation: [move] }));
        expect(pointNamed(mirrored, "p17")).toEqual([1.5, 1, 0]);
        expect(pointNamed(mirrored, "p7")).toEqual([-1.5, 1, 0]);
        expect(pointNamed(mirrored, "p12")[0]).toBe(0);
        expect(pointNamed(mirrored, "p12")[1]).toBeGreaterThan(0);
    });

    it("should extrude by 0.5, inset by 0.1 and insert a loop halfway when those are left out", () => {
        // Arrange
        const box = subd.create.box({});

        // Act
        const extruded = subd.edit.extrudeFaces({ cage: box, faces: ["f3"] });
        const inset = subd.edit.insetFaces({ cage: box, faces: ["f3"] });
        const looped = subd.edit.insertEdgeLoop({ cage: box, edge: { a: "p0", b: "p1" } });

        // Assert
        expect(pointNamed(extruded, "p2.x")[1]).toBeCloseTo(pointNamed(box, "p2")[1]! + 0.5, 14);
        expect(inset.faceIds).toEqual(["f0", "f1", "f2", "f3", "f4", "f5", "f3.i0", "f3.i1", "f3.i2", "f3.i3"]);
        expect(pointNamed(inset, "p2.i").map((value, at) => value - pointNamed(box, "p2")[at]!).map((step) => Math.round(step * 1e12) / 1e12)).toEqual([0.1, 0, 0.1]);
        expect(pointNamed(inset, "p7.i").map((value, at) => value - pointNamed(box, "p7")[at]!).map((step) => Math.round(step * 1e12) / 1e12)).toEqual([-0.1, 0, -0.1]);
        expect(pointNamed(looped, "p0-p1")).toEqual(pointNamed(box, "p0").map((value, at) => (value + pointNamed(box, "p1")[at]!) / 2));
    });

    it("should bridge, fill, delete and weld", () => {
        // Arrange
        const long = subd.create.box({ width: 4, widthSpans: 4 });
        const tube = subd.create.cylinder({ capped: false });
        const loose = subd.create.cage({ points: [[0, 0, 0], [0, 0, 1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1]], faces: [[0, 1, 2], [3, 4, 5]] });

        // Act
        const handle = subd.edit.bridgeFaces({ cage: long, first: "f6", second: "f9", tag: "handle" });
        const capped = subd.edit.fillHole({ cage: tube, point: "p0" });
        const cup = subd.edit.deleteFaces({ cage: subd.create.box({}), faces: ["f3"] });
        const welded = subd.edit.weldPoints({ cage: loose });

        // Assert
        expect(handle.tags).toEqual({ handle: ["f6.b0", "f6.b1", "f6.b2", "f6.b3"] });
        expect(subd.inspect.info({ cage: capped }).boundaryLoops).toHaveLength(1);
        expect(subd.inspect.info({ cage: cup }).closed).toBe(false);
        expect(welded.points).toHaveLength(4);
    });

    it("should read an empty tag as none given when bridging faces or filling a hole", () => {
        // Arrange
        const long = subd.create.box({ width: 4, widthSpans: 4 });
        const tube = subd.create.cylinder({ capped: false });

        // Act
        const bridged = subd.edit.bridgeFaces({ cage: long, first: "f6", second: "f9", tag: "" });
        const filled = subd.edit.fillHole({ cage: tube, point: "p0", tag: "" });

        // Assert
        expect(bridged.tags).toBeUndefined();
        expect(filled.tags).toBeUndefined();
    });

    it("should crease at 10 by default and take every crease off when no edges are given", () => {
        // Arrange
        const box = subd.create.box({});
        const edges = subd.select.edgesOfFaces({ cage: box, faces: ["f2"] });

        // Act
        const creased = subd.edit.crease({ cage: box, edges });
        const smooth = subd.edit.uncrease({ cage: creased });

        // Assert
        expect(creased.creases!.map((crease) => crease.sharpness)).toEqual([10, 10, 10, 10]);
        expect(smooth.creases).toBeUndefined();
    });

    it("should mirror, symmetrize and subdivide once by default", () => {
        // Arrange
        const open = subd.edit.deleteFaces({ cage: subd.create.box({ center: [1, 0, 0] }), faces: ["f0"] });
        const plane = { origin: [0, 0, 0] as [number, number, number], normal: [1, 0, 0] as [number, number, number] };

        // Act
        const mirrored = subd.edit.mirror({ cage: open, plane });
        const again = subd.edit.symmetrize({ cage: mirrored });
        const finer = subd.edit.subdivide({ cage: subd.create.box({}) });

        // Assert
        expect(mirrored.symmetry).toEqual(plane);
        expect(again.pointIds).toEqual(mirrored.pointIds);
        expect(finer.faces).toHaveLength(24);
    });

    it("should tag and untag faces", () => {
        // Arrange
        const box = subd.create.box({});

        // Act
        const tagged = subd.edit.tagFaces({ cage: box, tag: "ends", faces: ["f0", "f1"] });
        const fewer = subd.edit.untag({ cage: tagged, tag: "ends", faces: ["f1"] });

        // Assert
        expect(tagged.tags).toEqual({ ends: ["f0", "f1"] });
        expect(fewer.tags).toEqual({ ends: ["f0"] });
        expect(box.tags).toBeUndefined();
    });

    it("should split edges halfway and extrude open edges by 0.5 when those are left out", () => {
        // Arrange
        const box = subd.create.box({});
        const plane = subd.create.plane({ widthSpans: 2, lengthSpans: 2 });
        const rim = [{ a: "p0", b: "p1" }, { a: "p1", b: "p2" }];

        // Act
        const split = subd.edit.splitEdges({ cage: box, edges: [{ a: "p0", b: "p1" }] });
        const lip = subd.edit.extrudeEdges({ cage: plane, edges: rim });

        // Assert
        const [p0, p1] = [pointNamed(box, "p0"), pointNamed(box, "p1")];
        expect(pointNamed(split, "p0-p1")).toEqual([0, 1, 2].map((axis) => (p0[axis]! + p1[axis]!) / 2));
        expect(["p0", "p1", "p2"].map((id) => Math.hypot(...pointNamed(lip, `${id}.x`).map((value, axis) => value - pointNamed(plane, id)[axis]!)))).toEqual([0.5, 0.5, 0.5]);
        expect(lip.faces).toHaveLength(plane.faces.length + 2);
    });

    it("should hold and release points, merge points into the first and collapse an edge to its middle", () => {
        // Arrange
        const box = subd.create.box({});

        // Act
        const held = subd.edit.holdPoints({ cage: box, ids: ["p0", "p7"] });
        const released = subd.edit.releasePoints({ cage: held, ids: ["p7"] });
        const merged = subd.edit.mergePoints({ cage: box, ids: ["p3", "p7"] });
        const collapsed = subd.edit.collapseEdges({ cage: box, edges: [{ a: "p3", b: "p7" }] });

        // Assert
        expect(held.corners).toEqual(["p0", "p7"]);
        expect(released.corners).toEqual(["p0"]);
        expect(subd.edit.releasePoints({ cage: held }).corners).toBeUndefined();
        [merged, collapsed].forEach((cage) => {
            expect(cage.pointIds).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6"]);
            expect(cage.points[3]).toEqual(box.points[3]!.map((value, axis) => (value + box.points[7]![axis]!) / 2));
            expect(cage.faces.filter((face) => face.length === 3)).toHaveLength(2);
        });
    });

    it("should change nothing when the edges or the points to edit are an empty list", () => {
        // Arrange
        const box = subd.create.box({});
        const plane = subd.create.plane({});

        // Act
        const unchanged = [
            subd.edit.splitEdges({ cage: box, edges: [] }),
            subd.edit.dissolveEdges({ cage: box, edges: [] }),
            subd.edit.collapseEdges({ cage: box, edges: [] }),
            subd.edit.holdPoints({ cage: box, ids: [] }),
        ];
        const extruded = subd.edit.extrudeEdges({ cage: plane, edges: [] });

        // Assert
        unchanged.forEach((cage) => expect(cage).toEqual(box));
        expect(extruded).toEqual(plane);
    });

    it("should cut a face between two points it holds, and dissolve an inserted loop back to the cage it came from", () => {
        // Arrange
        const box = subd.create.box({});
        const split = subd.edit.splitEdges({ cage: box, edges: [{ a: "p0", b: "p1" }, { a: "p2", b: "p3" }] });
        const looped = subd.edit.insertEdgeLoop({ cage: box, edge: { a: "p0", b: "p1" } });
        const loop = subd.select.edgeLoop({ cage: looped, edge: { a: "p0-p1", b: "p2-p3" } });

        // Act
        const cut = subd.edit.connectPoints({ cage: split, ids: ["p0-p1", "p2-p3"] });
        const back = subd.edit.dissolveEdges({ cage: looped, edges: loop });

        // Assert
        expect(cut.faces).toHaveLength(box.faces.length + 1);
        expect(back.pointIds).toEqual(box.pointIds);
        expect(back.faces).toHaveLength(box.faces.length);
    });

    it("should thicken a cage 0.2 behind its faces with a sharp rim when only the cage is given", () => {
        // Arrange
        const plane = subd.create.plane({});

        // Act
        const shell = subd.edit.thicken({ cage: plane });

        // Assert
        const count = plane.points.length;
        expect(shell.points.slice(count).map((point) => Number(point[1].toFixed(12)))).toEqual(plane.points.map((point) => Number((point[1] - 0.2).toFixed(12))));
        expect(subd.inspect.info({ cage: shell }).boundaryLoops).toHaveLength(0);
        expect(shell.creases!.every((crease) => crease.sharpness === 10)).toBe(true);
    });

    it("should run a loop rimLoop in from the open edge before thickening, and refuse one that is not above 0", () => {
        // Arrange
        const plane = subd.create.plane({ width: 2, length: 2, widthSpans: 2, lengthSpans: 2 });

        // Act
        const shell = subd.edit.thicken({ cage: plane, rimLoop: 0.1 });
        const none = (): unknown => subd.edit.thicken({ cage: plane, rimLoop: -1 });

        // Assert
        expect(pointNamed(shell, "p0.i").map((value) => Number(value.toFixed(12)))).toEqual([-0.9, 0, -0.9]);
        expect(pointNamed(shell, "p0.i.t").map((value) => Number(value.toFixed(12)))).toEqual([-0.9, -0.2, -0.9]);
        expect(none).toThrow(expect.objectContaining({ property: "rimLoop" }));
    });
});
