import type { DesignEdgeReference, DesignFaceReference, DesignFeatureBase, DesignNumber, DesignPoint, DesignText } from "./document";

/**
 * One row of a shop's bend table: a sheet `thickness`, an inner bend `radius` and a bend `angle` in
 * degrees, and what a bend of them takes, `value`: its K-factor, its bend allowance or its bend
 * deduction, as `gives` says (`kFactor` when left out). Each number takes the default
 * `occt.fabrication.sheetMetal.create.bendTableRow` gives it when left out.
 */
export interface DesignSheetBendTableRow {
    thickness?: DesignNumber;
    radius?: DesignNumber;
    angle?: DesignNumber;
    gives?: "kFactor" | "allowance" | "deduction";
    value?: DesignNumber;
}

/**
 * The settings of a sheet, as `occt.fabrication.sheetMetal`'s start operations take them: its
 * `thickness`, the inner `bendRadius` of its bends (the thickness when left out), the `kFactor` or
 * the `bendTable` a bend that folds drawn material is laid out by, the `relief` beside a bend that
 * stops short of an end of its edge (`rectangular`, `obround`, `tear` or `none`) with its
 * `reliefWidth` and `reliefDepth`, the `cornerRelief` where mitred flanges meet and where a
 * flange's or a hem's end meets a bend (`bendRegion`, `circular` or `square`) with its
 * `cornerReliefSize`, and the shop's `minimumFlange` and
 * `minimumRadius`. Each setting left out takes the start operation's default. The document's `sheet`
 * gives the defaults of every sheet it starts, a material's makes it a gauge a start feature names,
 * and a start feature's own settings lie over both; the sheet records them, so every later sheet
 * feature inherits them unless it gives its own.
 */
export interface DesignSheetSettings {
    thickness?: DesignNumber;
    bendRadius?: DesignNumber;
    kFactor?: DesignNumber;
    bendTable?: DesignSheetBendTableRow[];
    relief?: "rectangular" | "obround" | "tear" | "none";
    reliefWidth?: DesignNumber;
    reliefDepth?: DesignNumber;
    cornerRelief?: "bendRegion" | "circular" | "square";
    cornerReliefSize?: DesignNumber;
    minimumFlange?: DesignNumber;
    minimumRadius?: DesignNumber;
}

/**
 * What every feature that starts a sheet body shares: the sheet's settings, over those of the
 * `gauge` it names, a material with a `sheet` block (or `{ "expr": "..." }` that gives one), over the
 * document's `sheet`. A part whose body it starts takes the gauge as its material when it names none.
 * Its regions are named by its id: the first `<id>`, then `<id>.2` and on, its bends `<id>.b1` and on.
 * Every region's faces are named `inside` and `outside`, and every bend's `bend`, `bend.inner`,
 * `bend.outer` and `bend.ends`, each also with the region's or the bend's name as `from`.
 */
export interface DesignSheetStartBase extends DesignFeatureBase, DesignSheetSettings {
    gauge?: DesignText;
}

/**
 * Starts a sheet body from the face the sketch `profile` draws, as
 * `occt.fabrication.sheetMetal.plate` does: the face is the sheet's `inside` face and its thickness
 * grows to its `back` (the default), its `front` or both sides `centered`. The faces through the
 * thickness are named `walls`, each also with the sketch command it was drawn by as `from`.
 */
export interface DesignSheetPlateFeature extends DesignSheetStartBase {
    type: "sheetPlate";
    profile: string;
    side?: "back" | "front" | "centered";
}

/**
 * Starts a sheet body from the open outline of straight lines the sketch `profile` draws, as
 * `occt.fabrication.sheetMetal.contour` does: every corner a bend, the outline run `length` along
 * `direction` (the sketch's normal when left out), or half of it each way when `symmetric`. Each
 * segment is a region. Its faces at the outline's ends are named `start` and `end`, and those where
 * the run starts and stops `sides`.
 */
export interface DesignSheetContourFeature extends DesignSheetStartBase {
    type: "sheetContour";
    profile: string;
    direction?: DesignPoint;
    length?: DesignNumber;
    side?: "left" | "right" | "centered";
    symmetric?: boolean;
}

