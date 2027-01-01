import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls/errors";
import { isFiniteNumber } from "../../../kernel-calls/unknown-values";
import type { NumberLimits } from "../helper-types";
import { isFrameShaped, isTriple, squareFrame, unitOf } from "./frame-axes";
import { composed, isTransformMatrix } from "./matrices";
import { POSITION_SIZE } from "./matrices.constants";
import { isQuaternion, unitQuaternion } from "./quaternions";

type Point3 = Inputs.Base.Point3;
type Vec3 = Inputs.Base.Vector3;

const NORMALS_AND_POSITIONS = 2;

export const propertyOf = (prefix: string, field: string): string => (prefix === "" ? field : prefix.slice(0, -1));

const rangeWords = (least: number, most: number): string => (most === Infinity ? `${least} or more` : `from ${least} to ${most}`);

export const isWholeNumberWithin = (value: unknown, least: number, most: number): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most;

export const wholeNumberIssue = (value: unknown, least: number, most: number): string | undefined => (isWholeNumberWithin(value, least, most) ? undefined : `must be a whole number ${rangeWords(least, most)}`);

const isWithin = (value: unknown, bounds: NumberLimits): value is number =>
    isFiniteNumber(value)
    && (bounds.above === undefined || value > bounds.above)
    && (bounds.atLeast === undefined || value >= bounds.atLeast)
    && (bounds.below === undefined || value < bounds.below)
    && (bounds.atMost === undefined || value <= bounds.atMost);

const wordsOf = ({ above, atLeast, below, atMost }: NumberLimits): string => {
    if (above === undefined && atLeast !== undefined && below === undefined && atMost !== undefined) {
        return `a finite number from ${atLeast} to ${atMost}`;
    }
    const hasUpperEnd = below !== undefined || atMost !== undefined;
    const words = [
        above === undefined ? "" : `above ${above}`,
        atLeast === undefined ? "" : hasUpperEnd ? `at least ${atLeast}` : `${atLeast} or more`,
        below === undefined ? "" : `below ${below}`,
        atMost === undefined ? "" : `at most ${atMost}`,
    ].filter(part => part !== "");
    return words.length === 0 ? "a finite number" : `a finite number ${words.join(" and ")}`;
};

export const checkedWithin = (value: unknown, property: string, bounds: NumberLimits, shown = property): number => {
    if (!isWithin(value, bounds)) {
        throw new InputError(`\`${shown}\` must be ${wordsOf(bounds)}; it is ${String(value)}.`, property);
    }
    return value;
};

export const checkedNumber = (value: unknown, property: string, least = -Infinity, most = Infinity, shown = property): number =>
    checkedWithin(value, property, { ...(least === -Infinity ? {} : { atLeast: least }), ...(most === Infinity ? {} : { atMost: most }) }, shown);

export const checkedNumberList = (value: unknown, property: string, bounds: NumberLimits = {}): number[] => {
    if (!Array.isArray(value)) {
        throw new InputError(`\`${property}\` is not a list of numbers.`, property);
    }
    const faulty = value.findIndex(item => !isWithin(item, bounds));
    if (faulty !== -1) {
        throw new InputError(`\`${property}\` holds ${String(value[faulty])} at position ${faulty}; each is ${wordsOf(bounds)}.`, property);
    }
    return value as number[];
};

export const checkedBounds = (value: unknown, property: string, length: number, open: number): number[] => {
    if (value === undefined) {
        return new Array<number>(length).fill(open);
    }
    if (!Array.isArray(value) || value.length !== length || !value.every(bound => isFiniteNumber(bound) || bound === open)) {
        throw new InputError(`\`${property}\` has to hold ${length} numbers, one for each value; ${open} leaves a value open.`, property);
    }
    return value as number[];
};

export const checkedWhole = (value: unknown, property: string, least: number, most = Infinity, shown = property): number => {
    const issue = wholeNumberIssue(value, least, most);
    if (issue !== undefined) {
        throw new InputError(`\`${shown}\` ${issue}; it is ${String(value)}.`, property);
    }
    return value as number;
};

export const checkedCount = (value: unknown, property: string): number => {
    if (!(typeof value === "number" && value >= 1 && (Number.isSafeInteger(value) || value === Infinity))) {
        throw new InputError(`\`${property}\` must be a whole number of 1 or more; it is ${String(value)}.`, property);
    }
    return value;
};

export const checkedIndexes = (value: unknown, property: string): number[] => {
    if (!Array.isArray(value)) {
        throw new InputError(`\`${property}\` is not a list of indexes.`, property);
    }
    const faulty = value.find(index => !(typeof index === "number" && Number.isSafeInteger(index) && index >= 0));
    if (faulty !== undefined) {
        throw new InputError(`\`${property}\` holds ${String(faulty)}, which is not an index: indexes are whole numbers from 0.`, property);
    }
    return value as number[];
};

export const checkedFlag = (value: unknown, property: string): boolean => {
    if (typeof value !== "boolean") {
        throw new InputError(`\`${property}\` must be true or false; it is ${String(value)}.`, property);
    }
    return value;
};

