import type { BitbybitOcctModule, gp_Pnt, TopoDS_Edge, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../../occ-helper";
import type { OCCTSelect } from "../../select/select";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type * as Resolved from "../../../api/resolved-inputs";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import { withKernelErrorsRead, withKernelRefusals } from "../../base/kernel-refusals";
import { kernelObjects, madeFromEach, release, released, releasedOnError } from "../../base/release";
import { flatProfileOf, profilePointsOf } from "../../base/flat-profile";
import type { FlatProfile } from "../../base/flat-profile-types";
import { checkedDirection, checkedNumber, checkedNumberList, checkedPoint, checkedTransformation } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { composed } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/matrices";
import { massesAndCentres } from "../../base/kernel-arrays";
import { handedPart, handedShape, handedShapes } from "./sheet-inputs";
import type { FacePlane, HandedPart, LineEnds, PlacedOnPlane, SheetFaceSide, SheetMade } from "./sheet-inputs-types";
import { featureName, framesOf, parsedRecord, recordApartFrom } from "./sheet-records";
import type { SheetFaceKinds } from "./sheet-record-types";
import type { SheetRecord, SheetRecordAxis, SheetRecordBend, SheetRecordRegion } from "../../../api/models/sheet-metal/sheet-record";
import { axisDirectionOf, axisOriginOf, BEND_LAYER_KEYS, bendFacesOf, faceBeyond, faceKindsOf, faceSidesOf, insideLayerOf, outsideLayerOf, regionFacesOf, regionPlaneOf, sheetLookOf } from "./sheet-looks";
import { OCCTSheetMetalCreate } from "./create";
import { keepSheetHistories } from "./sheet-histories";
import { refusalNaming } from "./sheet-refusals";
import { refuseProfilesOffFace } from "./sheet-profile-overlap";
import { closureSettings, contourSettings, cornersSettings, cutSettings, flangeSettings, flangesSettings, foldSettings, formSettings, gussetSettings, hemSettings, joinSettings, lanceSettings, loftSettings, plateSettings, ripSettings, sweepSettings } from "./sheet-settings";

const EXTREME_EDGE_TOLERANCE = 1e-6;
const HALFWAY = 0.5;
const STALE_PLANE_SHARE = 1e-3;
const ONTO_PLANE_SHARE = 1e-2;
const ON_PLANE_PRECISION = 1e-7;
const SHOWN_DIGITS = 3;
const STALE_RECORD = "`part` holds a record that no longer matches its shape, as after a boolean or a transform outside the sheet metal operations; `fabrication.sheetMetal.check` says why.";

/**
 * Sheet metal parts as a shop makes them: flat regions of one thickness joined by bends, with
 * flanges, hems, folds, joins, cuts and stamped forms. Each operation returns a new part, whose record
 * names its regions and bends.
 *
 * A region's inside face is the face it was drawn on; a bend that turns `up` rises toward the side
 * it looks at. Pick faces and edges by name with `insideFace` and the other pickers; `create` makes
 * bend table rows and flange segments. Lengths are in model units, angles in degrees. An operation
 * records what it adds under `name`, by default its word and the lowest free number, as `flange2`.
 *
 * Experimental: the operations and the record may still change.
 * @beta
 */
export class OCCTSheetMetal {
    public readonly create: OCCTSheetMetalCreate;

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly och: OccHelper,
        private readonly select: OCCTSelect,
    ) {
        this.create = new OCCTSheetMetalCreate();
    }

    /**
     * Starts a sheet metal part from a flat face, given its thickness.
     *
     * The face is the plate's outline, holes included. With `side` `back` it stays the inside face,
     * so flanges that bend up rise the way it faces. The sheet's settings given here, such as
     * `bendRadius`, `kFactor` and `relief`, are recorded for every later operation to inherit.
     * @param inputs - The face, the thickness, the side it grows to and the sheet's settings
     * @returns The new part, its role `walls` the faces around its outline
     * @group start
     * @shortname plate
     * @drawable true
     * @example
     * ```typescript
     * const face = await bitbybit.occt.shapes.face.createRectangleFace({ width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const base = await bitbybit.occt.fabrication.sheetMetal.plate({ face, thickness: 2, bendRadius: 2, name: "base" });
     * await bitbybit.draw.drawAnyAsync({ entity: base });
     * ```
     */
    plate(inputs: Inputs.OCCT.SheetMetalPlateDto<TopoDS_Face>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalPlateDto, inputs) as Resolved.OCCT.SheetMetalPlateDto<TopoDS_Face>;
        const face = handedShape<TopoDS_Face>(resolved.face, "face");
        const settings = plateSettings(resolved);
        const name = featureName(resolved.name, "plate", []);
        return this.made("plate", resolved, () => this.occ.SheetPlate(face, settings, name));
    }

    /**
     * Starts a part as a contour flange: an open profile of straight lines given a thickness and run
     * along a direction, every corner a bend of the sheet's radius.
     *
     * Each segment becomes a region, `name`, `name.2` and on. Roles `start` and `end` hold the faces at
     * the profile's ends, `sides` those where the run starts and stops.
     * @param inputs - The profile, the direction and length to run it, the thickness and the sheet's settings
     * @returns The new part
     * @group start
     * @shortname contour flange
     * @drawable true
     * @example
     * ```typescript
     * const profile = await bitbybit.occt.shapes.wire.createPolylineWire({ points: [[0, 30, 0], [0, 0, 0], [50, 0, 0], [50, 30, 0]] });
     * const channel = await bitbybit.occt.fabrication.sheetMetal.contour({ profile, direction: [0, 0, 1], length: 100, thickness: 2, name: "channel" });
     * const web = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: channel, region: "channel.2" });
     * ```
     */
    contour(inputs: Inputs.OCCT.SheetMetalContourDto<TopoDS_Wire>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalContourDto, inputs) as Resolved.OCCT.SheetMetalContourDto<TopoDS_Wire>;
        const profile = handedShape<TopoDS_Wire>(resolved.profile, "profile");
        const settings = contourSettings(resolved);
        const name = featureName(resolved.name, "contour", []);
        const { own, releaseAll } = kernelObjects();
        try {
            const direction = own(withKernelErrorsRead(this.occ, () => this.och.entitiesService.gpDir(resolved.direction)));
            return this.made("contour", resolved, () => this.occ.SheetContour(profile, direction, settings, name));
        } finally {
            releaseAll();
        }
    }

    /**
     * Starts a part as a lofted flange between two profiles, such as a square-to-round transition.
     *
     * `bent` splits each curved edge into `facetsPerBend` flat facets joined by bends, opening a closed
     * loft along a seam; `formed` rules open profiles of lines and arcs into one smooth region. Roles
     * `start`, `end`, `sides`, `seam` and `reliefs`.
     * @param inputs - The two profiles, the thickness, the method and the sheet's settings
     * @returns The new part
     * @group start
     * @shortname lofted flange
     * @drawable true
     * @example
     * ```typescript
     * const square = await bitbybit.occt.shapes.wire.createSquareWire({ size: 60, center: [0, 0, 0], direction: [0, 1, 0] });
     * const circle = await bitbybit.occt.shapes.wire.createCircleWire({ radius: 20, center: [0, 40, 0], direction: [0, 1, 0] });
     * const hood = await bitbybit.occt.fabrication.sheetMetal.loft({ first: square, second: circle, thickness: 1, facetsPerBend: 4 });
     * ```
     */
    loft(inputs: Inputs.OCCT.SheetMetalLoftDto<TopoDS_Wire>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalLoftDto, inputs) as Resolved.OCCT.SheetMetalLoftDto<TopoDS_Wire>;
        const first = handedShape<TopoDS_Wire>(resolved.first, "first");
        const second = handedShape<TopoDS_Wire>(resolved.second, "second");
        const settings = loftSettings(resolved);
        const name = featureName(resolved.name, "loft", []);
        return this.made("loft", resolved, () => this.occ.SheetLoft(first, second, settings, name));
    }

    /**
     * Starts a part by carrying an open profile of straight lines along a path of straight
     * segments, its runs meeting mitered at each corner of the path.
     *
     * The profile is drawn square to the path's first segment at its start; its segment along the
     * path's plane becomes one web, `name`, round every corner. Role `mitres` holds the miters' faces.
     * @param inputs - The profile, the path, the thickness and the sheet's settings
     * @returns The new part
     * @group start
     * @shortname swept flange
     * @drawable true
     * @example
     * ```typescript
     * const profile = await bitbybit.occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [0, 0, -30], [0, 20, -30]] });
     * const path = await bitbybit.occt.shapes.wire.createPolylineWire({ points: [[0, 0, 0], [100, 0, 0], [100, 0, -80]] });
     * const rim = await bitbybit.occt.fabrication.sheetMetal.sweep({ profile, path, thickness: 2, name: "rim" });
     * ```
     */
    sweep(inputs: Inputs.OCCT.SheetMetalSweepDto<TopoDS_Wire>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalSweepDto, inputs) as Resolved.OCCT.SheetMetalSweepDto<TopoDS_Wire>;
        const profile = handedShape<TopoDS_Wire>(resolved.profile, "profile");
        const path = handedShape<TopoDS_Wire>(resolved.path, "path");
        const settings = sweepSettings(resolved);
        const name = featureName(resolved.name, "sweep", []);
        return this.made("sweep", resolved, () => this.occ.SheetSweep(profile, path, settings, name));
    }

    /**
     * Bends a flange off a straight edge of a region's inside face.
     *
     * Extents shorten or widen it, relieved where it stops short; side angles or offsets slant its
     * ends, `profile` adds bends and `outline` draws its last run. Ends at an existing bend get corner
     * reliefs. Roles `end`, `sides`, `legEnds`, `reliefs`, `corners`, `rim.1` on.
     * @param inputs - The part, the inside face and edge, and the flange's shape
     * @returns The flanged part
     * @group flange
     * @shortname flange
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const edge = await bitbybit.occt.fabrication.sheetMetal.insideEdgeToward({ part: base, region: "base", direction: [1, 0, 0] });
     * const bracket = await bitbybit.occt.fabrication.sheetMetal.flange({ part: base, insideFace, edge, angle: 90, length: 30, extentStart: 10, extentEnd: 10 });
     * ```
     */
    flange(inputs: Inputs.OCCT.SheetMetalFlangeDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge, TopoDS_Wire>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalFlangeDto, inputs) as Resolved.OCCT.SheetMetalFlangeDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge, TopoDS_Wire>;
        const part = handedPart(resolved.part, "part");
        const record = parsedRecord(part.record);
        const face = handedShape<TopoDS_Face>(resolved.insideFace, "insideFace");
        const edge = handedShape<TopoDS_Edge>(resolved.edge, "edge");
        const settings = flangeSettings(resolved, record?.settings);
        const name = featureName(resolved.name, "flange", [record]);
        const { own, releaseAll } = kernelObjects();
        try {
            const outline = resolved.outline === undefined ? own(new this.occ.TopoDS_Wire()) : handedShape<TopoDS_Wire>(resolved.outline, "outline");
            return this.made("flange", resolved, () => this.occ.SheetFlange(part.shape, part.record, face, edge, outline, settings, name));
        } finally {
            releaseAll();
        }
    }

    /**
     * Bends a flange off each of several straight edges of one inside face, flanges sharing a corner
     * meeting mitered there, with a corner relief where their bends meet.
     *
     * Each runs its whole edge. Role `corners` holds the reliefs' faces; each flange's roles hold its
     * own faces alone, numbered from 1 in `edges` order, as `1.end` and `2.legEnds`.
     * @param inputs - The part, the inside face, the edges and the flanges' shape
     * @returns The flanged part
     * @group flange
     * @shortname flanges
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const edges = await bitbybit.occt.shapes.edge.getEdges({ shape: insideFace });
     * const tray = await bitbybit.occt.fabrication.sheetMetal.flanges({ part: base, insideFace, edges, angle: 90, length: 25, cornerRelief: Bit.Inputs.OCCT.sheetMetalCornerReliefEnum.circular });
     * ```
     */
    flanges(inputs: Inputs.OCCT.SheetMetalFlangesDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalFlangesDto, inputs) as Resolved.OCCT.SheetMetalFlangesDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge>;
        const part = handedPart(resolved.part, "part");
        const record = parsedRecord(part.record);
        const face = handedShape<TopoDS_Face>(resolved.insideFace, "insideFace");
        const edges = handedShapes<TopoDS_Edge>(resolved.edges, "edges");
        const settings = flangesSettings(resolved, record?.settings);
        const name = featureName(resolved.name, "flange", [record]);
        return this.made("flanges", resolved, () => this.occ.SheetFlanges(part.shape, part.record, face, edges, settings, name));
    }

    /**
     * Folds a straight edge of a region back over the sheet as a hem: closed flat on it, open with a
     * gap, a teardrop, a rolled edge or a double hem that hides the raw edge.
     *
     * Extents, reliefs, corners and roles work as a flange's. A teardrop given no `length` runs as far
     * as fits before it meets the sheet.
     * @param inputs - The part, the inside face and edge, and the hem's shape
     * @returns The hemmed part
     * @group flange
     * @shortname hem
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const edge = await bitbybit.occt.fabrication.sheetMetal.insideEdgeToward({ part: base, region: "base", direction: [-1, 0, 0] });
     * const hemmed = await bitbybit.occt.fabrication.sheetMetal.hem({ part: base, insideFace, edge, style: Bit.Inputs.OCCT.sheetMetalHemStyleEnum.open, length: 8, gap: 1 });
     * ```
     */
    hem(inputs: Inputs.OCCT.SheetMetalHemDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalHemDto, inputs) as Resolved.OCCT.SheetMetalHemDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge>;
        const part = handedPart(resolved.part, "part");
        const record = parsedRecord(part.record);
        const face = handedShape<TopoDS_Face>(resolved.insideFace, "insideFace");
        const edge = handedShape<TopoDS_Edge>(resolved.edge, "edge");
        const settings = hemSettings(resolved, record?.settings, record?.thickness);
        const name = featureName(resolved.name, "hem", [record]);
        return this.made("hem", resolved, () => this.occ.SheetHem(part.shape, part.record, face, edge, settings, name));
    }

    /**
     * Folds a flat region along a line across it, or jogs it with an `offset`, two opposite bends that
     * land the far side parallel.
     *
     * The line through `from` and `to` may cross the outline at any angle. The `fixed` side stays; the
     * band the bend takes is laid out at the K-factor. Role `moved` holds the faces that moved.
     * @param inputs - The part, the inside face, the line and the bend's shape
     * @returns The folded part
     * @group bend
     * @shortname bend
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const folded = await bitbybit.occt.fabrication.sheetMetal.bend({ part: base, insideFace, from: [20, 0, -40], to: [20, 0, 40], angle: 45 });
     * const jogged = await bitbybit.occt.fabrication.sheetMetal.bend({ part: base, insideFace, from: [-20, 0, -40], to: [-20, 0, 40], angle: 30, offset: 6 });
     * ```
     */
    bend(inputs: Inputs.OCCT.SheetMetalBendDto<TopoDS_Shape, TopoDS_Face>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalBendDto, inputs) as Resolved.OCCT.SheetMetalBendDto<TopoDS_Shape, TopoDS_Face>;
        const part = handedPart(resolved.part, "part");
        const face = handedShape<TopoDS_Face>(resolved.insideFace, "insideFace");
        const settings = foldSettings(resolved);
        const name = featureName(resolved.name, resolved.offset > 0 ? "jog" : "fold", [parsedRecord(part.record)]);
        return this.alongLine("bend", resolved, (from, to) => this.occ.SheetBend(part.shape, part.record, face, from, to, settings, name));
    }

    /**
     * Cuts a tongue free on three sides of a hinge line and bends it out of the region, as a lanced
     * tab.
     *
     * The hinge runs from `from` to `to` on the face's plane; the tongue is `depth` long on the side
     * that moves, freed by a slot one `kerf` wide. Role `walls` holds the slot's faces.
     * @param inputs - The part, the inside face, the hinge and the tongue's shape
     * @returns The lanced part
     * @group bend
     * @shortname lance
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const lanced = await bitbybit.occt.fabrication.sheetMetal.lance({ part: base, insideFace, from: [-10, 0, 10], to: [10, 0, 10], depth: 12, angle: 90 });
     * ```
     */
    lance(inputs: Inputs.OCCT.SheetMetalLanceDto<TopoDS_Shape, TopoDS_Face>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalLanceDto, inputs) as Resolved.OCCT.SheetMetalLanceDto<TopoDS_Shape, TopoDS_Face>;
        const part = handedPart(resolved.part, "part");
        const face = handedShape<TopoDS_Face>(resolved.insideFace, "insideFace");
        const settings = lanceSettings(resolved);
        const name = featureName(resolved.name, "lance", [parsedRecord(part.record)]);
        return this.alongLine("lance", resolved, (from, to) => this.occ.SheetLance(part.shape, part.record, face, from, to, settings, name));
    }

    /**
     * Joins two plates drawn where they lie with one bend between them: cylindrical, or conical where
     * `endRadius` differs from `bendRadius`.
     *
     * Each plate is cut back or extended to the bend. The second part's default names that the first
     * uses are renumbered; given names must differ. Role `reliefs` holds any reliefs.
     * @param inputs - The two parts with their inside faces and edges, and the bend's radii
     * @returns One part of both
     * @group bend
     * @shortname join
     * @drawable true
     * @example
     * ```typescript
     * const firstEdge = await bitbybit.occt.fabrication.sheetMetal.insideEdgeToward({ part: floor, region: "floor", direction: [0, 1, 0] });
     * const secondEdge = await bitbybit.occt.fabrication.sheetMetal.insideEdgeToward({ part: wall, region: "wall", direction: [0, 0, 1] });
     * const firstInsideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: floor, region: "floor" });
     * const secondInsideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: wall, region: "wall" });
     * const joined = await bitbybit.occt.fabrication.sheetMetal.join({ first: floor, firstInsideFace, firstEdge, second: wall, secondInsideFace, secondEdge, bendRadius: 2 });
     * ```
     */
    join(inputs: Inputs.OCCT.SheetMetalJoinDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalJoinDto, inputs) as Resolved.OCCT.SheetMetalJoinDto<TopoDS_Shape, TopoDS_Face, TopoDS_Edge>;
        const first = handedPart(resolved.first, "first");
        const second = handedPart(resolved.second, "second");
        const firstFace = handedShape<TopoDS_Face>(resolved.firstInsideFace, "firstInsideFace");
        const firstEdge = handedShape<TopoDS_Edge>(resolved.firstEdge, "firstEdge");
        const secondFace = handedShape<TopoDS_Face>(resolved.secondInsideFace, "secondInsideFace");
        const secondEdge = handedShape<TopoDS_Edge>(resolved.secondEdge, "secondEdge");
        const firstRecord = parsedRecord(first.record);
        const secondRecord = recordApartFrom(firstRecord, second.record);
        const settings = joinSettings(resolved, firstRecord?.settings);
        const name = featureName(resolved.name, "join", [firstRecord, parsedRecord(secondRecord)]);
        return this.made("join", resolved, () => this.occ.SheetJoin(first.shape, first.record, firstFace, firstEdge, second.shape, secondRecord, secondFace, secondEdge, settings, name));
    }

    /**
     * Closes the corner between two flanges by extending their ends: one overlapping the other's
     * edge, or both meeting on the corner's miter.
     *
     * Each flange is given by its inside face and its end face at the corner, as `endFaceToward`
     * picks it. Bends stopping short of the corner are carried to it, the plate's corner cut back; a
     * seam records it.
     * @param inputs - The part, both flanges' inside and end faces, and the kind of closure
     * @returns The part with the corner closed
     * @group bend
     * @shortname close corner
     * @drawable true
     * @example
     * ```typescript
     * const firstInsideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: box, region: "front" });
     * const secondInsideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: box, region: "side" });
     * const firstEndFace = await bitbybit.occt.fabrication.sheetMetal.endFaceToward({ part: box, region: "front", direction: [1, 0, 0] });
     * const secondEndFace = await bitbybit.occt.fabrication.sheetMetal.endFaceToward({ part: box, region: "side", direction: [0, 1, 0] });
     * const closed = await bitbybit.occt.fabrication.sheetMetal.closeCorner({ part: box, firstInsideFace, firstEndFace, secondInsideFace, secondEndFace, kind: Bit.Inputs.OCCT.sheetMetalClosureEnum.overlap });
     * ```
     */
    closeCorner(inputs: Inputs.OCCT.SheetMetalCloseCornerDto<TopoDS_Shape, TopoDS_Face>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalCloseCornerDto, inputs) as Resolved.OCCT.SheetMetalCloseCornerDto<TopoDS_Shape, TopoDS_Face>;
        const part = handedPart(resolved.part, "part");
        const firstInside = handedShape<TopoDS_Face>(resolved.firstInsideFace, "firstInsideFace");
        const firstEnd = handedShape<TopoDS_Face>(resolved.firstEndFace, "firstEndFace");
        const secondInside = handedShape<TopoDS_Face>(resolved.secondInsideFace, "secondInsideFace");
        const secondEnd = handedShape<TopoDS_Face>(resolved.secondEndFace, "secondEndFace");
        const settings = closureSettings(resolved);
        const name = featureName(resolved.name, "closure", [parsedRecord(part.record)]);
        return this.made("closeCorner", resolved, () => this.occ.SheetClose(part.shape, part.record, firstInside, firstEnd, secondInside, secondEnd, settings, name));
    }

    /**
     * Rips a slot `gap` wide through a region along a line, in from its outline or a hole.
     *
     * One end lies off the material; an end inside it is where the slit stops. A rip that parts the
     * region makes the far side a region of its own, joined by a seam. Role `walls` holds the slot's
     * faces.
     * @param inputs - The part, the inside face, the line and the slot's width
     * @returns The ripped part
     * @group edit
     * @shortname rip
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const slit = await bitbybit.occt.fabrication.sheetMetal.rip({ part: base, insideFace, from: [-60, 0, 0], to: [-20, 0, 0], gap: 0.5 });
     * ```
     */
    rip(inputs: Inputs.OCCT.SheetMetalRipDto<TopoDS_Shape, TopoDS_Face>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalRipDto, inputs) as Resolved.OCCT.SheetMetalRipDto<TopoDS_Shape, TopoDS_Face>;
        const part = handedPart(resolved.part, "part");
        const face = handedShape<TopoDS_Face>(resolved.insideFace, "insideFace");
        const settings = ripSettings(resolved.gap);
        const name = featureName(resolved.name, "rip", [parsedRecord(part.record)]);
        return this.alongLine("rip", resolved, (from, to) => this.occ.SheetRip(part.shape, part.record, face, from, to, settings, name));
    }

    /**
     * Rips two regions apart along the edge where they meet, splitting the corner on its miter.
     *
     * The edge is a straight edge of the part lying on a face of each region, as where two walls of a
     * box meet. The two regions are recorded as joined by a rip seam. Role `walls` holds the slot's
     * faces.
     * @param inputs - The part, the edge and the slot's width
     * @returns The ripped part
     * @group edit
     * @shortname rip edge
     * @drawable true
     * @example
     * ```typescript
     * const corner = await bitbybit.occt.fabrication.sheetMetal.edgeBetween({ part: box, first: "front", second: "side" });
     * const opened = await bitbybit.occt.fabrication.sheetMetal.ripEdge({ part: box, edge: corner, gap: 0.2 });
     * ```
     */
    ripEdge(inputs: Inputs.OCCT.SheetMetalRipEdgeDto<TopoDS_Shape, TopoDS_Edge>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalRipEdgeDto, inputs) as Resolved.OCCT.SheetMetalRipEdgeDto<TopoDS_Shape, TopoDS_Edge>;
        const part = handedPart(resolved.part, "part");
        const edge = handedShape<TopoDS_Edge>(resolved.edge, "edge");
        const settings = ripSettings(resolved.gap);
        const name = featureName(resolved.name, "rip", [parsedRecord(part.record)]);
        return this.made("ripEdge", resolved, () => this.occ.SheetRipEdge(part.shape, part.record, edge, settings, name));
    }

    /**
     * Adds a flat face drawn on a region's plane to the region as a tab of the sheet's thickness.
     *
     * The face touches or overlaps the region's inside face, and holes in it stay holes; a tab that
     * would run into a bend is refused. Role `walls` holds the tab's faces through the thickness.
     * @param inputs - The part, the inside face and the tab's face
     * @returns The part with the tab
     * @group edit
     * @shortname tab
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const tab = await bitbybit.occt.shapes.face.createRectangleFace({ width: 20, length: 20, center: [-55, 0, 0], direction: [0, 1, 0] });
     * const tabbed = await bitbybit.occt.fabrication.sheetMetal.tab({ part: base, insideFace, tab });
     * ```
     */
    tab(inputs: Inputs.OCCT.SheetMetalTabDto<TopoDS_Shape, TopoDS_Face>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const part = handedPart(inputs.part, "part");
        const face = handedShape<TopoDS_Face>(inputs.insideFace, "insideFace");
        const tab = handedShape<TopoDS_Face>(inputs.tab, "tab");
        const [placed] = this.ontoFacePlane(this.facePlaneOf(part, face, "inside"), [tab], "tab", () => "`tab`");
        return released(placed!.owned, () => this.made("tab", inputs, () => this.occ.SheetTab(part.shape, part.record, face, placed!.shape)));
    }

    /**
     * Cuts profiles drawn on a region's face square through the sheet, or pockets them to a `depth`.
     *
     * On a flat face each must overlap it and may notch its outline, not reach a bend; a formed region's
     * cut follows its surface. A pocket is a form, `name`; a cut through records nothing. Roles `walls`
     * and `floors`.
     * @param inputs - The part, the face, the profiles and the depth
     * @returns The cut part
     * @group edit
     * @shortname cut
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const hole = await bitbybit.occt.shapes.wire.createCircleWire({ radius: 5, center: [0, 0, 0], direction: [0, 1, 0] });
     * const drilled = await bitbybit.occt.fabrication.sheetMetal.cut({ part: base, face: insideFace, profiles: [hole] });
     * ```
     */
    cut(inputs: Inputs.OCCT.SheetMetalCutDto<TopoDS_Shape, TopoDS_Face, TopoDS_Wire>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const part = handedPart(inputs.part, "part");
        const face = handedShape<TopoDS_Face>(inputs.face, "face");
        const profiles = handedShapes<TopoDS_Wire>(inputs.profiles, "profiles");
        const settings = cutSettings(inputs);
        const name = featureName(inputs.name, "pocket", [parsedRecord(part.record)]);
        const plane = this.facePlaneOf(part, face, "inside") ?? this.facePlaneOf(part, face, "outside");
        if (plane === undefined && !this.isRegionFace(part, face)) {
            throw new InputError("`face` is no region's inside or outside face, so the cut has no side of the sheet to start from: pick one with `insideFace` or `outsideFace`.", "face");
        }
        const profileLabel = (index: number): string => `profile ${index + 1}`;
        const placed = this.ontoFacePlane(plane, profiles, "profiles", profileLabel);
        const owned = placed.flatMap(each => each.owned);
        return released(owned, () => {
            const shapes = placed.map(each => each.shape);
            if (plane !== undefined) {
                refuseProfilesOffFace(this.och, face, shapes, plane.tolerance, "profiles", profileLabel);
            }
            return this.made("cut", inputs, () => this.occ.SheetCut(part.shape, part.record, face, shapes, settings, name));
        });
    }

    /**
     * Rounds or bevels the blank corners of a region's outline, those of a `kind` or those `at` names:
     * the edges through the thickness where two of its sides meet.
     *
     * A round is a cylinder along the region's normal, never a bend; corners where a side runs into a
     * bend are left alone. Role `rounds` holds the faces each corner became.
     * @param inputs - The part, the inside face and the corners' finish
     * @returns The part with its corners finished
     * @group edit
     * @shortname round corners
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const rounded = await bitbybit.occt.fabrication.sheetMetal.roundCorners({ part: base, insideFace, size: 5, kind: Bit.Inputs.OCCT.sheetMetalCornerKindEnum.convex });
     * ```
     */
    roundCorners(inputs: Inputs.OCCT.SheetMetalRoundCornersDto<TopoDS_Shape, TopoDS_Face>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalRoundCornersDto, inputs) as Resolved.OCCT.SheetMetalRoundCornersDto<TopoDS_Shape, TopoDS_Face>;
        const part = handedPart(resolved.part, "part");
        const face = handedShape<TopoDS_Face>(resolved.insideFace, "insideFace");
        const settings = cornersSettings(resolved);
        return this.made("roundCorners", resolved, () => this.occ.SheetRoundCorners(part.shape, part.record, face, settings));
    }

    /**
     * Moves, turns or mirrors a part together with its record, as a pattern's copy or a mirrored twin
     * needs.
     *
     * The record's frames and axes move with the shape, so the result is a sheet like the part. A
     * matrix that scales is refused, since it would change the thickness. The part has no roles.
     * @param inputs - The part and the matrix
     * @returns The moved part
     * @group edit
     * @shortname transform
     * @drawable true
     * @example
     * ```typescript
     * const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
     * const twin = await bitbybit.occt.fabrication.sheetMetal.transform({ part: bracket, transformation: mirror });
     * ```
     */
    transform(inputs: Inputs.OCCT.SheetMetalTransformDto<TopoDS_Shape>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const part = handedPart(inputs.part, "part");
        const matrix = composed(checkedTransformation(inputs.transformation, "transformation", true));
        return this.made("transform", inputs, () => this.occ.SheetTransform(part.shape, part.record, matrix));
    }

    /**
     * Stamps forms into a region's face: dimples, louvers, bridges or extruded holes at points,
     * embosses along closed profiles or beads along paths.
     *
     * Each kind takes its own sizes and refuses another kind's. Each form is recorded, and has a role,
     * as `name`, a dot and its number, such as `louver1.2`; role `forms` holds every new face.
     * @param inputs - The part, the face, the kind, where to press and the sizes
     * @returns The formed part
     * @group form
     * @shortname form
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * const vented = await bitbybit.occt.fabrication.sheetMetal.form({ part: base, face: insideFace, kind: Bit.Inputs.OCCT.sheetMetalFormEnum.louver, points: [[0, 0, -10], [0, 0, 10]], along: [1, 0, 0], length: 40, width: 8, height: 4 });
     * const dimpled = await bitbybit.occt.fabrication.sheetMetal.form({ part: base, face: insideFace, kind: Bit.Inputs.OCCT.sheetMetalFormEnum.dimple, points: [[30, 0, 0]], diameter: 20, depth: 6, draft: 20 });
     * ```
     */
    form(inputs: Inputs.OCCT.SheetMetalFormDto<TopoDS_Shape, TopoDS_Face, TopoDS_Wire>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalFormDto, inputs) as Resolved.OCCT.SheetMetalFormDto<TopoDS_Shape, TopoDS_Face, TopoDS_Wire>;
        const part = handedPart(resolved.part, "part");
        const face = handedShape<TopoDS_Face>(resolved.face, "face");
        const curves = handedShapes<TopoDS_Wire>(resolved.curves ?? [], "curves");
        const settings = formSettings(resolved);
        const name = featureName(resolved.name, resolved.kind, [parsedRecord(part.record)]);
        return this.made("form", resolved, () => this.occ.SheetForm(part.shape, part.record, face, curves, settings, name));
    }

    /**
     * Presses gussets across a cylindrical bend to stiffen it, at positions along the bend.
     *
     * Each is a chord across the bend's inside, `depth` in from its inner face, closed by two walls of
     * the sheet's thickness, and is recorded, with a role, as `name`, a dot and its number, such as
     * `gusset1.2`. Role `forms` holds every new face.
     * @param inputs - The part, the bend's name, the positions and the gussets' size
     * @returns The stiffened part
     * @group form
     * @shortname gusset
     * @drawable true
     * @example
     * ```typescript
     * const [across] = await bitbybit.occt.fabrication.sheetMetal.bendNames({ part: bracket });
     * const stiffened = await bitbybit.occt.fabrication.sheetMetal.gusset({ part: bracket, across, positions: [10, 30], width: 8, depth: 3 });
     * ```
     */
    gusset(inputs: Inputs.OCCT.SheetMetalGussetDto<TopoDS_Shape>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalGussetDto, inputs) as Resolved.OCCT.SheetMetalGussetDto<TopoDS_Shape>;
        const part = handedPart(resolved.part, "part");
        checkedNumberList(resolved.positions, "positions");
        const settings = gussetSettings(resolved);
        const name = featureName(resolved.name, "gusset", [parsedRecord(part.record)]);
        return this.made("gusset", resolved, () => this.occ.SheetGusset(part.shape, part.record, settings, name));
    }

    /**
     * Checks that a part and its record still make a sheet of one thickness.
     *
     * It reports rather than refuses. A record no longer matching the shape's faces, as after a
     * boolean, is one problem; otherwise `problems` names each region, bend or face out of place. `warnings`, such as a bend below `minimumRadius`, leave it a sheet.
     * @param inputs - The part
     * @returns Whether it is a sheet, its problems and its warnings
     * @group check
     * @shortname check
     * @drawable false
     * @example
     * ```typescript
     * const report = await bitbybit.occt.fabrication.sheetMetal.check({ part: bracket });
     * console.log(report.isSheet, report.problems, report.warnings);
     * ```
     */
    check(inputs: Inputs.OCCT.SheetMetalPartDto<TopoDS_Shape>): Models.OCCT.SheetCheckReport {
        const part = handedPart(inputs.part, "part");
        const report = withKernelRefusals(this.occ, () => this.occ.SheetCheck(part.shape, part.record), refusalNaming("check", inputs));
        return JSON.parse(report) as Models.OCCT.SheetCheckReport;
    }

    /**
     * Lists the names of a part's flat regions, in the order its record holds them, to pick faces
     * and edges by.
     * @param inputs - The part
     * @returns The regions' names
     * @group pick
     * @shortname region names
     * @drawable false
     * @example
     * ```typescript
     * const names = await bitbybit.occt.fabrication.sheetMetal.regionNames({ part: bracket });
     * ```
     */
    regionNames(inputs: Inputs.OCCT.SheetMetalPartDto<TopoDS_Shape>): string[] {
        return this.recordOf(handedPart(inputs.part, "part")).regions.map(region => region.id);
    }

    /**
     * Lists the names of a part's bends, in the order its record holds them, as `gusset` takes one.
     * @param inputs - The part
     * @returns The bends' names
     * @group pick
     * @shortname bend names
     * @drawable false
     * @example
     * ```typescript
     * const names = await bitbybit.occt.fabrication.sheetMetal.bendNames({ part: bracket });
     * ```
     */
    bendNames(inputs: Inputs.OCCT.SheetMetalPartDto<TopoDS_Shape>): string[] {
        return this.recordOf(handedPart(inputs.part, "part")).bends.map(bend => bend.id);
    }

    /**
     * Picks a region's inside face by the region's name: the face its flanges, hems, folds and cuts
     * start from. Where the region has several, the largest.
     * @param inputs - The part and the region's name
     * @returns The inside face
     * @group pick
     * @shortname inside face
     * @drawable true
     * @example
     * ```typescript
     * const insideFace = await bitbybit.occt.fabrication.sheetMetal.insideFace({ part: base, region: "base" });
     * ```
     */
    insideFace(inputs: Inputs.OCCT.SheetMetalRegionDto<TopoDS_Shape>): TopoDS_Face {
        const part = handedPart(inputs.part, "part");
        return this.largestFace(part.shape, this.regionOf(part, inputs.region).faces.inside, inputs.region);
    }

    /**
     * Picks a region's outside face by the region's name: the face across the thickness from its
     * inside face. Where the region has several, the largest.
     * @param inputs - The part and the region's name
     * @returns The outside face
     * @group pick
     * @shortname outside face
     * @drawable true
     * @example
     * ```typescript
     * const outsideFace = await bitbybit.occt.fabrication.sheetMetal.outsideFace({ part: base, region: "base" });
     * ```
     */
    outsideFace(inputs: Inputs.OCCT.SheetMetalRegionDto<TopoDS_Shape>): TopoDS_Face {
        const part = handedPart(inputs.part, "part");
        return this.largestFace(part.shape, this.regionOf(part, inputs.region).faces.outside, inputs.region);
    }

    /**
     * Picks the edge of a region's inside face whose middle lies nearest a point, the edge a flange,
     * a hem or a join starts from.
     * @param inputs - The part, the region's name and the point
     * @returns The nearest edge
     * @group pick
     * @shortname inside edge nearest
     * @drawable true
     * @example
     * ```typescript
     * const edge = await bitbybit.occt.fabrication.sheetMetal.insideEdgeNearest({ part: base, region: "base", point: [50, 0, 0] });
     * ```
     */
    insideEdgeNearest(inputs: Inputs.OCCT.SheetMetalEdgeNearestDto<TopoDS_Shape>): TopoDS_Edge {
        const part = handedPart(inputs.part, "part");
        const face = this.largestFace(part.shape, this.regionOf(part, inputs.region).faces.inside, inputs.region);
        return released([face], () => {
            const [nearest] = this.select.edges.nearest({ shape: face, point: checkedPoint(inputs.point, "point"), count: 1 });
            return this.occ.EdgeAt(face, true, nearest!);
        });
    }

    /**
     * Picks the edge of a region's inside face that lies furthest along a direction, judged by its
     * middle; where several lie as far, the longest.
     *
     * A direction keeps naming the same side when sizes change: `[1, 0, 0]` is the edge at the largest
     * x.
     * @param inputs - The part, the region's name and the direction
     * @returns The furthest edge
     * @group pick
     * @shortname inside edge toward
     * @drawable true
     * @example
     * ```typescript
     * const edge = await bitbybit.occt.fabrication.sheetMetal.insideEdgeToward({ part: base, region: "base", direction: [1, 0, 0] });
     * ```
     */
    insideEdgeToward(inputs: Inputs.OCCT.SheetMetalEdgeTowardDto<TopoDS_Shape>): TopoDS_Edge {
        const part = handedPart(inputs.part, "part");
        const direction = checkedDirection(inputs.direction, "direction");
        const face = this.largestFace(part.shape, this.regionOf(part, inputs.region).faces.inside, inputs.region);
        return released([face], () => {
            const furthest = this.select.edges.extreme({ shape: face, direction, tolerance: EXTREME_EDGE_TOLERANCE });
            const edges = furthest.map(index => this.occ.EdgeAt(face, true, index));
            const lengths = released(edges, () => massesAndCentres(this.occ.LinearPropertiesOfEach(edges)).map(edge => edge.mass));
            const longest = lengths.indexOf(Math.max(...lengths));
            return this.occ.EdgeAt(face, true, furthest[longest]!);
        });
    }

    /**
     * Picks the planar face through the thickness at a region's outline that lies furthest along a
     * direction, judged by its center: a flange's end, which `closeCorner` takes as a leg's end, or
     * its rim.
     *
     * A flange's ends picked so are its role `legEnds`, which only the part it returned still holds.
     * @param inputs - The part, the region's name and the direction
     * @returns The furthest end face
     * @group pick
     * @shortname end face toward
     * @drawable true
     * @example
     * ```typescript
     * const firstEndFace = await bitbybit.occt.fabrication.sheetMetal.endFaceToward({ part: box, region: "front", direction: [1, 0, 0] });
     * ```
     */
    endFaceToward(inputs: Inputs.OCCT.SheetMetalEndFaceTowardDto<TopoDS_Shape>): TopoDS_Face {
        const part = handedPart(inputs.part, "part");
        const direction = checkedDirection(inputs.direction, "direction");
        const region = this.regionOf(part, inputs.region);
        const walls = new Set(this.faceKindsChecked(part, this.recordOf(part)).walls);
        const beside = this.select.faces.adjacentTo({ shape: part.shape, indexes: [...region.faces.inside] }).filter(index => walls.has(index));
        const ends = this.select.faces.ofType({ shape: part.shape, type: Inputs.OCCT.surfaceTypeEnum.plane, indexes: beside });
        if (ends.length === 0) {
            throw new InputError(`\`region\` ${inputs.region} has no planar face through the thickness at its outline.`, "region");
        }
        const faces = this.facesAt(part.shape, ends, "region");
        const measured = releasedOnError(faces, () => massesAndCentres(this.occ.SurfacePropertiesOfEach(faces)));
        const along = measured.map(face => this.och.base.vector.dot({ first: face.centre, second: direction }));
        const furthest = Math.max(...along);
        const areas = measured.map((face, at) => furthest - along[at]! <= EXTREME_EDGE_TOLERANCE ? face.mass : -Infinity);
        const chosen = faces[areas.indexOf(Math.max(...areas))]!;
        faces.filter(face => face !== chosen).forEach(release);
        return chosen;
    }

    /**
     * Picks the edge where the faces of two regions meet, such as the inner corner of two walls
     * closed against each other, which `ripEdge` parts; the longest where they share several.
     * @param inputs - The part and the two regions' names
     * @returns The shared edge
     * @group pick
     * @shortname edge between
     * @drawable true
     * @example
     * ```typescript
     * const corner = await bitbybit.occt.fabrication.sheetMetal.edgeBetween({ part: box, first: "front", second: "side" });
     * const opened = await bitbybit.occt.fabrication.sheetMetal.ripEdge({ part: box, edge: corner });
     * ```
     */
    edgeBetween(inputs: Inputs.OCCT.SheetMetalEdgeBetweenDto<TopoDS_Shape>): TopoDS_Edge {
        const part = handedPart(inputs.part, "part");
        const facesOf = (region: SheetRecordRegion, property: string): TopoDS_Face[] => this.facesAt(part.shape, [...region.faces.inside, ...region.faces.outside], property);
        const firstRegion = this.regionOf(part, inputs.first, "first");
        const secondRegion = this.regionOf(part, inputs.second, "second");
        const firstFaces = facesOf(firstRegion, "first");
        const longest = released(firstFaces, () => {
            const secondFaces = facesOf(secondRegion, "second");
            return released(secondFaces, () => this.longestSharedEdge(firstFaces, secondFaces));
        });
        if (longest === undefined) {
            throw new InputError(`\`first\` ${inputs.first} and \`second\` ${inputs.second} share no edge: their faces do not meet.`, "second");
        }
        return longest;
    }

    /**
     * Picks the faces the operation that made a part names by a role, such as a flange's `end` or a
     * cut's `walls`, as the part's `roles` lists them: in the order of the faces, which says nothing of
     * where each lies, so pick one of several by where it lies, as `endFaceToward` does.
     * @param inputs - The part and the role
     * @returns The role's faces, an empty list for a role with none
     * @group pick
     * @shortname faces of role
     * @drawable true
     * @example
     * ```typescript
     * const [end] = await bitbybit.occt.fabrication.sheetMetal.facesOfRole({ part: bracket, role: "end" });
     * ```
     */
    facesOfRole(inputs: Inputs.OCCT.SheetMetalRoleDto<TopoDS_Shape>): TopoDS_Face[] {
        const part = handedPart(inputs.part, "part");
        const roles = typeof part.roles === "object" && part.roles !== null ? part.roles as Record<string, unknown> : {};
        const faces: unknown = roles[inputs.role];
        if (!Array.isArray(faces)) {
            throw new InputError(`\`role\` is ${JSON.stringify(inputs.role)}, which the part does not name; its roles are ${Object.keys(roles).join(", ") || "none"}.`, "role");
        }
        return this.facesAt(part.shape, faces, "role");
    }

    /**
     * Gives a part an appearance read from its record: each kind of face in a color, the edges where
     * bends meet their regions in another, and each side of the material in one when given.
     *
     * The part stays a part for the next operation, which reads no appearance and returns its part
     * without one.
     * @param inputs - The part and the colors of each kind
     * @returns The part with its appearance
     * @group show
     * @shortname color by kind
     * @drawable true
     * @example
     * ```typescript
     * const shown = await bitbybit.occt.fabrication.sheetMetal.colorByKind({ part: bracket, bendColor: "#7f9cc0", tangentEdgeColor: "#2f78c4" });
     * await bitbybit.draw.drawAnyAsync({ entity: shown });
     * ```
     */
    colorByKind(inputs: Inputs.OCCT.SheetMetalColorByKindDto<TopoDS_Shape>): Models.OCCT.SheetPart<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalColorByKindDto, inputs) as Resolved.OCCT.SheetMetalColorByKindDto<TopoDS_Shape>;
        const part = handedPart(resolved.part, "part");
        const record = this.recordOf(part);
        const kinds = this.freshFaceKinds(part, record);
        const bendFaces = record.bends.flatMap(bend => bendFacesOf(bend, BEND_LAYER_KEYS));
        const regionFaces = regionFacesOf(record);
        const tangents = bendFaces.length === 0 || regionFaces.length === 0 ? [] : this.select.edges.between({ shape: part.shape, indexes: bendFaces, otherIndexes: regionFaces });
        const given = (color: string | undefined): string | undefined => color === undefined || color === "" ? undefined : color;
        const appearance = sheetLookOf(kinds, faceSidesOf(record), tangents, {
            regionColor: resolved.regionColor,
            bendColor: resolved.bendColor,
            formedColor: resolved.formedColor,
            formColor: resolved.formColor,
            wallColor: given(resolved.wallColor),
            insideColor: given(resolved.insideColor),
            outsideColor: given(resolved.outsideColor),
            edgeColor: resolved.edgeColor,
            tangentEdgeColor: resolved.tangentEdgeColor,
        });
        return { ...resolved.part, shape: this.och.converterService.getActualTypeOfShape(part.shape), appearance };
    }

    /**
     * Draws a part's bend lines as straight wires along each bend's axis, across the bend's whole
     * width: where it meets its flat regions, or halfway round it.
     *
     * Tangent lines come two to a bend, the fixed region's first; center lines one. With `bend` given,
     * only that bend's lines, to label or measure each by its bend's name.
     * @param inputs - The part, which lines, how far they stand off the part and, optionally, one bend's name
     * @returns The lines, bend after bend in the order `bendNames` lists them
     * @group show
     * @shortname bend lines
     * @drawable true
     * @example
     * ```typescript
     * const [name] = await bitbybit.occt.fabrication.sheetMetal.bendNames({ part: bracket });
     * const tangents = await bitbybit.occt.fabrication.sheetMetal.bendLines({ part: bracket, bend: name });
     * const centers = await bitbybit.occt.fabrication.sheetMetal.bendLines({ part: bracket, kind: Bit.Inputs.OCCT.sheetMetalBendLineEnum.insideCenter });
     * ```
     */
    bendLines(inputs: Inputs.OCCT.SheetMetalBendLinesDto<TopoDS_Shape>): TopoDS_Wire[] {
        const resolved = resolveDto(Inputs.OCCT.SheetMetalBendLinesDto, inputs) as Resolved.OCCT.SheetMetalBendLinesDto<TopoDS_Shape>;
        const part = handedPart(resolved.part, "part");
        const lift = checkedNumber(resolved.lift, "lift", 0);
        const record = this.recordOf(part);
        this.freshFaceKinds(part, record);
        const ends = this.bendsNamed(record, resolved.bend).flatMap(bend => this.lineEndsOf(part.shape, record, bend, resolved.kind, lift));
        return madeFromEach(ends, ([start, end]) => this.och.wiresService.createLineWire({ start, end }));
    }

    private made(method: string, resolved: unknown, call: () => SheetMade): Models.OCCT.SheetPart<TopoDS_Shape> {
        const made = withKernelRefusals(this.occ, call, refusalNaming(method, resolved));
        const shape = this.och.converterService.castAndRelease(made.shape);
        keepSheetHistories(shape, made.histories);
        return releasedOnError([shape], () => ({
            shape,
            roles: JSON.parse(made.roles) as Record<string, number[]>,
            frames: framesOf(parsedRecord(made.record)),
            record: made.record,
        }));
    }

    private alongLine(method: string, resolved: LineEnds, call: (from: gp_Pnt, to: gp_Pnt) => SheetMade): Models.OCCT.SheetPart<TopoDS_Shape> {
        const start = checkedPoint(resolved.from, "from");
        const end = checkedPoint(resolved.to, "to");
        const { own, releaseAll } = kernelObjects();
        try {
            const fromPoint = own(this.och.entitiesService.gpPnt(start));
            const toPoint = own(this.och.entitiesService.gpPnt(end));
            return this.made(method, resolved, () => call(fromPoint, toPoint));
        } finally {
            releaseAll();
        }
    }

    private recordOf(part: HandedPart): SheetRecord {
        const record = parsedRecord(part.record);
        if (record === undefined) {
            throw new InputError("`part` holds a record that is not a sheet metal record: pass the part a sheet metal operation returned.", "part");
        }
        return record;
    }

    private faceKindsChecked(part: HandedPart, record: SheetRecord): SheetFaceKinds {
        const count = this.occ.CountSubShapes(part.shape, this.occ.TopAbs_ShapeEnum.FACE, false);
        const kinds = faceKindsOf(record, count);
        if (faceBeyond(kinds, count) !== undefined) {
            throw new InputError(STALE_RECORD, "part");
        }
        return kinds;
    }

    private freshFaceKinds(part: HandedPart, record: SheetRecord): SheetFaceKinds {
        const kinds = this.faceKindsChecked(part, record);
        if (!this.regionsOnTheirPlanes(part.shape, record) || !this.bendsRound(part.shape, record)) {
            throw new InputError(STALE_RECORD, "part");
        }
        return kinds;
    }

    private ontoFacePlane<T extends TopoDS_Shape>(plane: FacePlane | undefined, shapes: readonly T[], property: string, label: (index: number) => string): PlacedOnPlane<T>[] {
        if (plane === undefined) {
            return shapes.map(shape => ({ shape, owned: [] }));
        }
        const moved: T[] = [];
        return releasedOnError(moved, () => shapes.map((shape, index) => {
            const placed = this.placedOnPlane(shape, plane, property, label(index));
            if (placed === undefined) {
                return { shape, owned: [] };
            }
            moved.push(placed);
            return { shape: placed, owned: [placed] };
        }));
    }

    private facePlaneOf(part: HandedPart, face: TopoDS_Face, side: SheetFaceSide): FacePlane | undefined {
        const record = parsedRecord(part.record);
        if (record === undefined || !(record.thickness > 0)) {
            return undefined;
        }
        const holds = this.holdsFace(part, face);
        const region = record.regions.find(candidate => holds(regionFacesOf(record, [candidate.id], [side])));
        const plane = region === undefined ? undefined : regionPlaneOf(region);
        const { vector } = this.och.base;
        const normal = plane === undefined ? undefined : vector.normalized({ vector: plane.normal });
        if (plane === undefined || normal === undefined) {
            return undefined;
        }
        const origin = side === "inside" ? plane.origin : vector.add({ first: plane.origin, second: vector.mul({ vector: normal, scalar: record.thickness }) });
        return { side, origin, normal, tolerance: ONTO_PLANE_SHARE * record.thickness };
    }

    private isRegionFace(part: HandedPart, face: TopoDS_Face): boolean {
        const record = parsedRecord(part.record);
        return record === undefined || this.holdsFace(part, face)(regionFacesOf(record));
    }

    private holdsFace(part: HandedPart, face: TopoDS_Face): (indexes: readonly number[]) => boolean {
        const count = this.occ.CountSubShapes(part.shape, this.occ.TopAbs_ShapeEnum.FACE, false);
        return indexes => indexes.some(index => {
            if (!Number.isInteger(index) || index < 0 || index >= count) {
                return false;
            }
            const candidate = this.occ.FaceAt(part.shape, false, index);
            return released([candidate], () => candidate.IsSame(face));
        });
    }

    private placedOnPlane<T extends TopoDS_Shape>(shape: T, plane: FacePlane, property: string, label: string): T | undefined {
        const { vector } = this.och.base;
        const points = profilePointsOf(shape, this.och.edgesService, this.och.shapeGettersService);
        const offsets = points.map(point => vector.dot({ first: vector.sub({ first: point, second: plane.origin }), second: plane.normal }));
        const farthest = Math.max(...offsets.map(Math.abs));
        if (!(farthest > ON_PLANE_PRECISION)) {
            return undefined;
        }
        if (farthest > plane.tolerance) {
            throw new InputError(`${label} lies ${Number(farthest.toPrecision(SHOWN_DIGITS))} off the ${plane.side} face's plane, more than a hundredth of the thickness: draw it on the face, or move it onto it.`, property);
        }
        if (Math.max(...offsets) - Math.min(...offsets) <= ON_PLANE_PRECISION) {
            return this.movedAlongNormal(shape, plane, offsets.reduce((sum, offset) => sum + offset, 0) / offsets.length);
        }
        const own = flatProfileOf(points, this.och.base);
        if (own === undefined) {
            return undefined;
        }
        const turned = this.turnedParallel(shape, own, plane);
        const centre = vector.dot({ first: vector.sub({ first: own.origin, second: plane.origin }), second: plane.normal });
        return released([turned], () => this.movedAlongNormal(turned, plane, centre));
    }

    private movedAlongNormal<T extends TopoDS_Shape>(shape: T, plane: FacePlane, offset: number): T {
        const translation = this.och.base.vector.mul({ vector: plane.normal, scalar: -offset }) as Inputs.Base.Vector3;
        return this.och.transformsService.translate({ shape, translation }) as T;
    }

    private turnedParallel<T extends TopoDS_Shape>(shape: T, own: FlatProfile, plane: FacePlane): T {
        const { vector } = this.och.base;
        const target = plane.normal as Inputs.Base.Vector3;
        const facing = vector.dot({ first: own.normal, second: target }) < 0 ? vector.neg({ vector: own.normal }) as Inputs.Base.Vector3 : own.normal;
        const axis = vector.cross({ first: facing, second: target }) as Inputs.Base.Vector3;
        const angle = vector.signedAngleBetween({ first: facing, second: target, reference: axis });
        return this.och.transformsService.rotateAroundCenter({ shape, angle, center: own.origin, axis }) as T;
    }

    private regionsOnTheirPlanes(shape: TopoDS_Shape, record: SheetRecord): boolean {
        const thickness = record.thickness;
        if (typeof thickness !== "number" || !(thickness > 0)) {
            return false;
        }
        const tolerance = STALE_PLANE_SHARE * thickness;
        return record.regions.every(region => {
            const plane = regionPlaneOf(region);
            const normal = plane === undefined ? undefined : this.och.base.vector.normalized({ vector: plane.normal });
            if (plane === undefined || normal === undefined) {
                return false;
            }
            const outside = this.och.base.vector.add({ first: plane.origin, second: this.och.base.vector.mul({ vector: normal, scalar: thickness }) });
            return this.allOnPlane(shape, regionFacesOf(record, [region.id], ["inside"]), plane.origin, normal, tolerance)
                && this.allOnPlane(shape, regionFacesOf(record, [region.id], ["outside"]), outside, normal, tolerance);
        });
    }

    private allOnPlane(shape: TopoDS_Shape, indexes: readonly number[], origin: number[], normal: number[], tolerance: number): boolean {
        const faces = [...new Set(indexes)];
        return faces.length === 0 || this.select.faces.onPlane({ shape, origin: origin as Inputs.Base.Point3, normal: normal as Inputs.Base.Vector3, tolerance, indexes: faces }).length === faces.length;
    }

    private bendsRound(shape: TopoDS_Shape, record: SheetRecord): boolean {
        const layers = [...new Set(record.bends.flatMap(bend => bendFacesOf(bend, BEND_LAYER_KEYS)))];
        if (layers.length === 0) {
            return true;
        }
        const round = new Set([Inputs.OCCT.surfaceTypeEnum.cylinder, Inputs.OCCT.surfaceTypeEnum.cone].flatMap(type => this.select.faces.ofType({ shape, type, indexes: layers })));
        return round.size === layers.length;
    }

    private bendsNamed(record: SheetRecord, name: string | undefined): SheetRecordBend[] {
        if (name === undefined || name === "") {
            return record.bends;
        }
        const bend = record.bends.find(candidate => candidate.id === name);
        if (bend === undefined) {
            throw new InputError(`\`bend\` is ${JSON.stringify(name)}, which the part does not hold; its bends are ${record.bends.map(candidate => candidate.id).join(", ") || "none"}.`, "bend");
        }
        return [bend];
    }

    private lineEndsOf(shape: TopoDS_Shape, record: SheetRecord, bend: SheetRecordBend, kind: Inputs.OCCT.sheetMetalBendLineEnum, lift: number): [Inputs.Base.Point3, Inputs.Base.Point3][] {
        const stated = axisDirectionOf(bend);
        const direction = stated === undefined ? undefined : this.och.base.vector.normalized({ vector: stated }) as Inputs.Base.Vector3 | undefined;
        const origin = axisOriginOf(bend);
        if (direction === undefined || origin === undefined) {
            throw new InputError(`\`part\` holds a record whose bend ${bend.id} has no axis: pass the part a sheet metal operation returned.`, "part");
        }
        const inside = kind === Inputs.OCCT.sheetMetalBendLineEnum.insideTangents || kind === Inputs.OCCT.sheetMetalBendLineEnum.insideCenter;
        const tangents = kind === Inputs.OCCT.sheetMetalBendLineEnum.insideTangents || kind === Inputs.OCCT.sheetMetalBendLineEnum.outsideTangents;
        const pieces = tangents
            ? bend.regions.map(region => this.tangentPoints(shape, bend, regionFacesOf(record, [region], [inside ? "inside" : "outside"])))
            : [this.centerPoints(shape, bendFacesOf(bend, [inside ? insideLayerOf(bend) : outsideLayerOf(bend)]))];
        const towardAxis = (inside ? insideLayerOf(bend) : outsideLayerOf(bend)) === "inner";
        const lifted = (point: Inputs.Base.Point3): Inputs.Base.Point3 => lift === 0 ? point : this.liftedOffLayer(point, { origin, direction }, towardAxis, lift);
        return pieces.filter(points => points.length > 0).map(points => {
            const along = points.map(point => this.och.base.vector.dot({ first: point, second: direction }));
            return [lifted(points[along.indexOf(Math.min(...along))]!), lifted(points[along.indexOf(Math.max(...along))]!)];
        });
    }

    private liftedOffLayer(point: Inputs.Base.Point3, axis: SheetRecordAxis, towardAxis: boolean, lift: number): Inputs.Base.Point3 {
        const { vector } = this.och.base;
        const offset = vector.sub({ first: point, second: axis.origin });
        const radial = vector.sub({ first: offset, second: vector.mul({ vector: axis.direction, scalar: vector.dot({ first: offset, second: axis.direction }) }) });
        const radius = vector.length({ vector: radial as Inputs.Base.Vector3 });
        if (radius === 0) {
            return point;
        }
        const away = towardAxis ? -Math.min(lift, radius / 2) : lift;
        return vector.add({ first: point, second: vector.mul({ vector: radial, scalar: away / radius }) }) as Inputs.Base.Point3;
    }

    private tangentPoints(shape: TopoDS_Shape, bend: SheetRecordBend, regionFaces: readonly number[]): Inputs.Base.Point3[] {
        const bendFaces = bendFacesOf(bend, BEND_LAYER_KEYS);
        const indexes = bendFaces.length === 0 || regionFaces.length === 0 ? [] : this.select.edges.between({ shape, indexes: bendFaces, otherIndexes: [...regionFaces] });
        const edges = madeFromEach(indexes, index => this.occ.EdgeAt(shape, true, index));
        return released(edges, () => this.endsOf(edges));
    }

    private centerPoints(shape: TopoDS_Shape, layerFaces: readonly number[]): Inputs.Base.Point3[] {
        const { own, releaseAll } = kernelObjects();
        try {
            const faces = this.facesAt(shape, layerFaces, "part").map(face => own(face));
            const edges = faces.flatMap(face => this.occ.IsoCurvesOnFace(face, true, [HALFWAY]).map(edge => own(edge)));
            return this.endsOf(edges);
        } finally {
            releaseAll();
        }
    }

    private endsOf(edges: readonly TopoDS_Edge[]): Inputs.Base.Point3[] {
        return edges.flatMap(edge => [this.och.edgesService.startPointOnEdge({ shape: edge }), this.och.edgesService.endPointOnEdge({ shape: edge })]);
    }

    private regionOf(part: HandedPart, name: string, property = "region"): SheetRecordRegion {
        const regions = this.recordOf(part).regions;
        const region = regions.find(candidate => candidate.id === name);
        if (region === undefined) {
            throw new InputError(`\`${property}\` is ${JSON.stringify(name)}, which the part does not hold; its regions are ${regions.map(candidate => candidate.id).join(", ") || "none"}.`, property);
        }
        return region;
    }

    private facesAt(shape: TopoDS_Shape, indexes: readonly unknown[], property: string): TopoDS_Face[] {
        const count = this.occ.CountSubShapes(shape, this.occ.TopAbs_ShapeEnum.FACE, false);
        const faulty = indexes.find(index => typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= count);
        if (faulty !== undefined) {
            throw new InputError(`\`${property}\` names face ${JSON.stringify(faulty)}, which the part does not have: it has ${count} faces.`, property);
        }
        const faces: TopoDS_Face[] = [];
        return releasedOnError(faces, () => {
            indexes.forEach(index => faces.push(this.occ.FaceAt(shape, false, index as number)));
            return faces;
        });
    }

    private longestSharedEdge(firstFaces: readonly TopoDS_Face[], secondFaces: readonly TopoDS_Face[]): TopoDS_Edge | undefined {
        const secondEdges = secondFaces.flatMap(face => this.occ.EdgesOf(face, true));
        return released(secondEdges, () => {
            const firstEdges = firstFaces.flatMap(face => this.occ.EdgesOf(face, true));
            let longest: TopoDS_Edge | undefined;
            try {
                const shared = firstEdges.filter(edge => secondEdges.some(other => other.IsSame(edge)));
                const lengths = massesAndCentres(this.occ.LinearPropertiesOfEach(shared)).map(edge => edge.mass);
                longest = shared[lengths.indexOf(Math.max(...lengths))];
                return longest;
            } finally {
                firstEdges.filter(edge => edge !== longest).forEach(release);
            }
        });
    }

    private largestFace(shape: TopoDS_Shape, indexes: readonly number[], region: string): TopoDS_Face {
        if (indexes.length === 0) {
            throw new InputError(`\`region\` ${region} has no face on that side.`, "region");
        }
        const faces = this.facesAt(shape, indexes, "region");
        const areas = releasedOnError(faces, () => massesAndCentres(this.occ.SurfacePropertiesOfEach(faces)).map(face => face.mass));
        const largest = faces[areas.indexOf(Math.max(...areas))]!;
        faces.filter(face => face !== largest).forEach(release);
        return largest;
    }
}
