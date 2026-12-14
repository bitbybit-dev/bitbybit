import { describe, it, expect } from "vitest";
import { axisDirectionOf, axisOriginOf, bendFacesOf, faceBeyond, faceKindsOf, faceSidesOf, insideLayerOf, outsideLayerOf, regionFacesOf, regionPlaneOf, sheetLookOf } from "./sheet-looks";
import type { SheetLookColors } from "./sheet-record-types";
import type { SheetRecord, SheetRecordBend, SheetRecordRegion } from "../../../api/models/sheet-metal/sheet-record";

const bend = (direction: SheetRecordBend["direction"], inner: number[], outer: number[], ends: number[]): SheetRecordBend => ({
    id: "flange1.b1",
    feature: "flange1",
    regions: ["plate1", "flange1"],
    direction,
    axis: { origin: [0, 0, 0], direction: [0, 0, 1] },
    span: [0, 10],
    angle: 90,
    innerRadius: 1,
    ends: ["square", "square"],
    faces: { inner, outer, ends },
});

const record: SheetRecord = {
    version: 1,
    thickness: 2,
    settings: {},
    regions: [
        { id: "plate1", feature: "plate1", frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] }, faces: { inside: [1, 7], outside: [3] } },
        { id: "flange1", feature: "flange1", frame: { origin: [0, 0, 0], normal: [1, 0, 0], direction: [0, 0, 1] }, faces: { inside: [10], outside: [11] } },
    ],
    bends: [bend("up", [5], [6], [4, 9])],
    seams: [],
    forms: [{ id: "vent.1", feature: "vent", kind: "louver", at: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] }, faces: [7, 8] }],
    formed: [{ id: "loft1", feature: "loft1", faces: { inside: [12], outside: [13] }, profiles: [[[[0, 0, 0], [1, 0, 0]]], [[[0, 0, 1], [1, 0, 1]]]] }],
};

const colors: SheetLookColors = { regionColor: "#ffffff", bendColor: "#9fb8d6", formedColor: "#c6d2e0", formColor: "#ff4400", wallColor: undefined, insideColor: undefined, outsideColor: undefined, edgeColor: "#5f6773", tangentEdgeColor: "#2f78c4" };
const noSides = { inside: [], outside: [] };

