import type * as Inputs from "../../../inputs";
import { HALF_TURN_DEGREES } from "./angles.constants";
import { BINOMIAL_ROWS, NICE_MANTISSAS } from "./scalars.constants";

const MILLIONTH_PLACES = 6;
const DECIMAL_BASE = 10;

const SMOOTHSTEP_RISE = 3;
const NICE_SLACK = 1e-9;
const SURE_DIGITS = 15;
const MOST_PLACES = 100;

export const smoothstep = (value: number): number => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (SMOOTHSTEP_RISE - 2 * t);
};

export const roundedTo = (value: number, places: number): number => {
    const rounded = Math.round(value * Math.pow(DECIMAL_BASE, places)) / Math.pow(DECIMAL_BASE, places);
    return rounded === 0 ? 0 : rounded;
};

export const roundedToDigits = (value: number, digits: number): number => Number(value.toPrecision(digits));

export const roundedToMillionths = (value: number): number => roundedTo(value, MILLIONTH_PLACES);

export const fractionOf = (value: number): number => value - Math.floor(value);

export const radiansOf = (degrees: number): number => degrees * Math.PI / HALF_TURN_DEGREES;

export const degreesOf = (radians: number): number => radians * HALF_TURN_DEGREES / Math.PI;

export const angleOfCosine = (cosine: number): number => Math.acos(Math.min(1, Math.max(-1, cosine)));

export const interpolated = (start: number, end: number, share: number): number => start + (end - start) * share;

export const clamped = (value: number, least: number, most: number): number => Math.max(least, Math.min(most, value));

const placesOf = (value: number): number => {
    const [mantissa = "", exponent = "0"] = value.toExponential(SURE_DIGITS - 1).split("e");
    const [, digits = ""] = mantissa.split(".");
    return Math.max(0, digits.replace(/0+$/, "").length - Number(exponent));
};

export const roundedToStep = (value: number, step: number, start: number): number => {
    if (!(step > 0) || !Number.isFinite(step)) {
        return value;
    }
    const places = Math.min(MOST_PLACES, Math.max(placesOf(step), placesOf(start)));
    const rounded = Number((start + Math.round((value - start) / step) * step).toFixed(places));
    return rounded === 0 ? 0 : rounded;
};

export const wrapped = (value: number, start: number, end: number): number => {
    const range = end - start;
    if (range === 0) {
        return start;
    }
    const normalized = (value - start) % range;
    return normalized < 0 ? normalized + end : normalized + start;
};

export const wrappedIndex = (index: number, count: number): number => ((index % count) + count) % count;

const pascalTriangle = (): Float64Array => {
    const table = new Float64Array(BINOMIAL_ROWS * BINOMIAL_ROWS);
    for (let n = 0; n < BINOMIAL_ROWS; n++) {
        table[n * BINOMIAL_ROWS] = 1;
        for (let k = 1; k <= n; k++) {
            table[n * BINOMIAL_ROWS + k] = table[(n - 1) * BINOMIAL_ROWS + k - 1]! + table[(n - 1) * BINOMIAL_ROWS + k]!;
        }
    }
    return table;
};

const BINOMIALS = pascalTriangle();

export const binomial = (n: number, k: number): number => {
    if (k < 0 || k > n) {
        return 0;
    }
    if (n < BINOMIAL_ROWS) {
        return BINOMIALS[n * BINOMIAL_ROWS + k]!;
    }
    const fewer = Math.min(k, n - k);
    let product = 1;
    for (let factor = 1; factor <= fewer; factor++) {
        product = (product * (n - fewer + factor)) / factor;
    }
    return product;
};

export function shortestAngle(from: number, to: number, fullTurn: number): number {
    const half = fullTurn / 2;
    const delta = (to - from) % fullTurn;
    if (delta > half) {
        return from + delta - fullTurn;
    }
    return delta < -half ? from + delta + fullTurn : from + delta;
}

function niceValue(mantissa: number, exponent: number): number {
    return Number(`${String(mantissa)}e${String(exponent)}`);
}

export function niceStep(value: number, direction: `${Inputs.Math.niceStepDirectionEnum}`): number {
    const exponent = Math.floor(Math.log10(value));
    const candidates = [exponent - 1, exponent, exponent + 1].flatMap(each => NICE_MANTISSAS.map(mantissa => niceValue(mantissa, each)));
    if (direction === "up") {
        return candidates.find(candidate => candidate >= value * (1 - NICE_SLACK)) ?? candidates[candidates.length - 1]!;
    }
    if (direction === "down") {
        return candidates.filter(candidate => candidate <= value * (1 + NICE_SLACK)).pop() ?? candidates[0]!;
    }
    return candidates.reduce((best, candidate) => Math.abs(Math.log(candidate / value)) < Math.abs(Math.log(best / value)) ? candidate : best);
}

function greatestCommonDivisor(first: number, second: number): number {
    let [a, b] = [first, second];
    while (b !== 0) {
        [a, b] = [b, a % b];
    }
    return a;
}

export function fractionText(value: number, denominator: number): string {
    const units = Math.round(Math.abs(value) * denominator);
    const whole = Math.floor(units / denominator);
    const rest = units - whole * denominator;
    const common = greatestCommonDivisor(rest, denominator);
    const sign = value < 0 && units > 0 ? "-" : "";
    if (rest === 0) {
        return `${sign}${String(whole)}`;
    }
    const part = `${String(rest / common)}/${String(denominator / common)}`;
    return whole === 0 ? `${sign}${part}` : `${sign}${String(whole)}-${part}`;
}

export function radicalInverse(index: number, base: number): number {
    let [rest, share, sum] = [index, 1 / base, 0];
    while (rest > 0) {
        sum += (rest % base) * share;
        rest = Math.floor(rest / base);
        share /= base;
    }
    return sum;
}
