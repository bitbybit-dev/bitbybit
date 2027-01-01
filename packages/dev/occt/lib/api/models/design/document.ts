import type { SketchCommand } from "../sketch/sketch";
import type { DesignSketchConstraint } from "./sketch-document";
import type {
    DesignSheetSettings, DesignSheetPlateFeature, DesignSheetContourFeature, DesignSheetLoftFeature, DesignSheetSweepFeature, DesignSheetFlangeFeature,
    DesignSheetHemFeature, DesignSheetBendFeature, DesignSheetLanceFeature, DesignSheetJoinFeature, DesignSheetCloseCornerFeature, DesignSheetRipFeature,
    DesignSheetTabFeature, DesignSheetCutFeature, DesignSheetRoundCornersFeature, DesignSheetFormFeature, DesignSheetGussetFeature,
} from "./sheet-document";
import type { DesignExtrudeFeature, DesignLoftFeature, DesignRevolveFeature, DesignSweepFeature } from "./sweep-document";
import type { DesignFreeformFaceFeature, DesignSubdFeature, DesignSubdThickenFeature } from "./freeform-document";
import type { DesignDecal, DesignMapping, DesignMaps } from "./appearance-document";

/**
 * A number in a design document: a number, or an expression over the document's parameters such as
 * `"width / 2 + 3"`, with `+ - * / ^`, parentheses, the functions `min max abs sqrt sin cos tan asin
 * acos atan atan2 round floor ceil` and the constant `pi`. Angles are in degrees. Comparisons
 * (`< <= > >= == !=`) and `&&`, `||` and `!` give 1 or 0, `if(condition, a, b)` chooses, and quoted
 * text such as `'steel'` compares with text and choice parameters.
 */
export type DesignNumber = number | string;

/**
 * An expression where text is expected, such as `{ "expr": "if(heavy, 'steel', 'aluminium')" }`:
 * where a value is text (a colour, a material, a text or choice parameter's value), a string is
 * taken as it is written, and this is how text is computed instead.
 */
export interface DesignExpression {
    expr: string;
}

/**
 * Text in a design document: a string taken as it is written, or `{ "expr": "..." }` for text an
 * expression over the document's parameters computes.
 */
export type DesignText = string | DesignExpression;

/**
 * Data a document carries for other tools: `extras` is free JSON nothing reads, and `extensions`
 * holds objects under namespaced names such as `"acme.costing"`, which a runner ignores unless the
 * document lists the name in `requires`.
 */
export interface DesignExtensible {
    extras?: unknown;
    extensions?: Record<string, unknown>;
}

/**
 * Text shown to people: one string, or one per language by locale code, such as
 * `{ "en": "Width", "de": "Breite" }`.
 */
export type DesignLabel = string | Record<string, string>;

/**
 * One option of a choice parameter: its `value`, which expressions compare with, and its `label`.
 */
export interface DesignChoiceOption {
    value: string;
    label?: DesignLabel;
}

/**
 * A parameter with its kind and limits. `type` is `number` (the default, `value` a number or an
 * expression), `boolean`, `choice` (`value` one of `options`) or `text` (`value` taken as it is). A
 * choice or text value may be `{ "expr": "..." }`, computed from other parameters.
 * `min`, `max` and `options` are enforced on every value a build uses; `unit`, `step`, `label`,
 * `description` and `group` are for the people and tools that edit it. A number parameter's `unit`
 * is the document's length unit, `deg`, or `none` for a count or a ratio.
 */
export interface DesignParameter extends DesignExtensible {
    value: DesignNumber | boolean | DesignExpression;
    type?: "number" | "boolean" | "choice" | "text";
    unit?: "mm" | "cm" | "m" | "in" | "deg" | "none";
    min?: number;
    max?: number;
    step?: number;
    options?: DesignChoiceOption[];
    label?: DesignLabel;
    description?: DesignLabel;
    group?: string;
}

/**
 * A named set of parameter values, such as one size of a product: each value replaces the
 * parameter's own and is read the same way. A build picks one by `id`; expressions read the chosen id
 * as `configuration`.
 */
export interface DesignConfiguration extends DesignExtensible {
    id: string;
    name?: DesignLabel;
    values: Record<string, DesignNumber | boolean | DesignExpression>;
}

/**
 * A function the document's expressions call by its name, such as
 * `{ "args": ["x", "y"], "expr": "sqrt(x ^ 2 + y ^ 2) / 2" }` called as `reach(width, depth)`.
 * `expr` reads only `args`, the constants and the document's other functions, never a parameter, so
 * a call's value follows from the values it gives alone. Functions may call one another but never
 * themselves, directly or through others, and a call gives exactly as many values as `args` names.
 * A function may not share its name with a parameter, a constant or a built-in function.
 */
export interface DesignFunction extends DesignExtensible {
    args: string[];
    expr: string;
    description?: DesignLabel;
}

/**
 * What every feature may carry besides its own fields: a display `name`, and `suppressed`, which
 * leaves the feature out when true or when its expression is not 0. A suppressed feature that
 * changes a body leaves the body as it was; one that makes a body or a sketch makes none.
 */
export interface DesignFeatureBase extends DesignExtensible {
    id: string;
    name?: string;
    suppressed?: boolean | DesignNumber;
}

/**
 * A point or a vector in a design document, each coordinate a number or an expression.
 */
export type DesignPoint = [DesignNumber, DesignNumber, DesignNumber];

/**
 * A type with every number in it allowed to be an expression instead.
 */
export type DesignExpressions<T> = T extends number
    ? DesignNumber
    : T extends object
        ? { [K in keyof T]: DesignExpressions<T[K]> }
        : T;

/**
 * An exact circle, drawn as one closed edge around `centre`, in the sketch's coordinates, with
 * `radius`. It is a loop by itself, so it is the only command of its pen or loop.
 */
export interface DesignCircleCommand {
    type: "circle";
    id?: string;
    centre: [DesignNumber, DesignNumber];
    radius: DesignNumber;
}

/**
 * An involute spur gear's outline around `centre`, in the sketch's coordinates, as
 * `parts.mechanical.gears.spurGearProfile` draws it: `module` and `teeth` size it, and the other numbers shape
 * the teeth as that method's inputs do, with the same defaults. With `internal` true it draws the
 * teeth of a ring gear instead, pointing in toward `centre` as `parts.mechanical.gears.ringGearProfile` draws
 * them, for the edge of a hole in a larger loop; a ring takes no `profileShift`. It is a loop by
 * itself, so it is the only command of its pen or loop. The faces made of it are named by its id and
 * their part, such as `<sketch>.<id>.tip`, `<sketch>.<id>.flank` and `<sketch>.<id>.root`.
 */