export const checkedChoice = <T>(value: unknown, allowed: readonly T[], property: string, shown = property): T => {
    if (!allowed.includes(value as T)) {
        throw new InputError(`\`${shown}\` is ${String(value)}, which is none of ${allowed.join(", ")}.`, property);
    }
    return value as T;
};

const checkedTriple = (value: unknown, property: string, shown: string, noun: string): Vec3 => {
    if (!isTriple(value)) {
        throw new InputError(`\`${shown}\` is not a ${noun}: it needs three finite numbers.`, property);
    }
    return value;
};

export const checkedPoint = (value: unknown, property: string, shown = property): Point3 => checkedTriple(value, property, shown, "point");

export const checkedVector = (value: unknown, property: string, shown = property): Vec3 => checkedTriple(value, property, shown, "vector");

export const checkedPoints = (value: unknown, property: string, shown = property): Point3[] => {
    if (!Array.isArray(value)) {
        throw new InputError(`\`${shown}\` is not a list of points.`, property);
    }
    const faulty = value.findIndex(point => !isTriple(point));
    if (faulty !== -1) {
        throw new InputError(`\`${shown}\` holds something other than a point at position ${faulty}; each is three finite numbers.`, property);
    }
    return value as Point3[];
};

const directionOf = (value: unknown, property: string, shown: string): [given: Vec3, unit: Vec3] => {
    const given = checkedTriple(value, property, shown, "direction");
    const unit = unitOf(given);
    if (unit === undefined) {
        throw new InputError(`\`${shown}\` is [0, 0, 0], which points nowhere.`, property);
    }
    return [given, unit];
};

export const checkedDirection = (value: unknown, property: string, shown = property): Vec3 => directionOf(value, property, shown)[0];

export const checkedUnitDirection = (value: unknown, property: string, shown = property): Vec3 => directionOf(value, property, shown)[1];

export const checkedUnitQuaternion = (value: unknown, property: string): Inputs.Base.Quaternion => {
    const unit = isQuaternion(value) ? unitQuaternion(value) : undefined;
    if (unit === undefined) {
        throw new InputError(`\`${property}\` has to be four finite numbers, not all 0.`, property);
    }
    return unit;
};

export const checkedFrame = (value: unknown, property: string): Inputs.Base.Frame => {
    if (!isFrameShaped(value)) {
        throw new InputError(`\`${property}\` is not a frame: it needs \`origin\`, \`normal\` and \`direction\`, three finite numbers each.`, property);
    }
    const fault = squareFrame(value.origin, value.normal, value.direction);
    if (fault === "normal") {
        throw new InputError(`\`${property}\` is not a frame: its \`normal\` has no length.`, property);
    }
    if (fault === "direction") {
        throw new InputError(`\`${property}\` is not a frame: its \`direction\` runs along its \`normal\` or has no length.`, property);
    }
    return value;
};

export const checkedFrames = (value: unknown, property: string): Inputs.Base.Frame[] => {
    if (!Array.isArray(value)) {
        throw new InputError(`\`${property}\` is not a list of frames.`, property);
    }
    return value.map((frame, index) => {
        try {
            return checkedFrame(frame, property);
        } catch (error) {
            throw error instanceof InputError ? new InputError(error.message.replace(`\`${property}\` is`, `\`${property}\` at position ${index} is`), property) : error;
        }
    });
};

const matricesOf = (value: unknown): unknown[] =>
    isTransformMatrix(value) ? [value] : Array.isArray(value) ? value.flatMap(matricesOf) : [value];

export const checkedPlacements = (value: unknown, property: string): number[][] => {
    if (!Array.isArray(value)) {
        throw new InputError(`\`${property}\` is not a list of placements.`, property);
    }
    return value.map((entry, position) => {
        const matrices = matricesOf(entry);
        if (matrices.length === 0 || !matrices.every(isTransformMatrix)) {
            throw new InputError(`\`${property}\` holds something other than a placement at position ${position}: each is a matrix of sixteen finite numbers, or a list of them.`, property);
        }
        return composed(matrices);
    });
};

export const checkedTransformation = (value: unknown, property: string, atLeastOne = false, shown = property): Inputs.Base.TransformMatrix[] => {
    const matrices = matricesOf(value);
    if (!matrices.every(isTransformMatrix)) {
        throw new InputError(`\`${shown}\` is not a matrix of 16 finite numbers, or a list of them.`, property);
    }
    if (atLeastOne && matrices.length === 0) {
        throw new InputError(`\`${shown}\` holds no matrix: it needs a matrix of 16 finite numbers, or a list of them.`, property);
    }
    return matrices;
};

export const checkedMapBuffer = (values: ArrayLike<number>, property: string, noun: string, pointCount: number, sampleCount: number, output: Float32Array | Float64Array | undefined): Float32Array | Float64Array => {
    const needed = pointCount * POSITION_SIZE;
    if (values === null || typeof values !== "object" || values.length < needed) {
        throw new InputError(`\`${property}\` must hold the ${needed} numbers of the map's ${noun}, x, y and z of each.`, property);
    }
    const length = sampleCount * POSITION_SIZE * NORMALS_AND_POSITIONS;
    if (output !== undefined && output.length < length) {
        throw new InputError(`\`output\` holds ${output.length} numbers; the map's positions and normals need ${length}.`, "output");
    }
    return output ?? new Float64Array(length);
};