/**
 * Starts a sheet body lofted between the outlines of two sketches, as
 * `occt.fabrication.sheetMetal.loft` does: `bent`, each curved edge split into `facetsPerBend` flat
 * facets joined by bends and a closed loft opened by a seam `gap` wide, or `formed`, one smooth region
 * between open outlines of lines and arcs whose corners round at `filletRadius`. Its faces are named
 * `start`, `end`, `sides`, `seam` and `reliefs`.
 */
export interface DesignSheetLoftFeature extends DesignSheetStartBase {
    type: "sheetLoft";
    profiles: [string, string];
    side?: "inside" | "outside" | "centered";
    method?: "bent" | "formed";
    facetsPerBend?: DesignNumber;
    gap?: DesignNumber;
    filletRadius?: DesignNumber;
}

/**
 * Starts a sheet body by carrying the open outline the sketch `profile` draws along the outline of
 * straight segments the sketch `path` draws, as `occt.fabrication.sheetMetal.sweep` does, its runs
 * meeting mitred at each corner of the path a `gap` apart. The mitres' faces are named `mitres`.
 */
export interface DesignSheetSweepFeature extends DesignSheetStartBase {
    type: "sheetSweep";
    profile: string;
    path: string;
    side?: "left" | "right" | "centered";
    gap?: DesignNumber;
}

/**
 * One more bend and straight run of a flange after its first: the bend's `angle` in degrees, the
 * same way as the first when above 0 and the other way when below, the run's `length`, and the bend's
 * inner `bendRadius` (the flange's when left out).
 */
export interface DesignSheetFlangeSegment {
    angle?: DesignNumber;
    length?: DesignNumber;
    bendRadius?: DesignNumber;
}

/**
 * Bends a flange off each straight edge `edges` names on a region's inside face of the sheet body
 * `body`. One edge is `occt.fabrication.sheetMetal.flange`: `angle`, `length` as `lengthReference`
 * measures it, `direction` (`up` rises the way the inside face looks), `position` against the edge,
 * the extents, the slanted sides, a `profile` of more bends and runs, an `outline` sketch of its last
 * run (drawn on the plane z 0, x along the edge and y from the bend), the bend's own `bendRadius`,
 * `kFactor` and relief, and where an end meets a bend already in the body, the relief at the
 * `startCornerRelief` and `endCornerRelief` corners with their sizes. Several edges on one inside face are `flanges`: each runs its whole edge and
 * neighbours meet mitred, `gap` apart, with the `cornerRelief` where their bends meet. Its faces are
 * named as the API names them, by its id: `end`, `sides`, `legEnds`, `reliefs`, `corners` and `rim.1`
 * on for one flange; `corners`, and each flange's own from 1 in the order of the edges, as `2.end`, for several.
 * With an `outline`, each face along one of its edges is also a `rim`, with the sketch command that
 * drew the edge as `from`, as a plate's `walls` are, so the name stays when corners are added before it.
 * Its regions and bends are named as a start feature's.
 */
export interface DesignSheetFlangeFeature extends DesignFeatureBase {
    type: "sheetFlange";
    body: string;
    edges: DesignEdgeReference;
    angle?: DesignNumber;
    length?: DesignNumber;
    direction?: "up" | "down";
    lengthReference?: "outerSharp" | "innerSharp" | "tangent";
    position?: "materialInside" | "materialOutside" | "bendOutside";
    extentStart?: DesignNumber;
    extentEnd?: DesignNumber;
    startSideAngle?: DesignNumber;
    startSideOffset?: DesignNumber;
    endSideAngle?: DesignNumber;
    endSideOffset?: DesignNumber;
    taperFrom?: "tangent" | "edge";
    profile?: DesignSheetFlangeSegment[];
    outline?: string;
    bendRadius?: DesignNumber;
    kFactor?: DesignNumber;
    relief?: "rectangular" | "obround" | "tear" | "none";
    reliefWidth?: DesignNumber;
    reliefDepth?: DesignNumber;
    startCornerRelief?: "bendRegion" | "circular" | "square";
    startCornerReliefSize?: DesignNumber;
    endCornerRelief?: "bendRegion" | "circular" | "square";
    endCornerReliefSize?: DesignNumber;
    gap?: DesignNumber;
    cornerRelief?: "bendRegion" | "circular" | "square";
    cornerReliefSize?: DesignNumber;
}

