import type { DesignDocument } from "./document";

/**
 * A file the documents `design.fromStep` and `design.fromStructure` write import, to be stored at
 * `uri`, relative to where the documents are kept: its `id` in the documents' `assets`, its SHA-256,
 * its media type and its bytes.
 */
export interface DesignFromStepAsset {
    id: string;
    uri: string;
    sha256: string;
    mediaType: string;
    data: Uint8Array;
}

/**
 * A step of a part's history that keeps no features: its position in the history, its `name` and why.
 * @beta
 */
export interface DesignFromStructureStop {
    step: number;
    name?: string;
    reason: string;
}

/**
 * What became of a part's `history`: the `part` by its id, its `document`, how many `steps` the history
 * has, and how many of them are `kept` as features. A body starts from the shape after the last of its
 * `stops`, which holds what every step before it made too, the bodies those used up included, so those
 * are neither kept nor all listed. A step that cannot be made and changed nothing in the file either is
 * passed over, and counts as kept. The steps of a body nothing uses are left out, and not listed either.
 * A history with no stops is features alone, and one that keeps none is its shape alone. `unconstrained`
 * names the kept sketches, by their `name` or else their id, that came with `constraints` and lost them,
 * since those do not hold where the sketch is drawn. `unattached` names, in the same way, the kept
 * sketches and holes that came with a pick, one without `faces` included, and stand in their own frame
 * all the same, so they stay where they are when the body below them changes.
 * @beta
 */
export interface DesignFromStructureHistory {
    part: string;
    document: string;
    steps: number;
    kept: number;
    stops: DesignFromStructureStop[];
    unconstrained?: string[];
    unattached?: string[];
}

/**
 * What `design.fromStep` made of a STEP file, or `design.fromStructure` of parts and placements: how
 * many part and assembly documents, how many components the assemblies place, and `notes`, one
 * sentence for each thing it changed or left out, such as a mirrored placement built into a part of
 * its own or a part that holds no shape. `histories` has an entry for each part document of a part
 * that came with a history.
 */
export interface DesignFromStepReport {
    parts: number;
    assemblies: number;
    components: number;
    notes: string[];
    histories?: DesignFromStructureHistory[];
}

/**
 * Design documents made of a STEP file or of parts and placements: `documents`, with the id of the
 * one that places everything, `root` (a part document when there is one part alone), the `assets`
 * they import, none when every part keeps all its features, and a `report`.
 */
export interface DesignFromStep {
    root: string;
    documents: DesignDocument[];
    assets: DesignFromStepAsset[];
    report: DesignFromStepReport;
}
