import * as Inputs from "../inputs";
import { resolveDto } from "../kernel-calls";
import type * as Resolved from "../resolved-inputs";
import { binomial, clamped, degreesOf, fractionOf, fractionText, interpolated, niceStep, radiansOf, radicalInverse, roundedTo, roundedToDigits, roundedToStep, shortestAngle, smoothstep, wrapped } from "./helpers/geometry/scalars";
import { InputError } from "../kernel-calls/errors";
import { counted } from "../kernel-calls/wording";
import { checkedBounds, checkedNumber, checkedNumberList, checkedWhole, checkedWithin } from "./helpers/geometry/input-checks";
import { askedProblem } from "./helpers/solve/asked-rules";
import { closestValues } from "./helpers/solve/closest-values";
import { singularValues } from "./helpers/solve/dense-rows";
import { checkedUnitOfLength, lengthConverted, millimetresPerUnitOf } from "./helpers/geometry/lengths";
import { eased } from "./helpers/geometry/easing";

const MOST_SIGNIFICANT_DIGITS = 17;
const LEAST_BASE = 2;

/**
 * Arithmetic, rounding, ranges, random numbers and the trigonometric functions on plain numbers.
 * The trigonometric functions take and give angles in radians; `degToRad` and `radToDeg` convert at
 * the boundary, because almost every angle a user types is in degrees. The interpolation helpers
 * (`lerp`, `remap`, `ease`, `smoothstep`, `pingPong`) are the building blocks of animation and
 * parametric variation.
 */
export class MathBitByBit {

    /**
     * Passes a number through unchanged, so a value can be given a name and reused.
     *
     * Example: 42 -> 42
     * @param inputs - The number
     * @returns The same number
     * @group create
     * @shortname number
     * @drawable false
     */
    number(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return resolved.number;
    }

    /**
     * Applies one arithmetic operation to two numbers: add, subtract, multiply, divide, power or
     * modulus.
     *
     * The operation reads `first` then `second`: subtract gives first minus second, power gives
     * first to the power of second.
     * Example: 5 add 3 -> 8, 10 modulus 3 -> 1, 2 power 3 -> 8
     * @param inputs - The two numbers and the operation
     * @returns The result of the operation
     * @group operations
     * @shortname two numbers
     * @drawable false
     * @example
     * ```typescript
     * const result = bitbybit.math.twoNrOperation({ first: 2, second: 3, operation: Bit.Inputs.Math.mathTwoNrOperatorEnum.power });
     * ```
     */
    twoNrOperation(inputs: Inputs.Math.ActionOnTwoNumbersDto): number {
        const resolved = resolveDto(Inputs.Math.ActionOnTwoNumbersDto, inputs) as Resolved.Math.ActionOnTwoNumbersDto;
        let result!: number;
        switch (resolved.operation) {
            case Inputs.Math.mathTwoNrOperatorEnum.add:
                result = resolved.first + resolved.second;
                break;
            case Inputs.Math.mathTwoNrOperatorEnum.subtract:
                result = resolved.first - resolved.second;
                break;
            case Inputs.Math.mathTwoNrOperatorEnum.multiply:
                result = resolved.first * resolved.second;
                break;
            case Inputs.Math.mathTwoNrOperatorEnum.divide:
                result = resolved.first / resolved.second;
                break;
            case Inputs.Math.mathTwoNrOperatorEnum.power:
                result = Math.pow(resolved.first, resolved.second);
                break;
            case Inputs.Math.mathTwoNrOperatorEnum.modulus:
                result = resolved.first % resolved.second;
                break;
            default:
                break;
        }
        return result;
    }

    /**
     * Finds the remainder after dividing one number by another.
     *
     * The sign follows the first number, as it does in JavaScript.
     * Example: 10 modulus 3 -> 1, 17 modulus 5 -> 2
     * @param inputs - The number to divide and the number to divide by
     * @returns The remainder
     * @group operations
     * @shortname modulus
     * @drawable false
     * @example
     * ```typescript
     * const remainder = bitbybit.math.modulus({ number: 17, modulus: 5 });
     * ```
     */
    modulus(inputs: Inputs.Math.ModulusDto): number {
        const resolved = resolveDto(Inputs.Math.ModulusDto, inputs) as Resolved.Math.ModulusDto;
        return this.twoNrOperation({ first: resolved.number, second: resolved.modulus, operation: Inputs.Math.mathTwoNrOperatorEnum.modulus });
    }

    /**
     * Rounds a number to a given number of decimal places.
     *
     * A small negative number rounds to 0, never to -0.
     * Example: 1.32156 to 3 places -> 1.322
     * @param inputs - The number and how many decimal places to keep
     * @returns The rounded number
     * @group operations
     * @shortname round to decimals
     * @drawable false
     * @example
     * ```typescript
     * const rounded = bitbybit.math.roundToDecimals({ number: 1.32156, decimalPlaces: 3 });
     * ```
     */
    roundToDecimals(inputs: Inputs.Math.RoundToDecimalsDto): number {
        const resolved = resolveDto(Inputs.Math.RoundToDecimalsDto, inputs) as Resolved.Math.RoundToDecimalsDto;
        return roundedTo(resolved.number, resolved.decimalPlaces);
    }

    /**
     * Rounds a number to a given number of decimal places and drops the zeros at the end.
     *
     * As a number the result cannot carry trailing zeros anyway; the difference from
     * `roundToDecimals` is that floating-point noise such as 1.320000001 is cleaned to 1.32.
     * Example: 1.32156 to 3 places -> 1.322, 1.320000001 -> 1.32, 1.000 -> 1
     * @param inputs - The number and how many decimal places to keep
     * @returns The rounded number
     * @group operations
     * @shortname round trim zeros
     * @drawable false
     * @example
     * ```typescript
     * const clean = bitbybit.math.roundAndRemoveTrailingZeros({ number: 1.320000001, decimalPlaces: 3 });
     * ```
     */
    roundAndRemoveTrailingZeros(inputs: Inputs.Math.RoundToDecimalsDto): number {
        const resolved = resolveDto(Inputs.Math.RoundToDecimalsDto, inputs) as Resolved.Math.RoundToDecimalsDto;
        const rounded = roundedTo(resolved.number, resolved.decimalPlaces);
        return parseFloat(rounded.toFixed(resolved.decimalPlaces));
    }

