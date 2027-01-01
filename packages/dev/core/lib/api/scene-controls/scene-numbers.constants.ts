import { millimetresPerUnitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/lengths";

export const MOST_DECIMALS = 4;
export const SIGNIFICANT_DECIMALS = 2;
export const OFF_GRID_DECIMALS = 2;
export const DECIMAL_SLACK = 1e-9;
export const INCH_FRACTIONS: readonly number[] = [2, 4, 8, 16, 32, 64];
export const MARK_SAMPLE = 1.5;
export const ZERO_CODES = 10;

const INCH = millimetresPerUnitOf("in");

export const MILLIMETRES: Readonly<Record<string, number>> = {
    mm: millimetresPerUnitOf("mm"), cm: millimetresPerUnitOf("cm"), dm: 100, m: millimetresPerUnitOf("m"), km: 1000000,
    in: INCH, inch: INCH, inches: INCH, "\"": INCH, "''": INCH,
    ft: 304.8, foot: 304.8, feet: 304.8, "'": 304.8,
    yd: 914.4, yard: 914.4, yards: 914.4,
};

export const FOLLOWING_UNIT: Readonly<Record<string, string>> = { ft: "in", foot: "in", feet: "in", "'": "in", m: "cm" };

export const DEGREE_WORDS: readonly string[] = ["°", "deg", "degree", "degrees"];

export const INCH_UNITS: readonly string[] = ["in", "inch", "inches", "\"", "ft", "foot", "feet", "'"];
export const DEFAULT_MOST = 100;
export const STRIDES_WITHOUT_STEP = 100;
