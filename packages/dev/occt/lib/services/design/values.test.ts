import { describe, it, expect } from "vitest";
import { DesignProblem, pointer } from "./problems";
import { countOf, directionOf, formatNumber, numberOf, parameterValues, parametersIn, parsed, pointOf, propertyValue, templatePieces, truthOf } from "./values";

const problemOf = (run: () => unknown): { path: string; message: string } => {
    try {
        run();
    } catch (error) {
        if (error instanceof DesignProblem) {
            return { path: error.path, message: error.message };
        }
        throw error;
    }
    throw new Error("nothing was thrown");
};

const valuesOf = (parameters: unknown, configurations?: unknown, configuration?: string, overrides?: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(parameterValues({ parameters, configurations }, { configuration, overrides }));

describe("design values", () => {
    describe("pointer", () => {
        it("should escape the two characters a JSON pointer reserves", () => {
            // Act
            const path = pointer("/parameters", "a/b~c", 3);

            // Assert
            expect(path).toBe("/parameters/a~1b~0c/3");
        });
    });

    describe("parameterValues", () => {
        it("should evaluate each expression after the parameters it reads, whatever the order they are declared in", () => {
            // Act
            const values = valuesOf({ area: "width * depth", depth: "width / 2", width: 10 });

            // Assert
            expect(values).toEqual({ configuration: "", area: 50, depth: 5, width: 10 });
        });

        it("should give only the configuration for a document without parameters", () => {
            // Act
            const values = valuesOf(undefined);

            // Assert
            expect(values).toEqual({ configuration: "" });
        });

        it("should read booleans as 1 and 0, choices and text as they are, and expressions over them", () => {
            // Act
            const values = valuesOf({
                holes: true,
                plain: { value: false },
                finish: { type: "choice", value: "anodized", options: [{ value: "raw" }, { value: "anodized", label: { en: "Anodized", de: "Eloxiert" } }] },
                engraving: { type: "text", value: "width * 2" },
                coated: "finish == 'anodized' && !plain",
                label: "if(holes, 'H', 'P')",
                width: { value: 10, unit: "mm", step: 5, group: "size", description: "The width", extras: { note: 1 }, extensions: { "acme.costing": { rate: 2 } } },
            });

            // Assert
            expect(values).toEqual({ configuration: "", holes: 1, plain: 0, finish: "anodized", engraving: "width * 2", coated: 1, label: "H", width: 10 });
        });

        it("should replace values by the chosen configuration's and then by overrides, each read as the parameter's own", () => {
            // Arrange
            const parameters = { width: { value: 10, min: 5, max: 100 }, depth: "width / 2", holes: true };
            const configurations = [{ id: "small", values: { width: 20 } }, { id: "large", values: { width: 80, depth: "width / 4", holes: false } }];

            // Act
            const large = valuesOf(parameters, configurations, "large");
            const overridden = valuesOf(parameters, configurations, "large", { width: 40, holes: "width > 50" });
            const plain = valuesOf(parameters, configurations, undefined, { depth: 1 });

            // Assert
            expect(large).toEqual({ configuration: "large", width: 80, depth: 20, holes: 0 });
            expect(overridden).toEqual({ configuration: "large", width: 40, depth: 10, holes: 0 });
            expect(plain).toEqual({ configuration: "", width: 10, depth: 1, holes: 1 });
        });

        it("should let expressions read which configuration is chosen", () => {
            // Act
            const values = valuesOf({ size: "if(configuration == 'large', 80, 20)" }, [{ id: "large", values: {} }], "large");

            // Assert
            expect(values["size"]).toBe(80);
        });

        it("should refuse parameters it cannot read, at their path", () => {
            // Act
            const problems = [
                problemOf(() => valuesOf([])),
                problemOf(() => valuesOf({ "2x": 1 })),
                problemOf(() => valuesOf({ configuration: 1 })),
                problemOf(() => valuesOf({ width: [1] })),
                problemOf(() => valuesOf({ width: { value: 1, colour: "red" } })),
                problemOf(() => valuesOf({ width: { value: 1, type: "integer" } })),
                problemOf(() => valuesOf({ width: { value: true, type: "boolean", min: 0 } })),
                problemOf(() => valuesOf({ width: { value: 1, min: "0" } })),
                problemOf(() => valuesOf({ width: { value: 1, min: 5, max: 2 } })),
                problemOf(() => valuesOf({ width: { value: 1, options: [{ value: "a" }] } })),
                problemOf(() => valuesOf({ finish: { type: "choice", value: "a", options: [] } })),
                problemOf(() => valuesOf({ finish: { type: "choice", value: "a", options: ["a"] } })),
                problemOf(() => valuesOf({ finish: { type: "choice", value: "a", options: [{ value: "a", note: 1 }] } })),
                problemOf(() => valuesOf({ finish: { type: "choice", value: "a", options: [{ value: "a" }, { value: "a" }] } })),
                problemOf(() => valuesOf({ finish: { type: "choice", value: "b", options: [{ value: "a" }] } })),
                problemOf(() => valuesOf({ width: { value: 1, unit: 3 } })),
                problemOf(() => valuesOf({ width: { value: 1, label: { english: "Width" } } })),
                problemOf(() => valuesOf({ width: { value: 1, label: {} } })),
                problemOf(() => valuesOf({ name: { type: "text", value: 3 } })),
                problemOf(() => valuesOf({ holes: { type: "boolean", value: [1] } })),
                problemOf(() => valuesOf({ width: { value: true, type: "number" } })),
                problemOf(() => valuesOf({ width: { value: 1, extensions: { costing: {} } } })),
                problemOf(() => valuesOf({ width: { value: 1, extensions: { "acme.costing": 1 } } })),
                problemOf(() => valuesOf({ width: { value: 1, extensions: [] } })),
            ];

            // Assert
            expect(problems).toEqual([
                { path: "/parameters", message: "parameters is an object of named values" },
                { path: "/parameters/2x", message: "\"2x\" is not a parameter name: use letters, digits and _, not starting with a digit" },
                { path: "/parameters/configuration", message: "\"configuration\" is reserved: pi, tau, e, true, false, inf, nan, if, configuration cannot name parameters" },
                { path: "/parameters/width", message: "a parameter is a number, a boolean, an expression or { value, type, ... }" },
                { path: "/parameters/width/colour", message: "\"colour\" is not a property here: use value, type, unit, min, max, step, options, label, description, group, extras, extensions" },
                { path: "/parameters/width/type", message: "one of number, boolean, choice, text is expected" },
                { path: "/parameters/width/min", message: "min is for number parameters" },
                { path: "/parameters/width/min", message: "min is a finite number" },
                { path: "/parameters/width/max", message: "the maximum 2 is below the minimum 5" },
                { path: "/parameters/width/options", message: "options are for choice parameters" },
                { path: "/parameters/finish/options", message: "options is a list of { value, label? }" },
                { path: "/parameters/finish/options/0", message: "an option is { value, label? }" },
                { path: "/parameters/finish/options/0/note", message: "\"note\" is not a property here: use value, label" },
                { path: "/parameters/finish/options", message: "\"a\" is an option twice" },
                { path: "/parameters/finish", message: "\"b\" is not one of the options: a" },
                { path: "/parameters/width/unit", message: "unit is text" },
                { path: "/parameters/width/label/english", message: "\"english\" is not a locale code with text, such as \"en\" or \"pt-BR\"" },
                { path: "/parameters/width/label", message: "a label is text, or text by locale code such as { \"en\": \"Width\" }" },
                { path: "/parameters/name", message: "the value is text" },
                { path: "/parameters/holes", message: "true, false, a number or an expression is expected" },
                { path: "/parameters/width", message: "a number or an expression is expected" },
                { path: "/parameters/width/extensions/costing", message: "\"costing\" is not a namespaced name such as \"acme.costing\"" },
                { path: "/parameters/width/extensions/acme.costing", message: "an extension is an object" },
                { path: "/parameters/width/extensions", message: "extensions is an object of namespaced names" },
            ]);
        });

        it("should refuse values outside their limits, of the wrong kind, unknown names and cycles", () => {
            // Arrange
            const limited = { width: { value: 10, min: 5, max: 50 } };

            // Act
            const problems = [
                problemOf(() => valuesOf(limited, undefined, undefined, { width: 60 })),
                problemOf(() => valuesOf(limited, undefined, undefined, { width: 1 })),
                problemOf(() => valuesOf(limited, [{ id: "big", values: { width: 70 } }], "big")),
                problemOf(() => valuesOf(limited, [{ id: "big", values: { depth: 1 } }], "big")),
                problemOf(() => valuesOf(limited, [{ id: "big", values: [] }], "big")),
                problemOf(() => valuesOf(limited, [], "big")),
                problemOf(() => valuesOf(limited, undefined, undefined, { depth: 2 })),
                problemOf(() => valuesOf(limited, undefined, undefined, { width: Number.NaN })),
                problemOf(() => valuesOf({ width: { value: "'wide'" } })),
                problemOf(() => valuesOf({ width: "depth + 1" })),
                problemOf(() => valuesOf({ a: "b + 1", b: "a + 1" })),
                problemOf(() => valuesOf({ width: "1 / 0" })),
                problemOf(() => valuesOf({ width: "1 +" })),
            ];

            // Assert
            expect(problems).toEqual([
                { path: "/parameters/width", message: "\"width\" is 60, above its maximum 50" },
                { path: "/parameters/width", message: "\"width\" is 1, below its minimum 5" },
                { path: "/configurations/0/values/width", message: "\"width\" is 70, above its maximum 50" },
                { path: "/configurations/0/values/depth", message: "\"depth\" is not a parameter of this document" },
                { path: "/configurations/0/values", message: "values is an object of parameter values" },
                { path: "/configurations", message: "\"big\" is not a configuration of this document" },
                { path: "/parameters/depth", message: "\"depth\" is not a parameter of this document" },
                { path: "/parameters/width", message: "the value is a finite number" },
                { path: "/parameters/width", message: "\"width\" is a number parameter and its expression gives text" },
                { path: "/parameters/width", message: "\"depth\" is not a parameter" },
                { path: "/parameters/a", message: "\"a\" depends on itself" },
                { path: "/parameters/width", message: "\"/\" gives Infinity, not a finite number" },
                { path: "/parameters/width", message: "the expression ends too soon (at character 4 of \"1 +\")" },
            ]);
        });
    });

    describe("functions", () => {
        const withFunctions = (functions: unknown, parameters: unknown = {}): Record<string, unknown> => Object.fromEntries(parameterValues({ parameters, functions }, {}));

        it("should refuse a value whose functions call one another past the budget of calls, before it runs for minutes", () => {
            // Arrange
            const doubling = Object.fromEntries(Array.from({ length: 21 }, (_, index) => [`f${index}`, { args: ["x"], expr: index === 0 ? "x + 1" : `f${index - 1}(x) + f${index - 1}(x)` }]));

            // Act
            const small = withFunctions(doubling, { p: "f10(1)" });
            const doubled = problemOf(() => withFunctions(doubling, { p: "f20(1)" }));

            // Assert
            expect(small["p"]).toBe(2048);
            expect(doubled).toEqual({ path: "/parameters/p", message: "a value calls functions at most 10000 times" });
        });

        it("should refuse functions that nest deeper than the evaluator can follow, at the function, before anything calls them", () => {
            // Arrange
            const nested = (inner: string): string => `${"1 + (".repeat(60)}${inner}${")".repeat(60)}`;
            const chain = Object.fromEntries(Array.from({ length: 64 }, (_, index) => [`f${index}`, { args: ["x"], expr: index === 63 ? "x" : nested(`f${index + 1}(x)`) }]));
            const short = Object.fromEntries(Array.from({ length: 8 }, (_, index) => [`f${index}`, { args: ["x"], expr: index === 7 ? "x" : nested(`f${index + 1}(x)`) }]));

            // Act
            const deep = problemOf(() => withFunctions(chain));
            const fine = withFunctions(short, { p: "f0(0)" });

            // Assert
            expect(deep?.path).toBe("/functions/f0/expr");
            expect(deep?.message).toMatch(/^"f0" nests \d+ deep with the functions it calls, more than 1000: /);
            expect(fine["p"]).toBe(420);
        });

        it("should let parameters and later expressions call the document's functions", () => {
            // Arrange
            const functions = { reach: { args: ["x", "y"], expr: "hypot(x, y)" }, half: { args: ["v"], expr: "v / 2", description: "Half of v" } };

            // Act
            const values = parameterValues({ parameters: { width: 6, depth: 8, diagonal: "half(reach(width, depth))" }, functions }, {});
            const later = numberOf("reach(3, 4) + diagonal", values, "/features/0/length");

            // Assert
            expect(values.get("diagonal")).toBe(5);
            expect(later).toBe(10);
        });

        it("should refuse a function that reads a name other than its arguments, at its expression", () => {
            // Act
            const parameter = problemOf(() => withFunctions({ grown: { args: ["x"], expr: "x + width" } }, { width: 5 }));
            const configuration = problemOf(() => withFunctions({ chosen: { args: [], expr: "configuration" } }));

            // Assert
            expect(parameter).toEqual({ path: "/functions/grown/expr", message: "\"width\" is not an argument of \"grown\": a function reads only its args, so pass what it needs" });
            expect(configuration).toEqual({ path: "/functions/chosen/expr", message: "\"configuration\" is not an argument of \"chosen\": a function reads only its args, so pass what it needs" });
        });

        it("should refuse a function that calls itself, directly or through others", () => {
            // Act
            const direct = problemOf(() => withFunctions({ f: { args: ["x"], expr: "f(x - 1)" } }));
            const through = problemOf(() => withFunctions({ f: { args: ["x"], expr: "g(x)" }, g: { args: ["x"], expr: "h(x)" }, h: { args: ["x"], expr: "f(x) + 1" } }));

            // Assert
            expect(direct).toEqual({ path: "/functions/f/expr", message: "\"f\" calls itself" });
            expect(through).toEqual({ path: "/functions/f/expr", message: "\"f\" calls itself through \"g\", \"h\"" });
        });

        it("should refuse a call of a function the document lacks and a call with the wrong number of values", () => {
            // Act
            const unknown = problemOf(() => withFunctions({ f: { args: ["x"], expr: "g(x)" } }));
            const arity = problemOf(() => withFunctions({ f: { args: ["x"], expr: "g(x, 1)" }, g: { args: ["x"], expr: "x" } }));
            const fromParameter = problemOf(() => withFunctions({ g: { args: ["x"], expr: "x" } }, { size: "g(1, 2)" }));

            // Assert
            expect(unknown).toEqual({ path: "/functions/f/expr", message: "\"g\" is not a function expressions know" });
            expect(arity).toEqual({ path: "/functions/f/expr", message: "\"g\" takes 1 value, not 2" });
            expect(fromParameter).toEqual({ path: "/parameters/size", message: "\"g\" takes 1 value, not 2" });
        });

        it("should refuse names a constant, a built-in function, a parameter or another argument already has", () => {
            // Act
            const problems = [
                problemOf(() => withFunctions({ sin: { args: ["x"], expr: "x" } })),
                problemOf(() => withFunctions({ lookup: { args: ["x"], expr: "x" } })),
                problemOf(() => withFunctions({ pi: { args: [], expr: "3" } })),
                problemOf(() => withFunctions({ size: { args: [], expr: "3" } }, { size: 2 })),
                problemOf(() => withFunctions({ f: { args: ["x", "x"], expr: "x" } })),
                problemOf(() => withFunctions({ f: { args: ["e"], expr: "e" } })),
                problemOf(() => withFunctions({ "2f": { args: [], expr: "1" } })),
            ];

            // Assert
            expect(problems.map(problem => problem.path)).toEqual(["/functions/sin", "/functions/lookup", "/functions/pi", "/functions/size", "/functions/f/args/1", "/functions/f/args/0", "/functions/2f"]);
            expect(problems[0]!.message).toMatch(/^"sin" is reserved: .*sin.*cannot name functions$/);
            expect(problems[3]!.message).toBe("\"size\" names a parameter too: a function and a parameter need names of their own");
            expect(problems[4]!.message).toBe("\"x\" is an argument twice");
        });

        it("should refuse functions of the wrong shape and more functions than the limit", () => {
            // Arrange
            const many = Object.fromEntries(Array.from({ length: 101 }, (_, index) => [`f${index}`, { args: [], expr: "1" }]));

            // Act
            const problems = [
                problemOf(() => withFunctions([])),
                problemOf(() => withFunctions({ f: "x * 2" })),
                problemOf(() => withFunctions({ f: { args: "x", expr: "x" } })),
                problemOf(() => withFunctions({ f: { args: ["x"], expr: 2 } })),
                problemOf(() => withFunctions({ f: { args: ["x"], expr: "x", body: "x" } })),
                problemOf(() => withFunctions(many)),
            ];

            // Assert
            expect(problems.map(problem => problem.path)).toEqual(["/functions", "/functions/f", "/functions/f/args", "/functions/f/expr", "/functions/f/body", "/functions"]);
            expect(problems[5]!.message).toBe("a document declares at most 100 functions");
        });
    });

    describe("numbers, points, switches and counts", () => {
        const parameters = new Map<string, number | string>([["size", 4], ["finish", "raw"]]);

        it("should refuse a count above its most, and a document with more parameters than the limit", () => {
            // Arrange
            const many = Object.fromEntries(Array.from({ length: 1001 }, (_, index) => [`p${index}`, index]));

            // Act
            const tooMany = problemOf(() => countOf("10^9", parameters, "/features/2/count", 2, 1000));
            const atMost = countOf(1000, parameters, "/features/2/count", 2, 1000);
            const parametersProblem = problemOf(() => parameterValues({ parameters: many }, {}));

            // Assert
            expect(tooMany).toEqual({ path: "/features/2/count", message: "a count of at most 1000 is expected, not 1000000000" });
            expect(atMost).toBe(1000);
            expect(parametersProblem).toEqual({ path: "/parameters", message: "a document declares at most 1000 parameters" });
        });

        it("should read numbers as they are and strings as expressions over the parameters", () => {
            // Act
            const values = [numberOf(3, parameters, "/x"), numberOf("size * 2", parameters, "/x"), ...pointOf([1, "size", "-size"], parameters, "/p"), countOf("size - 1", parameters, "/c", 2)];
            const switches = [truthOf(true, parameters, "/s"), truthOf("finish == 'raw'", parameters, "/s"), truthOf(0, parameters, "/s")];

            // Assert
            expect(values).toEqual([3, 8, 1, 4, -4, 3]);
            expect(switches).toEqual([true, true, false]);
        });

        it("should refuse what is not a number, a point, a direction or a count, at its path", () => {
            // Act
            const problems = [
                problemOf(() => numberOf(Number.NaN, parameters, "/x")),
                problemOf(() => numberOf(true, parameters, "/x")),
                problemOf(() => numberOf("other", parameters, "/x")),
                problemOf(() => numberOf("finish", parameters, "/x")),
                problemOf(() => pointOf([1, 2], parameters, "/p")),
                problemOf(() => pointOf([1, 2, "nope"], parameters, "/p")),
                problemOf(() => directionOf([0, "size - 4", 0], parameters, "/d")),
                problemOf(() => countOf(2.5, parameters, "/c", 1)),
                problemOf(() => countOf("size - 3", parameters, "/c", 2)),
            ];

            // Assert
            expect(problems).toEqual([
                { path: "/x", message: "the value is a finite number" },
                { path: "/x", message: "a number or an expression is expected" },
                { path: "/x", message: "\"other\" is not a parameter" },
                { path: "/x", message: "a number is expected, and the expression gives text" },
                { path: "/p", message: "a point or vector is three numbers or expressions" },
                { path: "/p/2", message: "\"nope\" is not a parameter" },
                { path: "/d", message: "the direction has no length" },
                { path: "/c", message: "a whole number of at least 1 is expected, not 2.5" },
                { path: "/c", message: "a whole number of at least 2 is expected, not 1" },
            ]);
        });

        it("should parse an expression into its tree", () => {
            // Act
            const tree = parsed("size", "/x");

            // Assert
            expect(tree).toEqual({ kind: "name", name: "size" });
        });
    });

    describe("properties", () => {
        const parameters = new Map<string, number | string>([["width", 40], ["finish", "raw"], ["third", 1 / 3]]);

        it("should fill templates with expression values, write braces from doubled ones and keep other values", () => {
            // Act
            const values = [
                propertyValue("BRK-{width}x{width / 2}-{finish}", parameters, "/p"),
                propertyValue("{{literal}} {third * 3} {0.1 + 0.2}", parameters, "/p"),
                propertyValue(12.5, parameters, "/p"),
                propertyValue(false, parameters, "/p"),
                propertyValue({ expr: "width * 2" }, parameters, "/p"),
                propertyValue("", parameters, "/p"),
            ];

            // Assert
            expect(values).toEqual(["BRK-40x20-raw", "{literal} 1 0.3", 12.5, false, 80, ""]);
        });

        it("should write an inch part number with fractions", () => {
            // Act
            const value = propertyValue("SHCS {fraction(size, 64)}-20 x {fraction(length, 8)}", new Map([["size", 0.25], ["length", 1.25]]), "/p");

            // Assert
            expect(value).toBe("SHCS 1/4-20 x 1-1/4");
        });

        it("should refuse templates with unmatched braces and values that are not properties", () => {
            // Act
            const problems = [
                problemOf(() => propertyValue("a {width", parameters, "/p")),
                problemOf(() => propertyValue("a } b", parameters, "/p")),
                problemOf(() => propertyValue("{nope}", parameters, "/p")),
                problemOf(() => propertyValue([1], parameters, "/p")),
                problemOf(() => propertyValue({ expr: "finish" }, parameters, "/p")),
                problemOf(() => propertyValue(Number.POSITIVE_INFINITY, parameters, "/p")),
            ];

            // Assert
            expect(problems).toEqual([
                { path: "/p", message: "the { at character 3 has no closing }" },
                { path: "/p", message: "the } at character 3 has no opening {: write }} for a brace" },
                { path: "/p", message: "\"nope\" is not a parameter" },
                { path: "/p", message: "a property is text, a number, a boolean or { \"expr\": \"...\" }" },
                { path: "/p/expr", message: "a number is expected, and the expression gives text" },
                { path: "/p", message: "the value is a finite number" },
            ]);
        });

        it("should split a template into its text and expressions", () => {
            // Act
            const pieces = templatePieces("a{x}{{b}}{y}", "/p");

            // Assert
            expect(pieces).toEqual([{ text: "a" }, { expression: "x" }, { text: "{b}" }, { expression: "y" }]);
        });

        it("should write numbers with at most twelve significant digits", () => {
            // Act
            const written = [formatNumber(0.1 + 0.2), formatNumber(1 / 3), formatNumber(1e21), formatNumber(-0)];

            // Assert
            expect(written).toEqual(["0.3", "0.333333333333", "1e+21", "0"]);
        });
    });
});

describe("the parameters a part of a document reads", () => {
    const declared = new Set(["mm", "red", "size", "count"]);

    it("should read expressions and leave names alone, so a unit or a colour reads no parameter", () => {
        // Arrange
        const box = { type: "operation", operation: "occt.shapes.solid.createBox", params: { width: { expr: "size * 2" }, height: "size", unit: "mm" }, color: "red", repeat: "count + 1" };

        // Act
        const reads = [...parametersIn(box, declared)].sort();

        // Assert
        expect(reads).toEqual(["count", "size"]);
    });

    it("should take the declared names as a set or as a map of their values", () => {
        // Arrange
        const feature = { distance: "size" };

        // Act
        const fromSet = [...parametersIn(feature, declared)];
        const fromMap = [...parametersIn(feature, new Map([["size", 10]]))];

        // Assert
        expect([fromSet, fromMap]).toEqual([["size"], ["size"]]);
    });

    it("should read no parameter from the names of a sketch's points, where a hole drills at them or a constraint goes by them", () => {
        // Arrange
        const hole = { id: "bolts", type: "hole", body: "red", on: { sketch: "size", points: ["mm", "count"] }, diameter: 6 };
        const sketch = { id: "marks", type: "sketch", points: [{ id: "count", at: ["size", 0] }], constraints: [{ type: "distance", of: ["mm", "count"], far: ["red"], value: 4 }] };
        const form = { id: "louvre", type: "sheetForm", points: [["count", 0]] };

        // Act
        const reads = [hole, sketch, form].map(feature => [...parametersIn(feature, declared)]);

        // Assert
        expect(reads).toEqual([[], ["size"], ["count"]]);
    });

    it("should read what a script's params compute whatever the script calls them, and nothing from their plain words", () => {
        // Arrange
        const script = { id: "lug", type: "script", params: { sketch: "red", points: [{ expr: "size" }, 0], note: "mm", cage: { corners: [{ expr: "count" }] } } };

        // Act
        const reads = [...parametersIn(script, declared)].sort();

        // Assert
        expect(reads).toEqual(["count", "size"]);
    });

    it("should read the filter of the faces and edges a script is given, as it reads any other reference's", () => {
        // Arrange
        const faces = { id: "lug", type: "script", params: { top: { faces: { of: "mm", filter: { byArea: { minArea: "size * 2" } } } } } };
        const edges = { id: "lug", type: "script", params: { rim: { edges: { between: [{ of: "mm" }, { of: "red" }], filter: { byLength: { minLength: "count" } } } } } };

        // Act
        const reads = [faces, edges].map(feature => [...parametersIn(feature, declared)]);

        // Assert
        expect(reads).toEqual([["size"], ["count"]]);
    });

    it.each(["features", "about", "sketch", "far", "description", "material", "params", "properties", "expr"])("should read the template of a property named %s", name => {
        // Act
        const reads = [...parametersIn({ properties: { [name]: "{count} holes" } }, declared)];

        // Assert
        expect(reads).toEqual(["count"]);
    });

    it("should read a property an expression gives, and no parameter from a property's plain words", () => {
        // Act
        const reads = [...parametersIn({ properties: { sketch: "red", points: { expr: "size" }, note: "count" } }, declared)];

        // Assert
        expect(reads).toEqual(["size"]);
    });

    it("should read a subd cage's points, crease sharpness and symmetry, and none of its ids, corners or tags", () => {
        // Arrange
        const cage = {
            points: [["size", 0, 0], [0, 1, 0], [0, 0, 1]],
            faces: [[0, 1, 2]],
            pointIds: ["red", "mm", "p2"],
            faceIds: ["mm"],
            creases: [{ a: "red", b: "mm", sharpness: "count" }],
            corners: ["red"],
            tags: { red: ["mm"] },
            symmetry: { origin: [0, 0, 0], normal: [0, 0, "size"] },
        };

        // Act
        const reads = [...parametersIn({ id: "shell", type: "subd", cage }, declared)].sort();

        // Assert
        expect(reads).toEqual(["count", "size"]);
    });
});

