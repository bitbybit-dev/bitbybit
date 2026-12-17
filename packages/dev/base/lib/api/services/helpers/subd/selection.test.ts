import { describe, expect, it } from "vitest";
import { subdBox, subdCylinder, subdPlane, subdTorus } from "./create";
import {
    subdBoundaryOf, subdEdgeLoop, subdEdgeRing, subdEdgesInBox, subdEdgesOfFaces, subdEdgesOfPoints, subdFacesByIds, subdFacesFacing, subdFacesInBox, subdFacesOfPoints,
    subdFacesTagged, subdGrow, subdGrowPoints, subdPointsInBox, subdPointsOfFaces, subdShrink, subdShrinkPoints,
} from "./selection";
import { gridCage, unitCube } from "./__test__/subd-samples";

const plane3 = (): ReturnType<typeof subdPlane> => subdPlane([0, 0, 0], 3, 3, 3, 3);

describe("choosing parts of a cage", () => {
    it("should choose the faces facing a direction within an angle, in the cage's order", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const up = subdFacesFacing(cage, [0, 5, 0], 10);
        const sides = subdFacesFacing(cage, [0, 1, 0], 90);
        const every = subdFacesFacing(cage, [1, 1, 1], 180);

        // Assert
        expect(up).toEqual(["f3"]);
        expect(sides).toEqual(["f0", "f1", "f3", "f4", "f5"]);
        expect(every).toEqual(cage.faceIds);
    });

    it("should leave out a face with no area when choosing by direction", () => {
        // Arrange
        const cage = { points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 0, 1], [1, 0, 1]], faces: [[0, 1, 2], [0, 3, 4, 1]] };

        // Act
        const chosen = subdFacesFacing(cage, [0, 1, 0], 180);

        // Assert
        expect(chosen).toEqual(["f1"]);
    });

    it("should refuse a direction of no length and an angle outside 0 to 180", () => {
        // Arrange
        const cage = unitCube();

        // Act & Assert
        expect(() => subdFacesFacing(cage, [0, 0, 0], 10)).toThrow(expect.objectContaining({ property: "direction", message: "`direction` is [0, 0, 0], which points nowhere." }));
        expect(() => subdFacesFacing(cage, [0, 1], 10)).toThrow("`direction` is not a direction: it needs three finite numbers.");
        expect(() => subdFacesFacing(cage, [0, 1, 0], 181)).toThrow("`angle` must be a finite number from 0 to 180; it is 181.");
        expect(() => subdFacesFacing(undefined, [0, 1, 0], 10)).toThrow(expect.objectContaining({ property: "cage" }));
    });

    it("should choose the faces, points and edges wholly inside a box, its sides counting as inside", () => {
        // Arrange
        const cage = plane3();

        // Act
        const faces = subdFacesInBox(cage, [-1.5, -1, -1.5], [0.5, 1, 1.5]);
        const points = subdPointsInBox(cage, [-1.5, 0, -1.5], [-0.5, 0, -0.5]);
        const edges = subdEdgesInBox(cage, [-1.5, 0, -1.5], [-0.5, 0, -0.5]);

        // Assert
        expect(faces).toEqual(["f0", "f1", "f2", "f3", "f4", "f5"]);
        expect(points).toEqual(["p0", "p1", "p4", "p5"]);
        expect(edges).toHaveLength(4);
        expect(edges.every(({ a, b }) => points.includes(a) && points.includes(b))).toBe(true);
    });

    it("should refuse a box whose lowest corner lies above its highest", () => {
        // Act & Assert
        expect(() => subdFacesInBox(plane3(), [0, 2, 0], [1, 1, 1])).toThrow(expect.objectContaining({ property: "min", message: "`min[1]` is 2, above `max[1]`, 1; the box would hold nothing." }));
        expect(() => subdPointsInBox(plane3(), [0, 0, 0], "far")).toThrow("`max` is not a point: it needs three finite numbers.");
    });

    it("should give the faces of a tag in the cage's order and refuse a tag the cage lacks", () => {
        // Arrange
        const cage = { ...unitCube(), tags: { ends: ["f5", "f0"] } };

        // Act
        const ends = subdFacesTagged(cage, "ends");

        // Assert
        expect(ends).toEqual(["f0", "f5"]);
        expect(() => subdFacesTagged(cage, "toString")).toThrow(expect.objectContaining({ property: "tag", message: "`tag` is \"toString\", which names no tag of the cage." }));
        expect(() => subdFacesTagged(unitCube(), "ends")).toThrow(/names no tag/);
        expect(() => subdFacesTagged(cage, "")).toThrow("`tag` is not a text with at least one character.");
    });

    it("should check face ids and give them back in the cage's order", () => {
        // Act
        const faces = subdFacesByIds(unitCube(), ["f4", "f1"]);

        // Assert
        expect(faces).toEqual(["f1", "f4"]);
        expect(() => subdFacesByIds(unitCube(), ["f9"])).toThrow(expect.objectContaining({ property: "faces", message: "`faces[0]` is \"f9\", which names no face of the cage." }));
    });

    it("should give the points and the edges of faces once each", () => {
        // Arrange
        const cage = plane3();

        // Act
        const points = subdPointsOfFaces(cage, ["f4", "f0"]);
        const edges = subdEdgesOfFaces(cage, ["f0", "f1"]);

        // Assert
        expect(points).toEqual(["p0", "p1", "p4", "p5", "p6", "p9", "p10"]);
        expect(edges).toHaveLength(7);
        expect(new Set(edges.map(({ a, b }) => [a, b].sort().join())).size).toBe(7);
    });

    it("should give the faces whose every point is among the points given, and the edges whose two points are", () => {
        // Arrange
        const cage = plane3();

        // Act
        const one = subdFacesOfPoints(cage, ["p10", "p9", "p6", "p5"]);
        const two = subdFacesOfPoints(cage, ["p5", "p6", "p7", "p9", "p10", "p11"]);
        const partly = subdFacesOfPoints(cage, ["p5", "p6", "p9"]);
        const corner = subdEdgesOfPoints(cage, ["p9", "p6", "p5"]);
        const apart = subdEdgesOfPoints(cage, ["p0", "p10"]);

        // Assert
        expect(one).toEqual(["f4"]);
        expect(two).toEqual(["f4", "f5"]);
        expect(partly).toEqual([]);
        expect(corner).toEqual([{ a: "p6", b: "p5" }, { a: "p5", b: "p9" }]);
        expect(apart).toEqual([]);
    });

    it("should refuse points that are not a list of the cage's point ids when choosing faces and edges of points", () => {
        // Arrange
        const cage = plane3();

        // Act & Assert
        expect(() => subdFacesOfPoints(cage, "p0")).toThrow(expect.objectContaining({ property: "points", message: "`points` is not a list of point ids." }));
        expect(() => subdEdgesOfPoints(cage, undefined)).toThrow(expect.objectContaining({ property: "points" }));
        expect(() => subdEdgesOfPoints(cage, ["p0", "nowhere"])).toThrow("`points[1]` is \"nowhere\", which names no point of the cage.");
    });

    it("should follow an edge loop around a torus and along an open boundary to its corners", () => {
        // Arrange
        const torus = subdTorus([0, 0, 0], 2, 0.5, 12, 6);
        const plane = plane3();

        // Act
        const around = subdEdgeLoop(torus, { a: "p0", b: "p1" });
        const rim = subdEdgeLoop(plane, { a: "p2", b: "p1" });
        const across = subdEdgeLoop(plane, { a: "p5", b: "p6" });

        // Assert
        expect(around).toHaveLength(6);
        expect(around[0]).toEqual({ a: "p0", b: "p1" });
        expect(around.every((edge, at) => edge.b === around[(at + 1) % around.length]!.a)).toBe(true);
        expect(rim).toEqual([{ a: "p3", b: "p2" }, { a: "p2", b: "p1" }, { a: "p1", b: "p0" }]);
        expect(across).toEqual([{ a: "p4", b: "p5" }, { a: "p5", b: "p6" }, { a: "p6", b: "p7" }]);
    });

    it("should stop an edge loop at a point that is not regular", () => {
        // Arrange
        const box = subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 2, heightSpans: 2, lengthSpans: 2 });

        // Act
        const loop = subdEdgeLoop(box, { a: "p0", b: "p1" });

        // Assert
        expect(loop).toEqual([{ a: "p0", b: "p1" }, { a: "p1", b: "p2" }]);
    });

    it("should follow an edge ring across quads, each edge running the way the first does", () => {
        // Arrange
        const torus = subdTorus([0, 0, 0], 2, 0.5, 12, 6);
        const plane = plane3();

        // Act
        const ring = subdEdgeRing(torus, { a: "p0", b: "p1" });
        const open = subdEdgeRing(plane, { a: "p5", b: "p9" });
        const reversed = subdEdgeRing(plane, { a: "p9", b: "p5" });

        // Assert
        expect(ring).toHaveLength(12);
        expect(open).toEqual([{ a: "p7", b: "p11" }, { a: "p6", b: "p10" }, { a: "p5", b: "p9" }, { a: "p4", b: "p8" }]);
        expect(reversed).toEqual(open.map(({ a, b }) => ({ a: b, b: a })));
    });

    it("should stop an edge ring at a face that is not four-sided", () => {
        // Arrange
        const cylinder = subdCylinder([0, 0, 0], 1, 2, 6, 2, true);

        // Act
        const ring = subdEdgeRing(cylinder, { a: "p0", b: "p1" });

        // Assert
        expect(ring.map(({ a, b }) => [a, b].sort().join("-")).sort()).toEqual(["p0-p1", "p12-p13", "p6-p7"]);
    });

    it("should refuse an edge that is not one", () => {
        // Arrange
        const cage = plane3();

        // Act & Assert
        expect(() => subdEdgeLoop(cage, { a: "p0", b: "p5" })).toThrow(expect.objectContaining({ property: "edge", message: "`edge` joins \"p0\" and \"p5\", which share no edge." }));
        expect(() => subdEdgeRing(cage, { a: "p0", b: "nowhere" })).toThrow("`edge.b` is \"nowhere\", which names no point of the cage.");
        expect(() => subdEdgeRing(cage, ["p0", "p1"])).toThrow("`edge` is not an edge: an object with `a` and `b`, the ids of the points it joins.");
    });

    it("should grow a set of faces by the faces sharing an edge, step by step", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 5, 5, 5, 5);

        // Act
        const none = subdGrow(cage, ["f12"], 0);
        const once = subdGrow(cage, ["f12"], 1);
        const twice = subdGrow(cage, ["f12"], 2);
        const all = subdGrow(cage, ["f0"], 1024);

        // Assert
        expect(none).toEqual(["f12"]);
        expect(once).toEqual(["f7", "f11", "f12", "f13", "f17"]);
        expect(twice).toHaveLength(13);
        expect(all).toEqual(cage.faceIds);
        expect(() => subdGrow(cage, ["f0"], 1.5)).toThrow(expect.objectContaining({ property: "steps", message: "`steps` must be a whole number from 0 to 1024; it is 1.5." }));
    });

    it("should shrink a set of faces by the faces sharing an edge with a face left out, step by step", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 5, 5, 5, 5);
        const diamond = subdGrow(cage, ["f12"], 2);

        // Act
        const none = subdShrink(cage, diamond, 0);
        const once = subdShrink(cage, diamond, 1);
        const twice = subdShrink(cage, diamond, 2);
        const gone = subdShrink(cage, diamond, 1024);

        // Assert
        expect(none).toEqual(diamond);
        expect(once).toEqual(["f7", "f11", "f12", "f13", "f17"]);
        expect(twice).toEqual(["f12"]);
        expect(gone).toEqual([]);
        expect(() => subdShrink(cage, ["f0"], -1)).toThrow(expect.objectContaining({ property: "steps" }));
        expect(() => subdShrink(cage, ["f0", "f0"], 1)).toThrow(expect.objectContaining({ property: "faces" }));
    });

    it("should keep a face whose edge lies on the cage's boundary when shrinking", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 5, 5, 5, 5);

        // Act
        const corner = subdShrink(cage, ["f0", "f1", "f5", "f6"], 1);
        const every = subdShrink(cage, cage.faceIds, 3);

        // Assert
        expect(corner).toEqual(["f0"]);
        expect(every).toEqual(cage.faceIds);
    });

    it("should grow a set of points by the points joined to it by an edge, step by step", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 4, 4, 4, 4);

        // Act
        const none = subdGrowPoints(cage, ["p12"], 0);
        const once = subdGrowPoints(cage, ["p12"], 1);
        const twice = subdGrowPoints(cage, ["p12"], 2);
        const all = subdGrowPoints(cage, ["p0"], 1024);

        // Assert
        expect(none).toEqual(["p12"]);
        expect(once).toEqual(["p7", "p11", "p12", "p13", "p17"]);
        expect(twice).toEqual(["p2", "p6", "p7", "p8", "p10", "p11", "p12", "p13", "p14", "p16", "p17", "p18", "p22"]);
        expect(all).toEqual(cage.pointIds);
    });

    it("should shrink a set of points by the points joined by an edge to a point left out, step by step", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 4, 4, 4, 4);
        const diamond = subdGrowPoints(cage, ["p12"], 2);

        // Act
        const once = subdShrinkPoints(cage, diamond, 1);
        const twice = subdShrinkPoints(cage, diamond, 2);
        const gone = subdShrinkPoints(cage, diamond, 3);
        const every = subdShrinkPoints(cage, cage.pointIds, 1024);

        // Assert
        expect(once).toEqual(["p7", "p11", "p12", "p13", "p17"]);
        expect(twice).toEqual(["p12"]);
        expect(gone).toEqual([]);
        expect(every).toEqual(cage.pointIds);
    });

    it("should refuse point lists that are not lists of the cage's point ids, and steps out of range", () => {
        // Arrange
        const cage = plane3();

        // Act & Assert
        expect(() => subdGrowPoints(cage, "p0", 1)).toThrow(expect.objectContaining({ property: "points", message: "`points` is not a list of point ids." }));
        expect(() => subdShrinkPoints(cage, undefined, 1)).toThrow(expect.objectContaining({ property: "points" }));
        expect(() => subdGrowPoints(cage, ["p0", "nowhere"], 1)).toThrow("`points[1]` is \"nowhere\", which names no point of the cage.");
        expect(() => subdShrinkPoints(cage, ["p0"], 1025)).toThrow(expect.objectContaining({ property: "steps" }));
    });

    it("should give the outline of a set of faces, running the way its faces run", () => {
        // Arrange
        const cage = plane3();

        // Act
        const middle = subdBoundaryOf(cage, ["f4"]);
        const pair = subdBoundaryOf(cage, ["f4", "f5"]);
        const none = subdBoundaryOf(cage, []);

        // Assert
        expect(middle).toEqual([{ a: "p5", b: "p6" }, { a: "p6", b: "p10" }, { a: "p10", b: "p9" }, { a: "p9", b: "p5" }]);
        expect(pair).toHaveLength(6);
        expect(pair.every((edge) => pair.some((next) => next.a === edge.b))).toBe(true);
        expect(none).toEqual([]);
    });

    it("should leave every cage it is given unchanged", () => {
        // Arrange
        const cage = { ...gridCage(3), tags: { all: ["f0"] } };
        const before = JSON.stringify(cage);

        // Act
        subdFacesFacing(cage, [0, 0, 1], 60);
        subdFacesTagged(cage, "all");
        subdGrow(cage, ["f0"], 2);
        subdShrink(cage, ["f0", "f1"], 1);
        subdGrowPoints(cage, ["p0"], 2);
        subdShrinkPoints(cage, ["p0", "p1"], 1);
        subdFacesOfPoints(cage, ["p0", "p1", "p4", "p5"]);
        subdEdgesOfPoints(cage, ["p0", "p1"]);
        subdEdgeLoop(cage, { a: "p0", b: "p1" });
        subdBoundaryOf(cage, ["f0", "f4"]);

        // Assert
        expect(JSON.stringify(cage)).toBe(before);
    });
});
