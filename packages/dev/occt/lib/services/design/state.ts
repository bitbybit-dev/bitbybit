import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../occ-helper";
import type { OCCTService } from "../../occ-service";
import type { DesignCache, DesignOutcome } from "./cache";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { FaceNames } from "./names";
import type { DesignValues } from "./values";
import type { Rebinding } from "./hints";
import type { DesignProgress } from "./progress";
import type { BaseBitByBit } from "@bitbybit-dev/base";
import type { CageSource } from "./subd-types";
import type { Drilling } from "./hole-types";

/** Why a key has no outcome: its feature failed, waits for a script, was suppressed, was skipped while the body it changes stood, or makes what nothing reads. */
export type FailReason = "failed" | "pending" | "skipped" | "suppressed" | "unread";

/** The texture coordinate patches of a cage's faces, by the ids of their quads. */
export type UvPatches = ReadonlyMap<string, Inputs.Base.NurbsSurface>;

/** What a sheet body carries beside its shape: its record as `occt.fabrication.sheetMetal` writes it. */
export interface SheetState {
    record: string;
}

/** A body as the build holds it: its face names, the hash of the feature that made it as it is, the parameters what made it read, the features whose faces in it follow a subd cage, and its record when it is a sheet body. */
export interface BodyState {
    shape: TopoDS_Shape;
    names: FaceNames;
    hash: string;
    reads: Set<string>;
    cages?: ReadonlySet<string> | undefined;
    sheet?: SheetState | undefined;
}

/** A point of a sketch as the build holds it: its coordinates in the sketch and where it lies in the part. */
export interface SketchPointState {
    id: string;
    at: Inputs.Base.Point2;
    position: Inputs.Base.Point3;
}

/** A sketch as the build holds it: per edge the command that drew it, the way it faces, and its own points. */
export interface SketchState {
    shape: TopoDS_Shape;
    commands: (string | undefined)[];
    normal: [number, number, number];
    frame: Inputs.Base.Frame;
    points: readonly SketchPointState[];
    hash: string;
    reads: Set<string>;
    face?: Models.OCCT.DesignFaceReference | undefined;
}

/** A body or sketch the build did not make, because only what it feeds was needed and that was at hand: the hash, the parameters it was made from and the features whose faces in it follow a subd cage, without a shape. */
export interface HollowState {
    hash: string;
    reads: Set<string>;
    cages?: ReadonlySet<string> | undefined;
}

/** What a feature resolved while it was made, kept for code that has to repeat it without the names. */
export interface DesignTrace {
    frame?: Inputs.Base.Frame;
    startsAtFrame?: boolean;
    face?: boolean;
    indexes?: number[];
    sketchFace?: number;
    pull?: boolean;
    untilFace?: number;
    ending?: DesignEndingTrace;
    format?: string;
    join?: string;
    lids?: DesignShellLid[];
    machining?: DesignMachiningTrace;
    sheet?: DesignSheetTrace;
    periodic?: [boolean, boolean];
    closed?: boolean;
}

/** Where an extrude stopped: the body, and the face of it when one was named. */
export interface DesignEndingTrace {
    readonly body: string;
    readonly face?: number;
}

/** The `occt.fabrication.sheetMetal` call a sheet feature made: the method, its inputs as values, the faces and edges it took by index, and the position among the materials of the gauge a start feature named. */
export interface DesignSheetTrace {
    readonly method: string;
    readonly inputs: Readonly<Record<string, unknown>>;
    readonly faces: Readonly<Record<string, number>>;
    readonly edges: Readonly<Record<string, number | readonly number[]>>;
    readonly gauge?: number | undefined;
    readonly profileShift?: Inputs.Base.Vector3 | undefined;
}

export interface DesignMachiningTrace {
    readonly operation: "din.keyway" | "ansi.keyway" | "flat" | "din.ringGroove" | "ansi.ringGroove" | "din.knurl" | "ansi.knurl" | "din.splinedHub" | "ansi.splinedHub" | "iso.thread" | "ansi.thread";
    readonly inputs: Readonly<Record<string, unknown>>;
}

/** A lid a shell cut out: the face of the inner copy under an open face, and how far it was swept out. */
export interface DesignShellLid {
    face: number;
    direction: Inputs.Base.Vector3;
}

/** The bytes or text of a document's assets, by asset id, as a build is given them. */
export type DesignAssetData = Readonly<Record<string, string | Uint8Array | ArrayBuffer>>;

export interface FeatureSource {
    feature: Models.OCCT.DesignFeature;
    path: string;
}

