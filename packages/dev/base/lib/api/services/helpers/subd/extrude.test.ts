import { describe, expect, it } from "vitest";
import { checkedCage } from "./cage";
import { subdBox, subdPlane } from "./create";
import { subdExtrudeFaces, subdInsetFaces } from "./extrude";
import { subdInfo } from "./info";
import type { SubdCage } from "./subd-types";
import { expectNear, unitCube } from "./__test__/subd-samples";

const pointNamed = (cage: SubdCage, id: string): number[] => cage.points[cage.pointIds!.indexOf(id)]!;

const cornersNamed = (cage: SubdCage, id: string): string[] => cage.faces[cage.faceIds!.indexOf(id)]!.map((point) => cage.pointIds![point]!);

describe("extruding faces", () => {
    it("should lift a face along its normal on four side faces, keeping its id and naming the new parts after their parents", () => {
        // Arrange
        const cage = { ...unitCube(), tags: { top: ["f3"] }, creases: [{ a: "p2", b: "p3", sharpness: 2 }], corners: ["p3"] };

        // Act
        const extruded = subdExtrudeFaces(cage, ["f3"], 1, undefined, 1, "walls");

        // Assert
        expect(subdInfo(extruded)).toMatchObject({ pointCount: 12, faceCount: 10, closed: true, quadsOnly: true });
        expect(extruded.faceIds).toEqual(["f0", "f1", "f2", "f3", "f4", "f5", "f3.s0", "f3.s1", "f3.s2", "f3.s3"]);
        expect(extruded.pointIds!.slice(8)).toEqual(["p2.x", "p3.x", "p6.x", "p7.x"]);
        expect(cornersNamed(extruded, "f3")).toEqual(["p2.x", "p3.x", "p7.x", "p6.x"]);
        expect(cornersNamed(extruded, "f3.s0")).toEqual(["p2", "p3", "p3.x", "p2.x"]);
        expect(pointNamed(extruded, "p3.x")).toEqual([-1, 2, 1]);
        expect(pointNamed(extruded, "p3")).toEqual([-1, 1, 1]);
        expect(extruded.tags).toEqual({ top: ["f3"], walls: ["f3.s0", "f3.s1", "f3.s2", "f3.s3"] });
        expect(extruded.creases).toEqual([{ a: "p2", b: "p3", sharpness: 2 }]);
        expect(extruded.corners).toEqual(["p3"]);
        expect(() => checkedCage(extruded, "cage.")).not.toThrow();
    });

    it("should move faces that share an edge together, with side faces only around their outline", () => {
        // Arrange
        const cage = subdBox([0, 0, 0], { width: 4, height: 2, length: 2 }, { widthSpans: 2, heightSpans: 1, lengthSpans: 1 });
        const top = ["f4", "f5"];

        // Act
        const extruded = subdExtrudeFaces(cage, top, 0.5, undefined, 1, undefined);

        // Assert
        expect(extruded.faceIds!.filter((id) => id.includes(".s"))).toHaveLength(6);
        expect(extruded.points).toHaveLength(cage.points.length + 6);
        expect(subdInfo(extruded).closed).toBe(true);
        expect(extruded.tags).toBeUndefined();
    });

    it("should move each separate group along its own normal, or all along a direction given, scaled about each middle", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const apart = subdExtrudeFaces(cage, ["f0", "f1"], 1, undefined, 1, undefined);
        const along = subdExtrudeFaces(cage, ["f3"], 2, [0, 0, 3], 0.5, undefined);

        // Assert
        expect(pointNamed(apart, "p0.x")).toEqual([-2, -1, -1]);
        expect(pointNamed(apart, "p4.x")).toEqual([2, -1, -1]);
        expect(pointNamed(along, "p2.x")).toEqual([-0.5, 1, 1.5]);
        expect(pointNamed(along, "p7.x")).toEqual([0.5, 1, 2.5]);
    });

    it("should move points inside a group in place and copy only the points on its outline", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 3, 3, 3, 3);

        // Act
        const extruded = subdExtrudeFaces(cage, cage.faceIds!, 1, undefined, 1, "rim");

        // Assert
        expect(extruded.points).toHaveLength(16 + 12);
        expect(pointNamed(extruded, "p5")).toEqual([...cage.points[5]!.slice(0, 1), 1, cage.points[5]![2]]);
        expect(extruded.tags!["rim"]).toHaveLength(12);
        expect(subdInfo(extruded).boundaryLoops).toHaveLength(1);
        expect(() => checkedCage(extruded, "cage.")).not.toThrow();
    });

    it("should carry a crease on an edge inside the group to the edge that replaces it, and keep creases on its outline and its inside", () => {
        // Arrange
        const creases = [{ a: "p1", b: "p5", sharpness: 2 }, { a: "p5", b: "p6", sharpness: 3 }, { a: "p0", b: "p1", sharpness: 1 }];
        const cage = { ...subdPlane([0, 0, 0], 3, 3, 3, 3), creases };

        // Act
        const extruded = subdExtrudeFaces(cage, cage.faceIds!, 1, undefined, 1, undefined);
        const inset = subdInsetFaces(cage, cage.faceIds!, 0.2, undefined);

        // Assert
        expect(extruded.creases).toEqual([{ a: "p1.x", b: "p5", sharpness: 2 }, { a: "p5", b: "p6", sharpness: 3 }, { a: "p0", b: "p1", sharpness: 1 }]);
        expect(inset.creases).toEqual([{ a: "p1.i", b: "p5", sharpness: 2 }, { a: "p5", b: "p6", sharpness: 3 }, { a: "p0", b: "p1", sharpness: 1 }]);
        expect(cage.creases).toEqual(creases);
    });

    it("should copy a point twice where chosen faces meet only at it, the second copy's id taking a suffix", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 2, 2, 2, 2);

        // Act
        const extruded = subdExtrudeFaces(cage, ["f0", "f3"], 1, undefined, 1, undefined);

        // Assert
        expect(extruded.pointIds).toContain("p4.x");
        expect(extruded.pointIds).toContain("p4.x#1");
        expect(() => checkedCage(extruded, "cage.")).not.toThrow();
    });

    it("should give an unchanged copy when no faces are chosen", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const same = subdExtrudeFaces(cage, [], 1, undefined, 1, undefined);

        // Assert
        expect(same).toEqual(cage);
        expect(same.points).not.toBe(cage.points);
    });

    it("should refuse faces whose normals cancel out when no direction is given, and bad sizes", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const moved = subdExtrudeFaces(cage, cage.faceIds!, 1, [1, 0, 0], 1, undefined);

        // Assert
        expect(moved.points[0]).toEqual([0, -1, -1]);
        expect(() => subdExtrudeFaces(cage, cage.faceIds!, 1, undefined, 1, undefined)).toThrow(expect.objectContaining({ property: "direction", message: expect.stringMatching(/normals of the faces joined to "f0" cancel out/) as string }));
        expect(() => subdExtrudeFaces(cage, ["f3"], Number.NaN, undefined, 1, undefined)).toThrow("`distance` must be a finite number; it is NaN.");
        expect(() => subdExtrudeFaces(cage, ["f3"], 1, undefined, 0, undefined)).toThrow("`scale` must be a finite number above 0; it is 0.");
        expect(() => subdExtrudeFaces(cage, ["f3"], 1, undefined, 1, "")).toThrow("`tag` is not a text with at least one character.");
        expect(() => subdExtrudeFaces(cage, ["f3", "f3"], 1, undefined, 1, undefined)).toThrow(expect.objectContaining({ property: "faces" }));
    });
});

