import { describe, it, expect } from "vitest";
import { ExpressionError, callsIn, evaluateExpression, namesIn, parseExpression } from "./expressions";
import type { DocumentFunctions } from "./expressions-types";

const valueOf = (text: string, values: Record<string, number | string> = {}, functions?: DocumentFunctions): number | string => evaluateExpression(parseExpression(text), new Map(Object.entries(values)), functions);

const functionsOf = (declared: Record<string, [string[], string]>): DocumentFunctions =>
    new Map(Object.entries(declared).map(([name, [args, expr]]) => [name, { args, tree: parseExpression(expr) }]));

const failureOf = (run: () => unknown): ExpressionError => {
    try {
        run();
    } catch (error) {
        if (error instanceof ExpressionError) {
            return error;
        }
        throw error;
    }
    throw new Error("nothing was thrown");
};

describe("design expressions", () => {
    describe("reading", () => {
        it("should bind powers tighter than signs, signs tighter than products and products tighter than sums", () => {
            // Act
            const values = ["2 + 3 * 4", "(2 + 3) * 4", "2 ^ 3 ^ 2", "-2 ^ 2", "2 ^ -1", "10 - 4 - 3", "12 / 3 / 2", "+5 - -5", "--3"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([14, 20, 512, -4, 0.5, 3, 2, 10, 3]);
        });

        it("should read every form of number", () => {
            // Act
            const values = ["7", "2.5", ".5", "3.", "1e3", "2.5E-1", "4e+1"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([7, 2.5, 0.5, 3, 1000, 0.25, 40]);
        });

        it("should take angles in degrees and give inverse functions in degrees", () => {
            // Act
            const values = ["sin(30)", "cos(60)", "tan(45)", "asin(0.5)", "acos(0.5)", "atan(1)", "atan2(1, -1)"].map(text => valueOf(text));

            // Assert
            expect(values.map(value => Number(Number(value).toFixed(12)))).toEqual([0.5, 0.5, 1, 30, 60, 45, 135]);
        });

        it("should apply the other functions and know pi", () => {
            // Act
            const values = ["min(3, 2)", "max(3, 2)", "abs(-4)", "sqrt(16)", "round(2.5)", "floor(-1.5)", "ceil(1.2)", "pi"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([2, 3, 4, 4, 3, -2, 2, Math.PI]);
        });

        it("should read parameters by name and list each name once, without constants", () => {
            // Arrange
            const tree = parseExpression("width * 2 + max(width, depth_2) - pi + -height");

            // Act
            const names = namesIn(tree);
            const value = evaluateExpression(tree, new Map([["width", 3], ["depth_2", 5], ["height", 1]]));

            // Assert
            expect(names).toEqual(["width", "depth_2", "height"]);
            expect(value).toBeCloseTo(6 + 5 - Math.PI - 1, 12);
        });
    });

    describe("conditions and text", () => {
        it("should compare and combine into 1 and 0, below sums and above nothing", () => {
            // Act
            const values = ["1 + 2 > 2", "2 >= 2", "2 < 2", "2 <= 2", "3 == 3", "3 != 3", "1 < 2 && 2 < 1", "1 < 2 || 2 < 1", "!0", "!5", "1 || 0 && 0", "2 * 3 == 6 != 0", "1 < 2 == 1"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([1, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1]);
        });

        it("should compare text with text and choose between values with if", () => {
            // Arrange
            const values = { finish: "anodized", count: 3 };

            // Act
            const results = ["finish == 'anodized'", "finish != 'raw'", "if(count > 2, 'many', 'few')", "if(finish == 'raw', 1, 2)", "'a' == 1", "''"].map(text => valueOf(text, values));

            // Assert
            expect(results).toEqual([1, 1, "many", 2, 0, ""]);
        });

        it("should evaluate only the branch if takes and only as much of a condition as decides it", () => {
            // Act
            const values = ["if(1, 2, 1 / 0)", "if(0, nope, 3)", "0 && nope", "1 || nope"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([2, 3, 0, 1]);
        });

        it("should list names read inside conditions and calls", () => {
            // Act
            const names = namesIn(parseExpression("!a && if(b == 'x', c, -d)"));

            // Assert
            expect(names).toEqual(["a", "b", "c", "d"]);
        });
    });

    describe("refusing", () => {
        it("should say where an expression stops making sense", () => {
            // Act
            const failures = ["2 +", "(1 + 2", "1 2", "3 $ 4", "min()", "sin(1, 2)", ")", "max(1,)", "if(1, 2)"].map(text => failureOf(() => parseExpression(text)));

            // Assert
            expect(failures.map(failure => [failure.message, failure.position])).toEqual([
                ["the expression ends too soon", 3],
                ["\")\" is missing", 6],
                ["\"2\" is left over after the expression", 2],
                ["\"$\" is not part of an expression", 2],
                ["\"min\" takes at least 1 value, not 0", 0],
                ["\"sin\" takes 1 value, not 2", 0],
                ["\")\" cannot start a value", 0],
                ["\")\" cannot start a value", 6],
                ["\"if\" takes 3 values, not 2", 0],
            ]);
        });

        it("should refuse text where a number is needed and quoted text that does not end", () => {
            // Act
            const arithmetic = failureOf(() => valueOf("finish + 1", { finish: "raw" }));
            const negated = failureOf(() => valueOf("-finish", { finish: "raw" }));
            const condition = failureOf(() => valueOf("finish && 1", { finish: "raw" }));
            const notted = failureOf(() => valueOf("!finish", { finish: "raw" }));
            const ordered = failureOf(() => valueOf("finish < 'z'", { finish: "raw" }));
            const called = failureOf(() => valueOf("abs(finish)", { finish: "raw" }));
            const chosen = failureOf(() => valueOf("if(finish, 1, 2)", { finish: "raw" }));
            const unclosed = failureOf(() => parseExpression("finish == 'raw"));
            const single = failureOf(() => parseExpression("a = 1"));

            // Assert
            expect([arithmetic, negated, called].map(failure => failure.message)).toEqual(Array(3).fill("text cannot be used in arithmetic"));
            expect([condition, notted, chosen].map(failure => failure.message)).toEqual(Array(3).fill("text cannot be used in a condition"));
            expect(ordered.message).toBe("text cannot be used in arithmetic");
            expect([unclosed.message, unclosed.position]).toEqual(["the quoted text has no closing '", 10]);
            expect([single.message, single.position]).toEqual(["\"=\" is not part of an expression", 2]);
        });

        it("should refuse a name without a value and a result that is not finite", () => {
            // Act
            const unknown = failureOf(() => valueOf("width + 1"));
            const division = failureOf(() => valueOf("1 / 0"));
            const root = failureOf(() => valueOf("sqrt(-1)"));

            // Assert
            expect(unknown.message).toBe("\"width\" is not a parameter");
            expect(division.message).toBe("\"/\" gives Infinity, not a finite number");
            expect(root.message).toBe("sqrt() gives NaN, not a finite number");
        });

        it("should read a call of a name no function has, and refuse it when it is evaluated", () => {
            // Act
            const read = parseExpression("pi() + foo(1)");
            const failure = failureOf(() => valueOf("pi()"));
            const other = failureOf(() => valueOf("foo(1)"));

            // Assert
            expect(callsIn(read).map(call => [call.name, call.args.length])).toEqual([["pi", 0], ["foo", 1]]);
            expect(failure.message).toBe("\"pi\" is not a function expressions know");
            expect(other.message).toBe("\"foo\" is not a function expressions know");
        });
    });

    describe("limits and names", () => {
        it("should refuse an expression longer than the limit or nested deeper, and read one at the limit", () => {
            // Arrange
            const longest = `1${"+1".repeat(3999)}`;
            const deepest = `${"(".repeat(64)}1${")".repeat(64)}`;

            // Act
            const tooLong = failureOf(() => parseExpression(`${longest}+1`));
            const tooDeep = failureOf(() => parseExpression(`(${deepest})`));
            const tooManySigns = failureOf(() => parseExpression(`${"-".repeat(65)}1`));
            const tooManyCalls = failureOf(() => parseExpression(`${"abs(".repeat(65)}1${")".repeat(65)}`));

            // Assert
            expect(longest).toHaveLength(7999);
            expect(valueOf(longest)).toBe(4000);
            expect(valueOf(deepest)).toBe(1);
            expect(tooLong.message).toBe("an expression is at most 8000 characters long: put parts of it in parameters or in functions");
            expect(tooDeep.message).toBe("parentheses, calls, signs and powers nest at most 64 deep");
            expect(tooManySigns.message).toBe("parentheses, calls, signs and powers nest at most 64 deep");
            expect(tooManyCalls.message).toBe("parentheses, calls, signs and powers nest at most 64 deep");
        });

        it("should count each power in a chain toward the nesting limit", () => {
            // Arrange
            const deepest = `2${"^1".repeat(64)}`;

            // Act
            const tooDeep = failureOf(() => parseExpression(`${deepest}^1`));

            // Assert
            expect(valueOf(deepest)).toBe(2);
            expect(tooDeep.message).toBe("parentheses, calls, signs and powers nest at most 64 deep");
            expect(tooDeep.position).toBe(129);
        });

        it("should give the tree it made for a text when the same text is read again", () => {
            // Arrange
            const first = parseExpression("width * 2 + if(depth > 3, 1, 0)");

            // Act
            const again = parseExpression("width * 2 + if(depth > 3, 1, 0)");
            const other = parseExpression("width * 3");

            // Assert
            expect(again).toBe(first);
            expect(other).not.toBe(first);
            expect(namesIn(again)).toEqual(["width", "depth"]);
        });

        it("should keep reading texts after it has kept the trees of many others", () => {
            // Arrange
            const texts = Array.from({ length: 2100 }, (_, index) => `${index} + a`);
            const first = parseExpression("0 + a");

            // Act
            texts.forEach(text => parseExpression(text));
            const again = parseExpression("0 + a");
            const last = parseExpression("2099 + a");

            // Assert
            expect(again).not.toBe(first);
            expect(again).toEqual(first);
            expect(valueOf("2099 + a", { a: 1 })).toBe(2100);
            expect(parseExpression("2099 + a")).toBe(last);
        });

        it("should treat names objects inherit, such as constructor, as parameters like any other", () => {
            // Act
            const names = namesIn(parseExpression("constructor + toString * __proto__ + pi"));
            const unknown = failureOf(() => valueOf("constructor + 1"));
            const known = valueOf("constructor + toString", { constructor: 2, toString: 3 });

            // Assert
            expect(names).toEqual(["constructor", "toString", "__proto__"]);
            expect(unknown.message).toBe("\"constructor\" is not a parameter");
            expect(known).toBe(5);
        });

        it("should list the names of an expression in the order they are first read", () => {
            // Arrange
            const text = Array.from({ length: 400 }, (_, index) => `p${index}`).join("+");

            // Act
            const names = namesIn(parseExpression(text));

            // Assert
            expect(names).toHaveLength(400);
            expect(names[0]).toBe("p0");
            expect(names[399]).toBe("p399");
        });
    });

    describe("exact angles, finite steps, rounding and reserved names", () => {
        it("should give degree trigonometry exactly at multiples of 30 and 45 degrees, whatever the turn", () => {
            // Act
            const values = ["sin(30)", "cos(60)", "cos(90)", "tan(45)", "sin(-30)", "sin(390)", "sin(135)", "cos(180)", "tan(-135)", "floor(tan(45))", "sin(30) == 0.5"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([0.5, 0.5, 0, 1, -0.5, 0.5, Math.SQRT1_2, -1, 1, 1, 1]);
            expect(Object.is(valueOf("sin(180)"), 0)).toBe(true);
        });

        it("should give other angles as the library does, folded into one turn first", () => {
            // Act
            const tenth = valueOf("sin(10)");
            const far = valueOf("cos(3610)");

            // Assert
            expect(tenth).toBeCloseTo(Math.sin(Math.PI / 18), 15);
            expect(far).toBeCloseTo(Math.cos(Math.PI / 18), 15);
        });

        it("should invert the exact values to whole angles", () => {
            // Act
            const angles = ["asin(0.5)", "asin(-1)", "acos(0)", "acos(-0.5)", "acos(1)", "asin(sin(45))"].map(text => valueOf(text));

            // Assert
            expect(angles).toEqual([30, -90, 90, 120, 0, 45]);
        });

        it("should refuse a step that is not finite, even inside a condition", () => {
            // Act
            const hidden = failureOf(() => valueOf("if(0 / 0 > 0, 1, 2)"));
            const steep = failureOf(() => valueOf("tan(90)"));
            const huge = failureOf(() => valueOf("10 ^ 400 - 10 ^ 400"));

            // Assert
            expect(hidden.message).toBe("\"/\" gives NaN, not a finite number");
            expect(steep.message).toBe("tan() gives Infinity, not a finite number");
            expect(huge.message).toBe("\"^\" gives Infinity, not a finite number");
        });

        it("should round halves away from zero", () => {
            // Act
            const values = ["round(2.5)", "round(-2.5)", "round(0.5)", "round(-1.4)"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([3, -3, 1, -1]);
            expect(Object.is(valueOf("round(-0.4)"), 0)).toBe(true);
        });

        it("should read true, false, e and tau as constants, and keep inf and nan reserved", () => {
            // Act
            const constants = ["true", "false", "e", "tau", "true && !false"].map(text => valueOf(text));
            const reserved = failureOf(() => valueOf("inf"));

            // Assert
            expect(constants).toEqual([1, 0, Math.E, 2 * Math.PI, 1]);
            expect(reserved.message).toBe("\"inf\" is reserved and has no value");
            expect(namesIn(parseExpression("e * width + inf + nan"))).toEqual(["width"]);
        });

        it("should take any number of values in min and max", () => {
            // Act
            const values = ["min(3, 1, 2)", "max(4)", "max(1, 9, 3, 7)"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([1, 4, 9]);
        });
    });

    describe("fraction", () => {
        it("should write a number as a whole and a reduced fraction of the denominator, as inch sizes are written", () => {
            // Act
            const written = [valueOf("fraction(1.25, 64)"), valueOf("fraction(length / 25.4, 16)", { length: 31.75 }), valueOf("fraction(0.3, 2)"), valueOf("fraction(-0.5, 8)")];

            // Assert
            expect(written).toEqual(["1-1/4", "1-1/4", "1/2", "-1/2"]);
        });

        it("should compare its text and choose by it, but refuse it in arithmetic, a denominator that is not whole and a number too large to write", () => {
            // Act
            const compared = valueOf("if(fraction(size, 64) == '1/4', 20, 28)", { size: 0.25 });
            const arithmetic = (): unknown => valueOf("fraction(1, 2) + 1");
            const notWhole = (): unknown => valueOf("fraction(1, 2.5)");
            const tooLarge = (): unknown => valueOf("fraction(10 ^ 307, 64)");

            // Assert
            expect(compared).toBe(20);
            expect(arithmetic).toThrow("text cannot be used in arithmetic");
            expect(notWhole).toThrow(ExpressionError);
            expect(notWhole).toThrow("fraction() rounds to a whole denominator of at least 1, such as 64, not 2.5");
            expect(tooLarge).toThrow(ExpressionError);
            expect(tooLarge).toThrow("fraction() cannot write 1e+307 in parts of 64: it is too large");
        });
    });

    describe("more maths", () => {
        it("should raise to powers, take remainders from 0 up to the divisor, clamp, measure hypotenuses and give signs", () => {
            // Act
            const values = ["pow(2, 10)", "mod(370, 360)", "mod(-30, 360)", "mod(7.5, 2)", "clamp(5, 0, 3)", "clamp(-1, 0, 3)", "clamp(2, 0, 3)", "hypot(3, 4)", "hypot(-5)", "sign(-4)", "sign(0)", "sign(-0)", "sign(2)"].map(text => valueOf(text));

            // Assert
            expect(values).toEqual([1024, 10, 330, 1.5, 3, 0, 2, 5, 5, -1, 0, 0, 1]);
            expect(Object.is(values[11], -0)).toBe(false);
        });

        it("should refuse a remainder by a divisor not above 0 and a clamp whose low limit is above its high one", () => {
            // Act
            const zero = failureOf(() => valueOf("mod(5, 0)"));
            const negative = failureOf(() => valueOf("mod(5, -3)"));
            const crossed = failureOf(() => valueOf("clamp(1, 3, 0)"));
            const arity = failureOf(() => parseExpression("clamp(1, 2)"));

            // Assert
            expect(zero.message).toBe("mod() divides by a number above 0, not 0");
            expect(negative.message).toBe("mod() divides by a number above 0, not -3");
            expect(crossed.message).toBe("clamp() takes its low limit at or below its high one, not 3 above 0");
            expect(arity.message).toBe("\"clamp\" takes 3 values, not 2");
        });
    });

    describe("lookup", () => {
        it("should step to the value of the largest key at or below a number, text values included", () => {
            // Act
            const values = [0.5, 0.8, 1.2, 3, 99].map(thickness => valueOf("lookup(t, [0.5, 1, 2], [0.8, 1.2, 2.5])", { t: thickness }));
            const named = valueOf("lookup(t, [0, 1.5], ['thin', 'thick'])", { t: 2 });

            // Assert
            expect(values).toEqual([0.8, 0.8, 1.2, 2.5, 2.5]);
            expect(named).toBe("thick");
        });

        it("should find text keys exactly", () => {
            // Act
            const density = valueOf("lookup(material, ['steel', 'aluminium'], [7.85, 2.7])", { material: "aluminium" });
            const missing = failureOf(() => valueOf("lookup(material, ['steel', 'aluminium'], [7.85, 2.7])", { material: "brass" }));

            // Assert
            expect(density).toBe(2.7);
            expect(missing.message).toBe("lookup() has no key 'brass'");
        });

        it("should interpolate between neighbouring keys in linear mode and give a key's own value at the key", () => {
            // Act
            const values = [0, 5, 10, 15, 20].map(x => valueOf("lookup(x, [0, 10, 20], [100, 200, 0], 'linear')", { x }));

            // Assert
            expect(values).toEqual([100, 150, 200, 100, 0]);
        });

        it("should evaluate only the value it gives", () => {
            // Act
            const value = valueOf("lookup(1, [0, 1], [1 / 0, 7])");

            // Assert
            expect(value).toBe(7);
        });

        it("should refuse a number below the first key, outside a linear lookup's keys, keys out of order and an unknown mode", () => {
            // Act
            const below = failureOf(() => valueOf("lookup(0, [1, 2], [10, 20])"));
            const beyond = failureOf(() => valueOf("lookup(3, [1, 2], [10, 20], 'linear')"));
            const before = failureOf(() => valueOf("lookup(0, [1, 2], [10, 20], 'linear')"));
            const unordered = failureOf(() => valueOf("lookup(1, [2, 1], [10, 20])"));
            const repeated = failureOf(() => valueOf("lookup(1, [1, 1], [10, 20])"));
            const mixed = failureOf(() => valueOf("lookup(1, [1, 'a'], [10, 20])"));
            const mode = failureOf(() => valueOf("lookup(1, [1, 2], [10, 20], 'nearest')"));
            const textLinear = failureOf(() => valueOf("lookup('a', ['a'], [10], 'linear')"));
            const textValue = failureOf(() => valueOf("lookup(1.5, [1, 2], ['a', 'b'], 'linear')"));

            // Assert
            expect(below.message).toBe("lookup() has no key at or below 0: the first is 1");
            expect(beyond.message).toBe("a linear lookup() reads from its first key to its last, 1 to 2, not 3");
            expect(before.message).toBe("a linear lookup() reads from its first key to its last, 1 to 2, not 0");
            expect(unordered.message).toBe("lookup() takes its number keys from the smallest up, each larger than the one before");
            expect(repeated.message).toBe("lookup() takes its number keys from the smallest up, each larger than the one before");
            expect(mixed.message).toBe("text cannot be used in lookup()'s keys when it looks up a number");
            expect(mode.message).toBe("lookup() reads in 'step' or 'linear' mode, not nearest");
            expect(textLinear.message).toBe("a linear lookup() reads a number, not text");
            expect(textValue.message).toBe("text cannot be used in a linear lookup()'s values");
        });

        it("should read lists only as lookup()'s keys and values, of one length and not empty", () => {
            // Act
            const failures = ["[1, 2]", "1 + [1]", "lookup(1, 2, [3])", "lookup(1, [1, 2], [3])", "lookup(1, [], [])", "lookup(1, [1], [2]", "min([1])"].map(text => failureOf(() => parseExpression(text)));

            // Assert
            expect(failures.map(failure => [failure.message, failure.position])).toEqual([
                ["a list [...] is only lookup()'s keys or values", 0],
                ["a list [...] is only lookup()'s keys or values", 4],
                ["lookup() takes its keys as a list such as [1, 2, 3]", 10],
                ["lookup() takes a value for each key: 2 keys, 1 values", 0],
                ["lookup() takes at least one of its keys", 11],
                ["\")\" is missing", 18],
                ["a list [...] is only lookup()'s keys or values", 4],
            ]);
        });

        it("should name the parameters read in its keys and values", () => {
            // Act
            const names = namesIn(parseExpression("lookup(t, [low, high], [a, if(b, c, 1)], mode)"));

            // Assert
            expect(names).toEqual(["t", "low", "high", "a", "b", "c", "mode"]);
        });
    });

    describe("a document's own functions", () => {
        it("should call a document's function with the values it gives, and let functions call one another", () => {
            // Arrange
            const functions = functionsOf({ reach: [["x", "y"], "hypot(x, y) / 2"], twice: [["v"], "reach(v, 0) * 4"] });

            // Act
            const reach = valueOf("reach(width, depth)", { width: 6, depth: 8 }, functions);
            const twice = valueOf("twice(3)", {}, functions);

            // Assert
            expect(reach).toBe(5);
            expect(twice).toBe(6);
        });

        it("should give a function only its arguments, never the caller's names", () => {
            // Arrange
            const functions = functionsOf({ leaky: [["x"], "x + width"] });

            // Act
            const failure = failureOf(() => valueOf("leaky(1)", { width: 5 }, functions));

            // Assert
            expect(failure.message).toBe("\"width\" is not a parameter");
        });

        it("should refuse a call with the wrong number of values and calls nested past the limit", () => {
            // Arrange
            const functions = functionsOf({ square: [["x"], "x * x"], loop: [["x"], "loop(x)"] });

            // Act
            const arity = failureOf(() => valueOf("square(1, 2)", {}, functions));
            const deep = failureOf(() => valueOf("loop(1)", {}, functions));

            // Assert
            expect(arity.message).toBe("\"square\" takes 1 value, not 2");
            expect(deep.message).toBe("functions call one another at most 64 deep");
        });

        it("should list the calls of a document's functions with how many values each gives, and leave the built-in ones out", () => {
            // Act
            const calls = callsIn(parseExpression("reach(a, b) + sin(lookup(x, [1], [twice(y)])) + if(c, square(1), 0)"));

            // Assert
            expect(calls.map(call => [call.name, call.args.length])).toEqual([["reach", 2], ["twice", 1], ["square", 1]]);
        });
    });
});