/** What a build knows while it runs the features in order. */
export interface DesignRun {
    occt: OCCTService;
    occ: BitbybitOcctModule;
    och: OccHelper;
    base: BaseBitByBit;
    cache: DesignCache;
    unit: Inputs.Base.unitOfLengthEnum;
    parameters: DesignValues;
    functionsKey: string;
    derived: ReadonlyMap<string, readonly string[]>;
    bodies: Map<string, BodyState>;
    sketches: Map<string, SketchState>;
    nets?: Map<string, Models.OCCT.DesignBuiltNet> | undefined;
    cages?: Map<string, Models.OCCT.DesignBuiltCage> | undefined;
    hollow: Map<string, HollowState>;
    failed: Map<string, FailReason>;
    suppressed: Set<string>;
    owners: Map<string, string>;
    declaredAssets: readonly Models.OCCT.DesignAsset[];
    materials: readonly Models.OCCT.DesignMaterial[];
    sheetDefaults?: Models.OCCT.DesignSheetSettings | undefined;
    sheetOutcomes: ReadonlySet<string>;
    features: Map<string, FeatureSource>;
    drillings: Map<string, () => Drilling>;
    cageFeatures: ReadonlyMap<string, CageSource>;
    cageStates: Map<string, HollowState>;
    cageValues: Map<string, Inputs.Base.SubdCage>;
    uvPatches: Map<string, UvPatches>;
    assets?: DesignAssetData | undefined;
    order: string[];
    used: Set<string>;
    digests: Map<string, string>;
    trace?: Map<string, DesignTrace> | undefined;
    rebinding: Rebinding;
    supplied: ReadonlyMap<string, Models.OCCT.DesignSuppliedOutcome<TopoDS_Shape>>;
    pending: Models.OCCT.DesignPendingScript<TopoDS_Shape>[];
    notes: string[];
}

/** What a build that lists cages lists for a feature from the document alone. */
export interface DesignListing {
    cage: Models.OCCT.DesignBuiltCage;
}

/** What a feature reads, by key, and how it makes what it makes from them. `drills` lists the hole features it drills again, each of which has to know the body as it was before it. `inherited` is what it reads of the document outside itself, such as the sheet settings a sheet takes from the document and its gauge: hashed with the feature, and the parameters it reads count as the feature's. `listing` is what a build that lists cages lists for the feature from the document alone, beside an outcome the caller supplies; a listed feature without one is made, never taken from the caller. */
export interface DesignPlan {
    reads: string[];
    make: () => DesignOutcome;
    drills?: readonly string[];
    listing?: () => DesignListing;
    salt?: string;
    inherited?: unknown;
}

/** What a build is given besides the document: the package, the kernel and the cache it shares between builds. */
export interface DesignRunContext {
    occt: OCCTService;
    occ: BitbybitOcctModule;
    och: OccHelper;
    base: BaseBitByBit;
    cache: DesignCache;
    assets?: DesignAssetData | undefined;
    /** The outcomes a larger build has used so far, when a run is one part of it: the run adds to them, and the larger build trims the cache once, at its end. */
    used?: Set<string> | undefined;
    /** The digests of the asset contents a larger build has worked out so far, by asset id, so a file every part document imports is hashed once a build. */
    digests?: Map<string, string> | undefined;
    /** Whether lost references with hints take the faces most like them (`report`) or only offer them (`never`, the default). */
    rebind?: "never" | "report" | undefined;
    /** When given, receives a hint for every face reference the run resolves, by its JSON pointer. */
    hints?: Map<string, Models.OCCT.DesignReferenceHint | null> | undefined;
    /** Outcomes the caller made or kept, taken instead of making the features whose hashes they carry. */
    outcomes?: readonly Models.OCCT.DesignSuppliedOutcome<TopoDS_Shape>[] | undefined;
    /** Whether the result lists the sketches the run drew. */
    sketches?: boolean | undefined;
    /** Whether the result lists the nets the run's freeform face features moved. */
    nets?: boolean | undefined;
    /** Whether the result lists the cages the run's subd features read. */
    cages?: boolean | undefined;
    /** When given, counts each feature run so the build's progress can be reported. */
    progress?: DesignProgress | undefined;
}

const BODY_KEY_PREFIX = "body:";

const SKETCH_KEY_PREFIX = "sketch:";

const CAGE_KEY_PREFIX = "cage:";

/** The key a body is read and written by. */
export function bodyKey(name: string): string {
    return `${BODY_KEY_PREFIX}${name}`;
}

/** The key a sketch is read and written by. */
export function sketchKey(id: string): string {
    return `${SKETCH_KEY_PREFIX}${id}`;
}

/** The key the cage a feature makes is read by, whether or not it makes a body. */
export function cageKey(id: string): string {
    return `${CAGE_KEY_PREFIX}${id}`;
}

/** Whether a key is a body's. */
export function isBodyKey(key: string): boolean {
    return key.startsWith(BODY_KEY_PREFIX);
}

/** Whether a key is a sketch's. */
export function isSketchKey(key: string): boolean {
    return key.startsWith(SKETCH_KEY_PREFIX);
}

/** Whether a key is a cage's. */
export function isCageKey(key: string): boolean {
    return key.startsWith(CAGE_KEY_PREFIX);
}

/** The body name, sketch id or cage feature id a key is made of. */
export function nameInKey(key: string): string {
    return key.slice(key.indexOf(":") + 1);
}
