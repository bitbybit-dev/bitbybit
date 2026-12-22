import { Base } from "../base-inputs";

/**
 * A solid and a tolerance for `manifold.operations.refineToTolerance` and
 * `manifold.operations.setTolerance`.
 */
export class ManifoldRefineToleranceDto<T> {
    constructor(manifold?: T, tolerance?: number) {
        if (manifold !== undefined) { this.manifold = manifold; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The solid to work on.
     */
    manifold!: T;
    /**
     * The largest distance allowed between the triangles and the smooth surface they stand for, in
     * model units.
     * @default 1e-6
     * @minimum 0
     * @maximum Infinity
     * @step 1e-7
     */
    tolerance?: number | undefined = 1e-6;
}
/**
 * A solid and an edge length for `manifold.operations.refineToLength`.
 */
export class ManifoldRefineLengthDto<T> {
    constructor(manifold?: T, length?: number) {
        if (manifold !== undefined) { this.manifold = manifold; }
        if (length !== undefined) { this.length = length; }
    }
    /**
     * The solid to refine.
     */
    manifold!: T;
    /**
     * The rough length every edge is split down to, in model units.
     * @default 0.1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    length?: number | undefined = 0.1;
}
/**
 * A solid and a count for `manifold.operations.refine`.
 */
export class ManifoldRefineDto<T> {
    constructor(manifold?: T, number?: number) {
        if (manifold !== undefined) { this.manifold = manifold; }
        if (number !== undefined) { this.number = number; }
    }
    /**
     * The solid to refine.
     */
    manifold!: T;
    /**
     * How many pieces every edge is split into; must be more than 1 to change anything.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    number?: number | undefined = 1;
}
/**
 * A solid and a normal channel for `manifold.operations.smoothByNormals`.
 */
export class ManifoldSmoothByNormalsDto<T> {
    constructor(manifold?: T, normalIdx?: number) {
        if (manifold !== undefined) { this.manifold = manifold; }
        if (normalIdx !== undefined) { this.normalIdx = normalIdx; }
    }
    /**
     * The solid to mark for smoothing.
     */
    manifold!: T;
    /**
     * The first of the three property channels holding the normals. Normals always start at the
     * first channel, so only 0 is allowed.
     * @default 0
     * @minimum 0
     * @maximum 0
     * @step 1
     */
    normalIdx?: number | undefined = 0;
}
/**
 * A solid and a tolerance for `manifold.operations.simplify`.
 */
export class ManifoldSimplifyDto<T> {
    constructor(manifold?: T, tolerance?: number) {
        if (manifold !== undefined) { this.manifold = manifold; }
        if (tolerance !== undefined) { this.tolerance = tolerance; }
    }
    /**
     * The solid to simplify.
     */
    manifold!: T;
    /**
     * How far surfaces may move while vertices are removed, in model units; left out or below the
     * solid's own tolerance, that tolerance is used.
     * @default undefined
     * @minimum 0
     * @maximum Infinity
     * @step 0.001
     * @optional true
     */
    tolerance?: number | undefined;
}
/**
 * A solid, a property count and a fill function for `manifold.operations.setProperties`.
 */
export class ManifoldSetPropertiesDto<T> {
    constructor(manifold?: T, numProp?: number, propFunc?: (newProp: number[], position: Base.Vector3, oldProp: number[]) => void) {
        if (manifold !== undefined) { this.manifold = manifold; }
        if (numProp !== undefined) { this.numProp = numProp; }
        if (propFunc !== undefined) { this.propFunc = propFunc; }
    }
    /**
     * The solid whose vertex properties are rewritten.
     */
    manifold!: T;
    /**
     * How many properties each vertex has afterwards.
     * @default 3
     * @minimum 0
     * @maximum Infinity
     * @step 1
     */
    numProp?: number | undefined = 3;
    /**
     * A function that receives the new property array, the vertex position and the old properties,
     * and fills the new array in place.
     * @default undefined
     */
    propFunc!: (newProp: number[], position: Base.Vector3, oldProp: number[]) => void;
}
/**
 * A solid, the mapping that lays texture coordinates on it, where an image goes on them and the
 * angle of its sharp edges, for `manifold.operations.setUvs`.
 * @beta
 */
export class ManifoldSetUvsDto<T> {
    constructor(manifold?: T, mapping?: Base.uvMappingEnum, frame?: Base.Frame, size?: Base.Vector2, rotation?: number, offset?: Base.Vector2, angle?: number) {
        if (manifold !== undefined) { this.manifold = manifold; }
        if (mapping !== undefined) { this.mapping = mapping; }
        if (frame !== undefined) { this.frame = frame; }
        if (size !== undefined) { this.size = size; }
        if (rotation !== undefined) { this.rotation = rotation; }
        if (offset !== undefined) { this.offset = offset; }
        if (angle !== undefined) { this.angle = angle; }
    }
    /**
     * The solid to lay texture coordinates on.
     * @default undefined
     */
    manifold!: T;
    /**
     * How the coordinates are laid on the solid. `auto`, `triplanar` and `unwrap` lay
     * `box`; `uv` and `surface` read coordinates the solid already carries.
     * @default auto
     */
    mapping?: Base.uvMappingEnum | undefined = Base.uvMappingEnum.auto;
    /**
     * The frame mappings use: `planar` looks along its normal, `cylindrical` and `spherical`
     * wrap round it, `box` picks its axes; left out, the Y-up ground.
     * @default undefined
     * @optional true
     */
    frame?: Base.Frame | undefined;
    /**
     * The width and height one copy of the image covers on the solid, in model units; left out,
     * the coordinates stay in model units, for a look to place.
     * @default undefined
     * @optional true
     */
    size?: Base.Vector2 | undefined;
    /**
     * How far the image is turned, in degrees counterclockwise as the solid is seen from outside.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    rotation?: number | undefined = 0;
    /**
     * How far the image is moved, right and up along its own sides, in model units.
     * @default [0, 0]
     */
    offset?: Base.Vector2 | undefined = [0, 0];
    /**
     * Triangles turning from each other by more than this, in degrees, keep a sharp edge in the
     * stored normals; 0 shades every triangle flat, 180 smooths every edge.
     * @default 30
     * @minimum 0
     * @maximum 180
     * @step 1
     */
    angle?: number | undefined = 30;
}
/**
 * A solid and the smoothing settings for `manifold.operations.smoothOut`.
 */
export class ManifoldSmoothOutDto<T> {
    constructor(manifold?: T, minSharpAngle?: number, minSmoothness?: number) {
        if (manifold !== undefined) { this.manifold = manifold; }
        if (minSharpAngle !== undefined) { this.minSharpAngle = minSharpAngle; }
        if (minSmoothness !== undefined) { this.minSmoothness = minSmoothness; }
    }
    /**
     * The solid to mark for smoothing.
     */
    manifold!: T;
    /**
     * Edges bent more than this, in degrees, stay sharp; the rest are smoothed. At 0 nothing is
     * smoothed.
     * @default 60
     * @minimum 0
     * @maximum 180
     * @step 1
     */
    minSharpAngle?: number | undefined = 60;
    /**
     * How much the sharp edges are rounded. Kept edges are always hard, so only 0 is allowed; raise
     * `minSharpAngle` to smooth more edges.
     * @default 0
     * @minimum 0
     * @maximum 0
     * @step 0.1
     */
    minSmoothness?: number | undefined = 0;
}
