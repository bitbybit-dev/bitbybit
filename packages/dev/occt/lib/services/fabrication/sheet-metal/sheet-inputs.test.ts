import { describe, it, expect } from "vitest";
import { InputError } from "@bitbybit-dev/base";
import { handedPart, handedShape, handedShapes } from "./sheet-inputs";

const liveShape = { IsNull: (): boolean => false, isDeleted: (): boolean => false };
const nullShape = { IsNull: (): boolean => true, isDeleted: (): boolean => false };
const deletedShape = { IsNull: (): boolean => false, isDeleted: (): boolean => true };

const refusalOf = (act: () => unknown): InputError => {
    try {
        act();
    } catch (thrown) {
        if (thrown instanceof InputError) {
            return thrown;
        }
        throw thrown;
    }
    throw new Error("nothing was refused");
};

describe("sheet metal inputs", () => {

    it("should hand on a live shape, and a null one for the kernel to refuse by name", () => {
        // Act
        const handed = [handedShape(liveShape, "edge"), handedShape(nullShape, "edge")];

        // Assert
        expect(handed).toEqual([liveShape, nullShape]);
    });

    it("should refuse what is not a shape, naming the property", () => {
        // Act
        const refusals = [undefined, null, 3, {}].map(value => refusalOf(() => handedShape(value, "insideFace")));

        // Assert
        expect(refusals.map(refusal => [refusal.property, refusal.message])).toEqual(Array.from({ length: 4 }, () => ["insideFace", "`insideFace` is not a shape."]));
    });

    it("should refuse a deleted shape", () => {
        // Act
        const refusal = refusalOf(() => handedShape(deletedShape, "edge"));

        // Assert
        expect(refusal.message).toBe("`edge` was deleted, so nothing of it is left to work on.");
    });

    it("should refuse a list that is not a list, and name the place of a shape in a list", () => {
        // Act
        const refusals = [refusalOf(() => handedShapes(liveShape, "edges")), refusalOf(() => handedShapes([liveShape, {}], "edges"))];

        // Assert
        expect(refusals.map(refusal => [refusal.property, refusal.message])).toEqual([["edges", "`edges` is not a list of shapes."], ["edges[1]", "`edges[1]` is not a shape."]]);
    });

    it("should hand on a part's shape, record and roles", () => {
        // Arrange
        const roles = { end: [3] };

        // Act
        const part = handedPart({ shape: liveShape, record: "{}", roles, frames: {} }, "first");

        // Assert
        expect(part).toEqual({ shape: liveShape, record: "{}", roles });
    });

    it("should refuse a part that is not an object, one without a record and one whose shape is not a shape", () => {
        // Act
        const refusals = [refusalOf(() => handedPart(undefined, "part")), refusalOf(() => handedPart({ shape: liveShape }, "part")), refusalOf(() => handedPart({ shape: 1, record: "{}" }, "second"))];

        // Assert
        expect(refusals.map(refusal => refusal.property)).toEqual(["part", "part", "second.shape"]);
        expect(refusals[0]!.message).toContain("is not a sheet metal part");
        expect(refusals[1]!.message).toContain("holds no record");
    });
});
