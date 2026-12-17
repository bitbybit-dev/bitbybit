import { describe, expect, it } from "vitest";
import { checkedIdList, checkedIds, checkedTags, cornerQuadId, cornerQuadOf, derivedId, edgePointId, generatedIds, idAllocator, indexOfIds } from "./ids";

const FACES = indexOfIds(["top", "side", "f.2"]);

describe("ids of points and faces", () => {
    it("should generate ids from a prefix and a running number", () => {
        // Act
        const ids = generatedIds("p", 3);

        // Assert
        expect(ids).toEqual(["p0", "p1", "p2"]);
    });

    it("should fill ids left out and give a copy of ids given", () => {
        // Arrange
        const given = ["a", "b"];

        // Act
        const filled = checkedIds(undefined, 2, "f", "faceIds", "faceIds");
        const copied = checkedIds(given, 2, "f", "faceIds", "faceIds");

        // Assert
        expect(filled).toEqual(["f0", "f1"]);
        expect(copied).toEqual(given);
        expect(copied).not.toBe(given);
    });

    it("should refuse ids of the wrong count, empty or used twice, naming the property", () => {
        // Act & Assert
        expect(() => checkedIds(["a"], 2, "p", "pointIds", "pointIds")).toThrow(expect.objectContaining({ property: "pointIds", message: expect.stringMatching(/holds 1 id for 2/) as string }));
        expect(() => checkedIds(["a", ""], 2, "p", "pointIds", "pointIds")).toThrow(/`pointIds\[1\]` is not a text/);
        expect(() => checkedIds(["a", "a"], 2, "p", "pointIds", "pointIds")).toThrow(/`pointIds\[1\]` is "a", as `pointIds\[0\]` is/);
    });

    it("should turn a list of ids into positions and refuse an unknown or repeated id", () => {
        // Act
        const positions = checkedIdList(["side", "top"], FACES, "face", "faces", "faces");

        // Assert
        expect(positions).toEqual([1, 0]);
        expect(() => checkedIdList(["side", "back"], FACES, "face", "faces", "faces")).toThrow(/"back", which names no face of the cage/);
        expect(() => checkedIdList(["side", "side"], FACES, "face", "faces", "faces")).toThrow(/names "side" a second time/);
        expect(() => checkedIdList("side", FACES, "face", "faces", "faces")).toThrow(/is not a list of face ids/);
    });

    it("should copy tags and refuse a tag with no name or an unknown face", () => {
        // Arrange
        const tags = { lid: ["top"] };

        // Act
        const copied = checkedTags(tags, FACES, "cage.tags", "cage");

        // Assert
        expect(copied).toEqual(tags);
        expect(copied!["lid"]).not.toBe(tags.lid);
        expect(checkedTags(undefined, FACES, "tags", "tags")).toBeUndefined();
        expect(() => checkedTags({ "": ["top"] }, FACES, "tags", "tags")).toThrow(/a tag with an empty name/);
        expect(() => checkedTags({ lid: ["back"] }, FACES, "tags", "tags")).toThrow(/`tags.lid\[0\]` is "back"/);
        expect(() => checkedTags(["top"], FACES, "tags", "tags")).toThrow(/is not an object of tag names/);
    });

    it("should name a corner quad by its face and corner and read the name back", () => {
        // Arrange
        const corners = (): number => 5;

        // Act
        const id = cornerQuadId("f.2", 4);

        // Assert
        expect(id).toBe("f.2.4");
        expect(cornerQuadOf(id, FACES, corners)).toEqual([2, 4]);
        expect(cornerQuadOf("top.5", FACES, corners)).toBeUndefined();
        expect(cornerQuadOf("top.01", FACES, corners)).toBeUndefined();
        expect(cornerQuadOf("top.", FACES, corners)).toBeUndefined();
        expect(cornerQuadOf("back.0", FACES, corners)).toBeUndefined();
    });
});

describe("ids of new points and faces", () => {
    it("should derive an id from its parent and a mark, and an edge point's from its two ends in text order", () => {
        // Act
        const derived = derivedId("f3", "s0");
        const forward = edgePointId("p2", "p10");
        const backward = edgePointId("p10", "p2");

        // Assert
        expect(derived).toBe("f3.s0");
        expect(forward).toBe("p10-p2");
        expect(backward).toBe("p10-p2");
    });

    it("should hand out the wanted id while it is free, then the same id with a running suffix", () => {
        // Arrange
        const next = idAllocator(["p0", "p0.x", "p0.x#1"]);

        // Act
        const given = [next("p1.x"), next("p0.x"), next("p0.x"), next("p1.x")];

        // Assert
        expect(given).toEqual(["p1.x", "p0.x#2", "p0.x#3", "p1.x#1"]);
    });
});
