import type { Base } from "@bitbybit-dev/base";
import type { SceneControlRest, SceneControlUpdate } from "./scene-controls-types";
import type { SceneGizmoOptions } from "./scene-gizmo-types";

/**
 * A number worth stopping at, such as a standard size. The grip is drawn to it.
 * @beta Fields may be added.
 */
export interface SceneControlMark {
    /** The number. */
    value: number;
    /** What to say when the grip stands on it, such as `Most chosen`. */
    note?: string | undefined;
}

/**
 * A rail that measures: the number is the distance from a point along a direction, as a width or a
 * height is.
 * @beta Fields may be added.
 */
export interface SceneRailMeasure {
    /** The place of the number 0, or the middle of the size when `centered` is on. */
    from: Base.Point3;
    /** The way the number grows; its length does not matter. */
    direction: Base.Vector3;
    /** How many scene units one unit of the number is, 1 when left out: 0.01 for centimeters in a scene of meters. */
    scale?: number | undefined;
    /** Whether the size spreads to both sides of `from`, with a grip at each end. */
    centered?: boolean | undefined;
    /** The way the tick marks point; square to the rail when left out. */
    ticks?: Base.Vector3 | undefined;
    /** The way the rail faces. It fades when that is away from the viewer; without it the rail always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * A rail between two places, for numbers that are no distance, such as a percentage.
 * @beta Fields may be added.
 */
export interface SceneRailSpan {
    /** The place of the lowest number. */
    start: Base.Point3;
    /** The place of the highest number. */
    end: Base.Point3;
    /** The way the tick marks point; square to the rail when left out. */
    ticks?: Base.Vector3 | undefined;
    /** The way the rail faces. It fades when that is away from the viewer; without it the rail always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * A rail that follows a line through points, such as an edge or a wire of a model. The number is the
 * length along it from the first point. Leave out the `max` of the value to let it go as far as the
 * line does; a higher one ends there too.
 * @beta Fields may be added.
 */
export interface SceneRailPath {
    /** The points in order. The kernels give them for their edges and wires. */
    points: readonly Base.Point3[];
    /** Whether the last point leads back to the first. A number from 0 that may reach the whole length then has no ends, and one that is `stretched` never has. */
    closed?: boolean | undefined;
    /** How many scene units one unit of the number is, above 0; 1 when left out: 0.01 for centimeters in a scene of meters. */
    scale?: number | undefined;
    /** Whether the lowest number stands at the start and the highest at the end however long the line is, as a percentage does. `scale` is then not used. */
    stretched?: boolean | undefined;
    /** The way the tick marks point; away from the bend when left out. */
    ticks?: Base.Vector3 | undefined;
    /** The way the rail faces. It fades when that is away from the viewer; without it the rail always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * A rail along any curve, such as a NURBS curve. The number is what the curve is asked with.
 * @beta Fields may be added.
 */
export interface SceneRailCurve {
    /** Gives the point of a number between the limits. It is asked many times for every picture, so it should answer at once. */
    at: (value: number) => Base.Point3;
    /** Whether the highest number is the same place as the lowest, so the grip goes round without an end. */
    closed?: boolean | undefined;
    /** The way the tick marks point; away from the bend when left out. */
    ticks?: Base.Vector3 | undefined;
    /** The way the rail faces. It fades when that is away from the viewer; without it the rail always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * Where a rail lies, in the coordinates of the scene: straight, or along a line that bends.
 * @beta More may be added.
 */
export type SceneRailPlace = SceneRailMeasure | SceneRailSpan | SceneRailPath | SceneRailCurve;

/**
 * Where a dial lies: an arc around a point, turning the way a rotation about `axis` turns.
 * @beta Fields may be added.
 */
export interface SceneDialPlace {
    /** The point the arc runs around. */
    center: Base.Point3;
    /** The axis of the turn, square to the arc. */
    axis: Base.Vector3;
    /** The direction from `center` to the number 0. */
    zero: Base.Vector3;
    /** The radius of the arc in scene units, or in pixels when `inPixels` is on. */
    radius: number;
    /** Whether `radius` counts pixels, so the dial is as large on the screen from near as from far. */
    inPixels?: boolean | undefined;
    /** How many degrees one unit of the number is, 1 when left out. A range that makes one whole turn has no ends. */
    scale?: number | undefined;
    /** The way the dial faces. It fades when that is away from the viewer; without it the dial always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * What every control along a range of numbers shares.
 * @beta Fields may be added.
 */
export interface SceneTrackShared {
    /** The name of the value it changes, as the values know it. */
    value: string;
    /** The name of the control itself; the name of the value when left out. */
    id?: string | undefined;
    /** When the model follows; `auto` when left out. */
    update?: SceneControlUpdate | undefined;
    /** What it shows while nobody uses it; as the style says when left out. */
    resting?: SceneControlRest | undefined;
    /** Whether it is drawn as a plain scale: one color all along, with nothing filled up to the number. For a number that is a place rather than an amount, such as the angle of a joint. A hand far away then moves it as one close by does, and its marks are stops like its steps, so they need a `step` above 0. */
    plain?: boolean | undefined;
    /** Numbers worth stopping at, or a function that gives them anew for every frame, for stops that depend on other values. */
    marks?: readonly SceneControlMark[] | (() => readonly SceneControlMark[]) | undefined;
    /** Writes the second line of the label while the number moves, such as a change in price. */
    note?: ((from: number, to: number) => string) | undefined;
    /** Gives the outline of the model at a number as lists of points, drawn as a preview of the coming size. */
    outline?: ((value: number) => readonly (readonly Base.Point3[])[]) | undefined;
    /** Writes the number; as the language does, with no more decimals than the step has, when left out. */
    format?: ((value: number) => string) | undefined;
}

/**
 * A grip that slides along a line: a width, a depth, a height, or a place on an edge or a curve.
 * @beta Fields may be added.
 */
export interface SceneRailOptions extends SceneTrackShared {
    /** Says that this is a rail. */
    kind: "rail";
    /** Where the rail lies, or a function that gives it anew for every frame, so it follows the model. */
    place: SceneRailPlace | (() => SceneRailPlace);
}

/**
 * A grip that slides along an arc: an angle.
 * @beta Fields may be added.
 */
export interface SceneDialOptions extends SceneTrackShared {
    /** Says that this is a dial. */
    kind: "dial";
    /** Where the dial lies, or a function that gives it anew for every frame, so it follows the model. */
    place: SceneDialPlace | (() => SceneDialPlace);
}

/**
 * A grip at the end of a row of equal modules, such as the sections of a sofa. Dragging it adds and
 * removes modules; the value is their number.
 * @beta Fields may be added.
 */
export interface SceneRepeatOptions extends Omit<SceneTrackShared, "outline"> {
    /** Says that this is a row of modules. */
    kind: "repeat";
    /** Where the row lies, or a function that gives it anew for every frame, so it follows the model. */
    place: SceneRepeatPlace | (() => SceneRepeatPlace);
    /** Gives the outline of one module, counted from 0, as lists of points, drawn while modules are added and removed. */
    module?: ((index: number) => readonly (readonly Base.Point3[])[]) | undefined;
}

/**
 * Where a row of modules lies.
 * @beta Fields may be added.
 */
export interface SceneRepeatPlace {
    /** Where the first module starts. */
    from: Base.Point3;
    /** The way modules are added. */
    direction: Base.Vector3;
    /** The length of one module in scene units. */
    size: number;
    /** The way the tick marks point; square to the row when left out. */
    ticks?: Base.Vector3 | undefined;
    /** The way the row faces. The grip fades when that is away from the viewer; without it the grip always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * A flat front that is divided into bays: the front of a shelf, or the inside of a drawer.
 * @beta Fields may be added.
 */
export interface SceneFrontPlace {
    /** The corner where the numbers start. */
    from: Base.Point3;
    /** The way the numbers grow, square to the dividers: up for shelves. */
    direction: Base.Vector3;
    /** The way each divider runs. */
    across: Base.Vector3;
    /** The size along `direction` in scene units, from the lowest number to the highest. */
    length: number;
    /** The size along `across` in scene units. */
    width: number;
    /** The way the front faces. It fades when that is away from the viewer; without it the front always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * Lines that divide a front into bays. A click on a bay puts a new divider there, a drag moves one,
 * and a divider dragged out of its bay or clicked twice goes away.
 * @beta Fields may be added.
 */
export interface SceneDividerOptions {
    /** Says that this is a divider. */
    kind: "divider";
    /** The name of the value: the list of places of the dividers, or their number when all bays are alike. The limits and the step of the number hold for adding and removing too. */
    value: string;
    /** The name of the control itself; the name of the value when left out. */
    id?: string | undefined;
    /** When the model follows; `auto` when left out. */
    update?: SceneControlUpdate | undefined;
    /** Where the front lies, or a function that gives it anew for every frame, so it follows the model. */
    place: SceneFrontPlace | (() => SceneFrontPlace);
    /** Writes the size of a bay; as the language does when left out. */
    format?: ((size: number) => string) | undefined;
}

/**
 * A flat area with two directions.
 * @beta Fields may be added.
 */
export interface ScenePadPlane {
    /** The place where both numbers are 0. */
    from: Base.Point3;
    /** The way each of the two numbers grows; their lengths do not matter. */
    directions: readonly [first: Base.Vector3, second: Base.Vector3];
    /** How many scene units one unit of the numbers is, 1 when left out: 0.01 for centimeters in a scene of meters. Two numbers give each direction its own. */
    scale?: number | readonly [first: number, second: number] | undefined;
    /** The way the pad faces. It fades when that is away from the viewer; without it the pad always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * A surface that bends, such as a NURBS surface or the side of a vase. The two numbers are what the
 * surface is asked with, and their limits are its borders.
 * @beta Fields may be added.
 */
export interface ScenePadSurface {
    /** Gives the point of two numbers between their limits. It is asked many times for every picture, so it should answer at once. */
    at: (first: number, second: number) => Base.Point3;
    /** Whether each number goes round, so that its highest is the same place as its lowest; false for both when left out. */
    closed?: readonly [first: boolean, second: boolean] | undefined;
    /** The way the surface faces at the grip. The pad fades when that is away from the viewer; without it the pad always shows. Give the place as a function when it changes with the grip. */
    facing?: Base.Vector3 | undefined;
}

/**
 * Where a pad lies: on a flat area, or on a surface that bends.
 * @beta More may be added.
 */
export type ScenePadPlace = ScenePadPlane | ScenePadSurface;

/**
 * Two numbers worth stopping at together.
 * @beta Fields may be added.
 */
export interface ScenePadMark {
    /** The two numbers. */
    value: readonly [first: number, second: number];
    /** What to say when the grip stands there. */
    note?: string | undefined;
}

/**
 * A grip that moves over an area and changes two numbers at once, such as the place of a cable hole
 * on a table or of a logo on a bottle.
 * @beta Fields may be added.
 */
export interface ScenePadOptions {
    /** Says that this is a pad. */
    kind: "pad";
    /** The names of the two values, in the order of the directions of the place. */
    values: readonly [first: string, second: string];
    /** The name of the control itself; the names of the values joined by a dot when left out. */
    id?: string | undefined;
    /** When the model follows; `auto` when left out. */
    update?: SceneControlUpdate | undefined;
    /** What it shows while nobody uses it; as the style says when left out. */
    resting?: SceneControlRest | undefined;
    /** Where the pad lies, or a function that gives it anew for every frame, so it follows the model. */
    place: ScenePadPlace | (() => ScenePadPlace);
    /** Places worth stopping at. */
    marks?: readonly ScenePadMark[] | undefined;
    /** Gives the outline of the model at two numbers as lists of points, drawn while the model waits. */
    outline?: ((first: number, second: number) => readonly (readonly Base.Point3[])[]) | undefined;
}

/**
 * Where an arrow stands, and what its three numbers mean in the scene.
 * @beta Fields may be added.
 */
export interface SceneArrowPlace {
    /** The point the arrow starts from. */
    from: Base.Point3;
    /** The way each of the three numbers grows; x, y and z of the scene when left out. Their lengths do not matter. */
    directions?: readonly [first: Base.Vector3, second: Base.Vector3, third: Base.Vector3] | undefined;
    /** How many scene units one unit of the numbers is, above 0; 1 when left out: 0.001 draws a force of 500 half a unit long. While the arrow is held it keeps the scale it was taken with, so that its tip stays under the hand. */
    scale?: number | undefined;
    /** Ways the arrow is drawn to while it is pulled, both there and back, such as the way a surface faces. Its own three directions always draw it too. An arrow without a length shows where to pull along the first of them. */
    towards?: readonly Base.Vector3[] | undefined;
    /** The way the place faces. The arrow fades when that is away from the viewer; without it the arrow always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * An arrow that is pulled by its tip and changes three numbers at once: how far it reaches along
 * each of its directions. It stands for whatever has a size and a direction, such as a force, a
 * speed or a move. Its length can be typed, a negative one turning it round, and pulling it back into
 * its start leaves no length at all.
 * @beta Fields may be added.
 */
export interface SceneArrowOptions {
    /** Says that this is an arrow. */
    kind: "arrow";
    /** The names of the three values, in the order of the directions of the place. Give them a `min` below 0 for an arrow that can point both ways. */
    values: readonly [first: string, second: string, third: string];
    /** The name of the control itself; the names of the values joined by a dot when left out. */
    id?: string | undefined;
    /** What people call its length, such as `Force`; read out by screen readers when it is typed. */
    name?: string | undefined;
    /** When the model follows; `auto` when left out. */
    update?: SceneControlUpdate | undefined;
    /** Whether its length is written beside it while nobody uses it, with `dimension`; as the style says when left out. */
    resting?: SceneControlRest | undefined;
    /** Where the arrow stands, or a function that gives it anew for every frame, so it follows the model. */
    place: SceneArrowPlace | (() => SceneArrowPlace);
    /** Its color as a hex text; the accent of the style when left out. */
    color?: string | undefined;
    /** Shows the arrow with its length written beside it, and lets nobody pull it or type another: for a result, such as the force that holds a part in place. The hand reaches what lies behind it. `false` when left out. */
    readOnly?: boolean | undefined;
    /** Writes the length; as the language does, with the unit of the first value, when left out. */
    format?: ((length: number) => string) | undefined;
}

/**
 * Points that each move along a line of their own, such as the widths of a vase at several heights.
 * @beta Fields may be added.
 */
export interface SceneShapeRails {
    /** The place of each point where its number is 0. */
    points: readonly Base.Point3[];
    /** The way the numbers grow: one for each point, or a single one for all. Their lengths do not matter. */
    directions: readonly Base.Vector3[];
    /** How many scene units one unit of the numbers is, 1 when left out: 0.01 for centimeters in a scene of meters. */
    scale?: number | undefined;
    /** The way the shape faces. It fades when that is away from the viewer; without it the shape always shows. */
    facing?: Base.Vector3 | undefined;
}

/**
 * Where the points of a shape move: each along a line of its own, or all of them over a flat area.
 * @beta More may be added.
 */
export type SceneShapePlace = SceneShapeRails | ScenePadPlane;

/**
 * How straight lines join the points of a shape in their order: not at all, from the first to the
 * last, or all the way round.
 * @beta More may be added.
 */
export type SceneShapeJoin = "none" | "open" | "closed";

/**
 * Points that bend a line or a surface, such as the profile of a vase or the edge of a table. Each
 * point is dragged or typed within the limits of its list; points are moved, never added.
 * @beta Fields may be added.
 */
export interface SceneShapeOptions {
    /** Says that this is a shape. */
    kind: "shape";
    /** The names of the lists that hold one number for each point: one list when the points move along lines, two when they move over a flat area. The limits and the step of a list hold for each of its numbers. */
    values: readonly [list: string] | readonly [first: string, second: string];
    /** The name of the control itself; the names of the lists joined by a dot when left out. */
    id?: string | undefined;
    /** When the model follows; `auto` when left out. */
    update?: SceneControlUpdate | undefined;
    /** Where the points move, or a function that gives it anew for every frame, so it follows the model. */
    place: SceneShapePlace | (() => SceneShapePlace);
    /** Gives the lines the points bend, such as a smooth curve, as lists of points. They are drawn while the control is in use and follow the hand, so it is asked for every picture and should answer at once. `second` is empty when there is one list. */
    lines?: ((first: readonly number[], second: readonly number[]) => readonly (readonly Base.Point3[])[]) | undefined;
    /** How straight lines join the points; `open` when left out, `none` beside `lines`. */
    joined?: SceneShapeJoin | undefined;
}

/**
 * Where a part that can be moved and turned stands.
 * @beta Fields may be added.
 */
export interface SceneMoverPlace {
    /** The place where all its numbers are 0. */
    from: Base.Point3;
    /** The way `along` grows. */
    along: Base.Vector3;
    /** The way `across` grows. */
    across: Base.Vector3;
    /** The way `up` grows, and the axis `turn` turns about unless `turnAxis` is given. */
    up: Base.Vector3;
    /** The axis `turn` turns about; `up` when left out. The other way round for a model that is mirrored. */
    turnAxis?: Base.Vector3 | undefined;
    /** The radius of the ring that turns the part, in scene units. */
    radius: number;
    /** How many scene units one unit of the numbers is, 1 when left out: 0.01 for centimeters in a scene of meters. Three numbers give each way its own. */
    scale?: number | readonly [along: number, across: number, up: number] | undefined;
}

/**
 * The names of the values a mover changes. A way of moving that is left out is not offered.
 * @beta Fields may be added.
 */
export interface SceneMoverValues {
    /** The name of the first place on the floor. */
    along?: string | undefined;
    /** The name of the second place on the floor. */
    across?: string | undefined;
    /** The name of the height. */
    up?: string | undefined;
    /** The name of the turn, in degrees. A range of 360 has no ends: past the highest number comes the lowest, dragged or typed. */
    turn?: string | undefined;
}

/**
 * Handles that move a part over the floor, lift it and turn it.
 * @beta Fields may be added.
 */
export interface SceneMoverOptions {
    /** Says that this is a mover. */
    kind: "mover";
    /** The name of the control. Its handles are called after it, as in `lamp.turn`. */
    id: string;
    /** The names of the values it changes. */
    values: SceneMoverValues;
    /** When the model follows; `auto` when left out. */
    update?: SceneControlUpdate | undefined;
    /** Where the part stands, or a function that gives it anew for every frame. */
    place: SceneMoverPlace | (() => SceneMoverPlace);
}

/**
 * Where a plane stands while its numbers are 0, and how large it is drawn.
 * @beta Fields may be added.
 */
export interface ScenePlanePlace {
    /** The frame the plane lies in. It is looked at against the `normal`, with `direction` to the right, and it turns and tilts about the `origin`. */
    frame: Base.Frame;
    /** The size it is drawn with in scene units: one number for a square, or its width and its height. */
    size: number | readonly [width: number, height: number];
    /** How many scene units one unit of the offset is, 1 when left out: 0.01 for centimeters in a scene of meters. */
    scale?: number | undefined;
}

/**
 * The names of the values a plane changes. What is left out is not offered.
 * @beta Fields may be added.
 */
export interface ScenePlaneValues {
    /** The name of the distance the plane has moved along its normal. */
    offset?: string | undefined;
    /** The name of the turn about the upright axis of its frame, in degrees. */
    turn?: string | undefined;
    /** The name of the tilt about the level axis it has after the turn, in degrees; above 0 it looks up from below. `bitbybit.frame.aim` gives the frame of all three numbers. */
    tilt?: string | undefined;
    /** The name of the switch that looks at the plane from its other side. It changes none of the numbers. */
    flipped?: string | undefined;
}

/**
 * A flat plane that is moved, turned, tilted and looked at from either side, such as the plane of a
 * section. Its two arrows point the way one looks at it, and a click on one turns them round. What the
 * plane does to the model is up to the application.
 * @beta Fields may be added.
 */
export interface ScenePlaneOptions {
    /** Says that this is a plane. */
    kind: "plane";
    /** The name of the control. Its handles are called after it, as in `section.offset`. */
    id: string;
    /** The names of the values it changes. */
    values: ScenePlaneValues;
    /** When the model follows; `auto` when left out. */
    update?: SceneControlUpdate | undefined;
    /** What is written at its arrows, such as the letter `A` of a section. */
    label?: string | undefined;
    /** Offsets worth stopping at, or a function that gives them anew for every frame, for stops that depend on how the plane is turned. */
    marks?: readonly SceneControlMark[] | (() => readonly SceneControlMark[]) | undefined;
    /** Where the plane stands, or a function that gives it anew for every frame. */
    place: ScenePlanePlace | (() => ScenePlanePlace);
}

/**
 * How the colors of a choice are laid out.
 * @beta More may be added.
 */
export type SceneChoiceLayout = "ring" | "row";

/**
 * A choice that stands in the scene. What it looks like follows from the value: swatches for options
 * with colors, a list of names for options without them, a switch for true and false, and plus and
 * minus for a number.
 * @beta Fields may be added.
 */
export interface SceneChoiceOptions {
    /** Says that this is a choice. */
    kind: "choice";
    /** The name of the value it changes. */
    value: string;
    /** The name of the control itself; the name of the value when left out. */
    id?: string | undefined;
    /** Where it stands, or a function that gives it anew for every frame. When left out, it opens where its part was clicked. */
    place?: Base.Point3 | (() => Base.Point3) | undefined;
    /** How colors are laid out; `ring` when left out. A ring too large for the picture is laid out in rows. */
    layout?: SceneChoiceLayout | undefined;
}

/**
 * How picture cards are laid out: side by side, fanned out like a hand of cards, or on a ring that
 * turns.
 * @beta More may be added.
 */
export type SceneCardsLayout = "row" | "fan" | "ring";

/**
 * Picture cards along the bottom of the view, one for each option of a value. A card is chosen by
 * a click, or by throwing it at the part.
 * @beta Fields may be added.
 */
export interface SceneCardsOptions {
    /** Says that these are cards. */
    kind: "cards";
    /** The name of the value, whose options become the cards. */
    value: string;
    /** The name of the control itself; the name of the value when left out. */
    id?: string | undefined;
    /** How the cards are laid out; side by side when left out, fanned out in a playful style. */
    layout?: SceneCardsLayout | undefined;
    /** What the cards belong to, or a function that gives it anew for every frame; the place where their part was clicked when left out. */
    place?: Base.Point3 | (() => Base.Point3) | undefined;
}

/**
 * Any control that can be added to the scene, told apart by its `kind`.
 * @beta More may be added.
 */
export type SceneControlOptions = SceneRailOptions | SceneDialOptions | SceneRepeatOptions | SceneDividerOptions | ScenePadOptions | SceneArrowOptions | SceneShapeOptions | SceneMoverOptions | SceneGizmoOptions | ScenePlaneOptions | SceneChoiceOptions | SceneCardsOptions;