/**
 * Folds the straight edge `edge` names on a region's inside face of the sheet body `body` back over
 * the sheet, as `occt.fabrication.sheetMetal.hem` does: `closed` flat on it (the default), `open` with
 * a `gap`, a `teardrop`, a `rolled` edge of `radius` or a `double` hem. Its end corners and its
 * faces' names are a single flange's.
 */
export interface DesignSheetHemFeature extends DesignFeatureBase {
    type: "sheetHem";
    body: string;
    edge: DesignEdgeReference;
    style?: "closed" | "open" | "teardrop" | "rolled" | "double";
    length?: DesignNumber;
    direction?: "up" | "down";
    position?: "inside" | "outside";
    gap?: DesignNumber;
    radius?: DesignNumber;
    angle?: DesignNumber;
    extentStart?: DesignNumber;
    extentEnd?: DesignNumber;
    kFactor?: DesignNumber;
    relief?: "rectangular" | "obround" | "tear" | "none";
    reliefWidth?: DesignNumber;
    reliefDepth?: DesignNumber;
    startCornerRelief?: "bendRegion" | "circular" | "square";
    startCornerReliefSize?: DesignNumber;
    endCornerRelief?: "bendRegion" | "circular" | "square";
    endCornerReliefSize?: DesignNumber;
}

/**
 * Folds the region whose inside face `face` names along the `line` through two points on its plane,
 * at any angle to its outline, as `occt.fabrication.sheetMetal.bend` does; with an `offset` it jogs
 * instead, two opposite bends that land the far side parallel. The `fixed` side of the line stays.
 * The faces that moved are named `moved`; the region that moved and its bends are named by its id.
 */
export interface DesignSheetBendFeature extends DesignFeatureBase {
    type: "sheetBend";
    body: string;
    face: DesignFaceReference;
    line: [DesignPoint, DesignPoint];
    angle?: DesignNumber;
    direction?: "up" | "down";
    position?: "centerline" | "bendOutside";
    fixed?: "left" | "right";
    offset?: DesignNumber;
    bendRadius?: DesignNumber;
    kFactor?: DesignNumber;
}

/**
 * Cuts a tongue `depth` long free on three sides of the hinge `line` on the plane of the region whose
 * inside face `face` names, and bends it out, as `occt.fabrication.sheetMetal.lance` does. The slot's
 * faces are named `walls`; the tongue and its bend are named by its id.
 */
export interface DesignSheetLanceFeature extends DesignFeatureBase {
    type: "sheetLance";
    body: string;
    face: DesignFaceReference;
    line: [DesignPoint, DesignPoint];
    depth?: DesignNumber;
    angle?: DesignNumber;
    direction?: "up" | "down";
    position?: "centerline" | "bendOutside";
    fixed?: "left" | "right";
    kerf?: DesignNumber;
    bendRadius?: DesignNumber;
    kFactor?: DesignNumber;
}

/**
 * Joins the sheet body `body` to the sheet body `to.body` with one bend, from the edge `edge` names on
 * a region's inside face of the first to the edge `to.edge` names on one of the second, as
 * `occt.fabrication.sheetMetal.join` does: cylindrical, or conical where `endRadius` differs from
 * `bendRadius`. The second body is used up. Relief faces are named `reliefs`; the bend is named by its
 * id.
 */
export interface DesignSheetJoinFeature extends DesignFeatureBase {
    type: "sheetJoin";
    body: string;
    edge: DesignEdgeReference;
    to: DesignSheetJoinTarget;
    bendRadius?: DesignNumber;
    endRadius?: DesignNumber;
    kFactor?: DesignNumber;
    relief?: "rectangular" | "obround" | "tear" | "none";
    reliefWidth?: DesignNumber;
    reliefDepth?: DesignNumber;
}

/**
 * The sheet body a join joins to, `body`, and the edge `edge` names on a region's inside face of it,
 * where the bend meets it.
 */
export interface DesignSheetJoinTarget {
    body: string;
    edge: DesignEdgeReference;
}

/**
 * Closes the corner between two flanges of the sheet body `body` by extending their ends, as
 * `occt.fabrication.sheetMetal.closeCorner` does: `ends` names each flange's end face at the corner,
 * such as a flange's `legEnds` narrowed by a filter, and `kind` is `overlap` (the default),
 * `underlap` or `butt`, `gap` apart.
 */
