/* eslint-disable @typescript-eslint/no-namespace */
import { Base } from "./base-inputs";

/**
 * Parameters for numeric helpers: the operands of arithmetic and trigonometry, the source and target
 * ranges for remapping a value, rounding and clamping bounds, interpolation factors, and the seed for
 * reproducible randomness. Remapping is the one that appears in nearly every parametric model, because
 * it turns a user-facing slider range into the range the geometry needs.
 */
export namespace Math {

    /**
     * The arithmetic operation applied to two numbers: add, subtract, multiply, divide, power or
     * modulus. Exists so a visual script can choose the operation at runtime instead of wiring a
     * different node for each one.
     */
    export enum mathTwoNrOperatorEnum {
        add = "add",
        subtract = "subtract",
        multiply = "multiply",
        divide = "divide",
        power = "power",
        modulus = "modulus",
    }

    /**
     * The operation applied to a single number: absolute, negate, natural and base-10 logarithms,
     * powers of ten, rounding up, down or to nearest, square root, the trigonometric functions and
     * their inverses, exponential, and conversion between radians and degrees. Note that the
     * trigonometric functions work in radians - use radToDeg and degToRad at the boundary, because
     * almost every angle a user types is in degrees.
     */
    export enum mathOneNrOperatorEnum {
        absolute = "absolute",
        negate = "negate",
        ln = "ln",
        log10 = "log10",
        tenPow = "tenPow",
        round = "round",
        floor = "floor",
        ceil = "ceil",
        sqrt = "sqrt",
        sin = "sin",
        cos = "cos",
        tan = "tan",
        asin = "asin",
        acos = "acos",
        atan = "atan",
        log = "log",
        exp = "exp",
        radToDeg = "radToDeg",
        degToRad = "degToRad",
    }
    /**
     * Which way a value moves to reach a step on the 1, 2, 5 scale: `up` to the smallest step at or
     * above it, `down` to the largest at or below it, `nearest` to the closest by ratio. A value within
     * a billionth of a step counts as that step.
     */
    export enum niceStepDirectionEnum {
        up = "up",
        down = "down",
        nearest = "nearest",
    }
    /**
     * The easing curve applied when interpolating between two values, in the usual in/out/inOut
     * families - sine, quadratic, cubic, quartic, quintic, exponential and the rest. Governs how an
     * animated or blended value accelerates: easeInOut starts and ends gently, easeIn only starts
     * gently, easeOut only ends gently. Linear interpolation, with no easing, is what makes animation
     * look mechanical.
     */
    export enum easeEnum {
        easeInSine = "easeInSine",
        easeOutSine = "easeOutSine",
        easeInOutSine = "easeInOutSine",
        easeInQuad = "easeInQuad",
        easeOutQuad = "easeOutQuad",
        easeInOutQuad = "easeInOutQuad",
        easeInCubic = "easeInCubic",
        easeOutCubic = "easeOutCubic",
        easeInOutCubic = "easeInOutCubic",
        easeInQuart = "easeInQuart",
        easeOutQuart = "easeOutQuart",
        easeInOutQuart = "easeInOutQuart",
        easeInQuint = "easeInQuint",
        easeOutQuint = "easeOutQuint",
        easeInOutQuint = "easeInOutQuint",
        easeInExpo = "easeInExpo",
        easeOutExpo = "easeOutExpo",
        easeInOutExpo = "easeInOutExpo",
        easeInCirc = "easeInCirc",
        easeOutCirc = "easeOutCirc",
        easeInOutCirc = "easeInOutCirc",
        easeInElastic = "easeInElastic",
        easeOutElastic = "easeOutElastic",
        easeInOutElastic = "easeInOutElastic",
        easeInBack = "easeInBack",
        easeOutBack = "easeOutBack",
        easeInOutBack = "easeInOutBack",
        easeInBounce = "easeInBounce",
        easeOutBounce = "easeOutBounce",
        easeInOutBounce = "easeInOutBounce",
    }
    /**
     * A number and a divisor for `math.modulus`, which gives the remainder of the division.
     */
    export class ModulusDto {
        constructor(number?: number, modulus?: number) {
            if (number !== undefined) { this.number = number; }
            if (modulus !== undefined) { this.modulus = modulus; }
        }
        /**
         * The number to divide.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        number?: number | undefined = 1;
        /**
         * The number to divide by; the remainder is smaller than it.
         * @default 2
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        modulus?: number | undefined = 2;
    }
    /**
     * One number for the single-number methods of `math`: `sqrt`, `abs`, `sin`, `degToRad` and the
     * rest.
     */
    export class NumberDto {
        constructor(number?: number) {
            if (number !== undefined) { this.number = number; }
        }
        /**
         * The number the method works on; for the trigonometric methods an angle in radians.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        number?: number | undefined = 1;
    }
    /**
     * A value between 0 and 1, a target range and an easing curve for `math.ease`.
     */
    export class EaseDto {
        constructor(x?: number) {
            if (x !== undefined) { this.x = x; }
        }
        /**
         * The position along the curve, from 0 at `min` to 1 at `max`.
         * @default 0.5
         * @minimum 0
         * @maximum 1
         * @step 0.1
         */
        x?: number | undefined = 0.5;
        /**
         * The value at the start of the curve.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        min?: number | undefined = 0;
        /**
         * The value at the end of the curve.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        max?: number | undefined = 1;
        /**
         * The easing curve: `easeIn` starts slowly, `easeOut` ends slowly, `easeInOut` does both,
         * in sine, quadratic, cubic and other strengths.
         * @default easeInSine
         */
        ease?: easeEnum | undefined = easeEnum.easeInSine;
    }
    /**
     * A number and a precision for `math.roundToDecimals` and `math.roundAndRemoveTrailingZeros`.
     */
    export class RoundToDecimalsDto {
        constructor(number?: number, decimalPlaces?: number) {
            if (number !== undefined) { this.number = number; }
            if (decimalPlaces !== undefined) { this.decimalPlaces = decimalPlaces; }
        }
        /**
         * The number to round; it is not changed, a rounded copy is returned.
         * @default 1.123456
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        number?: number | undefined = 1.123456;
        /**
         * How many digits to keep after the decimal point; 0 rounds to a whole number.
         * @default 2
         * @minimum 0
         * @maximum Infinity
         * @step 1
         */
        decimalPlaces?: number | undefined = 2;
    }
    /**
     * Two numbers and the arithmetic operation `math.twoNrOperation` applies to them.
     */
    export class ActionOnTwoNumbersDto {
        constructor(first?: number, second?: number, operation?: mathTwoNrOperatorEnum) {
            if (first !== undefined) { this.first = first; }
            if (second !== undefined) { this.second = second; }
            if (operation !== undefined) { this.operation = operation; }
        }
        /**
         * The first operand: the number subtracted from, divided, or raised to a power.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        first?: number | undefined = 1;
        /**
         * The second operand: the number subtracted, divided by, or used as the exponent.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        second?: number | undefined = 1;
        /**
         * The operation to apply to `first` and `second`, in that order
         * @default add
         */
        operation?: mathTwoNrOperatorEnum | undefined = mathTwoNrOperatorEnum.add;
    }
    /**
     * Two numbers for `math.add`, `math.subtract`, `math.multiply`, `math.divide` and `math.power`.
     */
    export class TwoNumbersDto {
        constructor(first?: number, second?: number) {
            if (first !== undefined) { this.first = first; }
            if (second !== undefined) { this.second = second; }
        }
        /**
         * The first operand: the number subtracted from, divided, or raised to a power.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        first?: number | undefined = 1;
        /**
         * The second operand: the number subtracted, divided by, or used as the exponent.
         * @default 2
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        second?: number | undefined = 2;
    }
    /**
     * One number and the operation `math.oneNrOperation` applies to it.
     */
    export class ActionOnOneNumberDto {
        constructor(number?: number, operation?: mathOneNrOperatorEnum) {
            if (number !== undefined) { this.number = number; }
            if (operation !== undefined) { this.operation = operation; }
        }
        /**
         * The number the operation works on; for the trigonometric operations an angle in radians.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        number?: number | undefined = 1;
        /**
         * The operation to apply to `number`
         * @default absolute
         */
        operation?: mathOneNrOperatorEnum | undefined = mathOneNrOperatorEnum.absolute;
    }
    /**
     * A number, the range it is in and the range `math.remap` maps it to.
     */
    export class RemapNumberDto {
        constructor(number?: number, fromLow?: number, fromHigh?: number, toLow?: number, toHigh?: number) {
            if (number !== undefined) { this.number = number; }
            if (fromLow !== undefined) { this.fromLow = fromLow; }
            if (fromHigh !== undefined) { this.fromHigh = fromHigh; }
            if (toLow !== undefined) { this.toLow = toLow; }
            if (toHigh !== undefined) { this.toHigh = toHigh; }
        }
        /**
         * The number to map.
         * @default 0.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        number?: number | undefined = 0.5;
        /**
         * The low end of the range the number is in.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        fromLow?: number | undefined = 0;
        /**
         * The high end of the range the number is in.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        fromHigh?: number | undefined = 1;
        /**
         * The low end of the range to map to; `fromLow` lands here.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        toLow?: number | undefined = 1;
        /**
         * The high end of the range to map to; `fromHigh` lands here.
         * @default 2
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        toHigh?: number | undefined = 2;
    }
    /**
     * The range `math.randomNumber` picks a value from; `low` can be picked, `high` is never quite
     * reached.
     */
    export class RandomNumberDto {
        constructor(low?: number, high?: number) {
            if (low !== undefined) { this.low = low; }
            if (high !== undefined) { this.high = high; }
        }
        /**
         * The smallest value that can be picked.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        low?: number | undefined = 0;
        /**
         * The top of the range; values get close to it but never reach it.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        high?: number | undefined = 1;
    }

    /**
     * The range and the count for `math.randomNumbers`; `low` can be picked, `high` is never quite
     * reached.
     */
    export class RandomNumbersDto {
        constructor(low?: number, high?: number, count?: number) {
            if (low !== undefined) { this.low = low; }
            if (high !== undefined) { this.high = high; }
            if (count !== undefined) { this.count = count; }
        }
        /**
         * The smallest value that can be picked.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        low?: number | undefined = 0;
        /**
         * The top of the range; values get close to it but never reach it.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        high?: number | undefined = 1;
        /**
         * How many random numbers to produce.
         * @default 10
         * @minimum 0
         * @maximum Infinity
         * @step 1
         */
        count?: number | undefined = 10;
    }