export interface DesignGearCommand {
    type: "gear";
    id?: string;
    internal?: boolean;
    centre: [DesignNumber, DesignNumber];
    module: DesignNumber;
    teeth: DesignNumber;
    pressureAngle?: DesignNumber;
    profileShift?: DesignNumber;
    backlash?: DesignNumber;
    addendum?: DesignNumber;
    dedendum?: DesignNumber;
    rootFillet?: DesignNumber;
    rotation?: DesignNumber;
}

/**
 * An involute rack's outline, in the sketch's coordinates, as `parts.mechanical.gears.rackProfile` draws it:
 * `start` is where the first tooth's middle sits on the pitch line, `angle` turns the rack from
 * running along +x (in degrees), `module` and `teeth` size it, and the other numbers shape the teeth
 * as that method's inputs do, with the same defaults. A gear meshes with its centre its pitch radius
 * from the pitch line. It is a loop by itself, so it is the only command of its pen or loop. The faces
 * made of it are named by its id and their part: `tip`, `flank`, `root`, `back` and `side`.
 */
export interface DesignRackCommand {
    type: "rack";
    id?: string;
    start: [DesignNumber, DesignNumber];
    angle?: DesignNumber;
    module: DesignNumber;
    teeth: DesignNumber;
    pressureAngle?: DesignNumber;
    backlash?: DesignNumber;
    addendum?: DesignNumber;
    dedendum?: DesignNumber;
    rootFillet?: DesignNumber;
    height?: DesignNumber;
}

/**
 * A pen command of a sketch feature: a `sketch.pen` command whose numbers may be expressions, a
 * `circle`, a `gear` or a `rack`.
 */
export type DesignPenCommand = DesignExpressions<SketchCommand> | DesignCircleCommand | DesignGearCommand | DesignRackCommand;

/**
 * One closed outline of a sketch that draws several: where its pen starts and its commands.
 */
export interface DesignLoop {
    start?: [DesignNumber, DesignNumber];
    pen: DesignPenCommand[];
}

/**
 * A coordinate frame: `origin`, the `normal` it faces along and the in-plane `direction` its x axis
 * runs along.
 */
export interface DesignFrame {
    origin: DesignPoint;
    normal: DesignPoint;
    direction: DesignPoint;
}

/**
 * A selector applied to the faces or edges a reference's lineage found: `select` names a
 * `select.faces` or `select.edges` method (`facing`, `extreme`, `ofType`, `nearest`, `bySize` and
 * the others) and the other properties are its inputs, without `shape` and `indexes`. Its numbers and
 * the coordinates of its points take expressions, like any other number in the document.
 */
export interface DesignFilter {
    select: string;
    [input: string]: unknown;
}

/**
 * Which copy a pattern or a mirror made, at one level of copying: the copier's id and the copy's
 * `index` from 1, or `"all"` for every copy and the original.
 */
export interface DesignCopy {
    of: string;
    index: number | "all";
}

/**
 * Faces named by the feature that made them: `of` is that feature's id, `role` what the feature made
 * them as (`start`, `end`, `side`, `round`, `bevel`, `new`, `face`, `inner`, `rim`, `wall`), and
 * `from` the sketch command a side was swept from (`"<sketch id>.<command id>"`), the id of a hole's
 * position, or an imported face's index as text, such as `"2"`. `copy` picks copies a pattern or a
 * mirror made: one `{ of, index }`, or a list with one per level when patterns copy copies; a level
 * the reference does not list means the original there. `filter` narrows what the lineage found and
 * `count`, when given, is how many faces it must leave. `hint`, which tools write and the version
 * leaves out, records what the faces were like, so a build can find them again by likeness when
 * their names are lost.
 */
export interface DesignFaceReference {
    of: string;
    role: string;
    from?: string;
    copy?: DesignCopy | DesignCopy[];
    filter?: DesignFilter;
    count?: number;
    hint?: DesignReferenceHint;
}

/**
 * What a reference's faces were like when a tool last resolved it (`design.withHints`): the body's
 * bounding `box` then, and one entry per face. A build reads it only to find the faces again by
 * likeness when their names are lost.
 */
export interface DesignReferenceHint {
    v: 1;
    box: DesignHintBox;
    faces: DesignFaceHint[];
}

/**
 * A body's bounding box when a hint was written, by its least and greatest corners.
 */
export interface DesignHintBox {
    min: [number, number, number];
    max: [number, number, number];
}

/**
 * One face as a hint records it: its surface `type`, its `area` as a fraction of the body's, its
 * `centre` as fractions of the body's bounding box, its unit `normal`, and the names of the faces next
 * to it, sorted. Fractions keep a hint true when the body grows or shrinks with its parameters.
 */
export interface DesignFaceHint {
    type: string;
    area: number;
    centre: [number, number, number];
    normal: [number, number, number];
    neighbours: string[];
}

/**
 * Edges named by the two sets of faces they lie between, narrowed by `filter` and checked against
 * `count`.
 */
export interface DesignEdgeReference {
    between: [DesignFaceReference, DesignFaceReference];
    filter?: DesignFilter;
    count: number;
}

/**
 * How a feature that makes a solid joins the body it names: added to it, cut from it, or
 * intersected with it.
 */
export type DesignJoin = "add" | "cut" | "intersect";

/**
 * Where a sketch lies: on one of the three planes through the origin, moved `offset` along its
 * normal; on a frame; or on a planar face of a body, placed as a connector is: at `origin`, or the
 * document's origin, met square on with the face's plane, with its x axis along `direction`, which a
 * face facing along a world axis may leave out. On a face, `offset` is how far the sketch stands off
 * it, out of the body, or into it below 0: a boss and a pocket start from a sketch without one.
 */
export type DesignSketchPlacement =
    | { plane: "XY" | "XZ" | "YZ"; offset?: DesignNumber }
    | { frame: DesignFrame }
    | { face: DesignFaceReference; offset?: DesignNumber; origin?: DesignPoint; direction?: DesignPoint };

/**
 * A point of a sketch that no line or arc ends at: `at` is its x and y in the sketch, and its `id`, distinct
 * among the sketch's commands, is what constraints and holes name it by.
 * @beta
 */