export interface DesignSheetCloseCornerFeature extends DesignFeatureBase {
    type: "sheetCloseCorner";
    body: string;
    ends: [DesignFaceReference, DesignFaceReference];
    kind?: "overlap" | "underlap" | "butt";
    gap?: DesignNumber;
}

/**
 * Rips a slot `gap` wide through the sheet body `body`: along the `line` through two points across
 * the region whose inside face `face` names, in from its outline or a hole, as
 * `occt.fabrication.sheetMetal.rip` does; or apart along the `edge` where two regions meet, as
 * `occt.fabrication.sheetMetal.ripEdge` does. The slot's faces are named `walls`.
 */
export interface DesignSheetRipFeature extends DesignFeatureBase {
    type: "sheetRip";
    body: string;
    face?: DesignFaceReference;
    line?: [DesignPoint, DesignPoint];
    edge?: DesignEdgeReference;
    gap?: DesignNumber;
}

/**
 * Adds the face the sketch `profile` draws on the plane of the region whose inside or outside face
 * `face` names to that region as a tab of the sheet's thickness, as `occt.fabrication.sheetMetal.tab`
 * does. A profile drawn on the outside face's plane is moved onto the inside face's plane first. The
 * tab's faces through the thickness are named `walls`.
 */
export interface DesignSheetTabFeature extends DesignFeatureBase {
    type: "sheetTab";
    body: string;
    face: DesignFaceReference;
    profile: string;
}

/**
 * Cuts every closed outline the sketch `profile` draws on the face `face` names square through the
 * sheet body `body`, or pockets it `depth` deep, as `occt.fabrication.sheetMetal.cut` does. Its faces
 * are named `walls` and `floors`.
 */
export interface DesignSheetCutFeature extends DesignFeatureBase {
    type: "sheetCut";
    body: string;
    face: DesignFaceReference;
    profile: string;
    depth?: DesignNumber;
}

/**
 * Rounds or bevels the blank corners of the region whose inside face `face` names, as
 * `occt.fabrication.sheetMetal.roundCorners` does: every one of `kind` (`all`, `convex` or `concave`),
 * or only the `corners` listed, `size` across, in `style` `round` or `bevel`. A corner is a point at it,
 * or an edge reference of count 1 naming its edge through the thickness, such as the edge between two
 * of a plate's `walls`, which follows the corner when parameters move it. The faces the corners became are
 * named `rounds`.
 */
export interface DesignSheetRoundCornersFeature extends DesignFeatureBase {
    type: "sheetRoundCorners";
    body: string;
    face: DesignFaceReference;
    size?: DesignNumber;
    kind?: "all" | "convex" | "concave";
    corners?: (DesignPoint | DesignEdgeReference)[];
    style?: "round" | "bevel";
}

/**
 * Stamps forms of one `kind` into the face `face` names, as `occt.fabrication.sheetMetal.form` does:
 * dimples, louvers, bridges or extruded holes at `points`, embosses along the closed outlines or beads
 * along the paths the sketch `profile` draws, each kind with its own sizes. Every new face is named
 * `forms`, and each form's also `<id>.<number>` from 1.
 */
export interface DesignSheetFormFeature extends DesignFeatureBase {
    type: "sheetForm";
    body: string;
    face: DesignFaceReference;
    kind?: "dimple" | "louver" | "bridge" | "extrudedHole" | "emboss" | "bead";
    points?: DesignPoint[];
    profile?: string;
    along?: DesignPoint;
    direction?: "up" | "down";
    length?: DesignNumber;
    width?: DesignNumber;
    height?: DesignNumber;
    depth?: DesignNumber;
    diameter?: DesignNumber;
    draft?: DesignNumber;
    angle?: DesignNumber;
    kerf?: DesignNumber;
    bendRadius?: DesignNumber;
    kFactor?: DesignNumber;
}

/**
 * Presses gussets across the one bend whose faces `across` names, such as `{ "of": "lip", "role":
 * "bend" }`, at each of `positions` along it, as `occt.fabrication.sheetMetal.gusset` does. Every new
 * face is named `forms`, and each gusset's also `<id>.<number>` from 1.
 */
export interface DesignSheetGussetFeature extends DesignFeatureBase {
    type: "sheetGusset";
    body: string;
    across: DesignFaceReference;
    positions: DesignNumber[];
    width?: DesignNumber;
    depth?: DesignNumber;
    bendRadius?: DesignNumber;
}