    /**
     * A number and a precision for `math.toFixed`, which formats it as text.
     */
    export class ToFixedDto {
        constructor(number?: number, decimalPlaces?: number) {
            if (number !== undefined) { this.number = number; }
            if (decimalPlaces !== undefined) { this.decimalPlaces = decimalPlaces; }
        }
        /**
         * The number to format.
         * @default undefined
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        number!: number;
        /**
         * How many digits to show after the decimal point, padding with zeros.
         * @default 2
         * @minimum 0
         * @maximum 100
         * @step 1
         */
        decimalPlaces?: number | undefined = 2;
    }
    /**
     * A number and the range `math.clamp` keeps it within.
     */
    export class ClampDto {
        constructor(number?: number, min?: number, max?: number) {
            if (number !== undefined) { this.number = number; }
            if (min !== undefined) { this.min = min; }
            if (max !== undefined) { this.max = max; }
        }
        /**
         * The number to limit.
         * @default 0.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        number?: number | undefined = 0.5;
        /**
         * The lowest value allowed; anything below becomes this.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        min?: number | undefined = 0;
        /**
         * The highest value allowed; anything above becomes this.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        max?: number | undefined = 1;
    }
    /**
     * A start, an end and a fraction for `math.lerp`, which blends between them.
     */
    export class LerpDto {
        constructor(start?: number, end?: number, t?: number) {
            if (start !== undefined) { this.start = start; }
            if (end !== undefined) { this.end = end; }
            if (t !== undefined) { this.t = t; }
        }
        /**
         * The value at fraction 0.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        start?: number | undefined = 0;
        /**
         * The value at fraction 1.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        end?: number | undefined = 1;
        /**
         * How far from start to end, from 0 to 1; values outside that range extrapolate.
         * @default 0.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.01
         */
        t?: number | undefined = 0.5;
    }
    /**
     * A start, an end and a value for `math.inverseLerp`, which finds the value's fraction between
     * them.
     */
    export class InverseLerpDto {
        constructor(start?: number, end?: number, value?: number) {
            if (start !== undefined) { this.start = start; }
            if (end !== undefined) { this.end = end; }
            if (value !== undefined) { this.value = value; }
        }
        /**
         * The value that counts as fraction 0.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        start?: number | undefined = 0;
        /**
         * The value that counts as fraction 1.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        end?: number | undefined = 1;
        /**
         * The value to locate between start and end.
         * @default 0.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        value?: number | undefined = 0.5;
    }
    /**
     * A number and the range `math.wrap` cycles it into.
     */
    export class WrapDto {
        constructor(number?: number, min?: number, max?: number) {
            if (number !== undefined) { this.number = number; }
            if (min !== undefined) { this.min = min; }
            if (max !== undefined) { this.max = max; }
        }
        /**
         * The number to wrap; it may be far outside the range.
         * @default 1.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        number?: number | undefined = 1.5;
        /**
         * The start of the range, included in the result.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        min?: number | undefined = 0;
        /**
         * The end of the range, not included: a number reaching it comes back in at `min`.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        max?: number | undefined = 1;
    }
    /**
     * How many items there are to choose from and how many are chosen, for `math.binomial`.
     * @beta
     */
    export class BinomialDto {
        constructor(n?: number, k?: number) {
            if (n !== undefined) { this.n = n; }
            if (k !== undefined) { this.k = k; }
        }
        /**
         * How many items there are to choose from, a whole number of 0 or more.
         * @default 5
         * @minimum 0
         * @maximum Infinity
         * @step 1
         */
        n?: number | undefined = 5;
        /**
         * How many of them are chosen, a whole number of 0 or more; more than `n` gives 0.
         * @default 2
         * @minimum 0
         * @maximum Infinity
         * @step 1
         */
        k?: number | undefined = 2;
    }
    /**
     * A running value and a length for `math.pingPong`, which bounces the value between 0 and the
     * length.
     */
    export class PingPongDto {
        constructor(t?: number, length?: number) {
            if (t !== undefined) { this.t = t; }
            if (length !== undefined) { this.length = length; }
        }
        /**
         * The running value, such as elapsed time; it may grow without limit.
         * @default 0.5
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        t?: number | undefined = 0.5;
        /**
         * The turning point: the result rises to it, then falls back to 0.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        length?: number | undefined = 1;
    }
    /**
     * A current value, a target and a step limit for `math.moveTowards`.
     */
    export class MoveTowardsDto {
        constructor(current?: number, target?: number, maxDelta?: number) {
            if (current !== undefined) { this.current = current; }
            if (target !== undefined) { this.target = target; }
            if (maxDelta !== undefined) { this.maxDelta = maxDelta; }
        }
        /**
         * The value to move.
         * @default 0
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        current?: number | undefined = 0;
        /**
         * The value to move toward; it is never overshot.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        target?: number | undefined = 1;
        /**
         * The largest change allowed in one step.
         * @default 0.1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.01
         */
        maxDelta?: number | undefined = 0.1;
    }
    /**
     * Two angles and the size of a whole turn for `math.shortestAngle`.
     */
    export class ShortestAngleDto {
        constructor(from?: number, to?: number, fullTurn?: number) {
            if (from !== undefined) { this.from = from; }
            if (to !== undefined) { this.to = to; }
            if (fullTurn !== undefined) { this.fullTurn = fullTurn; }
        }
        /**
         * The angle the turn starts from, in the unit `fullTurn` sets.
         * @default 10
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        from?: number | undefined = 10;
        /**
         * The angle to arrive at, in the same unit as `from`; any number of whole turns may be added
         * to it without changing the answer.
         * @default 350
         * @minimum -Infinity
         * @maximum Infinity
         * @step 1
         */
        to?: number | undefined = 350;
        /**
         * How large a whole turn is in the unit the angles use: 360 for degrees, two pi for radians.
         * @default 360
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 1
         */
        fullTurn?: number | undefined = 360;
    }
    /**
     * A positive number and a direction for `math.niceStep`.
     */
    export class NiceStepDto {
        constructor(number?: number, direction?: niceStepDirectionEnum) {
            if (number !== undefined) { this.number = number; }
            if (direction !== undefined) { this.direction = direction; }
        }
        /**
         * The rough size to turn into a step, such as a span divided by the number of ticks wanted.
         * @default 0.37
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 0.01
         */
        number?: number | undefined = 0.37;
        /**
         * Whether the step may be larger than `number`, smaller, or whichever is closer.
         * @default up
         */
        direction?: niceStepDirectionEnum | undefined = niceStepDirectionEnum.up;
    }
    /**
     * An expression written as text for `math.evalArithmetic`.
     */
    export class EvalArithmeticDto {
        constructor(expression?: string) {
            if (expression !== undefined) { this.expression = expression; }
        }
        /**
         * The expression: numbers, `+`, `-`, the multiplication sign, `/`, parentheses and spaces,
         * such as `(3 + 2) / 4`.
         * @default 1+1
         */
        expression?: string | undefined = "1+1";
    }
    /**
     * A length and the two units to convert it between, for `math.convertLength`: `value` is read in
     * `from` and given back in `to`.
     */
    export class ConvertLengthDto {
        constructor(value?: number, from?: Base.unitOfLengthEnum, to?: Base.unitOfLengthEnum) {
            if (value !== undefined) { this.value = value; }
            if (from !== undefined) { this.from = from; }
            if (to !== undefined) { this.to = to; }
        }
        /**
         * The length to convert, in `from`.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        value?: number | undefined = 1;
        /**
         * The unit `value` is in.
         * @default inch
         */
        from?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.inch;
        /**
         * The unit to give the length in.
         * @default millimetre
         */
        to?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
    }
    /**
     * A unit of length, for `math.millimetresPerUnit`, which says how many millimetres one of it
     * holds.
     */
    export class UnitOfLengthDto {
        constructor(unit?: Base.unitOfLengthEnum) {
            if (unit !== undefined) { this.unit = unit; }
        }
        /**
         * The unit to measure in millimetres.
         * @default inch
         */
        unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.inch;
    }
    /**
     * A number and the denominator to write it to, for `math.toFractionText`, which gives it as a
     * whole number and a reduced fraction such as `1-1/4`.
     */
    export class FractionTextDto {
        constructor(number?: number, denominator?: number) {
            if (number !== undefined) { this.number = number; }
            if (denominator !== undefined) { this.denominator = denominator; }
        }
        /**
         * The number to write, such as a length in inches.
         * @default 1.25
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.0625
         */
        number?: number | undefined = 1.25;
        /**
         * The finest fraction to round to: a whole number such as 64 for sixty-fourths of an inch.
         * @default 64
         * @minimum 1
         * @maximum Infinity
         * @step 1
         */
        denominator?: number | undefined = 64;
    }
}