export interface DesignSketchPoint {
    id: string;
    at: [DesignNumber, DesignNumber];
}

/**
 * A sketch: pen commands on a placement, or `loops`, closed outlines nested by where they lie, in any
 * order: a loop inside another is a hole in it, a loop inside a hole is a face again, and loops apart
 * from each other make faces of their own. One face with its holes makes a washer or a plate with
 * cut-outs; several faces, such as an opening and the bolt holes round it, are for an extrude, a
 * revolve, a sweep, a loft, a sheet cut or a form, and any other feature refuses them. An outline is
 * closed when it ends with `close` or back at its start; a closed outline is made a face unless
 * `face` is false, and an open one stays a wire. Each command's `id`, distinct across the sketch's
 * loops, names the sides a later feature sweeps from it.
 *
 * With `constraints` the plain numbers of the pens say where the sketch was drawn, and every build
 * moves them to the nearest place where all constraints hold. What is not a plain number stays: an
 * expression, a start left out, the way an `hLine`, a `vLine` or a tangent command runs, and the sizes
 * of corners, gears and racks. A sketch whose constraints cannot hold fails and names them. `guides` are
 * outlines, open or closed, for constraints to go by; nothing is made of them. `points` are places of their
 * own, for constraints to go by and for holes to be drilled at; a sketch may have nothing but points.
 */
export interface DesignSketchFeature extends DesignFeatureBase {
    type: "sketch";
    on: DesignSketchPlacement;
    start?: [DesignNumber, DesignNumber];
    pen?: DesignPenCommand[];
    loops?: DesignLoop[];
    face?: boolean;
    /**
     * Pens that draw helper lines, arcs and circles for the constraints; a build makes nothing of them.
     * @beta
     */
    guides?: DesignLoop[];
    /**
     * Places of their own, for the constraints and for holes: no face or edge is made of them.
     * @beta
     */
    points?: DesignSketchPoint[];
    /**
     * What has to hold between the parts of the sketch: relations, sizes, held points and symmetries.
     * @beta
     */
    constraints?: DesignSketchConstraint[];
}

/**
 * Combines bodies: `body` goes on as the union, the difference or the intersection with `tools`,
 * which are used up. Faces no input owned are named `new`.
 */
export interface DesignBooleanFeature extends DesignFeatureBase {
    type: "boolean";
    operation: "union" | "difference" | "intersection";
    body: string;
    tools: string[];
}

/**
 * Rounds the edges `edges` names on `body`, by one reference or by several in a list, all in one go,
 * so rounds that meet at a corner blend there; the rounds are named `round`.
 */
export interface DesignFilletFeature extends DesignFeatureBase {
    type: "fillet";
    body: string;
    edges: DesignEdgeReference | DesignEdgeReference[];
    radius: DesignNumber;
}

/**
 * Bevels the edges `edges` names on `body`, by one reference or by several in a list, all in one go;
 * the bevels are named `bevel`.
 */
export interface DesignChamferFeature extends DesignFeatureBase {
    type: "chamfer";
    body: string;
    edges: DesignEdgeReference | DesignEdgeReference[];
    distance: DesignNumber;
}

/**
 * Repeats `body` `count` times, the original included, `spacing` apart along `direction`, and
 * fuses the copies. Copy `i` (from 1) keeps its faces' names, picked with `copy`.
 *
 * With `features` it repeats only what those features did to the body: what they added is added
 * again at each place, what they cut away is cut again and their holes are drilled again, in the order
 * they are listed. They are earlier `extrude`, `revolve`, `sweep`, `loft`, `boss`, `pocket` and `hole`
 * features of the same body, not moved since, or patterns and mirrors that name `features` themselves: a feature and its row repeated
 * together make a grid. A change to one of them changes its copies.
 */
export interface DesignLinearPatternFeature extends DesignFeatureBase {
    type: "linearPattern";
    body: string;
    features?: string[];
    direction: DesignPoint;
    spacing: DesignNumber;
    count: DesignNumber;
}

/**
 * Repeats `body` `count` times, the original included, turned evenly through `angle` degrees (360
 * by default) about `axis`, and fuses the copies. Copies are picked with `copy`, and `features` repeats
 * only what those features did, as for `linearPattern`.
 */
export interface DesignPolarPatternFeature extends DesignFeatureBase {
    type: "polarPattern";
    body: string;
    features?: string[];
    axis: DesignAxis;
    count: DesignNumber;
    angle?: DesignNumber;
}

/**
 * The plane a mirror feature mirrors across: it goes through `origin` and faces `normal`.
 */
export interface DesignMirrorPlane {
    origin: DesignPoint;
    normal: DesignPoint;
}

/**
 * Mirrors `body` across the plane through `origin` facing `normal` and fuses the mirror image with
 * it, unless `keepOriginal` is false. The image is copy 1. With `features` it mirrors only what those
 * features did, as for `linearPattern`, and always keeps the originals.
 */
export interface DesignMirrorFeature extends DesignFeatureBase {
    type: "mirror";
    body: string;
    features?: string[];
    plane: DesignMirrorPlane;
    keepOriginal?: boolean;
}

/**
 * Moves `body` as one rigid piece: it turns `rotate` degrees about X, then Y, then Z, each about an
 * axis through `pivot` (the origin when it is left out), and then shifts by `translate`. The body
 * keeps its faces and their names, so references made before the move still find them.
 */
export interface DesignTransformFeature extends DesignFeatureBase {
    type: "transform";
    body: string;
    translate?: DesignPoint;
    rotate?: DesignPoint;
    pivot?: DesignPoint;
}

/**
 * How a push or pull moves its face: `extrude` sweeps one flat face straight along its normal and adds
 * the swept solid to the body or cuts it away, whatever the faces around it do; `offset` moves the
 * faces themselves, flat or curved, and the faces around them stretch along their own surfaces to
 * follow.
 */
export type DesignPushPullMode = "extrude" | "offset";

/**
 * Pushes or pulls the face `face` names along its outward normal by `distance`: out of the body when it
 * is above 0, into it when it is below. With `mode` `extrude`, the default, one flat face is swept
 * straight, as an extrude from the face would be, and the faces it sweeps out are named `side`. With
 * `offset` the faces themselves move and the faces around them follow, as Press Pull and Move Face do
 * in other CAD tools, so curved faces move as flat ones do; with a `count` the reference may name
 * several faces, which all move. Either way the moved faces keep their names and are also named `end`;
 * every other face keeps its names.
 */