describe("sheet metal looks", () => {

    it("should give each face one kind, forms before bends, bends before formed regions and those before flat regions, the rest walls", () => {
        // Act
        const kinds = faceKindsOf(record, 15);

        // Assert
        expect(kinds).toEqual({ regions: [1, 3, 10, 11], bends: [4, 5, 6, 9], formed: [12, 13], forms: [7, 8], walls: [0, 2, 14] });
    });

    it("should read a record whose face lists are missing or hold what is not an index as having no such faces", () => {
        // Arrange
        const loose: unknown = { ...record, bends: [{ ...bend("up", [], [], []), faces: { inner: "5", outer: [6, "x"] } }], forms: [{ id: "vent.1", feature: "vent", faces: null }], formed: undefined };

        // Act
        const kinds = faceKindsOf(loose as SheetRecord, 8);

        // Assert
        expect(kinds).toEqual({ regions: [1, 3, 7, 10, 11], bends: [6], formed: [], forms: [], walls: [0, 2, 4, 5] });
    });

    it("should find the first face a record names beyond the faces a shape has", () => {
        // Act
        const beyond = faceBeyond(faceKindsOf(record, 12), 12);
        const within = faceBeyond(faceKindsOf(record, 14), 14);

        // Assert
        expect(beyond).toBe(12);
        expect(within).toBeUndefined();
    });

    it("should give a bend's faces by layer, and a region's or a formed region's by side", () => {
        // Act
        const layers = bendFacesOf(record.bends[0]!, ["inner", "outer"]);
        const all = bendFacesOf(record.bends[0]!);
        const insides = regionFacesOf(record, ["plate1", "loft1"], ["inside"]);
        const every = regionFacesOf(record);

        // Assert
        expect(layers).toEqual([5, 6]);
        expect(all).toEqual([5, 6, 4, 9]);
        expect(insides).toEqual([1, 7, 12]);
        expect(every).toEqual([1, 7, 3, 10, 11, 12, 13]);
    });

    it("should put a bend's inside on its inner layer when it turns up and on its outer layer when it turns down", () => {
        // Act
        const layers = (["up", "down"] as const).map(direction => [insideLayerOf(bend(direction, [], [], [])), outsideLayerOf(bend(direction, [], [], []))]);

        // Assert
        expect(layers).toEqual([["inner", "outer"], ["outer", "inner"]]);
    });

    it("should read a bend's axis direction, and none from an axis that is missing or not three numbers", () => {
        // Arrange
        const without = (axis: unknown): SheetRecordBend => {
            const loose: unknown = { ...bend("up", [], [], []), axis };
            return loose as SheetRecordBend;
        };

        // Act
        const directions = [bend("up", [], [], []), without(undefined), without({ direction: [0, 1] }), without({ direction: [0, Number.NaN, 1] })].map(axisDirectionOf);

        // Assert
        expect(directions).toEqual([[0, 0, 1], undefined, undefined, undefined]);
    });

    it("should read a bend's axis origin, and none from an axis that is missing or not three numbers", () => {
        // Arrange
        const at = (axis: unknown): SheetRecordBend => {
            const loose: unknown = { ...bend("up", [], [], []), axis };
            return loose as SheetRecordBend;
        };

        // Act
        const origins = [at({ origin: [1, 2, 3], direction: [0, 0, 1] }), at(undefined), at({ origin: [0, 1] }), at({ origin: [0, Number.POSITIVE_INFINITY, 1] })].map(axisOriginOf);

        // Assert
        expect(origins).toEqual([[1, 2, 3], undefined, undefined, undefined]);
    });

    it("should read a region's plane from its frame, and none from a frame that is missing or not of three numbers each", () => {
        // Arrange
        const framed = (frame: unknown): SheetRecordRegion => {
            const loose: unknown = { ...record.regions[0]!, frame };
            return loose as SheetRecordRegion;
        };

        // Act
        const planes = [record.regions[1]!, framed(undefined), framed({ origin: [0, 0], normal: [0, 1, 0] }), framed({ origin: [0, 0, 0] })].map(regionPlaneOf);

        // Assert
        expect(planes).toEqual([{ origin: [0, 0, 0], normal: [1, 0, 0] }, undefined, undefined, undefined]);
    });

    it("should look the faces of each kind in its color, leave out kinds with no faces and mark the tangent edges", () => {
        // Arrange
        const kinds = { regions: [1, 3], bends: [4, 5], formed: [], forms: [7], walls: [0, 2] };

        // Act
        const look = sheetLookOf(kinds, noSides, [2, 9], colors);
        const walled = sheetLookOf(kinds, noSides, [], { ...colors, wallColor: "#333333" });

        // Assert
        expect(look).toEqual({
            color: "#ffffff",
            edgeColor: "#5f6773",
            faces: [{ indexes: [1, 3], color: "#ffffff" }, { indexes: [4, 5], color: "#9fb8d6" }, { indexes: [7], color: "#ff4400" }],
            edges: [{ indexes: [2, 9], color: "#2f78c4" }],
        });
        expect(walled.faces.at(-1)).toEqual({ indexes: [0, 2], color: "#333333" });
        expect(walled.edges).toEqual([]);
    });

    it("should put each side's faces on that side: the regions' and formed regions' layers, and each bend's layer that the side takes, never a form", () => {
        // Arrange
        const twoWays: SheetRecord = { ...record, bends: [bend("up", [5], [6], [4, 9]), { ...bend("down", [14], [15], [16]), id: "flange2.b1" }] };

        // Act
        const sides = faceSidesOf(twoWays);

        // Assert
        expect(sides).toEqual({ inside: [1, 5, 10, 12, 15], outside: [3, 6, 11, 13, 14] });
    });

    it("should leave a face both sides name on the inside only", () => {
        // Arrange
        const crossed: SheetRecord = { ...record, regions: [{ ...record.regions[0]!, faces: { inside: [1], outside: [1, 3] } }], bends: [], formed: [] };

        // Act
        const sides = faceSidesOf(crossed);

        // Assert
        expect(sides).toEqual({ inside: [1], outside: [3] });
    });

    it("should paint a side's faces in its color over their kinds, keep forms, walls and the faces of an unpainted side in theirs, and paint nothing for a side with no color", () => {
        // Arrange
        const kinds = { regions: [1, 3, 10], bends: [4, 5, 6], formed: [12, 13], forms: [7], walls: [0, 2] };
        const sides = { inside: [1, 5, 10, 12], outside: [3, 6, 13] };

        // Act
        const both = sheetLookOf(kinds, sides, [], { ...colors, wallColor: "#333333", insideColor: "#00aa00", outsideColor: "#aa0000" });
        const insideOnly = sheetLookOf(kinds, sides, [], { ...colors, insideColor: "#00aa00" });
        const neither = sheetLookOf(kinds, sides, [], colors);

        // Assert
        expect(both.faces).toEqual([{ indexes: [4], color: "#9fb8d6" }, { indexes: [7], color: "#ff4400" }, { indexes: [0, 2], color: "#333333" }, { indexes: [1, 5, 10, 12], color: "#00aa00" }, { indexes: [3, 6, 13], color: "#aa0000" }]);
        expect(insideOnly.faces).toEqual([{ indexes: [3], color: "#ffffff" }, { indexes: [4, 6], color: "#9fb8d6" }, { indexes: [13], color: "#c6d2e0" }, { indexes: [7], color: "#ff4400" }, { indexes: [1, 5, 10, 12], color: "#00aa00" }]);
        expect(neither).toEqual(sheetLookOf(kinds, noSides, [], colors));
    });
});
