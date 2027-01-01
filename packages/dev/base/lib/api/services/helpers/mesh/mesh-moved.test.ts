import { describe, expect, it } from "vitest";
import type { Base } from "../../../inputs/base-inputs";
import { movedMesh } from "./mesh-moved";

const TRIANGLE: Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 0, 2, 0], indices: [0, 1, 2], normals: [0, 0, 1, 0, 0, 1, 0.6, 0, 0.8], uvs: [0, 0, 1, 0, 0, 1] };

describe("a mesh moved by a matrix", () => {
    it("should keep the order of its triangles and turn its normals when it is stretched and carried away", () => {
        // Act
        const moved = movedMesh([2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1], TRIANGLE);

        // Assert
        expect(moved.positions).toEqual([5, 6, 7, 7, 6, 7, 5, 8, 7]);
        expect([moved.indices, moved.uvs]).toEqual([[0, 1, 2], TRIANGLE.uvs]);
        expect(moved.normals!.slice(-3)).toEqual([0.3 / Math.hypot(0.3, 0.8), 0, 0.8 / Math.hypot(0.3, 0.8)].map(part => expect.closeTo(part, 12)));
    });

    it("should be wound the other way when it is mirrored, so that its front stays its front", () => {
        // Act
        const moved = movedMesh([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], TRIANGLE);

        // Assert
        expect(moved.positions).toEqual([0, 0, 0, 1, 0, 0, 0, -2, 0].map(part => expect.closeTo(part, 12)));
        expect(moved.normals).toEqual(TRIANGLE.normals!.map(part => expect.closeTo(part, 12)));
        expect(moved.indices).toEqual([0, 2, 1]);
    });

    it("should have no normals when it had none", () => {
        // Arrange
        const { positions, indices } = TRIANGLE;

        // Act & Assert
        expect("normals" in movedMesh([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], { positions, indices })).toBe(false);
    });
});