export interface DesignPushPullFeature extends DesignFeatureBase {
    type: "pushPull";
    body: string;
    face: DesignFaceReference;
    distance: DesignNumber;
    mode?: DesignPushPullMode;
}

/**
 * Removes the faces `faces` names from `body`, by one reference or by several in a list, each with its
 * `count`, and closes the gap by extending the faces around them, as Delete Face does in other CAD
 * tools: a hole's wall removed fills the hole, a round removed sharpens its edge back. Every face that
 * stays keeps its names.
 */
export interface DesignRemoveFacesFeature extends DesignFeatureBase {
    type: "removeFaces";
    body: string;
    faces: DesignFaceReference | DesignFaceReference[];
}

/**
 * The corners of the walls a shell adds: `round`, each point as far from the body as the walls are
 * thick, or `sharp`, the walls carried on until they meet.
 */
export type DesignShellCorners = "round" | "sharp";

/**
 * Hollows `body` into walls `thickness` thick, inward, or outward when it is negative, leaving open
 * the faces `open` names, by one reference or by several in a list, each with its `count`. The open
 * faces become the `rim` and the walls offset from the others are named `inner`. `corners` is `round`
 * by default; it shows where walls grow away from a corner, as on the outside of an outward shell.
 */
export interface DesignShellFeature extends DesignFeatureBase {
    type: "shell";
    body: string;
    thickness: DesignNumber;
    open: DesignFaceReference | DesignFaceReference[];
    corners?: DesignShellCorners;
}

/**
 * Where holes start: on a flat face of the body, on one of the three planes through the origin, moved
 * `offset` along its normal, on a frame, such as one across a shaft, or at the points of an earlier
 * `sketch`: at all of its `points`, or only at those listed here by their ids. A hole on a face, or on a sketch
 * without an `offset` on a face of the body that has not moved since, opens its mouth clear of the body; any
 * other leaves what stands on its other side.
 * @beta
 */
export type DesignHolePlacement =
    | DesignFaceReference
    | { plane: "XY" | "XZ" | "YZ"; offset?: DesignNumber }
    | { frame: DesignFrame }
    | { sketch: string; points?: string[] };

/**
 * A hole's position where the holes start, with the `id` a reference names its walls by: x and y as a
 * sketch there reads them.
 */
export interface DesignHolePosition {
    id: string;
    x: DesignNumber;
    y: DesignNumber;
}

/**
 * A hole sized by the screw it takes, by `standard`: `iso` (the default), whose `size` is a metric
 * thread from `"M1.6"` to `"M24"`, or `ansi`, whose `size` is a Unified inch thread from `"#0"` to
 * `"1"`, coarse or `series` `"UNF"` fine (text, or `{ "expr" }` so a parameter can choose it). `fit`
 * is `close`, `normal` (the default) or `loose` for a clearance hole after ISO 273 or ASME B18.2.8,
 * or `tapped` for a threaded hole at the thread's nominal diameter, whose walls are also named
 * `thread`; and `head` `socket` for the counterbore a socket head cap screw takes: DIN 974-1's, its
 * head height plus half a millimetre deep, or the inch one, its head height plus 0.02 inch deep; or
 * `flat` for the countersink a flat head screw sits flush in, as wide as its head and at its angle: 90
 * degrees for ISO 10642, 82 for ASME B18.3. The hole is sized in the document's unit.
 */
export interface DesignHoleFastener {
    standard?: "iso" | "ansi";
    size: DesignText;
    series?: "UNC" | "UNF";
    fit?: "close" | "normal" | "loose" | "tapped";
    head?: "socket" | "flat";
}

/**
 * The wider, flat-bottomed mouth of a hole: `diameter` across and `depth` deep from where the hole starts.
 */
export interface DesignCounterbore {
    diameter: DesignNumber;
    depth: DesignNumber;
}

/**
 * The cone a hole narrows through at its mouth: `diameter` across where the hole starts, its sides
 * `angle` degrees apart.
 */
export interface DesignCountersink {
    diameter: DesignNumber;
    angle: DesignNumber;
}

/**
 * Drills holes into `body` from where `on` says, against its normal: from a flat face, a plane or a
 * frame, at the points `at`, which are x and y there as a sketch reads them (`origin` and `direction` as
 * for a sketch on a face, and only for a face), or from a sketch, at the sketch's own points and so without
 * `at`. `flip` drills along the normal of a plane, a frame or a sketch.
 * The hole is `diameter` across, or sized by the screw `fastener` names. `depth` 0, the default,
 * drills through; `tipAngle` gives the bottom a drill point. A `counterbore` or a `countersink`
 * widens each mouth. Every hole's faces are named `wall`, and a hole whose position has an id, as
 * `{ "id": "left", "x": -10, "y": 0 }`, also `wall` with that id, which a reference names it by; a
 * position is never named by where it comes in `at`. At a sketch's point the wall has the point's id.
 */
export interface DesignHoleFeature extends DesignFeatureBase {
    type: "hole";
    body: string;
    on: DesignHolePlacement;
    origin?: DesignPoint;
    direction?: DesignPoint;
    flip?: boolean;
    at?: (DesignHolePosition | [DesignNumber, DesignNumber])[];
    diameter?: DesignNumber;
    fastener?: DesignHoleFastener;
    depth?: DesignNumber;
    tipAngle?: DesignNumber;
    counterbore?: DesignCounterbore;
    countersink?: DesignCountersink;
}

/**
 * Raises a sketch drawn on a face of `body` out of that face: `distance` along the sketch's normal,
 * or `until` the face a reference names. Its walls are named `side` (from each sketch command) and
 * its top `end`.
 */
export interface DesignBossFeature extends DesignFeatureBase {
    type: "boss";
    profile: string;
    body: string;
    distance?: DesignNumber;
    until?: DesignFaceReference;
}

/**
 * Sinks a sketch drawn on a face of `body` into it: `distance` deep, `until` the face a reference
 * names, or `through` the whole body. Its walls are named `side` (from each sketch command) and its
 * floor `end`.
 */
export interface DesignPocketFeature extends DesignFeatureBase {
    type: "pocket";
    profile: string;
    body: string;
    distance?: DesignNumber;
    until?: DesignFaceReference;
    through?: boolean;
}

