import type {
    ErrorDetail,
    OutputOptions,
    TaskDetail,
    TaskDownload,
    SubTaskSummary,
} from "./schema-exports.js";

/** Generic success envelope with typed data. */
export interface ApiSuccess<T = unknown> {
    readonly ok: true;
    readonly data: T;
}

/** Generic error envelope. */
export interface ApiError {
    readonly ok: false;
    readonly error: Readonly<ErrorDetail>;
}

/** Discriminated union of success / error. */
export type ApiResponse<T = unknown> = ApiSuccess<T> | ApiError;

/** Model submission with typed params. */
export interface ModelSubmission<TParams = Record<string, unknown>> {
    readonly params?: TParams;
    readonly outputs: OutputOptions;
}

/** One variation of a batch: its own params. */
export interface BatchModelItem<TParams = Record<string, unknown>> {
    readonly params?: TParams;
}

/** Batch model submission (multiple param sets, one output config). */
export interface BatchModelSubmission<TParams = Record<string, unknown>> {
    readonly items: readonly BatchModelItem<TParams>[];
    readonly outputs: OutputOptions;
}

/** Compound task detail (extends TaskDetail with sub-tasks). */
export interface CompoundTaskDetail extends TaskDetail {
    readonly subTasks: readonly SubTaskSummary[];
}

/** A task waited for to its end, with the download URLs of its results. */
export interface FinishedTask {
    taskId: string;
    downloads: TaskDownload[];
}

/** One variation of a finished batch: `index` is its place in the batch, and `downloads` is empty when it did not complete. */
export interface FinishedSubTask extends FinishedTask {
    index: number;
}

/** A batch waited for to its end. */
export interface FinishedBatch {
    taskId: string;
    subTasks: readonly FinishedSubTask[];
}

/** The details of a task waited for to its end, with the download URLs of its results. */
export interface DownloadedTask {
    task: TaskDetail;
    downloads: TaskDownload[];
}

type KnownResultFormat =
    | "glb"
    | "step"
    | "stpz"
    | "stl"
    | "3mf"
    | "brep"
    | "brep-binary"
    | "dxf"
    | "svg"
    | "pdf"
    | "outlines"
    | "flat-meshes"
    | "decomposed-mesh"
    | "recording"
    | "metadata";

/**
 * The format of a result to download. Any other name `tasks.getResults` gives is taken too, such as `program-1`,
 * the first program of a milling job.
 */
export type ResultFormat = KnownResultFormat | (string & Record<never, never>);
