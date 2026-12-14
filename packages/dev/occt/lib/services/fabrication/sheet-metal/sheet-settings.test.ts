import { describe, it, expect } from "vitest";
import * as Inputs from "../../../api/inputs";
import type * as Resolved from "../../../api/resolved-inputs";
import type * as Models from "../../../api/models";
import { resolveDto } from "@bitbybit-dev/base";
import { closureSettings, contourSettings, cornersSettings, cutSettings, defined, flangeSettings, flangesSettings, foldSettings, formSettings, gussetSettings, hemSettings, joinSettings, lanceSettings, loftSettings, plateSettings, ripSettings, sweepSettings } from "./sheet-settings";

type Part = Models.OCCT.SheetPart<unknown>;
type Settings = Record<string, unknown>;

const part: Part = { shape: {}, record: "{}", roles: {}, frames: {} };
const read = (text: string): Settings => JSON.parse(text) as Settings;
const sheetWithObroundReliefs: Settings = { relief: { type: "obround", width: 3, depth: 4 }, corner: { relief: { type: "square", size: 5 } } };

const plate = (inputs: Partial<Inputs.OCCT.SheetMetalPlateDto<unknown>> = {}): Settings => read(plateSettings(resolveDto(Inputs.OCCT.SheetMetalPlateDto, { face: {}, ...inputs }) as Resolved.OCCT.SheetMetalPlateDto<unknown>));
const flange = (inputs: Partial<Inputs.OCCT.SheetMetalFlangeDto<unknown, unknown, unknown, unknown>> = {}, sheet?: Settings): Settings => read(flangeSettings(resolveDto(Inputs.OCCT.SheetMetalFlangeDto, { part, insideFace: {}, edge: {}, ...inputs }) as Resolved.OCCT.SheetMetalFlangeDto<unknown, unknown, unknown, unknown>, sheet));

