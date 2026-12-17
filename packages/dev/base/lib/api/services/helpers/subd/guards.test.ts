import { describe, expect, it } from "vitest";
import { checkedCage } from "./cage";
import { checkedBox, checkedEdge, checkedFaceId, checkedFaceList, checkedOptionalTag, checkedPointId, checkedPointList, checkedTagIds, checkedTagName } from "./guards";
import { unitCube } from "./__test__/subd-samples";

const CUBE = checkedCage(unitCube(), "cage.");

describe("guards on edit inputs", () => {
    it("should pass tag names and an absent optional tag, and refuse names that are not text", () => {
        // Act & Assert
        expect(checkedTagName("top", "tag")).toBe("top");
        expect(checkedOptionalTag(undefined, "tag")).toBeUndefined();
        expect(() => checkedOptionalTag(3, "tag")).toThrow("`tag` is not a text with at least one character.");
    });

    it("should give the faces of a tag the cage holds, and refuse a name it lacks, an inherited name included", () => {
        // Arrange
        const tags = { top: ["f3"] };

        // Act & Assert
        expect(checkedTagIds(tags, "top", "tag")).toEqual(["f3"]);
        expect(() => checkedTagIds(tags, "toString", "tag")).toThrow(expect.objectContaining({ property: "tag", message: "`tag` is \"toString\", which names no tag of the cage." }));
        expect(() => checkedTagIds(undefined, "top", "tag")).toThrow("`tag` is \"top\", which names no tag of the cage.");
    });

    it("should turn ids into indexes, all points when none are named, and refuse ids the cage lacks", () => {
        // Act & Assert
        expect(checkedFaceList(["f3", "f0"], CUBE, "faces")).toEqual([3, 0]);
        expect(checkedPointList(undefined, CUBE, "ids")).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        expect(checkedPointList(["p7"], CUBE, "ids")).toEqual([7]);
        expect(checkedFaceId("f5", CUBE, "first")).toBe(5);
        expect(() => checkedFaceId(5, CUBE, "first")).toThrow("`first` is 5, which names no face of the cage.");
        expect(checkedPointId("p2", CUBE, "point")).toBe(2);
        expect(() => checkedPointId("p9", CUBE, "edge.a", "edge")).toThrow(expect.objectContaining({ property: "edge", message: "`edge.a` is \"p9\", which names no point of the cage." }));
        expect(() => checkedPointId(3, CUBE, "point")).toThrow(expect.objectContaining({ property: "point", message: "`point` is 3, which names no point of the cage." }));
    });

    it("should find the edge two points share, keeping the way it was named", () => {
        // Act
        const edge = checkedEdge({ a: "p1", b: "p0" }, CUBE, "edge", "edge");

        // Assert
        expect([edge.a, edge.b]).toEqual([1, 0]);
        expect(() => checkedEdge(null, CUBE, "edge", "edge")).toThrow("`edge` is not an edge: an object with `a` and `b`, the ids of the points it joins.");
    });

    it("should pass a box whose corners are in order and refuse one that holds nothing", () => {
        // Act & Assert
        expect(checkedBox([0, 0, 0], [0, 1, 1])).toEqual([[0, 0, 0], [0, 1, 1]]);
        expect(() => checkedBox([0, 2, 0], [1, 1, 1])).toThrow(expect.objectContaining({ property: "min", message: "`min[1]` is 2, above `max[1]`, 1; the box would hold nothing." }));
    });
});
