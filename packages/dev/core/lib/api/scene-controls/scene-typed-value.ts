import type { NumberScale } from "./scene-numbers-types";
import { DEGREE_WORDS, FOLLOWING_UNIT, MILLIMETRES, ZERO_CODES } from "./scene-numbers.constants";

const DOUBLE_PRIMES = /[″“”]/g;
const PRIMES = /[′‘’]/g;
const MINUS_SIGNS = /[‒–−]/g;
const FRACTION_LETTERS = /(\d)\s*([¼-¾⅐-⅞])/g;
const FRACTION_SLASH = /\u2044/g;
const HIDDEN_LETTERS = /\p{Cf}/gu;
const OTHER_DIGITS = /(?![0-9])\p{Nd}/gu;
const ANY_DIGIT = /\p{Nd}/u;
const ARABIC_DECIMAL = /٫/g;
const ARABIC_GROUP = /٬/g;

const AMOUNT = /^(?:(\d+)\s*\/\s*(\d+)|(\d+(?:[ ']\d{3})+(?![\d/])(?:[.,]\d+)?|\d[\d.,]*|[.,]\d+)(?:[\s-]+(\d+)\s*\/\s*(\d+))?)\s*([^\d\s.,+/-]+)?\s*/;
const GROUPED = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/;
const SIMPLE_UNIT = /^[^\d\s.,+/-]+$/;
const METRES = /^(milli|centi|deci|kilo)?met(?:re|er)s?$/;
const SPACED = /[ ']/g;
const EITHER_MARK = /[.,]/g;

function asciiDigit(digit: string): string {
    const code = digit.codePointAt(0) ?? 0;
    let value = 0;
    while (value < ZERO_CODES - 1 && ANY_DIGIT.test(String.fromCodePoint(code - value - 1))) {
        value++;
    }
    return String(value);
}

const plainText = (text: string): string => text
    .replace(FRACTION_LETTERS, "$1 $2")
    .replace(DOUBLE_PRIMES, "\"")
    .replace(PRIMES, "'")
    .normalize("NFKC")
    .replace(FRACTION_SLASH, "/")
    .replace(HIDDEN_LETTERS, "")
    .replace(MINUS_SIGNS, "-")
    .replace(OTHER_DIGITS, asciiDigit)
    .replace(ARABIC_DECIMAL, ",")
    .replace(ARABIC_GROUP, "")
    .trim()
    .toLowerCase();

function plainNumber(text: string, decimalMark: string): number {
    const body = text.replace(SPACED, "");
    const [whole = "", fraction, ...rest] = body.split(decimalMark);
    if (rest.length > 0) {
        return GROUPED.test(body) ? Number(body.replace(EITHER_MARK, "")) : NaN;
    }
    if (GROUPED.test(whole)) {
        return Number(`${whole.replace(EITHER_MARK, "")}.${fraction ?? ""}`);
    }
    return Number(fraction === undefined ? whole.replace(",", ".") : `${whole}.${fraction}`);
}

const shortUnit = (unit: string): string => unit.replace(METRES, (_, prefix: string = "") => `${prefix.charAt(0)}m`);

function factorOf(given: string | undefined, own: string): number | undefined {
    if (given === undefined || given === own || (DEGREE_WORDS.includes(given) && DEGREE_WORDS.includes(own))) {
        return 1;
    }
    const from = MILLIMETRES[given];
    const to = MILLIMETRES[own];
    return from === undefined || to === undefined ? undefined : from / to;
}

function sumOfAmounts(text: string, own: string, decimalMark: string): number | undefined {
    let rest = text;
    let sum = 0;
    let before: string | undefined;
    do {
        const match = AMOUNT.exec(rest);
        if (!match) {
            return undefined;
        }
        const [all, top, bottom, number, extraTop, extraBottom, word] = match;
        const given = word && shortUnit(word);
        const unit = given ?? (before === undefined ? undefined : FOLLOWING_UNIT[before]);
        const factor = factorOf(unit, own);
        if (factor === undefined || (before !== undefined && unit === undefined)) {
            return undefined;
        }
        const amount = number === undefined ? Number(top) / Number(bottom) : plainNumber(number, decimalMark);
        const extra = extraTop === undefined ? 0 : Number(extraTop) / Number(extraBottom);
        sum += (amount + extra) * factor;
        before = given ?? own;
        rest = rest.slice(all.length);
    } while (rest !== "");
    return Number.isFinite(sum) ? sum : undefined;
}

const withoutOwnUnit = (text: string, own: string): string => (own !== "" && !SIMPLE_UNIT.test(own) && text.endsWith(own) ? text.slice(0, -own.length).trim() : text);

export function typedValue(text: string, now: number, scale: NumberScale, decimalMark: string): number | undefined {
    const own = plainText(scale.unit);
    const plain = withoutOwnUnit(plainText(text), own);
    const sign = plain.startsWith("+") || plain.startsWith("-") ? plain.charAt(0) : "";
    const amount = sumOfAmounts(plain.slice(sign.length).trim(), shortUnit(own), decimalMark);
    if (amount === undefined || sign === "") {
        return amount;
    }
    if (sign === "+") {
        return now + amount;
    }
    return scale.min < 0 ? -amount : now - amount;
}
