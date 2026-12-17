import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { cageOfParts, checkedCage, copiedCage } from "./cage";
import { edgeBetween } from "./topology";
import type { SubdCage } from "./subd-types";

const STRIP: SubdCage = {
    points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 0, 1], [1, 0, 1], [2, 0, 1]] as Inputs.Base.Point3[],
    faces: [[0, 3, 4, 1], [1, 4, 5, 2]],
};

describe("checking and copying a cage", () => {
    it("should fill ids, find creases by their point ids and hold the corners listed", () => {
        // Arrange
        const cage: SubdCage = { ...STRIP, creases: [{ a: "p1", b: "p4", sharpness: 3 }], corners: ["p4"] };

        // Act
        const checked = checkedCage(cage, "cage.");

        // Assert
        expect(checked.pointIds).toEqual(["p0", "p1", "p2", "p3", "p4", "p5"]);
        expect(checked.faceIds).toEqual(["f0", "f1"]);
        expect(checked.level.sharpness[edgeBetween(checked.level.topology, 1, 4)]).toBe(3);
        expect(checked.level.held[4]).toBe(1);
        expect(Array.from(checked.positions)).toEqual(STRIP.points.flat());
    });

    it("should refuse what is not a cage, naming the property and the field", () => {
        // Act & Assert
        expect(() => checkedCage(undefined, "cage.")).toThrow(expect.objectContaining({ property: "cage" }));
        expect(() => checkedCage({ points: [], faces: [] }, "cage.")).toThrow(/`cage.points` holds 0 points/);
        expect(() => checkedCage({ points: [[0, 0]], faces: [] }, "")).toThrow(expect.objectContaining({ property: "points", message: "`points` holds something other than a point at position 0; each is three finite numbers." }));
        expect(() => checkedCage({ ...STRIP, faces: [[0, 3, 4, 1]] }, "")).toThrow(/`points\[2\]` belongs to no face/);
    });

    it("should refuse creases that name unknown points, join points with no edge, repeat an edge or go past 10", () => {
        // Act & Assert
        expect(() => checkedCage({ ...STRIP, creases: [{ a: "p1", b: "q", sharpness: 1 }] }, "")).toThrow(/`creases\[0\].b` is "q", which names no point/);
        expect(() => checkedCage({ ...STRIP, creases: [{ a: "p0", b: "p5", sharpness: 1 }] }, "")).toThrow(/share no edge/);
        expect(() => checkedCage({ ...STRIP, creases: [{ a: "p1", b: "p4", sharpness: 1 }, { a: "p4", b: "p1", sharpness: 2 }] }, "")).toThrow(/each edge is listed once/);
        expect(() => checkedCage({ ...STRIP, creases: [{ a: "p1", b: "p4", sharpness: 11 }] }, "")).toThrow(expect.objectContaining({ property: "creases", message: expect.stringMatching(/from 0 to 10/) as string }));
        expect(() => checkedCage({ ...STRIP, creases: ["p1"] }, "")).toThrow(/is not a crease/);
        expect(() => checkedCage({ ...STRIP, creases: {} }, "")).toThrow(/is not a list of creases/);
    });

    it("should refuse unknown corners, tags of unknown faces and a symmetry plane with no normal", () => {
        // Act & Assert
        expect(() => checkedCage({ ...STRIP, corners: ["p9"] }, "")).toThrow(expect.objectContaining({ property: "corners" }));
        expect(() => checkedCage({ ...STRIP, tags: { lid: ["f7"] } }, "")).toThrow(expect.objectContaining({ property: "tags" }));
        expect(() => checkedCage({ ...STRIP, symmetry: { origin: [0, 0, 0], normal: [0, 0, 0] } }, "")).toThrow(/has no length/);
        expect(() => checkedCage({ ...STRIP, symmetry: { origin: [0, 0, 0] } }, "")).toThrow(/is not a plane/);
    });

    it("should copy every part of a cage so that changing the copy leaves the original", () => {
        // Arrange
        const cage: SubdCage = { ...STRIP, creases: [{ a: "p1", b: "p4", sharpness: 3 }], corners: ["p4"], tags: { lid: ["f1"] }, symmetry: { origin: [1, 0, 0], normal: [1, 0, 0] } };
        const before = JSON.stringify(cage);

        // Act
        const copy = copiedCage(cage, checkedCage(cage, ""));
        copy.points[0]![0] = 7;
        copy.faces[0]![0] = 2;
        copy.creases![0]!.sharpness = 1;
        copy.tags!["lid"]!.push("f0");
        copy.symmetry!.origin[0] = 5;

        // Assert
        expect(JSON.stringify(cage)).toBe(before);
        expect(copy.pointIds).toEqual(["p0", "p1", "p2", "p3", "p4", "p5"]);
    });

    it("should make a cage of new arrays from points and faces, with ids in order", () => {
        // Arrange
        const points = STRIP.points;

        // Act
        const cage = cageOfParts(points, STRIP.faces);

        // Assert
        expect(cage.points).toEqual(points);
        expect(cage.points[0]).not.toBe(points[0]);
        expect(cage.faceIds).toEqual(["f0", "f1"]);
    });
});
