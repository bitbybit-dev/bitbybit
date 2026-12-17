import { describe, expect, it } from "vitest";
import { subdLimitPoints } from "./limit";
import { subdCrease, subdHoldPoints, subdReleasePoints, subdTagFaces, subdUncrease, subdUntag } from "./marks";
import { unitCube } from "./__test__/subd-samples";

describe("creasing edges", () => {
    it("should add creases at the sharpness given, replacing an edge's earlier one whichever way it is named", () => {
        // Arrange
        const cage = { ...unitCube(), creases: [{ a: "p1", b: "p0", sharpness: 2 }, { a: "p0", b: "p2", sharpness: 1 }] };

        // Act
        const creased = subdCrease(cage, [{ a: "p0", b: "p1" }, { a: "p4", b: "p5" }], 6.5);

        // Assert
        expect(creased.creases).toEqual([{ a: "p0", b: "p2", sharpness: 1 }, { a: "p0", b: "p1", sharpness: 6.5 }, { a: "p4", b: "p5", sharpness: 6.5 }]);
        expect(creased.points).toEqual(cage.points);
        expect(cage.creases).toHaveLength(2);
    });

    it("should take a sharpness of 0 as removing the creases", () => {
        // Arrange
        const cage = { ...unitCube(), creases: [{ a: "p0", b: "p1", sharpness: 2 }] };

        // Act
        const smooth = subdCrease(cage, [{ a: "p1", b: "p0" }], 0);

        // Assert
        expect(smooth.creases).toBeUndefined();
    });

    it("should refuse a sharpness out of range, an edge listed twice and points that share no edge", () => {
        // Arrange
        const cage = unitCube();

        // Act & Assert
        expect(() => subdCrease(cage, [{ a: "p0", b: "p1" }], 11)).toThrow(expect.objectContaining({ property: "sharpness", message: "`sharpness` must be a finite number from 0 to 10; it is 11." }));
        expect(() => subdCrease(cage, [{ a: "p0", b: "p1" }, { a: "p1", b: "p0" }], 2)).toThrow("`edges[1]` is the edge `edges[0]` is; each edge is listed once.");
        expect(() => subdCrease(cage, [{ a: "p0", b: "p7" }], 2)).toThrow("`edges[0]` joins \"p0\" and \"p7\", which share no edge.");
        expect(() => subdCrease(cage, "p0", 2)).toThrow("`edges` is not a list of edges.");
        expect(() => subdCrease(cage, ["p0"], 2)).toThrow("`edges[0]` is not an edge: an object with `a` and `b`, the ids of the points it joins.");
    });
});

describe("uncreasing edges", () => {
    it("should remove the creases on the edges given, or every crease when none are given", () => {
        // Arrange
        const cage = { ...unitCube(), creases: [{ a: "p0", b: "p1", sharpness: 2 }, { a: "p0", b: "p2", sharpness: 1 }] };

        // Act
        const some = subdUncrease(cage, [{ a: "p1", b: "p0" }, { a: "p4", b: "p5" }]);
        const all = subdUncrease(cage, undefined);

        // Assert
        expect(some.creases).toEqual([{ a: "p0", b: "p2", sharpness: 1 }]);
        expect(all.creases).toBeUndefined();
    });
});

describe("tagging faces", () => {
    it("should create a tag or add the faces it does not hold yet, in the order given", () => {
        // Arrange
        const cage = { ...unitCube(), tags: { top: ["f3"] } };

        // Act
        const added = subdTagFaces(cage, "top", ["f5", "f3", "f4"]);
        const created = subdTagFaces(cage, "sides", ["f0", "f1"]);

        // Assert
        expect(added.tags).toEqual({ top: ["f3", "f5", "f4"] });
        expect(created.tags).toEqual({ top: ["f3"], sides: ["f0", "f1"] });
        expect(cage.tags).toEqual({ top: ["f3"] });
    });

    it("should refuse an empty tag and faces the cage lacks", () => {
        // Act & Assert
        expect(() => subdTagFaces(unitCube(), "", ["f0"])).toThrow("`tag` is not a text with at least one character.");
        expect(() => subdTagFaces(unitCube(), "top", ["f9"])).toThrow(expect.objectContaining({ property: "faces" }));
    });
});

describe("untagging faces", () => {
    it("should take faces out of a tag, or remove the tag when no faces are given", () => {
        // Arrange
        const cage = { ...unitCube(), tags: { top: ["f3", "f5"], sides: ["f0"] } };

        // Act
        const fewer = subdUntag(cage, "top", ["f5", "f0"]);
        const gone = subdUntag(cage, "top", undefined);
        const none = subdUntag(gone, "sides", undefined);

        // Assert
        expect(fewer.tags).toEqual({ top: ["f3"], sides: ["f0"] });
        expect(gone.tags).toEqual({ sides: ["f0"] });
        expect(none.tags).toBeUndefined();
    });

    it("should refuse a tag the cage does not have", () => {
        // Act & Assert
        expect(() => subdUntag(unitCube(), "top", undefined)).toThrow(expect.objectContaining({ property: "tag", message: "`tag` is \"top\", which names no tag of the cage." }));
    });
});

describe("holding and releasing points", () => {
    it("should hold points as corners the surface passes through, adding each once after the ones held before", () => {
        // Arrange
        const cage = { ...unitCube(), corners: ["p7"] };

        // Act
        const held = subdHoldPoints(cage, ["p0", "p7"]);
        const limit = subdLimitPoints(held, 1);
        const smooth = subdLimitPoints(unitCube(), 1);

        // Assert
        expect(held.corners).toEqual(["p7", "p0"]);
        expect([limit[0], limit[7]]).toEqual([[-1, -1, -1], [1, 1, 1]]);
        expect(smooth[0]![0]).toBeGreaterThan(-1);
        expect(cage.corners).toEqual(["p7"]);
    });

    it("should release the points named, or every held point when none are named", () => {
        // Arrange
        const cage = { ...unitCube(), corners: ["p7", "p0", "p3"] };

        // Act
        const some = subdReleasePoints(cage, ["p0", "p5"]);
        const all = subdReleasePoints(cage, undefined);

        // Assert
        expect(some.corners).toEqual(["p7", "p3"]);
        expect(all.corners).toBeUndefined();
    });

    it("should refuse ids that name no point, or a point twice", () => {
        // Arrange
        const cage = unitCube();

        // Act & Assert
        expect(() => subdHoldPoints(cage, ["p0", "p9"])).toThrow(expect.objectContaining({ property: "ids", message: "`ids[1]` is \"p9\", which names no point of the cage." }));
        expect(() => subdReleasePoints(cage, ["p1", "p1"])).toThrow(/names "p1" a second time/);
        expect(() => subdHoldPoints(cage, undefined)).toThrow("`ids` is not a list of point ids.");
    });
});
