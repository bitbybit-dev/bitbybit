import type * as Models from "../../api/models";
import { DECAL_TEXT_KEYS, FREEFORM_SIDES, HEX_COLOR, NAME_ID } from "./constants";
import { SHEET_FEATURE_KEYS } from "./sheet-check";
import { SHEET_STARTS } from "./sheet-kinds";

export const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
export const SHA256 = /^[0-9a-f]{64}$/;

/** The patterns the checker holds ids, document ids, colours and hashes to, which the published schema states too. */
export const PATTERNS = { name: NAME_ID.source, uuid: UUID.source, color: HEX_COLOR.source, sha256: SHA256.source };

const FACE_SELECTORS = ["ofType", "facing", "extreme", "inBox", "inSphere", "nearest", "onPlane", "bySize", "byRadius", "adjacentTo", "ofEdges", "sortAlong"];
const EDGE_SELECTORS = ["ofType", "along", "extreme", "inBox", "inSphere", "nearest", "onPlane", "byLength", "byRadius", "ofFaces", "tangentChain", "convex", "concave", "sortAlong"];

/** The selectors a reference's `filter` may name, for faces and for edges. */
export const SELECTORS = { faces: FACE_SELECTORS, edges: EDGE_SELECTORS };
export const COPYING_FEATURES = ["linearPattern", "polarPattern", "mirror"];

/** The properties of the document and of each kind of object in it, besides `extras` and `extensions`. */
export const DOCUMENT_KEYS = {
    document: ["$schema", "schemaVersion", "kind", "id", "units", "up", "meta", "requires", "apis", "parameters", "configurations", "functions", "sheet", "features", "parts", "materials", "assets"],
    units: ["length", "angle"],
    meta: ["name", "description", "authors", "license", "generator", "revision"],
    configuration: ["id", "name", "values"],
    feature: ["id", "type", "name", "suppressed"],
    faceReference: ["of", "role", "from", "copy", "filter", "count", "hint"],
    copy: ["of", "index"],
    edgeReference: ["between", "filter", "count"],
    counterbore: ["diameter", "depth"],
    countersink: ["diameter", "angle"],
    axis: ["origin", "direction"],
    plane: ["origin", "normal"],
    freeformSides: FREEFORM_SIDES,
    freeformMove: ["at", "by"],
    freeformRefinement: ["degree", "counts"],
    frame: ["origin", "normal", "direction"],
    part: ["id", "name", "body", "material", "appearance", "properties", "connectors"],
    connector: ["id", "on", "origin", "axis", "centre", "direction"],
    assembly: ["$schema", "schemaVersion", "kind", "id", "units", "up", "meta", "requires", "parameters", "configurations", "functions", "components", "joints", "connectors", "properties"],
    assemblyConnector: ["id", "component", "connector"],
    component: ["id", "name", "source", "at", "replicate", "pattern", "suppressed", "properties"],
    replicate: ["connector", "to", "flip", "angle", "offset"],
    polarComponentPattern: ["axis", "count", "angle", "start"],
    helicalComponentPattern: ["axis", "count", "angle", "rise", "start"],
    linearComponentPattern: ["direction", "spacing", "count"],
    source: ["document", "version", "part", "configuration", "parameters"],
    joint: ["id", "type", "component", "connector", "to", "flip", "angle", "offset", "x", "y", "turnX", "turnY", "turnZ", "limits", "closesLoop", "passive"],
    jointLimits: ["angle", "offset", "x", "y", "swing"],
    material: ["id", "name", "density", "standard", "appearance", "properties", "sheet"],
    appearance: ["color", "metallic", "roughness", "opacity", "emissive", "emissiveStrength", "edgeColor", "maps", "mapping", "faces", "edges", "decals"],
    faceAppearance: ["faces", "material", "color", "metallic", "roughness", "opacity", "emissive", "emissiveStrength", "maps", "mapping"],
    maps: ["size", "rotation", "offset", "baseColor", "normal", "orm", "emissive"],
    image: ["asset"],
    weightedImage: ["asset", "strength"],
    mapping: ["mode", "frame", "align", "seams"],
    edgeAppearance: ["edges", "color"],
    decal: ["id", "asset", "text", "on", "origin", "direction", "size", "rotation", "opacity"],
    decalText: DECAL_TEXT_KEYS,
    asset: ["id", "uri", "sha256", "mediaType"],
};

/** The properties each feature type adds to the ones every feature has. */
export const FEATURE_KEYS: Record<Models.OCCT.DesignFeature["type"], readonly string[]> = {
    sketch: ["on", "start", "pen", "loops", "face", "guides", "points", "constraints"],
    extrude: ["profile", "distance", "secondDistance", "through", "until", "untilNext", "flip", "symmetric", "direction", "body", "join"],
    revolve: ["profile", "axis", "angle", "secondAngle", "symmetric", "body", "join"],
    boolean: ["operation", "body", "tools"],
    fillet: ["body", "edges", "radius"],
    chamfer: ["body", "edges", "distance"],
    linearPattern: ["body", "features", "direction", "spacing", "count"],
    polarPattern: ["body", "features", "axis", "count", "angle"],
    mirror: ["body", "features", "plane", "keepOriginal"],
    transform: ["body", "translate", "rotate", "pivot"],
    pushPull: ["body", "face", "distance", "mode"],
    removeFaces: ["body", "faces"],
    freeformFace: ["body", "face", "continuity", "sides", "degree", "counts", "refinedThrough", "moves"],
    subd: ["cage", "continuity", "levels", "construction", "body", "join"],
    subdThicken: ["source", "thickness", "side", "rimSharpness", "rimLoop", "evenThickness", "continuity", "levels", "body", "join"],
    sweep: ["profile", "path", "body", "join"],
    loft: ["profiles", "solid", "body", "join"],
    shell: ["body", "thickness", "open", "corners"],
    hole: ["body", "on", "origin", "direction", "flip", "at", "diameter", "fastener", "depth", "tipAngle", "counterbore", "countersink"],
    boss: ["profile", "body", "distance", "until"],
    pocket: ["profile", "body", "distance", "until", "through"],
    keyway: ["body", "on", "at", "flip", "standard", "length", "angle"],
    flat: ["body", "on", "at", "flip", "length", "depth", "angle"],
    ringGroove: ["body", "on", "at", "flip", "standard"],
    knurl: ["body", "on", "at", "flip", "standard", "length", "pitch", "diametralPitch", "pattern"],
    spline: ["body", "on", "at", "flip", "standard", "length", "module", "diameter", "pitch", "teeth"],
    thread: ["body", "on", "at", "flip", "standard", "length", "size", "pitch", "series", "threadsPerInch"],
    import: ["asset", "format", "child"],
    operation: ["operation", "params", "body"],
    script: ["script", "params", "body"],
    ...SHEET_FEATURE_KEYS,
};

/** The feature types that start a body when they name none to join. */
export const BODY_STARTERS: readonly string[] = ["extrude", "revolve", "sweep", "loft", "subd", "subdThicken", "operation", "script", ...SHEET_STARTS];