describe("sheet metal settings", () => {

    describe("the start operations", () => {

        it("should record the sheet's thickness, side and defaults of a plate", () => {
            // Act
            const settings = plate();

            // Assert
            expect(settings).toEqual({ thickness: 2, side: "back", bend: { kFactor: 0.5 }, relief: { type: "rectangular" }, corner: { relief: { type: "bendRegion" } } });
        });

        it("should write a bend table in place of the K-factor when it has rows", () => {
            // Arrange
            const bendTable = [{ thickness: 2, radius: 2, angle: 60, gives: Inputs.OCCT.sheetMetalBendTableValueEnum.allowance, value: 3.5 }, new Inputs.OCCT.SheetMetalBendTableRowDto()];

            // Act
            const settings = plate({ kFactor: 0.3, bendTable });

            // Assert
            expect(settings["bend"]).toEqual({ method: "table", rows: [{ thickness: 2, radius: 2, angle: 60, allowance: 3.5 }, { thickness: 2, radius: 2, angle: 90, kFactor: 0.5 }] });
        });

        it("should keep the K-factor when the bend table is empty", () => {
            // Act
            const settings = plate({ kFactor: 0.42, bendTable: [] });

            // Assert
            expect(settings["bend"]).toEqual({ kFactor: 0.42 });
        });

        it("should write every sheet setting it is given, the relief and corner sizes inside their objects", () => {
            // Act
            const settings = plate({ bendRadius: 3, relief: Inputs.OCCT.sheetMetalReliefEnum.tear, reliefWidth: 0.4, reliefDepth: 5, cornerRelief: Inputs.OCCT.sheetMetalCornerReliefEnum.circular, cornerReliefSize: 6, minimumFlange: 8, minimumRadius: 1 });

            // Assert
            expect(settings).toEqual({ thickness: 2, side: "back", bendRadius: 3, bend: { kFactor: 0.5 }, relief: { type: "tear", width: 0.4, depth: 5 }, corner: { relief: { type: "circular", size: 6 } }, minimumFlange: 8, minimumRadius: 1 });
        });

        it("should read 0 as left out for a size that must be above 0, so the kernel's own default holds", () => {
            // Act
            const settings = plate({ bendRadius: 0, reliefWidth: 0, cornerReliefSize: 0, minimumFlange: 0 });

            // Assert
            expect(Object.keys(settings)).toEqual(["thickness", "side", "bend", "relief", "corner"]);
            expect(settings["relief"]).toEqual({ type: "rectangular" });
        });

        it("should write the kernel's own word for a centered plate, contour, loft and sweep", () => {
            // Act
            const sides = [
                plate({ side: Inputs.OCCT.sheetMetalPlateSideEnum.centered })["side"],
                read(contourSettings(resolveDto(Inputs.OCCT.SheetMetalContourDto, { profile: {}, side: Inputs.OCCT.sheetMetalContourSideEnum.centered }) as Resolved.OCCT.SheetMetalContourDto<unknown>))["side"],
                read(loftSettings(resolveDto(Inputs.OCCT.SheetMetalLoftDto, { first: {}, second: {}, side: Inputs.OCCT.sheetMetalLoftSideEnum.centered }) as Resolved.OCCT.SheetMetalLoftDto<unknown>))["side"],
                read(sweepSettings(resolveDto(Inputs.OCCT.SheetMetalSweepDto, { profile: {}, path: {}, side: Inputs.OCCT.sheetMetalContourSideEnum.centered }) as Resolved.OCCT.SheetMetalSweepDto<unknown>))["side"],
            ];

            // Assert
            expect(sides).toEqual(["centred", "centred", "centred", "centred"]);
        });

        it("should write a contour's run with its symmetry", () => {
            // Act
            const settings = read(contourSettings(resolveDto(Inputs.OCCT.SheetMetalContourDto, { profile: {}, length: 80, symmetric: true }) as Resolved.OCCT.SheetMetalContourDto<unknown>));

            // Assert
            expect(settings).toMatchObject({ thickness: 2, length: 80, side: "left", symmetric: true });
        });

        it("should send a loft's facet count, seam gap and fillet radius only when given", () => {
            // Act
            const plain = read(loftSettings(resolveDto(Inputs.OCCT.SheetMetalLoftDto, { first: {}, second: {} }) as Resolved.OCCT.SheetMetalLoftDto<unknown>));
            const faceted = read(loftSettings(resolveDto(Inputs.OCCT.SheetMetalLoftDto, { first: {}, second: {}, facetsPerBend: 6, gap: 0.3 }) as Resolved.OCCT.SheetMetalLoftDto<unknown>));
            const formed = read(loftSettings(resolveDto(Inputs.OCCT.SheetMetalLoftDto, { first: {}, second: {}, method: Inputs.OCCT.sheetMetalLoftMethodEnum.formed, filletRadius: 4, facetsPerBend: 0 }) as Resolved.OCCT.SheetMetalLoftDto<unknown>));

            // Assert
            expect(plain).not.toHaveProperty("facets");
            expect(faceted).toMatchObject({ method: "bent", facets: { perBend: 6 }, gap: 0.3 });
            expect(formed).toMatchObject({ method: "formed", filletRadius: 4 });
            expect(formed).not.toHaveProperty("facets");
        });

        it("should send a sweep's miter gap only when given", () => {
            // Act
            const plain = read(sweepSettings(resolveDto(Inputs.OCCT.SheetMetalSweepDto, { profile: {}, path: {} }) as Resolved.OCCT.SheetMetalSweepDto<unknown>));
            const gapped = read(sweepSettings(resolveDto(Inputs.OCCT.SheetMetalSweepDto, { profile: {}, path: {}, gap: 0.6 }) as Resolved.OCCT.SheetMetalSweepDto<unknown>));

            // Assert
            expect(plain).not.toHaveProperty("gap");
            expect(gapped["gap"]).toBe(0.6);
        });
    });

    describe("a flange", () => {

        it("should leave out the bend radius, the K-factor and the relief it was not given, so the sheet's apply", () => {
            // Act
            const settings = flange({}, sheetWithObroundReliefs);

            // Assert
            expect(settings).toEqual({ angle: 90, direction: "up", length: 20, lengthReference: "outerSharp", position: "materialInside" });
        });

        it("should override the sheet's bend radius and K-factor with its own", () => {
            // Act
            const settings = flange({ bendRadius: 5, kFactor: 0.33 });

            // Assert
            expect(settings).toMatchObject({ bendRadius: 5, bend: { kFactor: 0.33 } });
        });

        it("should lay its own relief width over the sheet's relief, keeping the sheet's type and depth", () => {
            // Act
            const settings = flange({ reliefWidth: 1.5 }, sheetWithObroundReliefs);

            // Assert
            expect(settings["relief"]).toEqual({ type: "obround", width: 1.5, depth: 4 });
        });

        it("should give its relief type alone when the sheet's settings hold no relief", () => {
            // Act
            const settings = flange({ relief: Inputs.OCCT.sheetMetalReliefEnum.none });

            // Assert
            expect(settings["relief"]).toEqual({ type: "none" });
        });

        it("should write its extents only when one of them is not 0", () => {
            // Act
            const whole = flange({ extentStart: 0, extentEnd: 0 });
            const partial = flange({ extentStart: 0, extentEnd: -5 });

            // Assert
            expect(whole).not.toHaveProperty("extents");
            expect(partial["extents"]).toEqual({ start: 0, end: -5 });
        });

        it("should write each slanted side by what it is given, and the taper through the bend", () => {
            // Act
            const settings = flange({ startSideAngle: -15, endSideOffset: 4, taperFrom: Inputs.OCCT.sheetMetalTaperFromEnum.edge });

            // Assert
            expect(settings["sides"]).toEqual({ start: { angle: -15 }, end: { offset: 4 }, from: "edge" });
        });

        it("should send a side given both an angle and an offset as it is, for the kernel to refuse", () => {
            // Act
            const settings = flange({ endSideAngle: 10, endSideOffset: 2 });

            // Assert
            expect(settings["sides"]).toEqual({ end: { angle: 10, offset: 2 } });
        });

        it("should write the profile's segments, each with its own radius only when given", () => {
            // Arrange
            const profile = [{ angle: -65, length: 20 }, { angle: 30, length: 5, bendRadius: 4 }];

            // Act
            const settings = flange({ profile });

            // Assert
            expect(settings["profile"]).toEqual([{ angle: -65, length: 20 }, { angle: 30, length: 5, bendRadius: 4 }]);
        });

        it("should leave out an empty profile", () => {
            // Act
            const settings = flange({ profile: [] });

            // Assert
            expect(settings).not.toHaveProperty("profile");
        });

        it("should lay each end's corner relief over the sheet's, keeping the sheet's type where only a size is given", () => {
            // Act
            const settings = flange({ startCornerRelief: Inputs.OCCT.sheetMetalCornerReliefEnum.circular, endCornerReliefSize: 3 }, sheetWithObroundReliefs);

            // Assert
            expect(settings["endCorners"]).toEqual({ start: { type: "circular", size: 5 }, end: { type: "square", size: 3 } });
        });

        it("should leave out the end corners it was not given, a size of 0 included, so the sheet's apply", () => {
            // Act
            const left = flange({}, sheetWithObroundReliefs);
            const zero = flange({ startCornerReliefSize: 0, endCornerReliefSize: 0 }, sheetWithObroundReliefs);

            // Assert
            expect(left).not.toHaveProperty("endCorners");
            expect(zero).not.toHaveProperty("endCorners");
        });
    });

    describe("the other operations", () => {

        it("should lay mitered flanges' corner relief over the sheet's", () => {
            // Act
            const own = read(flangesSettings(resolveDto(Inputs.OCCT.SheetMetalFlangesDto, { part, insideFace: {}, edges: [], cornerRelief: Inputs.OCCT.sheetMetalCornerReliefEnum.circular, gap: 0.5 }) as Resolved.OCCT.SheetMetalFlangesDto<unknown, unknown, unknown>, sheetWithObroundReliefs));
            const inherited = read(flangesSettings(resolveDto(Inputs.OCCT.SheetMetalFlangesDto, { part, insideFace: {}, edges: [] }) as Resolved.OCCT.SheetMetalFlangesDto<unknown, unknown, unknown>, undefined));

            // Assert
            expect(own).toMatchObject({ gap: 0.5, corner: { relief: { type: "circular", size: 5 } } });
            expect(inherited).not.toHaveProperty("corner");
        });

        it("should write a hem's style, sizes and extents, leaving out what it was not given", () => {
            // Act
            const settings = read(hemSettings(resolveDto(Inputs.OCCT.SheetMetalHemDto, { part, insideFace: {}, edge: {}, style: Inputs.OCCT.sheetMetalHemStyleEnum.teardrop, length: 4, radius: 1.5, angle: 240, extentStart: 3, kFactor: 0.4, reliefDepth: 2 }) as Resolved.OCCT.SheetMetalHemDto<unknown, unknown, unknown>, sheetWithObroundReliefs, 2));

            // Assert
            expect(settings).toEqual({ style: "teardrop", direction: "up", position: "inside", length: 4, radius: 1.5, angle: 240, extents: { start: 3, end: 0 }, relief: { type: "obround", width: 3, depth: 2 }, bend: { kFactor: 0.4 } });
        });

        it("should write a hem's end corners as a flange's", () => {
            // Act
            const settings = read(hemSettings(resolveDto(Inputs.OCCT.SheetMetalHemDto, { part, insideFace: {}, edge: {}, endCornerRelief: Inputs.OCCT.sheetMetalCornerReliefEnum.bendRegion }) as Resolved.OCCT.SheetMetalHemDto<unknown, unknown, unknown>, undefined, 2));

            // Assert
            expect(settings["endCorners"]).toEqual({ end: { type: "bendRegion" } });
        });

        it("should send a hem given no length five times the part's thickness, except a teardrop, which then runs as far as fits", () => {
            // Arrange
            const hem = (thickness: number | undefined, style: Inputs.OCCT.sheetMetalHemStyleEnum, length?: number): unknown => read(hemSettings(resolveDto(Inputs.OCCT.SheetMetalHemDto, { part, insideFace: {}, edge: {}, style, length }) as Resolved.OCCT.SheetMetalHemDto<unknown, unknown, unknown>, undefined, thickness))["length"];
            const styles = Object.values(Inputs.OCCT.sheetMetalHemStyleEnum);

            // Act
            const left = styles.map(style => hem(1.5, style));
            const zero = styles.map(style => hem(1.5, style, 0));
            const given = styles.map(style => hem(1.5, style, 3));
            const inches = hem(0.0598, Inputs.OCCT.sheetMetalHemStyleEnum.closed);
            const unread = hem(undefined, Inputs.OCCT.sheetMetalHemStyleEnum.closed);

            // Assert
            expect(styles).toEqual(["closed", "open", "teardrop", "rolled", "double"]);
            expect(left).toEqual([7.5, 7.5, undefined, 7.5, 7.5]);
            expect(zero).toEqual(left);
            expect(given).toEqual([3, 3, 3, 3, 3]);
            expect(inches).toBeCloseTo(0.299, 12);
            expect(unread).toBeUndefined();
        });

        it("should send a hem given no length as far as its folds reach when a wide gap takes them past five thicknesses", () => {
            // Arrange
            const hem = (style: Inputs.OCCT.sheetMetalHemStyleEnum, gap: number): unknown => read(hemSettings(resolveDto(Inputs.OCCT.SheetMetalHemDto, { part, insideFace: {}, edge: {}, style, gap }) as Resolved.OCCT.SheetMetalHemDto<unknown, unknown, unknown>, undefined, 1))["length"];

            // Act
            const double = hem(Inputs.OCCT.sheetMetalHemStyleEnum.double, 2);
            const open = hem(Inputs.OCCT.sheetMetalHemStyleEnum.open, 10);
            const narrow = hem(Inputs.OCCT.sheetMetalHemStyleEnum.double, 1);

            // Assert
            expect(double).toBeCloseTo(5.5, 12);
            expect(open).toBeCloseTo(6, 12);
            expect(narrow).toBe(5);
        });

        it("should write a fold's centerline in the kernel's own word, and an offset only for a jog", () => {
            // Act
            const fold = read(foldSettings(resolveDto(Inputs.OCCT.SheetMetalBendDto, { part, insideFace: {}, from: [0, 0, 0], to: [1, 0, 0] }) as Resolved.OCCT.SheetMetalBendDto<unknown, unknown>));
            const jog = read(foldSettings(resolveDto(Inputs.OCCT.SheetMetalBendDto, { part, insideFace: {}, from: [0, 0, 0], to: [1, 0, 0], offset: 6, position: Inputs.OCCT.sheetMetalFoldPositionEnum.bendOutside }) as Resolved.OCCT.SheetMetalBendDto<unknown, unknown>));

            // Assert
            expect(fold).toEqual({ angle: 90, direction: "up", position: "centreline", fixed: "left" });
            expect(jog).toMatchObject({ position: "bendOutside", offset: 6 });
        });

        it("should write a lance's depth and leave its kerf to the kernel unless given", () => {
            // Act
            const settings = read(lanceSettings(resolveDto(Inputs.OCCT.SheetMetalLanceDto, { part, insideFace: {}, from: [0, 0, 0], to: [1, 0, 0], depth: 14, fixed: Inputs.OCCT.sheetMetalFixedSideEnum.right }) as Resolved.OCCT.SheetMetalLanceDto<unknown, unknown>));

            // Assert
            expect(settings).toEqual({ angle: 90, direction: "up", position: "centreline", fixed: "right", depth: 14 });
        });

        it("should write a join's end radius and its own relief only when given", () => {
            // Act
            const plain = read(joinSettings(resolveDto(Inputs.OCCT.SheetMetalJoinDto, { first: part, firstInsideFace: {}, firstEdge: {}, second: part, secondInsideFace: {}, secondEdge: {} }), sheetWithObroundReliefs));
            const conical = read(joinSettings(resolveDto(Inputs.OCCT.SheetMetalJoinDto, { first: part, firstInsideFace: {}, firstEdge: {}, second: part, secondInsideFace: {}, secondEdge: {}, bendRadius: 2, endRadius: 6, relief: Inputs.OCCT.sheetMetalReliefEnum.tear }), sheetWithObroundReliefs));

            // Assert
            expect(plain).toEqual({});
            expect(conical).toEqual({ bendRadius: 2, endRadius: 6, relief: { type: "tear", width: 3, depth: 4 } });
        });

        it("should send a closure's gap of 0, which welds the corner, and leave out a gap not given", () => {
            // Act
            const welded = read(closureSettings({ part, firstInsideFace: {}, firstEndFace: {}, secondInsideFace: {}, secondEndFace: {}, kind: Inputs.OCCT.sheetMetalClosureEnum.overlap, gap: 0 }));
            const plain = read(closureSettings({ part, firstInsideFace: {}, firstEndFace: {}, secondInsideFace: {}, secondEndFace: {}, kind: Inputs.OCCT.sheetMetalClosureEnum.butt }));

            // Assert
            expect(welded).toEqual({ kind: "overlap", gap: 0 });
            expect(plain).toEqual({ kind: "butt" });
        });

        it("should write a rip's gap and a pocket's depth only when above 0", () => {
            // Act
            const settings = [ripSettings(undefined), ripSettings(0.3), cutSettings({ part, face: {}, profiles: [] }), cutSettings({ part, face: {}, profiles: [], depth: 1.2 })];

            // Assert
            expect(settings.map(read)).toEqual([{}, { gap: 0.3 }, {}, { depth: 1.2 }]);
        });

        it("should write the corners' kind, finish and size", () => {
            // Act
            const settings = read(cornersSettings(resolveDto(Inputs.OCCT.SheetMetalRoundCornersDto, { part, insideFace: {}, style: Inputs.OCCT.sheetMetalCornerStyleEnum.bevel }) as Resolved.OCCT.SheetMetalRoundCornersDto<unknown, unknown>));

            // Assert
            expect(settings).toEqual({ kind: "all", style: "bevel", size: 2 });
        });

        it("should write the points that name the corners in place of their kind, and the kind when a payload leaves the points null", () => {
            // Arrange
            const corners = (at: Inputs.Base.Point3[] | undefined): Settings => read(cornersSettings(resolveDto(Inputs.OCCT.SheetMetalRoundCornersDto, { part, insideFace: {}, kind: Inputs.OCCT.sheetMetalCornerKindEnum.convex, at }) as Resolved.OCCT.SheetMetalRoundCornersDto<unknown, unknown>));
            const notSet = JSON.parse("null") as undefined;

            // Act
            const settings = [corners([[1, 2, 3]]), corners(notSet)];

            // Assert
            expect(settings).toEqual([{ at: [[1, 2, 3]], style: "round", size: 2 }, { kind: "convex", style: "round", size: 2 }]);
        });

        it("should place forms at points and write only the sizes given", () => {
            // Act
            const settings = read(formSettings(resolveDto(Inputs.OCCT.SheetMetalFormDto, { part, face: {}, kind: Inputs.OCCT.sheetMetalFormEnum.louver, points: [[1, 2, 3], [4, 5, 6]], along: [1, 0, 0], length: 30, width: 8, height: 3, angle: 0, kerf: 0.3 }) as Resolved.OCCT.SheetMetalFormDto<unknown, unknown, unknown>));

            // Assert
            expect(settings).toEqual({ kind: "louver", at: [{ origin: [1, 2, 3] }, { origin: [4, 5, 6] }], along: [1, 0, 0], direction: "up", length: 30, width: 8, height: 3, kerf: 0.3 });
        });

        it("should leave a form drawn along curves without places", () => {
            // Act
            const settings = read(formSettings(resolveDto(Inputs.OCCT.SheetMetalFormDto, { part, face: {}, kind: Inputs.OCCT.sheetMetalFormEnum.bead, points: [], width: 6, depth: 2, draft: 10, bendRadius: 1, kFactor: 0.4 }) as Resolved.OCCT.SheetMetalFormDto<unknown, unknown, unknown>));

            // Assert
            expect(settings).toEqual({ kind: "bead", direction: "up", width: 6, depth: 2, draft: 10, bendRadius: 1, bend: { kFactor: 0.4 } });
        });

        it("should write a gusset's positions as its places along the bend", () => {
            // Act
            const settings = read(gussetSettings(resolveDto(Inputs.OCCT.SheetMetalGussetDto, { part, across: "lip.b1", positions: [10, 30], bendRadius: 1 }) as Resolved.OCCT.SheetMetalGussetDto<unknown>));

            // Assert
            expect(settings).toEqual({ across: "lip.b1", at: [{ position: 10 }, { position: 30 }], width: 10, depth: 3, bendRadius: 1 });
        });

        it("should drop the entries that are not given, null included", () => {
            // Act
            const kept = defined({ a: 1, b: undefined, c: null, d: 0, e: "" });

            // Assert
            expect(kept).toEqual({ a: 1, d: 0, e: "" });
        });
    });
});