    /**
     * Applies one operation to a single number: absolute, negate, square root, rounding,
     * logarithms, the trigonometric functions and their inverses, exponential, or a conversion
     * between radians and degrees.
     *
     * The trigonometric functions work in radians.
     * Example: sqrt of 5 -> 2.236, absolute of -3 -> 3
     * @param inputs - The number and the operation
     * @returns The result of the operation
     * @group operations
     * @shortname one number
     * @drawable false
     * @example
     * ```typescript
     * const root = bitbybit.math.oneNrOperation({ number: 5, operation: Bit.Inputs.Math.mathOneNrOperatorEnum.sqrt });
     * ```
     */
    oneNrOperation(inputs: Inputs.Math.ActionOnOneNumberDto): number {
        const resolved = resolveDto(Inputs.Math.ActionOnOneNumberDto, inputs) as Resolved.Math.ActionOnOneNumberDto;
        let result!: number;
        switch (resolved.operation) {
            case Inputs.Math.mathOneNrOperatorEnum.absolute:
                result = Math.abs(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.negate:
                result = -resolved.number;
                break;
            case Inputs.Math.mathOneNrOperatorEnum.ln:
                result = Math.log(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.log10:
                result = Math.log10(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.tenPow:
                result = Math.pow(10, resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.round:
                result = Math.round(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.floor:
                result = Math.floor(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.ceil:
                result = Math.ceil(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.sqrt:
                result = Math.sqrt(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.sin:
                result = Math.sin(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.cos:
                result = Math.cos(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.tan:
                result = Math.tan(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.asin:
                result = Math.asin(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.acos:
                result = Math.acos(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.atan:
                result = Math.atan(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.log:
                result = Math.log(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.exp:
                result = Math.exp(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.degToRad:
                result = radiansOf(resolved.number);
                break;
            case Inputs.Math.mathOneNrOperatorEnum.radToDeg:
                result = degreesOf(resolved.number);
                break;
            default:
                break;
        }
        return result;
    }

    /**
     * Maps a number from one range onto another, keeping its relative position.
     *
     * A number outside the source range maps proportionally beyond the target range.
     * Example: 5 from [0,10] to [0,100] -> 50, 0.5 from [0,1] to [-10,10] -> 0
     * @param inputs - The number, the range it is in and the range to map it to
     * @returns The number at the same relative position in the target range
     * @group operations
     * @shortname remap
     * @drawable false
     * @example
     * ```typescript
     * const percent = bitbybit.math.remap({ number: 5, fromLow: 0, fromHigh: 10, toLow: 0, toHigh: 100 });
     * ```
     */
    remap(inputs: Inputs.Math.RemapNumberDto): number {
        const resolved = resolveDto(Inputs.Math.RemapNumberDto, inputs) as Resolved.Math.RemapNumberDto;
        return (resolved.number - resolved.fromLow) * (resolved.toHigh - resolved.toLow) / (resolved.fromHigh - resolved.fromLow) + resolved.toLow;
    }

    /**
     * Gives a random number from 0 up to, but not including, 1.
     *
     * Example: 0.342, 0.891 or any other value in that range
     * @returns A random number between 0 and 1
     * @group generate
     * @shortname random 0 - 1
     * @drawable false
     */
    random(): number {
        return Math.random();
    }

    /**
     * Gives a random number between `low` and `high`.
     *
     * Example: low 0, high 10 -> 3.7, 8.2 or any other value between them
     * @param inputs - The low and high ends of the range
     * @returns A random number in the range
     * @group generate
     * @shortname random number
     * @drawable false
     * @example
     * ```typescript
     * const value = bitbybit.math.randomNumber({ low: 0, high: 10 });
     * ```
     */
    randomNumber(inputs: Inputs.Math.RandomNumberDto): number {
        const resolved = resolveDto(Inputs.Math.RandomNumberDto, inputs) as Resolved.Math.RandomNumberDto;
        return Math.random() * (resolved.high - resolved.low) + resolved.low;
    }

    /**
     * Gives a list of random numbers between `low` and `high`.
     *
     * Example: low 0, high 10, count 3 -> [2.5, 7.1, 4.8]
     * @param inputs - The low and high ends of the range and how many numbers to make
     * @returns The random numbers
     * @group generate
     * @shortname random numbers
     * @drawable false
     * @example
     * ```typescript
     * const values = bitbybit.math.randomNumbers({ low: 0, high: 10, count: 3 });
     * ```
     */
    randomNumbers(inputs: Inputs.Math.RandomNumbersDto): number[] {
        const resolved = resolveDto(Inputs.Math.RandomNumbersDto, inputs) as Resolved.Math.RandomNumbersDto;
        const result = [];
        for (let i = 0; i < resolved.count; i++) {
            result.push(this.randomNumber(resolved));
        }
        return result;
    }

    /**
     * Gives numbers between 0 and 1 that fill the range evenly however many are taken, and are the same
     * every time.
     *
     * Random numbers leave gaps and clumps; these do not, which suits sampling. Pair numbers of
     * different prime bases for points of a plane or of space.
     * Example: base 2, count 5 -> [0.5, 0.25, 0.75, 0.125, 0.625]
     * @param inputs - How many numbers, the base they count in, and how many to leave out first
     * @returns The numbers, each above 0 and below 1
     * @group generate
     * @shortname halton numbers
     * @drawable false
     * @example
     * ```typescript
     * const x = bitbybit.math.haltonNumbers({ count: 100, base: 2 });
     * const y = bitbybit.math.haltonNumbers({ count: 100, base: 3 });
     * const points = x.map((value, at): Bit.Inputs.Base.Point3 => [value * 50, y[at] * 50, 0]);
     * ```
     */
    haltonNumbers(inputs: Inputs.Math.HaltonNumbersDto): number[] {
        const resolved = resolveDto(Inputs.Math.HaltonNumbersDto, inputs) as Resolved.Math.HaltonNumbersDto;
        const base = checkedWhole(resolved.base, "base", LEAST_BASE);
        const skip = checkedWhole(resolved.skip, "skip", 0);
        return Array.from({ length: checkedWhole(resolved.count, "count", 0) }, (_, at) => radicalInverse(skip + at + 1, base));
    }

    /**
     * Gives the constant pi, the ratio of a circle's circumference to its diameter.
     *
     * Example: 3.141592653589793
     * @returns The number pi
     * @group generate
     * @shortname π
     * @drawable false
     */
    pi(): number {
        return Math.PI;
    }

    /**
     * Formats a number as text with a fixed number of decimal places, keeping trailing zeros.
     *
     * Example: 3.14159 with 2 places -> '3.14', 5 with 3 places -> '5.000'
     * @param inputs - The number and how many decimal places to show
     * @returns The formatted text
     * @group operations
     * @shortname to fixed
     * @drawable false
     * @example
     * ```typescript
     * const label = bitbybit.math.toFixed({ number: 3.14159, decimalPlaces: 2 });
     * ```
     */
    toFixed(inputs: Inputs.Math.ToFixedDto): string {
        const resolved = resolveDto(Inputs.Math.ToFixedDto, inputs) as Resolved.Math.ToFixedDto;
        return resolved.number.toFixed(resolved.decimalPlaces);
    }

    /**
     * Adds two numbers.
     *
     * Example: 5 and 3 -> 8, -2 and 7 -> 5
     * @param inputs - The two numbers
     * @returns Their sum
     * @group basics
     * @shortname add
     * @drawable false
     * @example
     * ```typescript
     * const sum = bitbybit.math.add({ first: 5, second: 3 });
     * ```
     */
    add(inputs: Inputs.Math.TwoNumbersDto): number {
        const resolved = resolveDto(Inputs.Math.TwoNumbersDto, inputs) as Resolved.Math.TwoNumbersDto;
        return resolved.first + resolved.second;
    }

    /**
     * Subtracts the second number from the first.
     *
     * Example: 10 and 3 -> 7, 5 and 8 -> -3
     * @param inputs - The number to subtract from and the number to subtract
     * @returns Their difference
     * @group basics
     * @shortname subtract
     * @drawable false
     * @example
     * ```typescript
     * const difference = bitbybit.math.subtract({ first: 10, second: 3 });
     * ```
     */
    subtract(inputs: Inputs.Math.TwoNumbersDto): number {
        const resolved = resolveDto(Inputs.Math.TwoNumbersDto, inputs) as Resolved.Math.TwoNumbersDto;
        return resolved.first - resolved.second;
    }

    /**
     * Multiplies two numbers.
     *
     * Example: 5 and 3 -> 15, -2 and 4 -> -8
     * @param inputs - The two numbers
     * @returns Their product
     * @group basics
     * @shortname multiply
     * @drawable false
     * @example
     * ```typescript
     * const product = bitbybit.math.multiply({ first: 5, second: 3 });
     * ```
     */
    multiply(inputs: Inputs.Math.TwoNumbersDto): number {
        const resolved = resolveDto(Inputs.Math.TwoNumbersDto, inputs) as Resolved.Math.TwoNumbersDto;
        return resolved.first * resolved.second;
    }

    /**
     * Divides the first number by the second.
     *
     * Dividing by 0 gives Infinity, as in JavaScript.
     * Example: 10 and 2 -> 5, 7 and 2 -> 3.5
     * @param inputs - The number to divide and the number to divide by
     * @returns Their quotient
     * @group basics
     * @shortname divide
     * @drawable false
     * @example
     * ```typescript
     * const quotient = bitbybit.math.divide({ first: 7, second: 2 });
     * ```
     */
    divide(inputs: Inputs.Math.TwoNumbersDto): number {
        const resolved = resolveDto(Inputs.Math.TwoNumbersDto, inputs) as Resolved.Math.TwoNumbersDto;
        return resolved.first / resolved.second;
    }

    /**
     * Raises the first number to the power of the second.
     *
     * Example: 2 to the 3 -> 8, 5 to the 2 -> 25, 10 to the -1 -> 0.1
     * @param inputs - The base and the exponent
     * @returns The power
     * @group basics
     * @shortname power
     * @drawable false
     * @example
     * ```typescript
     * const cube = bitbybit.math.power({ first: 2, second: 3 });
     * ```
     */
    power(inputs: Inputs.Math.TwoNumbersDto): number {
        const resolved = resolveDto(Inputs.Math.TwoNumbersDto, inputs) as Resolved.Math.TwoNumbersDto;
        return Math.pow(resolved.first, resolved.second);
    }

    /**
     * Finds the square root of a number.
     *
     * A negative number gives NaN.
     * Example: 9 -> 3, 2 -> 1.414
     * @param inputs - The number
     * @returns The square root
     * @group basics
     * @shortname sqrt
     * @drawable false
     */
    sqrt(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.sqrt(resolved.number);
    }

    /**
     * Drops the sign of a number, so the result is never negative.
     *
     * Example: -5 -> 5, 3 -> 3, 0 -> 0
     * @param inputs - The number
     * @returns The absolute value
     * @group basics
     * @shortname abs
     * @drawable false
     */
    abs(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.abs(resolved.number);
    }

    /**
     * Rounds a number to the nearest whole number; halves round up.
     *
     * Example: 3.7 -> 4, 2.3 -> 2, 5.5 -> 6
     * @param inputs - The number
     * @returns The nearest whole number
     * @group basics
     * @shortname round
     * @drawable false
     */
    round(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.round(resolved.number);
    }

    /**
     * Rounds a number down to the whole number below it.
     *
     * Example: 3.7 -> 3, -2.3 -> -3, 5 -> 5
     * @param inputs - The number
     * @returns The whole number below
     * @group basics
     * @shortname floor
     * @drawable false
     */
    floor(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.floor(resolved.number);
    }

    /**
     * Rounds a number up to the whole number above it.
     *
     * Example: 3.2 -> 4, -2.8 -> -2, 5 -> 5
     * @param inputs - The number
     * @returns The whole number above
     * @group basics
     * @shortname ceil
     * @drawable false
     */
    ceil(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.ceil(resolved.number);
    }

    /**
     * Flips the sign of a number.
     *
     * Example: 5 -> -5, -3 -> 3, 0 -> 0
     * @param inputs - The number
     * @returns The number with the opposite sign
     * @group basics
     * @shortname negate
     * @drawable false
     */
    negate(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return -resolved.number;
    }

    /**
     * Finds the natural logarithm of a number: the power e must be raised to for that number.
     *
     * Example: 2.718 -> about 1, 1 -> 0
     * @param inputs - The number, greater than 0
     * @returns The natural logarithm
     * @group basics
     * @shortname ln
     * @drawable false
     */
    ln(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.log(resolved.number);
    }

    /**
     * Finds the base-10 logarithm of a number: the power 10 must be raised to for that number.
     *
     * Example: 100 -> 2, 1000 -> 3, 10 -> 1
     * @param inputs - The number, greater than 0
     * @returns The base-10 logarithm
     * @group basics
     * @shortname log10
     * @drawable false
     */
    log10(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.log10(resolved.number);
    }

    /**
     * Raises 10 to the power of a number.
     *
     * Example: 2 -> 100, 3 -> 1000, -1 -> 0.1
     * @param inputs - The exponent
     * @returns 10 to that power
     * @group basics
     * @shortname ten pow
     * @drawable false
     */
    tenPow(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.pow(10, resolved.number);
    }

    /**
     * Finds the sine of an angle given in radians.
     *
     * Example: 0 -> 0, pi/2 -> 1
     * @param inputs - The angle in radians
     * @returns The sine, between -1 and 1
     * @group basics
     * @shortname sin
     * @drawable false
     */
    sin(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.sin(resolved.number);
    }

    /**
     * Finds the cosine of an angle given in radians.
     *
     * Example: 0 -> 1, pi -> -1
     * @param inputs - The angle in radians
     * @returns The cosine, between -1 and 1
     * @group basics
     * @shortname cos
     * @drawable false
     */
    cos(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.cos(resolved.number);
    }

    /**
     * Finds the tangent of an angle given in radians.
     *
     * Example: 0 -> 0, pi/4 -> about 1
     * @param inputs - The angle in radians
     * @returns The tangent
     * @group basics
     * @shortname tan
     * @drawable false
     */
    tan(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.tan(resolved.number);
    }

    /**
     * Finds the angle, in radians, whose sine is the given number.
     *
     * Example: 0 -> 0, 1 -> pi/2 (about 1.57)
     * @param inputs - A number between -1 and 1
     * @returns The angle in radians
     * @group basics
     * @shortname asin
     * @drawable false
     */
    asin(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.asin(resolved.number);
    }

    /**
     * Finds the angle, in radians, whose cosine is the given number.
     *
     * Example: 1 -> 0, -1 -> pi (about 3.14)
     * @param inputs - A number between -1 and 1
     * @returns The angle in radians
     * @group basics
     * @shortname acos
     * @drawable false
     */
    acos(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.acos(resolved.number);
    }

    /**
     * Finds the angle, in radians, whose tangent is the given number.
     *
     * Example: 0 -> 0, 1 -> pi/4 (about 0.785)
     * @param inputs - The number
     * @returns The angle in radians, between -pi/2 and pi/2
     * @group basics
     * @shortname atan
     * @drawable false
     */
    atan(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.atan(resolved.number);
    }

    /**
     * Raises e, the base of the natural logarithm, to the power of a number.
     *
     * Example: 0 -> 1, 1 -> about 2.718, 2 -> about 7.389
     * @param inputs - The exponent
     * @returns e to that power
     * @group basics
     * @shortname exp
     * @drawable false
     */
    exp(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.exp(resolved.number);
    }

    /**
     * Converts an angle from degrees to radians.
     *
     * Example: 180 -> pi (about 3.14159), 90 -> pi/2
     * @param inputs - The angle in degrees
     * @returns The angle in radians
     * @group basics
     * @shortname deg to rad
     * @drawable false
     */
    degToRad(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return radiansOf(resolved.number);
    }

    /**
     * Converts an angle from radians to degrees.
     *
     * Example: pi -> 180, pi/2 -> 90
     * @param inputs - The angle in radians
     * @returns The angle in degrees
     * @group basics
     * @shortname rad to deg
     * @drawable false
     */
    radToDeg(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return degreesOf(resolved.number);
    }

    /**
     * Converts a length from one unit to another.
     *
     * The factors are exact: an inch is 25.4 millimetres. A length in its own unit comes back
     * unchanged. Example: 1 inch -> 25.4 millimetres, 250 millimetres -> 0.25 metres.
     * @param inputs - The length and the units it is converted from and to
     * @returns The length in `to`
     * @group basics
     * @shortname convert length
     * @drawable false
     * @example
     * ```typescript
     * const millimetres = bitbybit.math.convertLength({ value: 0.25, from: Bit.Inputs.Base.unitOfLengthEnum.inch, to: Bit.Inputs.Base.unitOfLengthEnum.millimetre });
     * ```
     */
    convertLength(inputs: Inputs.Math.ConvertLengthDto): number {
        const resolved = resolveDto(Inputs.Math.ConvertLengthDto, inputs) as Resolved.Math.ConvertLengthDto;
        return lengthConverted(resolved.value, checkedUnitOfLength(resolved.from, "from"), checkedUnitOfLength(resolved.to, "to"));
    }

    /**
     * Gives how many millimetres one of a unit of length holds.
     *
     * Example: inch -> 25.4, centimetre -> 10, metre -> 1000.
     * @param inputs - The unit
     * @returns Millimetres in one of the unit
     * @group basics
     * @shortname millimetres per unit
     * @drawable false
     * @example
     * ```typescript
     * const perInch = bitbybit.math.millimetresPerUnit({ unit: Bit.Inputs.Base.unitOfLengthEnum.inch });
     * ```
     */
    millimetresPerUnit(inputs: Inputs.Math.UnitOfLengthDto): number {
        const resolved = resolveDto(Inputs.Math.UnitOfLengthDto, inputs) as Resolved.Math.UnitOfLengthDto;
        return millimetresPerUnitOf(checkedUnitOfLength(resolved.unit, "unit"));
    }

    /**
     * Writes a number as a whole number and a reduced fraction, rounded to the nearest
     * `1/denominator`, as inch sizes are written.
     *
     * Example: 1.25 with denominator 64 -> "1-1/4", 0.375 -> "3/8", 2 -> "2", -0.5 -> "-1/2".
     * @param inputs - The number and the finest fraction to round to
     * @returns The number as text
     * @group basics
     * @shortname to fraction text
     * @drawable false
     * @example
     * ```typescript
     * const size = bitbybit.math.toFractionText({ number: 0.4375, denominator: 64 });
     * ```
     */
    toFractionText(inputs: Inputs.Math.FractionTextDto): string {
        const resolved = resolveDto(Inputs.Math.FractionTextDto, inputs) as Resolved.Math.FractionTextDto;
        if (!Number.isFinite(resolved.number)) {
            throw new InputError(`\`number\` is ${String(resolved.number)}, not a finite number.`, "number");
        }
        if (!Number.isInteger(resolved.denominator) || resolved.denominator < 1) {
            throw new InputError(`\`denominator\` is ${String(resolved.denominator)}, and has to be a whole number of at least 1.`, "denominator");
        }
        if (!(Math.abs(resolved.number) * resolved.denominator <= Number.MAX_SAFE_INTEGER)) {
            throw new InputError(`\`number\` is ${String(resolved.number)}, too large to write in parts of ${String(resolved.denominator)}.`, "number");
        }
        return fractionText(resolved.number, resolved.denominator);
    }

    /**
     * Maps a value from 0 to 1 onto the range `min` to `max` along an easing curve, so the result
     * speeds up or slows down instead of changing evenly.
     *
     * An `easeIn` curve starts slowly, an `easeOut` curve ends slowly, an `easeInOut` curve does
     * both.
     * Example: 0.5 from [0,100] with easeInQuad -> 25
     * @param inputs - The value between 0 and 1, the target range and the easing curve
     * @returns The eased value in the target range
     * @group operations
     * @shortname ease
     * @drawable false
     * @example
     * ```typescript
     * const eased = bitbybit.math.ease({ x: 0.5, min: 0, max: 100, ease: Bit.Inputs.Math.easeEnum.easeInQuad });
     * ```
     */
    ease(inputs: Inputs.Math.EaseDto): number {
        const resolved = resolveDto(Inputs.Math.EaseDto, inputs) as Resolved.Math.EaseDto;
        const x = resolved.x;
        const min = resolved.min;
        const max = resolved.max;

        const y = eased(resolved.ease, x);
        const res = this.remap({ number: y, fromLow: 0, fromHigh: 1, toLow: min, toHigh: max });
        return res;
    }

    /**
     * Keeps a number within a range: below `min` becomes `min`, above `max` becomes `max`.
     *
     * Example: 5 in [0,3] -> 3, -1 in [0,3] -> 0, 1.5 in [0,3] -> 1.5
     * @param inputs - The number and the range to keep it in
     * @returns The number, limited to the range
     * @group operations
     * @shortname clamp
     * @drawable false
     * @example
     * ```typescript
     * const limited = bitbybit.math.clamp({ number: 5, min: 0, max: 3 });
     * ```
     */
    clamp(inputs: Inputs.Math.ClampDto): number {
        const resolved = resolveDto(Inputs.Math.ClampDto, inputs) as Resolved.Math.ClampDto;
        return clamped(resolved.number, resolved.min, resolved.max);
    }

    /**
     * Rounds a number to a count of significant digits, however large or small the number is.
     *
     * Three digits suit a value shown to people: it reads the same in millimeters and in meters.
     * Example: 1234.56 with 3 digits -> 1230, 0.00123456 with 3 digits -> 0.00123
     * @param inputs - The number and how many digits to keep
     * @returns The number with that many digits
     * @group operations
     * @shortname round to significant digits
     * @drawable false
     * @example
     * ```typescript
     * const shown = bitbybit.math.roundToSignificantDigits({ number: 0.00123456, digits: 3 });
     * ```
     */
    roundToSignificantDigits(inputs: Inputs.Math.RoundToSignificantDigitsDto): number {
        const { number, digits } = resolveDto(Inputs.Math.RoundToSignificantDigitsDto, inputs) as Resolved.Math.RoundToSignificantDigitsDto;
        return roundedToDigits(checkedNumber(number, "number"), checkedWhole(digits, "digits", 1, MOST_SIGNIFICANT_DIGITS));
    }

    /**
     * Rounds a number to the nearest step, the steps counted from `start`.
     *
     * From 1 with a step of 5 come 1, 6 and 11, as on a slider. Steps of 0.1 give 0.3,
     * without trailing noise. An infinite number stays as it is.
     * Example: 7.4 with step 5 -> 5, 7.4 with step 5 from 1 -> 6
     * @param inputs - The number, the step and where the steps are counted from
     * @returns The number on the nearest step
     * @group operations
     * @shortname round to step
     * @drawable false
     * @example
     * ```typescript
     * const width = bitbybit.math.roundToStep({ number: 161.3, step: 0.5, start: 100 });
     * ```
     */
    roundToStep(inputs: Inputs.Math.RoundToStepDto): number {
        const resolved = resolveDto(Inputs.Math.RoundToStepDto, inputs) as Resolved.Math.RoundToStepDto;
        const step = checkedNumber(resolved.step, "step", 0);
        const start = checkedNumber(resolved.start, "start");
        return Math.abs(resolved.number) === Infinity ? resolved.number : roundedToStep(checkedNumber(resolved.number, "number"), step, start);
    }

    /**
     * Blends from a start value to an end value by a fraction `t`: 0 gives the start, 1 the end,
     * 0.5 the midpoint.
     *
     * A `t` outside 0 to 1 extrapolates past the ends.
     * Example: 0 to 100 at 0.5 -> 50, 10 to 20 at 0.25 -> 12.5
     * @param inputs - The start value, the end value and the fraction
     * @returns The blended value
     * @group operations
     * @shortname lerp
     * @drawable false
     * @example
     * ```typescript
     * const mid = bitbybit.math.lerp({ start: 10, end: 20, t: 0.25 });
     * ```
     */
    lerp(inputs: Inputs.Math.LerpDto): number {
        const resolved = resolveDto(Inputs.Math.LerpDto, inputs) as Resolved.Math.LerpDto;
        return interpolated(resolved.start, resolved.end, resolved.t);
    }

    /**
     * Finds where a value sits between a start and an end, as a fraction: the `t` that `lerp` would
     * need to produce it.
     *
     * Example: 5 in [0,10] -> 0.5, 2.5 in [0,10] -> 0.25
     * @param inputs - The start value, the end value and the value to locate
     * @returns The fraction from start to end
     * @group operations
     * @shortname inverse lerp
     * @drawable false
     * @example
     * ```typescript
     * const fraction = bitbybit.math.inverseLerp({ start: 0, end: 10, value: 2.5 });
     * ```
     */
    inverseLerp(inputs: Inputs.Math.InverseLerpDto): number {
        const resolved = resolveDto(Inputs.Math.InverseLerpDto, inputs) as Resolved.Math.InverseLerpDto;
        if (resolved.start === resolved.end) {
            return 0;
        }
        return (resolved.value - resolved.start) / (resolved.end - resolved.start);
    }

    /**
     * Turns a value from 0 to 1 into a smooth S-curve that starts and ends gently; the value is
     * clamped to that range first.
     *
     * Example: 0 -> 0, 0.5 -> 0.5, 0.25 -> 0.156
     * @param inputs - The value between 0 and 1
     * @returns The smoothed value between 0 and 1
     * @group operations
     * @shortname smoothstep
     * @drawable false
     */
    smoothstep(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return smoothstep(resolved.number);
    }

    /**
     * Tells the sign of a number: -1 when negative, 0 when zero, 1 when positive.
     *
     * Example: -5 -> -1, 0 -> 0, 3.14 -> 1
     * @param inputs - The number
     * @returns -1, 0 or 1
     * @group operations
     * @shortname sign
     * @drawable false
     */
    sign(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return Math.sign(resolved.number);
    }

    /**
     * Keeps the part of a number after the decimal point, measured up from the whole number below
     * it, so the result is always from 0 up to 1.
     *
     * Example: 3.14 -> 0.14, -2.3 -> 0.7
     * @param inputs - The number
     * @returns The fractional part, from 0 up to 1
     * @group operations
     * @shortname fract
     * @drawable false
     */
    fract(inputs: Inputs.Math.NumberDto): number {
        const resolved = resolveDto(Inputs.Math.NumberDto, inputs) as Resolved.Math.NumberDto;
        return fractionOf(resolved.number);
    }

    /**
     * Wraps a number into a range so it cycles round: past `max` it comes back in at `min`, and
     * below `min` it comes back in at `max`.
     *
     * Useful for angles and repeating patterns; unlike a plain modulus it handles negative numbers.
     * Example: 1.5 in [0,1) -> 0.5, -0.3 in [0,1) -> 0.7, 370 in [0,360) -> 10
     * @param inputs - The number and the range to wrap it into
     * @returns The wrapped number, from min up to max
     * @group operations
     * @shortname wrap
     * @drawable false
     * @example
     * ```typescript
     * const angle = bitbybit.math.wrap({ number: 370, min: 0, max: 360 });
     * ```
     */
    wrap(inputs: Inputs.Math.WrapDto): number {
        const resolved = resolveDto(Inputs.Math.WrapDto, inputs) as Resolved.Math.WrapDto;
        return wrapped(resolved.number, resolved.min, resolved.max);
    }

    /**
     * Counts the ways to choose `k` items from `n` when the order does not matter, the binomial
     * coefficient "n choose k".
     *
     * Exact while the count stays below 2 to the power 53.
     * Example: 5 choose 2 -> 10, 10 choose 0 -> 1, 3 choose 5 -> 0
     * @param inputs - How many items there are and how many are chosen
     * @returns The number of ways to choose them
     * @group operations
     * @shortname binomial
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const pairs = bitbybit.math.binomial({ n: 5, k: 2 });
     * ```
     */
    binomial(inputs: Inputs.Math.BinomialDto): number {
        const resolved = resolveDto(Inputs.Math.BinomialDto, inputs) as Resolved.Math.BinomialDto;
        const notWhole = (["n", "k"] as const).find(name => !Number.isSafeInteger(resolved[name]) || resolved[name] < 0);
        if (notWhole !== undefined) {
            throw new InputError(`\`${notWhole}\` is ${String(resolved[notWhole])}, not a whole number of 0 or more.`, notWhole);
        }
        return binomial(resolved.n, resolved.k);
    }

    /**
     * Bounces a value back and forth between 0 and `length` as `t` grows: up to `length`, back down
     * to 0, and again.
     *
     * Example: length 1 at t 0.5 -> 0.5, t 1 -> 1, t 1.5 -> 0.5, t 2 -> 0
     * @param inputs - The running value and the length to bounce within
     * @returns The bounced value between 0 and length
     * @group operations
     * @shortname ping pong
     * @drawable false
     * @example
     * ```typescript
     * const bounce = bitbybit.math.pingPong({ t: 1.5, length: 1 });
     * ```
     */
    pingPong(inputs: Inputs.Math.PingPongDto): number {
        const resolved = resolveDto(Inputs.Math.PingPongDto, inputs) as Resolved.Math.PingPongDto;
        const t = Math.abs(resolved.t) % (resolved.length * 2);
        return t > resolved.length ? resolved.length * 2 - t : t;
    }

    /**
     * Moves a value toward a target by at most `maxDelta`, without overshooting it.
     *
     * Example: 0 toward 10 by 3 -> 3, 8 toward 10 by 3 -> 10
     * @param inputs - The current value, the target and the largest step allowed
     * @returns The value after one step
     * @group operations
     * @shortname move towards
     * @drawable false
     * @example
     * ```typescript
     * const next = bitbybit.math.moveTowards({ current: 8, target: 10, maxDelta: 3 });
     * ```
     */
    moveTowards(inputs: Inputs.Math.MoveTowardsDto): number {
        const resolved = resolveDto(Inputs.Math.MoveTowardsDto, inputs) as Resolved.Math.MoveTowardsDto;
        const delta = resolved.target - resolved.current;
        if (Math.abs(delta) <= resolved.maxDelta) {
            return resolved.target;
        }
        return resolved.current + Math.sign(delta) * resolved.maxDelta;
    }

    /**
     * Gives the angle that `to` names, whole turns aside, nearest to `from`, so going from `from` to
     * it is the short way round.
     *
     * Animating an angle toward the result never spins the long way. `fullTurn` sets the unit.
     * Example: 10 to 350 in degrees -> -10, 350 to 10 -> 370
     * @param inputs - The two angles and the size of a whole turn
     * @returns The angle to arrive at, at most half a turn from `from`
     * @group operations
     * @shortname shortest angle
     * @drawable false
     * @example
     * ```typescript
     * const target = bitbybit.math.shortestAngle({ from: 10, to: 350, fullTurn: 360 });
     * ```
     */
    shortestAngle(inputs: Inputs.Math.ShortestAngleDto): number {
        const resolved = resolveDto(Inputs.Math.ShortestAngleDto, inputs) as Resolved.Math.ShortestAngleDto;
        if (!(resolved.fullTurn > 0 && Number.isFinite(resolved.fullTurn))) {
            throw new InputError(`\`fullTurn\` is ${String(resolved.fullTurn)}, and has to be a positive finite number.`, "fullTurn");
        }
        const notFinite = (["from", "to"] as const).find(name => !Number.isFinite(resolved[name]));
        if (notFinite !== undefined) {
            throw new InputError(`\`${notFinite}\` is ${String(resolved[notFinite])}, not a finite number.`, notFinite);
        }
        return shortestAngle(resolved.from, resolved.to, resolved.fullTurn);
    }

    /**
     * Rounds a positive number to a step on the 1, 2, 5 scale - 0.1, 0.2, 0.5, 1, 2, 5, 10 - the
     * sizes a grid, a ruler or a slider reads well in.
     *
     * A number within a billionth of a step counts as that step.
     * Example: 0.37 up -> 0.5, down -> 0.2, nearest -> 0.5
     * @param inputs - The number and which way to round it
     * @returns The step
     * @group operations
     * @shortname nice step
     * @drawable false
     * @example
     * ```typescript
     * const step = bitbybit.math.niceStep({ number: 0.37, direction: Bit.Inputs.Math.niceStepDirectionEnum.up });
     * ```
     */
    niceStep(inputs: Inputs.Math.NiceStepDto): number {
        const resolved = resolveDto(Inputs.Math.NiceStepDto, inputs) as Resolved.Math.NiceStepDto;
        if (!(resolved.number > 0 && Number.isFinite(resolved.number))) {
            throw new InputError(`\`number\` is ${String(resolved.number)}, and has to be a positive finite number.`, "number");
        }
        const step = niceStep(resolved.number, resolved.direction);
        if (!Number.isFinite(step)) {
            throw new InputError(`\`number\` is ${String(resolved.number)}, too large to round to a step.`, "number");
        }
        return step;
    }

    /**
     * Finds values that meet a set of rules and stay close to where they start, for problems whose
     * unknowns hang together: a sketch with dimensions, a linkage, a design with a target weight.
     *
     * Limits come first, then each level of rules in turn; a rule that cannot be met is brought as near
     * as it goes. The answer is one near `start`, so another start may give another answer. A
     * function has to give finite numbers at the start, and the search avoids places where it does not.
     * @param inputs - The start, a function that says how far each rule is missed, and the limits
     * @returns The values, how near each level of rules came, and whether the search came to an end
     * @group operations
     * @shortname closest values
     * @drawable false
     * @ignore true
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.math.closestValues({
     *     start: [100, 60, 40],
     *     misses: ([width, height, depth]) => [width * height * depth / 1e6 - 0.33, (width - 2 * height) / 100],
     *     most: [Infinity, 70, Infinity],
     * });
     * const [width, height, depth] = box.values;
     * ```
     */
    closestValues(inputs: Inputs.Math.ClosestValuesDto): Inputs.Math.ClosestValues {
        const { start, misses, slopes, levels, limits, limitSlopes, least, most, paces, passes, tolerance } = resolveDto(Inputs.Math.ClosestValuesDto, inputs) as Resolved.Math.ClosestValuesDto;
        const count = checkedNumberList(start, "start").length;
        const [low, high] = [checkedBounds(least, "least", count, -Infinity), checkedBounds(most, "most", count, Infinity)];
        const crossed = low.findIndex((value, at) => value > high[at]!);
        if (crossed !== -1) {
            throw new InputError(`\`least\` is above \`most\` at position ${crossed}.`, "least");
        }
        const rates = paces ?? start.map(() => 1);
        if (checkedNumberList(rates, "paces", { above: 0 }).length !== count) {
            throw new InputError(`\`paces\` holds ${counted(rates.length, "number")} for ${counted(count, "value")}; it needs one for each.`, "paces");
        }
        const problem = askedProblem({ start, misses, slopes, limits, limitSlopes, paces: rates, least: low, most: high, levels: levels === undefined ? undefined : levels.map(level => checkedWhole(level, "levels", 0)) });
        const found = closestValues(problem, start, { passes: checkedWhole(passes, "passes", 1), tolerance: checkedWithin(tolerance, "tolerance", { above: 0 }) });
        const [limitMiss, ...levelMisses] = found.misses;
        return {
            values: Array.from(found.values), met: found.isMet,
            levels: levelMisses.map((miss, level) => ({ met: found.areLevelsMet[level]!, miss })),
            crossed: limitMiss!, settled: !found.isCutShort, passes: found.passes,
        };
    }

    /**
     * Takes a table of numbers apart into the directions it stretches and how much it stretches each:
     * its singular value decomposition.
     *
     * As many rows are independent as `sizes` are clearly above 0; the smallest over the largest says
     * how close one is to being lost. Throws when rows differ in length.
     * Example: [[3, 0], [0, 4]] -> sizes [4, 3]
     * @param inputs - The rows of the table
     * @returns The sizes, the largest first, and the directions that belong to them
     * @group operations
     * @shortname singular values
     * @drawable false
     * @example
     * ```typescript
     * const { sizes } = bitbybit.math.singularValues({ rows: [[1, 2, 3], [2, 4, 6], [0, 1, 0]] });
     * const independentRows = sizes.filter(size => size > 1e-9 * sizes[0]).length;
     * ```
     */
    singularValues(inputs: Inputs.Math.SingularValuesDto): Inputs.Math.SingularValues {
        const rows: unknown = inputs.rows;
        if (!Array.isArray(rows)) {
            throw new InputError("`rows` is not a list of rows of numbers.", "rows");
        }
        const table = rows.map((row, at) => checkedNumberList(row, `rows[${at}]`));
        const uneven = table.findIndex(({ length }) => length !== table[0]!.length);
        if (uneven !== -1) {
            throw new InputError(`\`rows[${uneven}]\` holds ${counted(table[uneven]!.length, "number")} where the first row holds ${table[0]!.length}.`, "rows");
        }
        return singularValues(table);
    }

    /**
     * Works out a simple arithmetic expression written as text: numbers, +, -, the multiplication
     * sign, /, parentheses and spaces.
     *
     * The expression is parsed and computed by the library itself, never handed to the JavaScript
     * engine to run, so it is safe with text a user typed.
     * Example: '(3+2) times 4' written with the sign -> 20, '10/3' -> 3.3333
     * @param inputs - The expression text
     * @returns The computed value
     * @group operations
     * @shortname eval arithmetic
     * @drawable false
     * @example
     * ```typescript
     * const value = bitbybit.math.evalArithmetic({ expression: "(3 + 2) * 4" });
     * ```
     */
    evalArithmetic(inputs: Inputs.Math.EvalArithmeticDto): number {
        const resolved = resolveDto(Inputs.Math.EvalArithmeticDto, inputs) as Resolved.Math.EvalArithmeticDto;
        const expr = resolved.expression;
        const tokens: string[] = [];
        let i = 0;
        while (i < expr.length) {
            const ch = expr[i]!;
            if (ch === " ") { i++; continue; }
            if (ch === "(" || ch === ")") { tokens.push(ch); i++; continue; }
            if (ch === "+" || ch === "*" || ch === "/") { tokens.push(ch); i++; continue; }
            if (ch === "-") {
                const prev = tokens.length > 0 ? tokens[tokens.length - 1] : undefined;
                if (prev === undefined || prev === "(" || prev === "+" || prev === "-" || prev === "*" || prev === "/") {
                    let num = "-";
                    i++;
                    while (i < expr.length && (expr[i]! >= "0" && expr[i]! <= "9" || expr[i] === ".")) {
                        num += expr[i]; i++;
                    }
                    if (num === "-") { throw new Error("Invalid expression"); }
                    tokens.push(num);
                    continue;
                }
                tokens.push(ch); i++; continue;
            }
            if ((ch >= "0" && ch <= "9") || ch === ".") {
                let num = "";
                while (i < expr.length && (expr[i]! >= "0" && expr[i]! <= "9" || expr[i] === ".")) {
                    num += expr[i]; i++;
                }
                tokens.push(num);
                continue;
            }
            throw new Error("Invalid character in expression");
        }

        const output: number[] = [];
        const ops: string[] = [];
        const prec: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2 };

        const applyOp = (): void => {
            const op = ops.pop()!;
            const b = output.pop()!;
            const a = output.pop()!;
            switch (op) {
                case "+": output.push(a + b); break;
                case "-": output.push(a - b); break;
                case "*": output.push(a * b); break;
                case "/": output.push(a / b); break;
            }
        };

        for (const tok of tokens) {
            if (tok === "(") {
                ops.push(tok);
            } else if (tok === ")") {
                while (ops.length > 0 && ops[ops.length - 1] !== "(") { applyOp(); }
                if (ops.length === 0) { throw new Error("Mismatched parentheses"); }
                ops.pop();
            } else if (tok in prec) {
                while (ops.length > 0 && ops[ops.length - 1] !== "(" && (prec[ops[ops.length - 1]!] ?? 0) >= prec[tok]!) {
                    applyOp();
                }
                ops.push(tok);
            } else {
                const n = parseFloat(tok);
                if (isNaN(n)) { throw new Error("Invalid number"); }
                output.push(n);
            }
        }
        while (ops.length > 0) {
            if (ops[ops.length - 1] === "(") { throw new Error("Mismatched parentheses"); }
            applyOp();
        }
        if (output.length !== 1) { throw new Error("Invalid expression"); }
        return output[0]!;
    }
}