/**
 * What every machining feature shares: it cuts into `body` at the cylindrical face `on` names, a
 * shaft's outside or a bore's wall, sized by that face's diameter in the document's unit, and tells
 * a shaft from a bore by which way the face looks. Along the face's axis it starts `at` from the face's start end: the axis
 * points along the world axis it is nearest to, positive, and the start end is the one it points
 * away from; `flip` starts from the other end and machines the other way. The faces the cut makes are
 * named by the feature's own role, such as `keyway`.
 */
export interface DesignMachiningFeatureBase extends DesignFeatureBase {
    body: string;
    on: DesignFaceReference;
    at?: DesignNumber;
    flip?: boolean;
}

/**
 * Cuts a keyway sized for the face's diameter by `standard`, DIN 6885 (`din`, the default) or the
 * inch ANSI B17.1 (`ansi`), `length` long: into a shaft, or through a hub's bore, where it ends where
 * `at` and `length` say. `angle` turns it about the axis, in degrees
 * right-handed about the axis's positive direction whichever end `flip` starts from, from the side
 * the world's x axis points to (or y, for an axis along x). Its faces are named `keyway`.
 */
export interface DesignKeywayFeature extends DesignMachiningFeatureBase {
    type: "keyway";
    standard?: "din" | "ansi";
    length: DesignNumber;
    angle?: DesignNumber;
}

/**
 * Grinds a flat `depth` into a shaft, `length` long, so a set screw has a face to bite on. `angle`
 * turns it about the axis as for a keyway. Its faces are named `flat`.
 */
export interface DesignFlatFeature extends DesignMachiningFeatureBase {
    type: "flat";
    length: DesignNumber;
    depth: DesignNumber;
    angle?: DesignNumber;
}

/**
 * Cuts the groove a retaining ring sits in, sized for the face's diameter, at `at`, by `standard`:
 * the DIN 471 groove on a shaft or the DIN 472 groove in a bore (`din`, the default), or the groove
 * of an inch tapered ring (`ansi`). Its faces are named `groove`.
 */
export interface DesignRingGrooveFeature extends DesignMachiningFeatureBase {
    type: "ringGroove";
    standard?: "din" | "ansi";
}

/**
 * Knurls a shaft over `length`: `straight` ridges along it (the default), ridges leaning `left` or
 * `right`, or a `diamond` crosshatch. By `standard`, the ridges are DIN 82's, `pitch` apart in
 * millimetres as the standard names it (`din`, the default), or ASME B94.6's, `diametralPitch` to
 * the inch of diameter (`ansi`). Its faces are named `knurl`.
 */
export interface DesignKnurlFeature extends DesignMachiningFeatureBase {
    type: "knurl";
    standard?: "din" | "ansi";
    length: DesignNumber;
    pitch?: DesignNumber;
    diametralPitch?: DesignNumber;
    pattern?: "straight" | "left" | "right" | "diamond";
}

/**
 * Cuts involute spline teeth into a bore over exactly `length` from `at`, a hub a splined shaft
 * slides into, by `standard`. DIN 5480 (`din`, the default) takes the teeth's `module` and the
 * shaft's reference `diameter`, both in millimetres as the standard names them (25 and 1.25 in
 * W 25 x 1.25) whatever the document's unit; ANSI B92.1 (`ansi`) takes the `pitch`, such as `"16/32"`, and the
 * number of `teeth`. With `diameter` or `teeth` left out the spline is the one whose hub teeth end on
 * the bore; a bore wider than the hub's tips is refused. Its faces are named `spline`.
 */
export interface DesignSplineFeature extends DesignMachiningFeatureBase {
    type: "spline";
    standard?: "din" | "ansi";
    length: DesignNumber;
    module?: DesignNumber;
    diameter?: DesignNumber;
    pitch?: DesignText;
    teeth?: DesignNumber;
}

/**
 * Models a thread over `length`: outside on a shaft of the size's diameter, or inside a bore drilled
 * for the size's tap. By `standard`, it is an ISO metric thread (`iso`, the default) of `size` such
 * as `M8`, at `pitch` or the size's coarse pitch; or a Unified inch thread (`ansi`) of `size` such as
 * `1/4`, in `series` `UNC` (the default) or `UNF`, or at `threadsPerInch`. `size` is found from the
 * face's diameter when left out. A bore at a size's nominal diameter, as a tapped `hole` is drawn, is
 * refused: drill it to the tap drill to model its thread. Its faces are named `thread`.
 */
export interface DesignThreadFeature extends DesignMachiningFeatureBase {
    type: "thread";
    standard?: "iso" | "ansi";
    length: DesignNumber;
    size?: DesignText;
    pitch?: DesignNumber;
    series?: "UNC" | "UNF";
    threadsPerInch?: DesignNumber;
}

/**
 * Starts a body from one of the document's `assets`: BREP as text (`brep`) or binary
 * (`brep-binary`), STEP or IGES, read from the media type or the file extension when `format` is
 * left out. The shape is taken as the file has it, or with `child` only the shape at that position,
 * from 0, of the compound the file holds, such as one part of the shapes file `design.fromStep`
 * writes; a build reads such a file once for all the features that take a child of it. STEP and
 * IGES are scaled from the file's own unit into the document's; BREP keeps its numbers. Its faces
 * are named `face`, and `face` with their index from 0.
 */
export interface DesignImportFeature extends DesignFeatureBase {
    type: "import";
    asset: string;
    format?: "brep" | "brep-binary" | "step" | "iges";
    child?: number;
}

/**
 * Runs any operation of this package by its dotted path with the kernel first, such as
 * `"occt.operations.offset"`, with `params` as its inputs. In `params`, `{ "body": "<id>" }` passes a
 * body's shape and `{ "expr": "<expression>" }` what its expression gives, a number or text such as a
 * choice parameter's `"M8"`. With `body` the result goes on as that body, otherwise it starts a body
 * named by the feature's id. An operation with a roles twin (`...WithRoles`) names its faces by
 * those roles. One with a history twin (`...WithHistory`) given bodies keeps the names of the faces
 * it carries through, names faces made of edges `round`, `bevel` or `side`, and its first and last
 * `start` and `end`; every other face is `face`. A list of shapes makes their compound. An operation
 * whose inputs take a `unit` of length, such as a standard part, takes the document's when `params`
 * leave it out, and refuses another.
 */
export interface DesignOperationFeature extends DesignFeatureBase {
    type: "operation";
    operation: string;
    params: Record<string, unknown>;
    body?: string;
}

