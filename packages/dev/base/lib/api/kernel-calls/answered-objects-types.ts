/**
 * An object a kernel worker keeps, as an answer of the worker names it.
 * @beta
 */
export interface KernelObjectReference {
    /** What kind of object it is */
    type: string;
    /** The key the worker keeps it under */
    hash: string | number;
}

/**
 * An object given back to its worker.
 * @beta
 */
export interface GivenBackObject extends KernelObjectReference {
    /** How many of the answers that named it have been given back */
    answers: number;
}

/**
 * What a worker is asked when objects are given back.
 * @beta
 */
export interface GivenBackObjects {
    /** The epoch the answers were counted in; undefined only asks for the epoch */
    epoch: number | undefined;
    /** The objects */
    objects: GivenBackObject[];
}

/**
 * What a worker answers when objects are given back.
 * @beta
 */
export interface CacheEpoch {
    /** The epoch of its cache now */
    epoch: number;
}

/**
 * An answer of a worker that named objects.
 */
export interface NotedAnswer {
    /** The number of its call */
    readonly call: number;
    /** The epoch it was counted in, when that was known */
    readonly epoch: number | undefined;
    /** How many hold each object, by its key */
    readonly holders: Map<string, number>;
}
