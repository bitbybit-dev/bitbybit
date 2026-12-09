import { describe, it, expect } from "vitest";
import { featureName, framesOf, freeName, namesIn, parsedRecord, recordApartFrom } from "./sheet-records";
import type { SheetRecord } from "../../../api/models/sheet-metal/sheet-record";

const frame = { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] };
const faces = { inside: [0], outside: [1] };

const recordOf = (regions: string[], bends: [string, string, string][] = [], seams: [string, string, string][] = [], forms: string[] = []): string => JSON.stringify({
    version: 1,
    thickness: 2,
    settings: {},
    regions: regions.map(id => ({ id, feature: id.split(".")[0], frame, faces })),
    bends: bends.map(([id, fixed, moving]) => ({ id, feature: id.split(".")[0], regions: [fixed, moving] })),
    seams: seams.map(([id, first, second]) => ({ id, feature: id.split(".")[0], kind: "butt", regions: [first, second], gap: 0.2 })),
    forms: forms.map(id => ({ id, feature: id.split(".")[0] })),
});

const read = (text: string): SheetRecord => parsedRecord(text)!;

describe("sheet metal records", () => {

    describe("reading a record", () => {

        it("should read a record's lists, formed regions included", () => {
            // Arrange
            const text = JSON.stringify({ ...JSON.parse(recordOf(["plate1"])), formed: [{ id: "loft1", feature: "loft1" }] });

            // Act
            const record = parsedRecord(text);

            // Assert
            expect(namesIn(record)).toEqual(["plate1", "loft1"]);
        });

        it("should not read text that is not JSON, nor JSON that is not a record", () => {
            // Act
            const results = ["not json", "[]", "{}", JSON.stringify({ settings: {}, regions: [{ id: 1, feature: "a" }], bends: [], seams: [], forms: [] }), JSON.stringify({ settings: [], regions: [], bends: [], seams: [], forms: [] }), JSON.stringify({ settings: {}, regions: [], bends: [], seams: [], forms: [], formed: 3 })].map(parsedRecord);

            // Assert
            expect(results).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
        });

        it("should give no names for no record", () => {
            // Act
            const names = namesIn(undefined);

            // Assert
            expect(names).toEqual([]);
        });

        it("should give each region's frame by its name", () => {
            // Act
            const frames = framesOf(read(recordOf(["plate1", "flange1"])));

            // Assert
            expect(frames).toEqual({ plate1: frame, flange1: frame });
        });

        it("should give no frames for no record", () => {
            // Act
            const frames = framesOf(undefined);

            // Assert
            expect(frames).toEqual({});
        });
    });

    describe("default names", () => {

        it("should take the lowest number no name equals or starts with followed by a dot", () => {
            // Act
            const name = freeName("flange", ["plate1", "flange1", "flange2.b1", "flange30"]);

            // Assert
            expect(name).toBe("flange3");
        });

        it("should keep a name the caller gave", () => {
            // Act
            const name = featureName("lip", "flange", [read(recordOf(["lip"]))]);

            // Assert
            expect(name).toBe("lip");
        });

        it("should name a feature left unnamed, or named with an empty text, from every record it reads", () => {
            // Act
            const names = [featureName(undefined, "join", [read(recordOf(["join1"])), read(recordOf(["join2.b1"]))]), featureName("", "plate", [])];

            // Assert
            expect(names).toEqual(["join3", "plate1"]);
        });
    });

    describe("records apart for a join", () => {

        it("should hand back the second record as it was when no name collides", () => {
            // Arrange
            const second = recordOf(["wall"]);

            // Act
            const apart = recordApartFrom(read(recordOf(["plate1"])), second);

            // Assert
            expect(apart).toBe(second);
        });

        it("should renumber the second record's default names that the first uses, its bends and seams following", () => {
            // Arrange
            const first = read(recordOf(["plate1", "flange1"], [["flange1.b1", "plate1", "flange1"]]));
            const second = recordOf(["plate1", "flange1", "flange1.2"], [["flange1.b1", "plate1", "flange1"], ["flange1.b2", "plate1", "flange1.2"]], [["flange1.m1", "flange1", "flange1.2"]], ["dimple1.1"]);

            // Act
            const apart = read(recordApartFrom(first, second));

            // Assert
            expect(apart.regions.map(region => [region.id, region.feature])).toEqual([["plate2", "plate2"], ["flange2", "flange2"], ["flange2.2", "flange2"]]);
            expect(apart.bends.map(bend => [bend.id, ...bend.regions])).toEqual([["flange2.b1", "plate2", "flange2"], ["flange2.b2", "plate2", "flange2.2"]]);
            expect(apart.seams.map(seam => [seam.id, ...seam.regions])).toEqual([["flange2.m1", "flange2", "flange2.2"]]);
            expect(apart.forms.map(form => form.id)).toEqual(["dimple1.1"]);
        });

        it("should keep a name the caller gave even when the first record uses it too", () => {
            // Arrange
            const second = recordOf(["base"]);

            // Act
            const apart = recordApartFrom(read(recordOf(["base"])), second);

            // Assert
            expect(apart).toBe(second);
        });

        it("should renumber a formed region and keep an id that does not start with its feature", () => {
            // Arrange
            const second = JSON.stringify({ ...JSON.parse(recordOf(["odd"])), regions: [{ id: "odd", feature: "loft1", frame, faces }], formed: [{ id: "loft1", feature: "loft1" }] });

            // Act
            const apart = read(recordApartFrom(read(recordOf(["loft1"])), second));

            // Assert
            expect(apart.formed).toEqual([{ id: "loft2", feature: "loft2" }]);
            expect(apart.regions.map(region => [region.id, region.feature])).toEqual([["odd", "loft2"]]);
        });

        it("should hand back the second record as it was when either cannot be read", () => {
            // Act
            const apart = [recordApartFrom(undefined, recordOf(["plate1"])), recordApartFrom(read(recordOf(["plate1"])), "not json")];

            // Assert
            expect(apart).toEqual([recordOf(["plate1"]), "not json"]);
        });

        it("should keep a link to a region the record does not name as it was", () => {
            // Arrange
            const second = recordOf(["plate1"], [["flange1.b1", "plate1", "elsewhere"]]);

            // Act
            const apart = read(recordApartFrom(read(recordOf(["plate1", "flange1"])), second));

            // Assert
            expect(apart.bends.map(bend => [bend.id, ...bend.regions])).toEqual([["flange2.b1", "plate2", "elsewhere"]]);
        });
    });
});