/**
 * Runs a script on the document's geometry: the code of the asset `script` names, pinned by its
 * SHA-256, takes `params` as an operation does (`{ "body": "<id>" }` passes a body's shape and
 * `{ "expr": "<expression>" }` a number), and `{ "faces": <face reference> }` and
 * `{ "edges": <edge reference> }` pass the indexes a reference finds on the body it names. It
 * returns a shape and the roles its faces take, such as `{ shape, roles: { tooth: [3, 4] } }`, which
 * name those faces as other features' roles do; every other face is named `face`. With `body` the
 * result goes on as that body, otherwise it starts a body named by the feature's id. A kernel runs
 * no code: a build lists the feature under `pending`, and the caller that runs the script builds
 * again with its outcome.
 */
export interface DesignScriptFeature extends DesignFeatureBase {
    type: "script";
    script: string;
    params?: Record<string, unknown>;
    body?: string;
}

/**
 * One feature of a design document.
 */
export type DesignFeature =
    | DesignSketchFeature
    | DesignExtrudeFeature
    | DesignRevolveFeature
    | DesignBooleanFeature
    | DesignFilletFeature
    | DesignChamferFeature
    | DesignLinearPatternFeature
    | DesignPolarPatternFeature
    | DesignMirrorFeature
    | DesignTransformFeature
    | DesignPushPullFeature
    | DesignRemoveFacesFeature
    | DesignFreeformFaceFeature
    | DesignSubdFeature
    | DesignSubdThickenFeature
    | DesignSweepFeature
    | DesignLoftFeature
    | DesignShellFeature
    | DesignHoleFeature
    | DesignBossFeature
    | DesignPocketFeature
    | DesignKeywayFeature
    | DesignFlatFeature
    | DesignRingGrooveFeature
    | DesignKnurlFeature
    | DesignSplineFeature
    | DesignThreadFeature
    | DesignImportFeature
    | DesignOperationFeature
    | DesignScriptFeature
    | DesignSheetPlateFeature
    | DesignSheetContourFeature
    | DesignSheetLoftFeature
    | DesignSheetSweepFeature
    | DesignSheetFlangeFeature
    | DesignSheetHemFeature
    | DesignSheetBendFeature
    | DesignSheetLanceFeature
    | DesignSheetJoinFeature
    | DesignSheetCloseCornerFeature
    | DesignSheetRipFeature
    | DesignSheetTabFeature
    | DesignSheetCutFeature
    | DesignSheetRoundCornersFeature
    | DesignSheetFormFeature
    | DesignSheetGussetFeature;

/**
 * How a part or a material looks: `color` as `#rrggbb`, and `metallic`, `roughness` and `opacity`
 * from 0 to 1. `emissive` is the colour the surface gives off, as `#rrggbb`, and `emissiveStrength`
 * how strongly, from 0, 1 when left out. `edgeColor` is the colour of its edges as `#rrggbb`. A colour
 * may be `{ "expr": "..." }`, computed from the parameters. `maps` are the images the faces draw,
 * laid on them as `mapping` says, `auto` when it is left out. On a part, `faces` colours the faces a
 * reference names and `edges` the edges one names, so the colour follows them through rebuilds; a
 * material has neither, since it has no body to name them on.
 */
export interface DesignAppearance {
    color?: DesignText;
    metallic?: DesignNumber;
    roughness?: DesignNumber;
    opacity?: DesignNumber;
    emissive?: DesignText;
    emissiveStrength?: DesignNumber;
    edgeColor?: DesignText;
    /**
     * The images the faces draw.
     * @beta
     */
    maps?: DesignMaps;
    /**
     * How the images are laid on the faces.
     * @beta
     */
    mapping?: DesignMapping;
    faces?: DesignFaceAppearance[];
    edges?: DesignEdgeAppearance[];
    /**
     * Images laid on faces of the part like stickers.
     * @beta
     */
    decals?: DesignDecal[];
}

/**
 * The colour of the edges a reference names, as `#rrggbb`, over the edge colour of their part.
 */
export interface DesignEdgeAppearance {
    edges: DesignEdgeReference;
    color?: DesignText;
}

/**
 * How the faces a reference names look, over the appearance of their part. With `material`, the id
 * of one of the document's materials or `{ "expr": "..." }` that gives one, the faces wear that
 * material's appearance in place of the part's, as a paint or a veneer does, with the entry's own
 * values over it; it changes how they look, not what the part is made of.
 */
export interface DesignFaceAppearance {
    faces: DesignFaceReference;
    /**
     * The material whose appearance the faces wear.
     * @beta
     */
    material?: DesignText;
    color?: DesignText;
    metallic?: DesignNumber;
    roughness?: DesignNumber;
    opacity?: DesignNumber;
    emissive?: DesignText;
    emissiveStrength?: DesignNumber;
    /**
     * The images the faces draw.
     * @beta
     */
    maps?: DesignMaps;
    /**
     * How the images are laid on the faces.
     * @beta
     */
    mapping?: DesignMapping;
}

/**
 * A value of a property: text, in which each `{expression}` is replaced by its value (`{{` and `}}`
 * write braces), a number, a boolean, or `{ "expr": "..." }` for a computed number.
 */
export type DesignPropertyValue = string | number | boolean | DesignExpression;

/**
 * Properties of a part, a material or an assembly by name. The names `partNumber`, `description`,
 * `finish` and `unitOfMeasure` mean what they say to the bill of materials, and the STEP export
 * writes every property of a part or an assembly as a user-defined property of its product.
 * `bomTreatment` is reserved for a later version of the format. Any other name is free, and a dotted
 * prefix such as `acme.costCentre` keeps a tool's names apart; revisions and suppliers belong to the
 * systems that manage them.
 */
export type DesignProperties = Record<string, DesignPropertyValue>;

/**
 * A material: what it is made of, as a bill of materials and the mass need it. `density` is in
 * kilograms per cubic metre; `standard` names the grade, such as `EN AW-6061`. A `sheet` block makes
 * it a gauge, the sheet settings a feature that starts a sheet body takes by naming it.
 */
export interface DesignMaterial extends DesignExtensible {
    id: string;
    name?: string;
    density?: DesignNumber;
    standard?: string;
    appearance?: DesignAppearance;
    properties?: DesignProperties;
    sheet?: DesignSheetSettings;
}