describe("insetting faces", () => {
    it("should shrink a face within its outline on a ring of border faces named after it, which take only the tag given", () => {
        // Arrange
        const cage = { ...unitCube(), tags: { top: ["f3"] } };

        // Act
        const inset = subdInsetFaces(cage, ["f3"], 0.25, "border");

        // Assert
        expect(inset.faceIds!.slice(6)).toEqual(["f3.i0", "f3.i1", "f3.i2", "f3.i3"]);
        expect(cornersNamed(inset, "f3")).toEqual(["p2.i", "p3.i", "p7.i", "p6.i"]);
        expectNear(pointNamed(inset, "p2.i"), [-0.75, 1, -0.75], 1e-12);
        expectNear(pointNamed(inset, "p7.i"), [0.75, 1, 0.75], 1e-12);
        expect(inset.tags).toEqual({ top: ["f3"], border: ["f3.i0", "f3.i1", "f3.i2", "f3.i3"] });
        expect(() => checkedCage(inset, "cage.")).not.toThrow();
    });

    it("should keep copies finite where the outline has no area, turns back on itself or repeats a position", () => {
        // Arrange
        const flat = { points: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]], faces: [[0, 1, 2, 3]] };
        const spike = { points: [[0, 0, 0], [2, 0, 0], [1, 0, 0], [1, 1, 0]], faces: [[0, 1, 2, 3]] };
        const pinched = { points: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 2, 3, 4]] };

        // Act
        const flatInset = subdInsetFaces(flat, ["f0"], 0.1, undefined);
        const spikeInset = subdInsetFaces(spike, ["f0"], 0.1, undefined);
        const pinchedInset = subdInsetFaces(pinched, ["f0"], 0.1, undefined);

        // Assert
        expect(flatInset.points.slice(4)).toEqual(flat.points);
        expectNear(pointNamed(spikeInset, "p1.i"), [2, 0.1, 0], 1e-12);
        expect(pointNamed(pinchedInset, "p1.i")).toEqual([0, 0, 0]);
        expect(pinchedInset.points.flat().every(Number.isFinite)).toBe(true);
    });

    it("should inset faces that share an edge as one group, leaving the points inside it where they are", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 3, 3, 3, 3);

        // Act
        const inset = subdInsetFaces(cage, cage.faceIds!, 0.2, undefined);

        // Assert
        expect(inset.points).toHaveLength(16 + 12);
        expect(pointNamed(inset, "p5")).toEqual(cage.points[5]);
        expectNear(pointNamed(inset, "p0.i"), [cage.points[0]![0] + 0.2, 0, cage.points[0]![2] + 0.2], 1e-12);
        expect(subdInfo(inset).boundaryLoops[0]).toHaveLength(12);
        expect(() => checkedCage(inset, "cage.")).not.toThrow();
    });

    it("should refuse a distance that is not above 0", () => {
        // Act & Assert
        expect(() => subdInsetFaces(unitCube(), ["f3"], 0, undefined)).toThrow(expect.objectContaining({ property: "distance", message: "`distance` must be a finite number above 0; it is 0." }));
    });
});
