import { describe, expect, it } from "vitest";
import { InputError } from "@bitbybit-dev/base";
import type * as Models from "../../api/models";
import { designNumber, designParameterValues, designSolvedSketch } from "./document-values";

const linkage: Models.OCCT.DesignAssemblyDocument = {
    schemaVersion: 1,
    kind: "assembly",
    parameters: { crank: 30, radius: 20, rod: { value: "radius * 4" } },
    configurations: [{ id: "top", values: { crank: 0 } }],
    components: [],
};

const thrownBy = (action: () => unknown): InputError => {
    try {
        action();
    } catch (error) {
        expect(error).toBeInstanceOf(InputError);
        return error as InputError;
    }
    throw new Error("expected an InputError, but nothing was thrown");
};

const closeTo = (value: number, digits: number): number => expect.closeTo(value, digits) as number;

describe("design values without a kernel", () => {
    it("should evaluate every parameter after those it reads, a configuration's values and overrides over the document's", () => {
        // Act
        const plain = designParameterValues(linkage);
        const configured = designParameterValues(linkage, "top");
        const dragged = designParameterValues(linkage, "top", { crank: 90 });

        // Assert
        expect(plain).toEqual({ configuration: "", crank: 30, radius: 20, rod: 80 });
        expect(configured["crank"]).toBe(0);
        expect(dragged["crank"]).toBe(90);
    });

    it("should read a joint's expression over them, as a slider's offset follows a crank", () => {
        // Arrange
        const values = designParameterValues(linkage, undefined, { crank: 90 });

        // Act
        const offset = designNumber("radius * cos(crank) + sqrt(rod ^ 2 - (radius * sin(crank)) ^ 2)", values);

        // Assert
        expect(offset).toBeCloseTo(Math.sqrt(80 * 80 - 20 * 20), 9);
        expect(designNumber(12, values)).toBe(12);
    });

    it("should throw an input error at the configuration a document lacks and at an override it has no parameter for", () => {
        // Act
        const missing = thrownBy(() => designParameterValues(linkage, "missing"));
        const unknown = thrownBy(() => designParameterValues(linkage, undefined, { stroke: 4 }));
        const belowItsMinimum = thrownBy(() => designParameterValues({ ...linkage, parameters: { crank: { value: 30, min: 0 } } }, undefined, { crank: -1 }));

        // Assert
        expect([missing.message, missing.property]).toEqual(["/configurations: \"missing\" is not a configuration of this document.", "configuration"]);
        expect([unknown.message, unknown.property]).toEqual(["/parameters/stroke: \"stroke\" is not a parameter of this document.", "overrides"]);
        expect([belowItsMinimum.message, belowItsMinimum.property]).toEqual(["/parameters/crank: \"crank\" is -1, below its minimum 0.", "overrides"]);
    });

    it("should throw an input error at the document for a parameter value it holds itself", () => {
        // Act
        const looped = thrownBy(() => designParameterValues({ ...linkage, parameters: { a: "b + 1", b: "a + 1" } }));

        // Assert
        expect(looped.property).toBe("document");
        expect(looped.message).toMatch(/^\/parameters\/[ab]: "[ab]" depends on itself\.$/);
    });

    it("should throw an input error on an expression that names no parameter or gives no number", () => {
        // Arrange
        const values = designParameterValues(linkage);

        // Act
        const unknown = thrownBy(() => designNumber("unknown + 1", values));
        const text = thrownBy(() => designNumber("'raw'", values));

        // Assert
        expect([unknown.message, unknown.property]).toEqual(["\"unknown\" is not a parameter.", "value"]);
        expect([text.message, text.property]).toEqual(["A number is expected, and the expression gives text.", "value"]);
    });

    describe("designSolvedSketch", () => {
        const plate: Models.OCCT.DesignPartDocument = {
            schemaVersion: 1,
            parameters: { width: 40 },
            configurations: [{ id: "wide", values: { width: 80 } }],
            features: [
                { id: "outline", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", id: "base", length: 31 }, { type: "vLine", id: "side", length: 12 }], constraints: [{ type: "length", of: ["base"], value: "width" }] },
                { id: "wall", type: "extrude", profile: "missing", distance: "height" },
            ],
        };

        it("should solve one sketch for the values given, whatever is wrong elsewhere in the document", () => {
            // Act
            const lengths = [designSolvedSketch(plate, "outline"), designSolvedSketch(plate, "outline", { configuration: "wide" }), designSolvedSketch(plate, "outline", { configuration: "wide", overrides: { width: 50 } })].map(({ feature }) => feature.pen![0]);

            // Assert
            expect(lengths).toMatchObject([{ length: 40 }, { length: 80 }, { length: 50 }]);
            expect(plate.features[0]).toMatchObject({ pen: [{ length: 31 }, { length: 12 }] });
        });

        it("should say what the constraints leave open", () => {
            // Act
            const { solved, free, loose, message } = designSolvedSketch(plate, "outline");

            // Assert
            expect({ solved, free, loose }).toEqual({ solved: true, free: 1, loose: ["side.end", "side"] });
            expect(message).toBe("Every constraint holds; 1 way to move is left.");
        });

        it("should solve a sketch whose outline is not drawn yet, as an editor holds it at first", () => {
            // Arrange
            const begun: Models.OCCT.DesignPartDocument = { schemaVersion: 1, features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, loops: [{ start: [4, 4], pen: [] }], guides: [{ pen: [{ type: "line", id: "ray", to: [4, 3] }] }], constraints: [{ type: "length", of: ["ray"], value: 10 }] }] };

            // Act
            const { solved, feature } = designSolvedSketch(begun, "outline");

            // Assert
            expect(solved).toBe(true);
            expect(feature).toMatchObject({ loops: [{ start: [4, 4], pen: [] }], guides: [{ pen: [{ to: [8, 6] }] }] });
        });

        it("should keep a pulled part where it is pulled and let the rest give way", () => {
            // Arrange
            const flanged: Models.OCCT.DesignPartDocument = {
                schemaVersion: 1,
                parameters: { width: 40 },
                features: [{
                    id: "outline", type: "sketch", on: { plane: "XY" },
                    loops: [
                        { start: [0, 0], pen: [{ type: "hLine", id: "base", length: "width" }, { type: "vLine", id: "right", length: 20 }, { type: "hLine", id: "top", length: -40 }, { type: "close", id: "left" }] },
                        { pen: [{ type: "circle", id: "hole", centre: [10, 10], radius: 4 }] },
                    ],
                    constraints: [{ type: "vertical", of: ["left"] }, { type: "midpoint", of: ["hole.centre", "left"] }],
                }],
            };

            // Act
            const corner = designSolvedSketch(flanged, "outline", { pulled: { "top.start": [52, 30] } });
            const rim = designSolvedSketch(flanged, "outline", { pulled: { hole: [3, 14] } });

            // Assert
            expect(corner.feature.loops![0]!.start![0]).toBeCloseTo(12, 6);
            expect(corner.feature.loops![0]!.pen).toMatchObject([{ length: "width" }, { type: "vLine" }, { type: "hLine" }, { type: "close" }]);
            expect(Number(corner.feature.loops![0]!.start![1]) + Number((corner.feature.loops![0]!.pen[1] as { length: number }).length)).toBeCloseTo(30, 6);
            expect(rim.feature.loops![1]!.pen[0]).toMatchObject({ radius: closeTo(Math.hypot(7, 4), 6) });
        });

        it("should not pull a point away that is told to stay where it is drawn", () => {
            // Arrange
            const outline = plate.features[0] as Models.OCCT.DesignSketchFeature;
            const pinned: Models.OCCT.DesignPartDocument = { ...plate, features: [{ ...outline, constraints: [{ id: "pin", type: "fixed", of: ["side.end"] }] }] };

            // Act
            const { solved, feature } = designSolvedSketch(pinned, "outline", { pulled: { "side.end": [50, 20] } });

            // Assert
            expect(solved).toBe(true);
            expect(feature.pen).toMatchObject([{ length: closeTo(31, 6) }, { length: closeTo(12, 6) }]);
        });

        it("should turn a line to its angle about the end that rests, and leave its length as it is", () => {
            // Arrange
            const cornerWith = (value: number): Models.OCCT.DesignPartDocument => ({
                schemaVersion: 1,
                features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, start: [40, 0], pen: [{ type: "line", id: "base", to: [0, 0] }, { type: "line", id: "arm", to: [30, 0.5] }], constraints: [{ type: "angle", of: ["base.start", "base.end", "arm.end"], value }] }],
            });

            // Act
            const ends = [60, 90, 150].map(value => designSolvedSketch(cornerWith(value), "outline", { pulled: { "base.start": [40, 0], "base.end": [0, 0] } }).feature);

            // Assert
            expect(ends).toMatchObject([[15, 25.98], [0, 30], [-25.98, 15]].map(([x, y]) => ({
                start: [closeTo(40, 2), closeTo(0, 2)],
                pen: [{ to: [closeTo(0, 2), closeTo(0, 2)] }, { to: [closeTo(x!, 1), closeTo(y!, 1)] }],
            })));
        });

        it.each<[string, Models.OCCT.DesignSketchChoice["pulled"], string]>([
            ["a part the sketch does not have", { roof: [1, 2] }, "`pulled` names `roof`, which is no point or circle of the sketch."],
            ["a line, which has no place of its own", { base: [1, 2] }, "`pulled` names `base`, which is no point or circle of the sketch."],
            ["the sketch's own origin", { origin: [1, 2] }, "`pulled` names `origin`, which is no point or circle of the sketch."],
            ["a place that is no place", { "base.end": [1, NaN] }, "The place `base.end` is pulled to must be two finite numbers, X and Y."],
        ])("should refuse to pull %s", (_, pulled, message) => {
            // Act
            const refusal = thrownBy(() => designSolvedSketch(plate, "outline", { pulled }));

            // Assert
            expect([refusal.message, refusal.property]).toEqual([message, "pulled"]);
        });

        it.each([
            ["a constraint that is not an object", { constraints: [null] }, "/constraints/0"],
            ["a constraint without the parts it is of", { constraints: [{ type: "length", value: 3 }] }, "/constraints/0/of"],
            ["parts that are one text", { constraints: [{ type: "length", of: "base", value: 3 }] }, "/constraints/0/of"],
            ["a place that is null", { constraints: [{ type: "fixed", of: ["base.end"], at: null }] }, "/constraints/0/at"],
            ["a place of three numbers", { constraints: [{ type: "fixed", of: ["base.end"], at: [1, 2, 3] }] }, "/constraints/0/at"],
            ["a value that is null", { constraints: [{ type: "length", of: ["base"], value: null }] }, "/constraints/0/value"],
            ["constraints that are no list", { constraints: {} }, "/constraints"],
            ["guides that are no list", { guides: {} }, "/guides"],
            ["a loop without a pen", { pen: undefined, loops: [{}] }, "/loops/0/pen"],
            ["a circle without its center", { pen: [{ type: "circle", id: "base", radius: 3 }] }, "/pen/0/centre"],
            ["a command that is nothing", { pen: [null] }, "/pen/0"],
            ["a point that is null", { start: null }, "/start"],
        ])("should refuse %s where it is written, though the document was never checked", (_, change, place) => {
            // Arrange
            const { features: [outline] } = plate;
            const written = { ...plate, features: [{ ...outline, ...change }] } as Models.OCCT.DesignPartDocument;

            // Act
            const refusal = thrownBy(() => designSolvedSketch(written, "outline"));

            // Assert
            expect(refusal.property).toBe("document");
            expect(refusal.message.startsWith(`/features/0${place}: `), refusal.message).toBe(true);
            expect(refusal.message).toMatch(/[^.]\.$/);
        });

        it.each<[string, unknown]>([
            ["has no features", { schemaVersion: 1 }],
            ["has features that are no list", { schemaVersion: 1, features: { outline: {} } }],
            ["holds something else under its name", { schemaVersion: 1, features: [null, "outline", { id: "outline" }] }],
            ["is no document", null],
        ])("should say that the sketch is not there when the document %s", (_what, document) => {
            // Act
            const refusal = thrownBy(() => designSolvedSketch(document as Models.OCCT.DesignPartDocument, "outline"));

            // Assert
            expect([refusal.message, refusal.property]).toEqual(["\"outline\" is not a sketch of this document.", "sketch"]);
        });

        it("should solve a sketch that stands beside a feature nobody can read", () => {
            // Arrange
            const features: unknown = [null, ...plate.features];
            const document = { ...plate, features: features as Models.OCCT.DesignFeature[] };

            // Act
            const { solved } = designSolvedSketch(document, "outline");

            // Assert
            expect(solved).toBe(true);
        });

        it.each(["origin", "xAxis", "yAxis"])("should ask for another id where a command is called %s, the name of a part every sketch has", id => {
            // Arrange
            const document: Models.OCCT.DesignPartDocument = { schemaVersion: 1, features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, pen: [{ type: "vLine", length: 8 }, { type: "hLine", id, length: 31 }] }] };

            // Act
            const refusal = thrownBy(() => designSolvedSketch(document, "outline"));

            // Assert
            expect([refusal.message, refusal.property]).toEqual([`/features/0/pen/1/id: "${id}" is the sketch's own ${id === "origin" ? "origin" : "axis"} in its constraints: give the command another id.`, "document"]);
        });

        it("should name what is wrong: the sketch, the configuration, an override or the document", () => {
            // Act
            const refusals = [
                thrownBy(() => designSolvedSketch(plate, "wall")),
                thrownBy(() => designSolvedSketch(linkage, "outline")),
                thrownBy(() => designSolvedSketch(plate, "outline", { configuration: "narrow" })),
                thrownBy(() => designSolvedSketch(plate, "outline", { overrides: { height: 3 } })),
                thrownBy(() => designSolvedSketch({ ...plate, parameters: { width: -4 } }, "outline")),
            ];

            // Assert
            expect(refusals.map(({ property }) => property)).toEqual(["sketch", "sketch", "configuration", "overrides", "document"]);
            expect(refusals[0]!.message).toBe("\"wall\" is not a sketch of this document.");
            expect(refusals[4]!.message).toMatch(/^\/features\/0\/constraints\/0\/value: .+\.$/);
        });
    });
});