/**
 * A product the document makes: the body it is, under a stable `id` that renaming keeps, with its
 * material, appearance and properties. A body no part names is construction geometry. `material` is
 * the id of one of the document's materials, or `{ "expr": "..." }` that gives one, so a parameter
 * can choose it.
 */
export interface DesignPart extends DesignExtensible {
    id: string;
    name?: string;
    body: string;
    material?: DesignText;
    appearance?: DesignAppearance;
    properties?: DesignProperties;
    connectors?: DesignConnector[];
}

/**
 * A named frame on a part, where an assembly fastens it to another: on the one flat face `on` names,
 * facing out of it, with its x axis along `direction` laid into the face. Its origin is where
 * `origin`, or the document's origin when it is left out, meets the face's plane square on, so it
 * stays on the face when a parameter moves the face; or where the axis of the cylindrical face
 * `axis` names crosses the face, such as a hole's wall; or the centre of the circular edge `centre`
 * names, met square on. An `axis` that names the walls of a hole with no `from` makes a set: one
 * connector per position of the hole, named `<id>.<position id>`, which a component's `replicate`
 * places on. `direction` may be left out on a face facing along a world axis (it is then X, or Y on a
 * face facing along X), and is needed on any other. It follows the face through rebuilds as
 * references do.
 */
export interface DesignConnector extends DesignExtensible {
    id: string;
    on: DesignFaceReference;
    origin?: DesignPoint;
    axis?: DesignFaceReference;
    centre?: DesignEdgeReference;
    direction?: DesignPoint;
}

/**
 * A file the document uses, such as a STEP model it imports: where it is, `uri` relative to the
 * document's own location in the store that keeps it (an absolute URL is allowed), and the SHA-256
 * of its bytes, which an asset an import reads must carry, so the document's version pins the
 * geometry it reads and a changed file is refused. `mediaType` names the format; for OCCT's BREP it
 * records the format version, such as `model/vnd.occt.brep; version=3`.
 */
export interface DesignAsset extends DesignExtensible {
    id: string;
    uri: string;
    sha256?: string;
    mediaType?: string;
}

/**
 * The units the document's numbers are in. Geometry is built from the numbers as they are; exports
 * and masses read the units. Angles are in degrees. Every document an assembly places is in the
 * assembly's length unit, so one build is in one unit.
 */
export interface DesignUnits {
    length?: "mm" | "cm" | "m" | "in";
    angle?: "deg";
}

/**
 * What the document is and who made it, outside its version. `revision` is the id the store that
 * keeps the document gave this revision of it, which a component may pin as its source's `version`.
 */
export interface DesignMeta {
    name?: string;
    description?: string;
    authors?: string[];
    license?: string;
    generator?: string;
    revision?: string;
}

/**
 * The major version of each kernel API a document's `operation` features were written against, by
 * kernel name. Left out, the operations mean what the runner's own API version gives them.
 */
export interface DesignApis {
    occt?: 1;
}

/**
 * A parametric part model as data: named `parameters` and `configurations`, `functions` its
 * expressions call, an ordered list of
 * `features` that build bodies, and the `parts` they are (every body that is not used up, when left
 * out). `id` is a UUID that stays with the document for life; `units` default to millimetres and
 * `up` to `y`; `apis` records the kernel API its operations were written against; `sheet` holds the
 * defaults of every sheet body its features start.
 */
export interface DesignPartDocument extends DesignExtensible {
    $schema?: string;
    schemaVersion: 1;
    kind?: "part";
    id?: string;
    units?: DesignUnits;
    up?: "y" | "z";
    meta?: DesignMeta;
    requires?: string[];
    apis?: DesignApis;
    parameters?: Record<string, DesignNumber | boolean | DesignParameter>;
    configurations?: DesignConfiguration[];
    functions?: Record<string, DesignFunction>;
    sheet?: DesignSheetSettings;
    features: DesignFeature[];
    parts?: DesignPart[];
    materials?: DesignMaterial[];
    assets?: DesignAsset[];
}

/**
 * Where a component comes from: the `id` of a document given to the build beside this one, the
 * `part` of it when it is a part document (an assembly document is placed whole), its
 * `configuration`, and `parameters` replacing its values, each read by the kind of parameter it
 * sets: for a number or boolean parameter, a number, a boolean or an expression over this assembly's
 * parameters; for a text or choice parameter, text as it is written, or `{ "expr": "..." }` for text
 * this assembly's parameters compute. `version`, when given, pins the source: the document's
 * version (`design.versionOf`, the SHA-256 of its canonical JSON without what only editors and tools
 * read) or the store revision in its `meta.revision`. A document with other contents is refused, and
 * when several versions of one document are given, a component without a `version` is refused too.
 */
export interface DesignComponentSource {
    document: string;
    version?: string;
    part?: string;
    configuration?: string;
    parameters?: Record<string, DesignNumber | boolean | DesignExpression>;
}

/**
 * Which of a joint's values may move: none for `fastened`, the angle for `revolute`, the offset for
 * `slider`, both for `cylindrical`, `x`, `y` and the angle for `planar`, and `turnX`, `turnY` and
 * `turnZ` for `ball`. An angle or offset that may not move is still applied.
 * @beta
 */
export type DesignJointType = "fastened" | "revolute" | "slider" | "cylindrical" | "planar" | "ball";

/**
 * How far the values a joint lets move may go, each as `[least, most]`: the angle in degrees, the
 * offset, `x` and `y` in the document's length unit. `swing` is the most a ball joint may turn
 * altogether, from 0 to 180 degrees. A value outside its limits is refused.
 */
export interface DesignJointLimits {
    angle?: [DesignNumber, DesignNumber];
    offset?: [DesignNumber, DesignNumber];
    x?: [DesignNumber, DesignNumber];
    y?: [DesignNumber, DesignNumber];
    swing?: DesignNumber;
}

/**
 * One connector of a component: the `id` of the component and the id of its `connector`.
 */
export interface DesignComponentConnector {
    component: string;
    connector: string;
}

/**
 * What a joint holds its component against: a connector of another component, or a frame.
 */
export type DesignJointTarget = DesignComponentConnector | { frame: DesignFrame };

