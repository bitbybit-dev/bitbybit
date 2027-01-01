import type { Base } from "../../inputs";
import type { DesignFeature, DesignNumber, DesignPoint } from "./document";

/**
 * The colour of some faces of a `DesignStructurePart`: `indexes` counts the shape's faces from 0, in
 * the order `shapes.face.getFaces` gives them but a face that solids share only once, and an index
 * past the last is passed over. `color` is written `#rrggbb` and `opacity` runs from 0 to 1, opaque
 * when left out.
 * @beta
 */
export interface DesignStructureFaceColor {
    indexes: number[];
    color: string;
    opacity?: number;
}

/**
 * The faces or edges a feature of a `DesignStructureStep` takes, by number: `design.fromStructure`
 * finds them on the body it rebuilds and names them there. They count the shape after the step at
 * position `step`, from 0, or when left out after the last step before that changed the same body:
 * `faces` as a `DesignStructureFaceColor` counts them, `edges` in the order `shapes.edge.getEdges`
 * gives them.
 *
 * A `fillet` or a `chamfer` takes `edges` and every edge of `faces`, in place of the `edges` it gives;
 * those two faces run smoothly across are passed over. A `sketch` takes the first of `faces`, the flat
 * one it is drawn on, or stands off by `offset`, which may read the parameters. Its `on` gives a `frame`
 * all the same: the sketch keeps the frame's place on that face, and stands in the frame itself when the
 * face cannot be named or is not that far from it. An `extrude` that gives none of
 * its lengths takes the first of `faces`, the one it ends at, flat or curved, as its `until`, and turns
 * its `flip` round where it only meets the face that way. A `shell` takes `faces` as the ones it
 * opens, in place of its `open`. A `hole` takes the first of `faces`, the flat one it enters, as a sketch
 * takes its own: its `on` gives a `frame`, kept where the hole on that face would not be the same. No
 * other feature takes picks.
 * @beta
 */
export interface DesignStructurePick {
    feature: string;
    edges?: number[] | undefined;
    faces?: number[] | undefined;
    offset?: DesignNumber | undefined;
    step?: number | undefined;
}

/**
 * One step of a `DesignStructureHistory`: the document `features` it is made of, in order, the `picks`
 * they take, and its `shape`, the whole body after the step as a BREP file. That shape stands where the
 * part's own does once `unplaced` has taken its placement off; `unplaced` changes no step's. A step with
 * no features says why in `reason` and only gives its shape. `name` is what the report calls it.
 *
 * `body` names the one body the step changes where that is not the history's own: a tool with steps of
 * its own, which a `boolean` of a later step uses up. The step's `shape` is then that body's.
 *
 * Features are written in the unit of the documents. Their sizes may read the parameters given beside
 * the parts, and they reach nothing else outside the history: no assets and no other body than the
 * step's own and the tools it uses up, which they may move first. A sketch keeps its `constraints`
 * where they hold just as it is drawn, and otherwise stays drawn so without them.
 * @beta
 */
export interface DesignStructureStep {
    name?: string | undefined;
    body?: string | undefined;
    features?: DesignFeature[] | undefined;
    picks?: DesignStructurePick[] | undefined;
    shape?: string | Uint8Array | ArrayBuffer | undefined;
    reason?: string | undefined;
}

/**
 * How a `DesignStructurePart` was made: `steps`, each changing the body its features call `body`, or
 * another one the step names. The last step changes `body`, and its shape is the part's own, so it gives none.
 *
 * The features are kept only where they build the part's own shape. They are never scaled, so a part
 * keeps its shape alone when the documents are in another unit than the file, and so does a mirrored or
 * scaled copy of it. The ids of the documents do not depend on the history.
 * @beta
 */
export interface DesignStructureHistory {
    body: string;
    steps: DesignStructureStep[];
}

/**
 * A part for `design.fromStructure`: the `id` placements name it by, its `name`, its `shape` as a BREP
 * file, text or binary, and its look. `unplaced` takes off the placement the file gives the whole
 * shape, for a source that states it in the part's placements too. `color` is the part's own, `opacity`
 * goes with it, `faces` colours single faces, and `edgeColor` takes the place of `color` on a shape that
 * holds edges alone. `history` tells how the part was made, so its features stay editable.
 * @beta
 */
export interface DesignStructurePart {
    id: string;
    name?: string | undefined;
    shape: string | Uint8Array | ArrayBuffer;
    unplaced?: boolean | undefined;
    color?: string | undefined;
    opacity?: number | undefined;
    edgeColor?: string | undefined;
    faces?: DesignStructureFaceColor[] | undefined;
    history?: DesignStructureHistory | undefined;
}

/**
 * Where a part or an assembly stands, for `design.fromStructure`: `source` is its id, `matrix` moves
 * it into the assembly that holds it (left out, it stays where it is), and `name` names this
 * occurrence. `origin` takes the place of the position in the matrix and may read the parameters given
 * beside the parts. What it comes to is used as a plain number where the matrix, or that of an assembly
 * around it, mirrors or scales, and where the documents are in another unit than the shapes. `color`,
 * with `opacity` beside it, replaces the part's own and those of its faces; an assembly's parts keep
 * theirs. A `hidden` one is placed suppressed.
 * @beta
 */
export interface DesignStructurePlacement {
    source: string;
    name?: string | undefined;
    matrix?: Base.TransformMatrix | undefined;
    origin?: DesignPoint | undefined;
    color?: string | undefined;
    opacity?: number | undefined;
    hidden?: boolean | undefined;
}

/**
 * An assembly for `design.fromStructure`: the `id` placements name it by, its `name`, and the
 * `placements` of the parts and assemblies it holds.
 * @beta
 */
export interface DesignStructureAssembly {
    id: string;
    name?: string | undefined;
    placements: DesignStructurePlacement[];
}