/**
 * A joint of an assembly: it places `component` by one of its `connector`s against a connector of
 * another component or against a `frame`, the two faces meeting and facing each other with their x
 * axes along each other. `flip` makes them face the same way, `angle` turns the component about the
 * shared axis in degrees, and `offset` moves it along that axis, away from the face it meets. A
 * planar joint also slides it across the face, by `x` along the x axis of what it meets and by `y`.
 * A ball joint turns it any way about the point where they meet: `turnX`, `turnY` and `turnZ` are one
 * turn, about the direction the three make there, by as many degrees as that is long. The `type` says
 * which of them may move, within `limits`. A part component's connectors are its part's; a
 * sub-assembly's are the ones its document publishes.
 *
 * With `closesLoop` the joint places nothing: it holds two components together that other joints
 * move, as the last pin of a linkage does. What it lets move follows from the loop, so it takes
 * neither such a value nor limits. `passive` marks the joints that give way for the loops to close:
 * their values are where the search starts, and the others keep theirs as far as the loops let them.
 */
export interface DesignJoint extends DesignExtensible {
    id: string;
    type: DesignJointType;
    component: string;
    connector: string;
    to: DesignJointTarget;
    flip?: boolean;
    angle?: DesignNumber;
    offset?: DesignNumber;
    x?: DesignNumber;
    y?: DesignNumber;
    turnX?: DesignNumber;
    turnY?: DesignNumber;
    turnZ?: DesignNumber;
    limits?: DesignJointLimits;
    closesLoop?: boolean;
    passive?: boolean;
}

/**
 * How a component is placed once on every member of a connector set: its own `connector` fastened,
 * as a fastened joint would, to each connector of the set `to.connector` names on `to.component`,
 * such as a bolt on every hole of a flange, with the joint's `flip`, `angle` and `offset`. A
 * `to.connector` that names one connector places one occurrence.
 */
export interface DesignReplicate {
    connector: string;
    to: DesignComponentConnector;
    flip?: boolean;
    angle?: DesignNumber;
    offset?: DesignNumber;
}

/**
 * An axis through `origin` along `direction`, in the coordinates of the document that names it.
 */
export interface DesignAxis {
    origin: DesignPoint;
    direction: DesignPoint;
}

/**
 * Copies of a component turned about `axis`, spaced as a polar pattern feature spaces its copies:
 * `count` occurrences through `angle` degrees (360 by default), a whole turn shared out evenly and
 * a part of one with both ends included, the first turned `start` degrees (0 by default) from where
 * the component is placed. The axis is in the assembly's own coordinates.
 */
export interface DesignPolarComponentPattern {
    axis: DesignAxis;
    count: DesignNumber;
    angle?: DesignNumber;
    start?: DesignNumber;
}

/**
 * Copies of a component turned about `axis` and moved along it, as the treads of a spiral stair or
 * the flights of a screw conveyor: `count` occurrences, each turned `angle` degrees about the axis and
 * moved `rise` along its direction from the one before, the first turned `start` degrees (0 by
 * default) from where the component is placed. A negative `rise` moves against the direction, and a
 * negative `angle` turns the other way; with more than one copy they are not both 0. The axis is in
 * the assembly's own coordinates.
 */
export interface DesignHelicalComponentPattern {
    axis: DesignAxis;
    count: DesignNumber;
    angle: DesignNumber;
    rise: DesignNumber;
    start?: DesignNumber;
}

/**
 * Copies of a component moved along `direction`: `count` occurrences, each `spacing` further on than
 * the one before, the first where the component is placed.
 */
export interface DesignLinearComponentPattern {
    direction: DesignPoint;
    spacing: DesignNumber;
    count: DesignNumber;
}

/**
 * How a component is placed several times: copies turned about an axis (`polar`), turned about an
 * axis and moved along it (`helical`), or moved along a direction (`linear`), each counted in the
 * bill of materials and named `<id>.<n>` from 1.
 */
export type DesignComponentPattern = { polar: DesignPolarComponentPattern } | { helical: DesignHelicalComponentPattern } | { linear: DesignLinearComponentPattern };

/**
 * One placed occurrence of a part or of another assembly: its `source`, and where it goes, `at` a
 * frame (its own origin, X and Z axes moved onto the frame's origin, direction and normal), by the
 * joint that moves it, or where its source has it when neither places it. `replicate` places it
 * instead once on every member of a connector set, each occurrence named `<id>.<member>` and
 * counted in the bill of materials. `pattern` places copies of it where it is placed, turned about
 * an axis or moved along a direction, each occurrence named `<id>.<number>` from 1; a patterned
 * component is not moved by a joint, joined to or published. `suppressed` leaves it out, and
 * `properties` describe this occurrence, such as a position code.
 */
export interface DesignComponent extends DesignExtensible {
    id: string;
    name?: string;
    source: DesignComponentSource;
    at?: DesignFrame;
    replicate?: DesignReplicate;
    pattern?: DesignComponentPattern;
    suppressed?: boolean | DesignNumber;
    properties?: DesignProperties;
}

/**
 * An assembly as data: named `parameters` and `configurations`, `functions` its expressions call,
 * the `components` that place parts
 * and other assemblies, each built from a document given to the build with values this assembly's
 * parameters can drive, the `joints` that place them against each other, and the `connectors` it
 * publishes for the assemblies that place it, and its own `properties`, such as its part number,
 * evaluated over its parameters. Each component is moved by at most one joint; one that closes a loop
 * comes on top and says so.
 */
export interface DesignAssemblyDocument extends DesignExtensible {
    $schema?: string;
    schemaVersion: 1;
    kind: "assembly";
    id?: string;
    units?: DesignUnits;
    up?: "y" | "z";
    meta?: DesignMeta;
    requires?: string[];
    parameters?: Record<string, DesignNumber | boolean | DesignParameter>;
    configurations?: DesignConfiguration[];
    functions?: Record<string, DesignFunction>;
    components: DesignComponent[];
    joints?: DesignJoint[];
    connectors?: DesignAssemblyConnector[];
    properties?: DesignProperties;
}

/**
 * A connector an assembly publishes, so an assembly that places it can join it and join to it:
 * under its own `id`, the `connector` of one of its `component`s, which may be a connector another
 * sub-assembly publishes. Only published connectors are seen from outside, so the components inside
 * can change without breaking the assemblies that use it.
 */
export interface DesignAssemblyConnector extends DesignExtensible {
    id: string;
    component: string;
    connector: string;
}

/**
 * A design document: a part document, which builds parts from features, or an assembly document,
 * which places parts and other assemblies.
 */
export type DesignDocument = DesignPartDocument | DesignAssemblyDocument;
