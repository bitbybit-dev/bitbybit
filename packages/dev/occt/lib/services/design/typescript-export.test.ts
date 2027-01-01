import { describe, it, expect, beforeAll } from "vitest";
import fc from "fast-check";
import { runInNewContext } from "node:vm";
import * as ts from "typescript";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { BaseBitByBit, InputError, MathBitByBit } from "@bitbybit-dev/base";
import { sha256 } from "./digest";
import { evaluateExpression, parseExpression } from "./expressions";
import { expressionCode } from "./typescript-expressions";
import type { MathHelper } from "./typescript-math";
import { mathHelperDeclarations, mathHelperUses } from "./typescript-math";
import { CUBE_FACES, CUBE_TOP_EDGES, cubeCage, flatCage, openBoxCage } from "./__test__/subd-cages";

type Document = Models.OCCT.DesignPartDocument;
type Drawn = { shape: TopoDS_Shape; properties: Record<string, unknown> };

const rectangle = (id: string, width: number | string, depth: number | string, on: Models.OCCT.DesignSketchPlacement, start: [number, number] = [0, 0]): Models.OCCT.DesignSketchFeature => ({
    id,
    type: "sketch",
    on,
    start,
    pen: [
        { type: "hLine", id: "bottom", length: width },
        { type: "vLine", id: "right", length: depth },
        { type: "hLine", id: "top", length: typeof width === "number" ? -width : `-(${width})` },
        { type: "close", id: "left" },
    ],
});

const javascriptOf = (code: string): string => {
    const output = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
    if ((output.diagnostics ?? []).length > 0) {
        throw new Error(ts.flattenDiagnosticMessageText(output.diagnostics![0]!.messageText, "\n"));
    }
    return output.outputText;
};


const NUMBER_NAMES = ["width", "depth", "angle"] as const;

const expressionText: fc.Arbitrary<string> = fc.letrec<{ expression: string }>(tie => ({
    expression: fc.oneof(
        { depthSize: "small", withCrossShrink: true },
        fc.oneof(
            fc.integer({ min: -400, max: 400 }).map(value => String(value)),
            fc.integer({ min: -400, max: 400 }).map(value => String(value / 8)),
            fc.constantFrom(...NUMBER_NAMES, "pi", "tau", "e", "true", "false", "0.1", "1e-7", "2.5", "-2.5"),
        ),
        fc.tuple(tie("expression"), fc.constantFrom("+", "-", "*", "/", "^", "<", "<=", ">", ">=", "==", "!=", "&&", "||"), tie("expression"), fc.boolean())
            .map(([left, operator, right, grouped]) => grouped ? `(${left}) ${operator} (${right})` : `${left} ${operator} ${right}`),
        fc.tuple(fc.constantFrom("-", "!", "+"), tie("expression")).map(([sign, operand]) => `${sign}${operand}`),
        fc.tuple(fc.constantFrom("sin", "cos", "tan", "asin", "acos", "atan", "abs", "sqrt", "floor", "ceil", "round"), tie("expression")).map(([name, argument]) => `${name}(${argument})`),
        fc.tuple(fc.constantFrom("atan2", "min", "max"), tie("expression"), tie("expression")).map(([name, first, second]) => `${name}(${first}, ${second})`),
        fc.tuple(tie("expression"), tie("expression"), tie("expression")).map(([test, then, otherwise]) => `if(${test}, ${then}, ${otherwise})`),
        fc.tuple(fc.constantFrom("finish == 'raw'", "finish != 'black'", "'raw' == finish"), tie("expression"), tie("expression")).map(([test, then, otherwise]) => `if(${test}, ${then}, ${otherwise})`),
    ),
})).expression;

const evaluatedOrUndefined = (text: string, values: ReadonlyMap<string, number | string>): number | string | undefined => {
    try {
        return evaluateExpression(parseExpression(text), values);
    } catch {
        return undefined;
    }
};

describe("design documents as TypeScript", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        const helper = new OccHelper(kernel);
        occt = new OCCTService(kernel, helper);
    }, 120_000);

    const volume = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });

    const execute = async (code: string, assets: Record<string, unknown> = {}): Promise<Drawn[]> => {
        const drawn: TopoDS_Shape[] = [];
        const program = javascriptOf(code)
            .replace("const assets = {};", "const assets = injectedAssets;")
            .replace(/for \(const part of parts\) \{[\s\S]*?\}\n/, "");
        const bitbybit = { occt, math: new MathBitByBit(), nurbs: new BaseBitByBit().nurbs, subd: new BaseBitByBit().subd, draw: { drawAnyAsync: ({ entity }: { entity: TopoDS_Shape }): Promise<number> => Promise.resolve(drawn.push(entity)) } };
        return runInNewContext(`(async () => {\n${program}\nreturn parts;\n})()`, { bitbybit, Bit: { Inputs }, injectedAssets: assets }) as Promise<Drawn[]>;
    };

    describe("expressions", () => {
        it("should write every operator and function so TypeScript computes what the document does", () => {
            // Arrange
            const values = new Map<string, number | string>([["a", 3], ["b", -2], ["c", 0.5], ["finish", "raw"], ["flag", 1]]);
            const names = new Map([...values.keys()].map(name => [name, name]));
            const expressions = [
                "a + b * c", "(a + b) * c", "a - (b - c)", "a / (b / c)", "-a ^ 2", "(-a) ^ 2", "a ^ c ^ 2", "2 ^ -1", "--a", "-(-a)",
                "a > b && b < c || !flag", "!(a > b)", "a == 3", "finish == 'raw'", "finish != 'black'", "if(a > 2, a, b)", "if(flag, 'x', 'y')",
                "sin(30) + cos(60) + tan(45)", "asin(c) + acos(c) + atan(1)", "atan2(1, -1)", "min(a, b) + max(a, b)", "abs(b) + sqrt(4)",
                "round(c) + floor(-c) + ceil(c)", "pi * 2", "a - -b", "a * -b", "1 - (2 - 3) - 4", "a / b / c",
                "(a && b) * 10", "(0 || b) * 10", "(a > 1) == 1", "if((a > 1) == 1, 10, 20)", "!a + 1", "(a < b) + (a > b) * 2", "flag == 1",
                "a > b", "a && b", "!(a > b) * 5", "if(a && !b, 'x', 'y')", "min(a > b, 7)",
                "floor(tan(45))", "round(-2.5) + round(2.5)", "sin(390) + cos(-90) + sin(10)", "asin(-0.5) + acos(-1) + asin(0)", "tau + e + true - false", "min(a, b, c) + max(c)",
                "pow(a, 3) + hypot(a, b) + sign(b)", "mod(a, 2) + mod(b, 3)", "clamp(a, 0, 1) + clamp(b, -1, 1)", "lookup(a, [1, 2, 4], [10, 20, 40])",
                "lookup(a, [1, 4], [10, 40], 'linear')", "lookup(finish, ['black', 'raw'], [1, 2])", "lookup(c, [0, 1], ['x', 'y'])",
                "lookup(a, [3, 4], [lookup(c, [0, 1], [1, 2]), lookup(c, [10, 20], [3, 4])])", "lookup(a, [1, 4], [b, lookup(c, [0], [7])], 'linear')",
                "atan2(sign(-0), -1)", "sign(-a) + sign(0)",
            ];
            const helpers = new Map<MathHelper, string>();
            const helper = (kind: MathHelper): string => {
                const uses = mathHelperUses(kind);
                if (uses !== undefined) {
                    helper(uses);
                }
                helpers.set(kind, `${kind}Helper`);
                return `${kind}Helper`;
            };

            // Act
            const results = expressions.map(text => {
                const code = expressionCode(parseExpression(text), names, helper).text;
                const declarations = ts.transpile(mathHelperDeclarations(helpers).join("\n"));
                const computed = runInNewContext(`${declarations}\n(${code})`, { ...Object.fromEntries(values), Math, bitbybit: { math: new MathBitByBit() } }) as number | string | boolean;
                return [computed, code];
            });

            // Assert
            expect(expressionCode(parseExpression("if(a > 1 && !(b < 2), 1, 2)"), names, helper).text).toBe("(a > 1 && !(b < 2) ? 1 : 2)");
            results.forEach(([computed, code], index) => {
                const expected = evaluateExpression(parseExpression(expressions[index]!), values);
                expect(computed, `${expressions[index]} as ${code}`).toBe(expected);
            });
        });

        it("should convert every angle in the order the build does, so angles whose last bit depends on that order come out the same", () => {
            // Arrange
            const lastBitCounterexamples = ["sin(3)", "tan(3)", "atan(0.7)", "atan(2)", "atan2(2, 1)", "asin(0.02)", "acos(0.01)"];
            const helpers = new Map<MathHelper, string>();
            const helper = (kind: MathHelper): string => {
                const uses = mathHelperUses(kind);
                if (uses !== undefined) {
                    helper(uses);
                }
                helpers.set(kind, `${kind}Helper`);
                return `${kind}Helper`;
            };

            // Act
            const codes = lastBitCounterexamples.map(text => expressionCode(parseExpression(text), new Map(), helper).text);
            const declarations = ts.transpile(mathHelperDeclarations(helpers).join("\n"));
            const computed = codes.map(code => runInNewContext(`${declarations}\n(${code})`, { Math }) as number);

            // Assert
            expect(computed).toEqual(lastBitCounterexamples.map(text => evaluateExpression(parseExpression(text), new Map())));
        });
        it("should compute to the bit what the build computes for any expression the language parses, operator precedence, signs and trigonometry included", () => {
            // Arrange
            const values = new Map<string, number | string>([["width", 40], ["depth", -12.5], ["angle", 30], ["finish", "raw"]]);
            const names = new Map([...values.keys()].map(name => [name, name]));
            const helpers = new Map<MathHelper, string>();
            const helper = (kind: MathHelper): string => {
                const uses = mathHelperUses(kind);
                if (uses !== undefined) {
                    helper(uses);
                }
                helpers.set(kind, `${kind}Helper`);
                return `${kind}Helper`;
            };

            // Act & Assert
            fc.assert(fc.property(expressionText, text => {
                const expected = evaluatedOrUndefined(text, values);
                fc.pre(expected !== undefined);
                const code = expressionCode(parseExpression(text), names, helper).text;
                const declarations = ts.transpile(mathHelperDeclarations(helpers).join("\n"));
                const computed: unknown = runInNewContext(`${declarations}\n(${javascriptOf(`const value = ${code};`).replace("const value = ", "").replace(/;\s*$/, "")})`, { ...Object.fromEntries(values), Math });
                expect(Object.is(computed, expected), `${text} as ${code} gives ${String(computed)}, the build ${String(expected)}`).toBe(true);
            }), { seed: 20261018, numRuns: 1500 });
        }, 120_000);
    });

    describe("programs", () => {
        it("should write parameters as constants in the order they need, and build the same plate", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                meta: { name: "Plate" },
                parameters: { area: "width * depth", depth: "width / 2", width: 40, height: { value: 10, min: 1 } },
                features: [
                    rectangle("base", "width", "depth", { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: "height" },
                    { id: "round", type: "fillet", body: "plate", radius: 2, edges: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 } },
                ],
            };

            // Act
            const code = occt.design.toTypeScript({ document, parameters: { width: 30 } });
            const parts = await execute(code);

            // Assert
            expect(code).toContain("// Generated by occt.design.toTypeScript from \"Plate\".");
            expect(code.indexOf("const width = 30;")).toBeLessThan(code.indexOf("const depth = width / 2;"));
            expect(code.indexOf("const depth = width / 2;")).toBeLessThan(code.indexOf("const area = width * depth;"));
            expect(code).toContain("let plate = await occt.operations.extrude({ shape: base, direction: [0, 0, height] });");
            expect(code).toMatch(/plate = await occt\.fillets\.filletEdges\(\{ shape: plate, radius: 2, indexes: \[\d+, \d+, \d+, \d+\] \}\);/);
            expect(parts).toHaveLength(1);
            expect(volume(parts[0]!.shape)).toBeCloseTo(volume(occt.design.build({ document, parameters: { width: 30 } }).parts[0]!.shape), 6);
        });

        it("should declare the maths helpers before the constants that call them, and build the same plate", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                parameters: { angle: 30, rise: "20 * tan(angle + 15) + round(-2.5)" },
                features: [
                    rectangle("base", "rise", 20, { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: 10 },
                ],
            };

            // Act
            const code = occt.design.toTypeScript({ document });
            const parts = await execute(code);

            // Assert
            expect(code.indexOf("const sinDegrees = ")).toBeLessThan(code.indexOf("const cosDegrees = "));
            expect(code.indexOf("const cosDegrees = ")).toBeLessThan(code.indexOf("const tanDegrees = "));
            expect(code.indexOf("const roundHalfAway = ")).toBeLessThan(code.indexOf("const rise = "));
            expect(code).toContain("const rise = 20 * tanDegrees(angle + 15) + roundHalfAway(-2.5);");
            expect(volume(parts[0]!.shape)).toBeCloseTo(17 * 20 * 10, 6);
        });

        it("should declare the document's functions before the constants that call them, each over its own arguments, and build the same plate", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                parameters: { width: 30, finish: { type: "choice", value: "raw", options: [{ value: "raw" }, { value: "black" }] }, depth: "reach(width, 3) + allowance(finish) + scaled(0)" },
                functions: {
                    reach: { args: ["x", "steps"], expr: "lookup(x, [0, 20, 40], [10, 15, 25], 'linear') + mod(steps, 2)" },
                    allowance: { args: ["kind"], expr: "if(kind == 'raw', 0, 1)" },
                    scaled: { args: ["new"], expr: "new * 2" },
                },
                features: [
                    rectangle("base", "width", "depth", { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: "clamp(width / 3, 1, 5)" },
                ],
            };

            // Act
            const code = occt.design.toTypeScript({ document });
            const parts = await execute(code);

            // Assert
            expect(code).toContain("const reach = (x: number, steps: number) => lookupIn(x, [0, 20, 40], [10, 15, 25], \"linear\") + bitbybit.math.wrap({ number: steps, min: 0, max: 2 });");
            expect(code).toContain("const allowance = (kind: string) => (kind === \"raw\" ? 0 : 1);");
            expect(code).toContain("const scaled = (newValue: number) => newValue * 2;");
            expect(code.indexOf("const lookupIn = ")).toBeLessThan(code.indexOf("const reach = "));
            expect(code.indexOf("const scaled = ")).toBeLessThan(code.indexOf("const depth = "));
            expect(code).toContain("const depth = reach(width, 3) + allowance(finish) + scaled(0);");
            expect(volume(parts[0]!.shape)).toBeCloseTo(30 * 21 * 5, 6);
            expect(volume(parts[0]!.shape)).toBeCloseTo(volume(occt.design.build({ document }).parts[0]!.shape), 6);
        });

        it("should name an argument apart from the function it shares a name with, and declare as text the arguments that carry text", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                parameters: { width: 30, finish: { type: "choice", value: "raw", options: [{ value: "raw" }, { value: "black" }] }, depth: "g(4) + outer(label(finish))" },
                functions: {
                    f: { args: ["x"], expr: "x * 2" },
                    g: { args: ["f"], expr: "f(f) + 1" },
                    inner: { args: ["k"], expr: "lookup(k, ['raw', 'black'], [1, 2])" },
                    outer: { args: ["s"], expr: "inner(s) + 10" },
                    label: { args: ["t"], expr: "t" },
                },
                features: [
                    rectangle("base", "width", "depth", { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: 2 },
                ],
            };

            // Act
            const code = occt.design.toTypeScript({ document });
            const parts = await execute(code);

            // Assert
            expect(code).toContain("const g = (fValue: number) => f(fValue) + 1;");
            expect(code).toContain("const outer = (s: string) => inner(s) + 10;");
            expect(code).toContain("const label = (t: string) => t;");
            expect(volume(parts[0]!.shape)).toBeCloseTo(30 * 20 * 2, 6);
            expect(volume(parts[0]!.shape)).toBeCloseTo(volume(occt.design.build({ document }).parts[0]!.shape), 6);
        });

        it("should write the chosen configuration, leave suppressed features out and write property templates", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                parameters: { width: 40, soft: true, finish: { type: "choice", value: "raw", options: [{ value: "raw" }, { value: "black" }] } },
                configurations: [{ id: "L", values: { width: 80, soft: false } }],
                features: [
                    rectangle("base", "width", 20, { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: 10 },
                    { id: "round", type: "fillet", body: "plate", radius: 2, suppressed: "!soft", edges: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 } },
                ],
                parts: [{ id: "plate", name: "Plate", body: "plate", properties: { partNumber: "PL-{width}-{configuration}-{finish}", note: "`{{x}}` ${{y}}", stocked: true, area: { expr: "width * 20" } } }],
            };

            // Act
            const code = occt.design.toTypeScript({ document, configuration: "L", parameters: { finish: "black" } });
            const parts = await execute(code);

            // Assert
            expect(code).toContain("const configuration = \"L\";");
            expect(code).toContain("const finish = \"black\";");
            expect(code).toContain("// \"round\" is suppressed with these values.");
            expect(parts[0]!.properties).toEqual({ partNumber: "PL-80-L-black", note: "`{x}` ${y}", stocked: true, area: 1600 });
            expect(volume(parts[0]!.shape)).toBeCloseTo(80 * 20 * 10, 6);
        });

        it("should write a boolean parameter as 1 or 0 and template numbers as the document does, so the program builds what the build does", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                parameters: { flag: true, width: 10 },
                features: [rectangle("base", "width", 10, { plane: "XY" }), { id: "plate", type: "extrude", profile: "base", distance: "if(flag == 1, 1, 2)" }],
                parts: [{ id: "plate", body: "plate", properties: { code: "PL-{width / 3}-{width > 5}", wide: { expr: "width > 5" } } }],
            };

            // Act
            const built = occt.design.build({ document });
            const parts = await execute(occt.design.toTypeScript({ document }));

            // Assert
            expect(volume(parts[0]!.shape)).toBeCloseTo(volume(built.parts[0]!.shape), 6);
            expect(parts[0]!.properties).toEqual(built.parts[0]!.properties);
            expect(built.parts[0]!.properties).toEqual({ code: "PL-3.33333333333-1", wide: 1 });
        });

        it("should keep line breaks in the document's name and asset addresses inside the comments they are written to", async () => {
            // Arrange
            const brep = occt.io.saveShapeBrep({ shape: occt.shapes.solid.createBox({ width: 4, length: 4, height: 2, center: [0, 1, 0] }), tryDownload: false, withTriangulation: false });
            const breaks = ["\n", "\r", "\u2028", "\u2029"];
            const document: Document = {
                schemaVersion: 1,
                meta: { name: breaks.map((separator, index) => `Bracket${separator}globalThis.fromName${index} = 1; //`).join("") },
                assets: [{ id: "file", uri: breaks.map((separator, index) => `a.brep${separator}globalThis.fromUri${index} = 1; //`).join(""), mediaType: "x", sha256: sha256(new TextEncoder().encode(brep)) }],
                features: [{ id: "part", type: "import", asset: "file", format: "brep" }],
            };
            const sandbox: Record<string, unknown> = { bitbybit: { occt, draw: { drawAnyAsync: (): Promise<number> => Promise.resolve(0) } }, Bit: { Inputs }, injectedAssets: { file: brep } };

            // Act
            const code = occt.design.toTypeScript({ document, assets: { file: brep } });
            const program = javascriptOf(code).replace("const assets = {};", "const assets = injectedAssets;");
            await (runInNewContext(`(async () => {\n${program}\n})()`, sandbox) as Promise<void>);

            // Assert
            expect(code.split(/\r\n|[\n\r\u2028\u2029]/).filter(line => line.includes("globalThis")).every(line => line.trimStart().startsWith("//"))).toBe(true);
            expect(Object.keys(sandbox).filter(key => key.startsWith("from"))).toEqual([]);
        });

        it("should write every feature type so the program builds parts of the same volume as the document", async () => {
            // Arrange
            const brep = occt.io.saveShapeBrep({ shape: occt.shapes.solid.createBox({ width: 4, length: 4, height: 2, center: [100, 1, 0] }), tryDownload: false, withTriangulation: false });
            const document: Document = {
                schemaVersion: 1,
                parameters: { size: 40, gap: "size / 4" },
                assets: [{ id: "block", uri: "files/block.brep", sha256: sha256(new TextEncoder().encode(brep)) }],
                features: [
                    rectangle("base", "size", 20, { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: 10 },
                    rectangle("slot", 4, 4, { face: { of: "plate", role: "end" } }, [-2, -2]),
                    { id: "cut", type: "extrude", profile: "slot", distance: -12, body: "plate", join: "cut" },
                    rectangle("square", 6, 6, { face: { of: "plate", role: "end" } }, [5, -3]),
                    { id: "lug", type: "boss", profile: "square", body: "plate", distance: 3 },
                    rectangle("dent", 4, 4, { face: { of: "plate", role: "end" } }, [-15, -2]),
                    { id: "dip", type: "pocket", profile: "dent", body: "plate", until: { of: "plate", role: "start" } },
                    { id: "holes", type: "hole", body: "plate", on: { of: "plate", role: "start" }, at: [["gap", 5]], diameter: 2, counterbore: { diameter: 4, depth: 1 } },
                    { id: "edge", type: "chamfer", body: "plate", distance: 0.5, edges: { between: [{ of: "plate", role: "start" }, { of: "plate", role: "side", from: "base.bottom" }], count: 1 } },
                    rectangle("ring", 2, 3, { plane: "XZ", offset: 30 }, [5, 0]),
                    { id: "wheel", type: "revolve", profile: "ring", axis: { origin: [1, 30, 0], direction: [0, 0, 1] }, angle: 120 },
                    rectangle("profile", 2, 1, { frame: { origin: [0, -20, 0], normal: [0, 1, 0], direction: [1, 0, 0] } }, [-1, -0.5]),
                    { id: "spine", type: "sketch", on: { frame: { origin: [0, -20, 0], normal: [0, 0, 1], direction: [1, 0, 0] } }, pen: [{ type: "vLine", id: "run", length: 10 }] },
                    { id: "bar", type: "sweep", profile: "profile", path: "spine" },
                    rectangle("low", 4, 4, { plane: "XY", offset: 50 }, [-2, -2]),
                    rectangle("high", 2, 2, { plane: "XY", offset: 55 }, [-1, -1]),
                    { id: "frustum", type: "loft", profiles: ["low", "high"] },
                    { id: "row", type: "linearPattern", body: "frustum", direction: [1, 0, 0], spacing: 10, count: 3 },
                    rectangle("tooth", 1, 1, { plane: "XY", offset: -30 }, [5, -0.5]),
                    { id: "teeth", type: "extrude", profile: "tooth", distance: 1 },
                    { id: "crown", type: "polarPattern", body: "teeth", axis: { origin: [0, 0, 0], direction: [0, 0, 1] }, count: 4, angle: 180 },
                    { id: "flip", type: "mirror", body: "teeth", plane: { origin: [0, 0, 0], normal: [1, 0, 0] } },
                    rectangle("cupBase", 10, 10, { plane: "XY", offset: -60 }),
                    { id: "cup", type: "extrude", profile: "cupBase", distance: 6 },
                    { id: "hollow", type: "shell", body: "cup", thickness: 1, open: { of: "cup", role: "end", count: 1 } },
                    { id: "cube", type: "operation", operation: "occt.shapes.solid.createBox", params: { width: { expr: "gap" }, length: 2, height: 2, center: [0, 0, 80] } },
                    { id: "lift", type: "operation", operation: "occt.transforms.translate", params: { shape: { body: "cube" }, translation: [0, 0, { expr: "gap" }] }, body: "cube" },
                    { id: "other", type: "extrude", profile: "cupBase", distance: 2 },
                    { id: "merged", type: "boolean", operation: "difference", body: "cup", tools: ["other"] },
                    { id: "imported", type: "import", asset: "block" },
                ],
            };

            // Act
            const built = occt.design.build({ document, assets: { block: brep } });
            const code = occt.design.toTypeScript({ document, assets: { block: brep } });
            const parts = await execute(code, { block: brep });

            // Assert
            expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
            expect(parts.map(part => part.properties)).toEqual(built.parts.map(() => ({})));
            expect(parts.map(part => volume(part.shape))).toEqual(built.parts.map(part => expect.closeTo(volume(part.shape), 4)));
            expect(code).toContain("const assets: Record<string, string | Uint8Array | ArrayBuffer> = {};");
        });

        it("should write patterns and mirrors that repeat features, so the program builds the same body and its copies follow the constants", async () => {
            // Arrange
            const onTop = { face: { of: "plate", role: "end" }, origin: [0, 0, 10] as [number, number, number], direction: [1, 0, 0] as [number, number, number] };
            const document: Document = {
                schemaVersion: 1,
                parameters: { depth: 3, columns: 3, step: 12, angle: 180 },
                features: [
                    rectangle("base", 60, 60, { plane: "XY" }, [-30, -30]),
                    { id: "plate", type: "extrude", profile: "base", distance: 10 },
                    rectangle("slotBase", 2, 6, { plane: "XY", offset: 10 }, [-28, -28]),
                    { id: "slot", type: "extrude", profile: "slotBase", distance: "-depth", body: "plate", join: "cut" },
                    rectangle("boreBase", 2, 2, { plane: "XY", offset: 10 }, [-24, -28]),
                    { id: "bore", type: "extrude", profile: "boreBase", through: true, flip: true, body: "plate", join: "cut" },
                    rectangle("lugBase", 2, 2, onTop, [-20, -28]),
                    { id: "lug", type: "boss", profile: "lugBase", body: "plate", distance: "depth" },
                    rectangle("dentBase", 2, 2, onTop, [-28, -20]),
                    { id: "dent", type: "pocket", profile: "dentBase", body: "plate", through: true },
                    { id: "row", type: "linearPattern", body: "plate", features: ["slot", "bore", "lug"], direction: [1, 0, 0], spacing: "step", count: "columns" },
                    { id: "twin", type: "mirror", body: "plate", features: ["slot", "row", "dent"], plane: { origin: [0, 0, 0], normal: [0, 1, 0] } },
                    rectangle("gateBase", 2, 1, { plane: "XY", offset: 5 }, [-1, 4]),
                    { id: "gate", type: "extrude", profile: "gateBase", through: true, symmetric: true, body: "plate", join: "cut" },
                    { id: "gates", type: "polarPattern", body: "plate", features: ["gate"], axis: { origin: [0, 0, 5], direction: [1, 0, 0] }, count: 2, angle: "angle / 2" },
                    { id: "again", type: "linearPattern", body: "plate", features: ["plate"], direction: [0, 0, 1], spacing: 40, count: 2 },
                    { id: "off", type: "extrude", profile: "slotBase", distance: 1, body: "plate", suppressed: true },
                    { id: "none", type: "mirror", body: "plate", features: ["off"], plane: { origin: [0, 0, 0], normal: [1, 0, 0] } },
                ],
            };
            const wider = { depth: 4, columns: 4, step: 13 };

            // Act
            const built = [{}, wider].map(parameters => occt.design.build({ document, parameters }));
            const codes = [{}, wider].map(parameters => occt.design.toTypeScript({ document, parameters }));
            const [parts, again] = await Promise.all(codes.map(code => execute(code)));
            const followed = await execute(codes[0]!.replace("const depth = 3;", "const depth = 4;").replace("const columns = 3;", "const columns = 4;").replace("const step = 12;", "const step = 13;"));

            // Assert
            expect(built.flatMap(({ report }) => report.filter(entry => entry.status !== "ok" && entry.id !== "off"))).toEqual([]);
            const volumes = built.map(result => volume(result.parts[0]!.shape));
            expect(volumes[0]).not.toBeCloseTo(volumes[1]!, 0);
            expect([parts, again, followed].map(each => volume(each![0]!.shape))).toEqual([volumes[0]!, volumes[1]!, volumes[1]!].map(each => expect.closeTo(each, 4)));
        });

        it("should join the copies of several features at once, as the build does, so a chamfer after them takes the same edge in the program", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                parameters: { pitch: 18 },
                features: [
                    rectangle("base", 100, 40, { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: 10 },
                    rectangle("tallBase", 3, 3, { plane: "XY", offset: 10 }, [10, 33]),
                    { id: "tall", type: "extrude", profile: "tallBase", distance: 5, body: "plate" },
                    rectangle("lowBase", 3, 3, { plane: "XY", offset: 10 }, [13, 33]),
                    { id: "low", type: "extrude", profile: "lowBase", distance: 3, body: "plate" },
                    { id: "row", type: "linearPattern", body: "plate", features: ["tall", "low"], direction: [1, 0, 0], spacing: "pitch + 2", count: 4 },
                    { id: "bevel", type: "chamfer", body: "plate", distance: 0.7, edges: { between: [{ of: "low", role: "side", from: "lowBase.bottom", copy: { of: "row", index: 1 } }, { of: "low", role: "end", copy: { of: "row", index: 1 } }], count: 1 } },
                ],
            };

            // Act
            const built = occt.design.build({ document });
            const parts = await execute(occt.design.toTypeScript({ document }));

            // Assert
            expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
            const middles = ({ shape }: { shape: TopoDS_Shape }): number[][] => occt.analysis.signatures({ shape }).edges.map(({ midpoint }) => midpoint.map(value => Math.round(value * 1e4) / 1e4 + 0));
            expect(middles(parts[0]!)).toEqual(middles(built.parts[0]!));
        });

        it("should write symmetric extrudes, cuts through the body each way and a fillet of several references, so the program builds the same body", async () => {
            // Arrange
            const cut = { type: "extrude", body: "plate", join: "cut", through: true } as const;
            const document: Document = {
                schemaVersion: 1,
                parameters: { height: 10 },
                features: [
                    rectangle("base", 40, 20, { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: "height", symmetric: true },
                    rectangle("low", 2, 2, { plane: "XY", offset: 1 }, [5, 5]),
                    { id: "down", profile: "low", flip: true, ...cut },
                    rectangle("high", 2, 2, { plane: "XY", offset: 1 }, [15, 5]),
                    { id: "up", profile: "high", ...cut },
                    rectangle("middle", 2, 2, { plane: "XY", offset: 1 }, [25, 5]),
                    { id: "both", profile: "middle", symmetric: true, direction: [0, 0.2, 1], ...cut },
                    { id: "soft", type: "fillet", body: "plate", radius: 1, edges: [
                        { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side", from: "base.bottom" }], count: 1 },
                        { between: [{ of: "plate", role: "side", from: "base.top" }, { of: "plate", role: "side", from: "base.left" }], count: 1 },
                    ] },
                ],
            };

            // Act
            const built = occt.design.build({ document });
            const parts = await execute(occt.design.toTypeScript({ document }));

            // Assert
            expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
            expect(parts.map(part => volume(part.shape))).toEqual(built.parts.map(part => expect.closeTo(volume(part.shape), 6)));
        });

        it.each([{ way: {} }, { way: { symmetric: true } }, { way: { direction: [0.3, 0, 1] as [number, number, number] } }])("should write a cut through the body that follows it when its height is changed in the program: $way", async ({ way }) => {
            // Arrange
            const document = (height: number): Document => ({
                schemaVersion: 1,
                parameters: { height },
                features: [
                    rectangle("base", 40, 20, { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: "height" },
                    rectangle("slot", 2, 2, { plane: "XY" }, [5, 5]),
                    { id: "cut", type: "extrude", profile: "slot", body: "plate", join: "cut", through: true, ...way },
                ],
            });
            const code = occt.design.toTypeScript({ document: document(10) });

            // Act
            const [part] = await execute(code.replace("const height = 10;", "const height = 75;"));

            // Assert
            expect(volume(part!.shape)).toBeCloseTo(75 * (800 - 4), 5);
            expect(volume(part!.shape)).toBeCloseTo(volume(occt.design.build({ document: document(75) }).parts[0]!.shape), 5);
        });

        it("should write face pushes, pulls and moves, face removals and a shell OCCT cannot hollow as the calls the build made, so the program builds the same volumes", async () => {
            // Arrange
            const moved: Document = {
                schemaVersion: 1,
                parameters: { lift: 2 },
                features: [
                    rectangle("base", 4, 2, { plane: "XY" }),
                    { id: "block", type: "extrude", profile: "base", distance: 3 },
                    { id: "pull", type: "pushPull", body: "block", face: { of: "block", role: "end" }, distance: "lift" },
                    { id: "push", type: "pushPull", body: "block", face: { of: "block", role: "start" }, distance: -1 },
                    { id: "rod", type: "operation", operation: "occt.shapes.solid.createCylinder", params: { radius: 2, height: 3, center: [0, 0, 20], direction: [0, 0, 1] } },
                    { id: "thicker", type: "pushPull", body: "rod", face: { of: "rod", role: "face", filter: { select: "ofType", type: "cylinder" }, count: 1 }, distance: 1, mode: "offset" },
                ],
            };
            const filled: Document = {
                schemaVersion: 1,
                features: [
                    rectangle("base", 40, 20, { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: 10 },
                    { id: "holes", type: "hole", body: "plate", on: { of: "plate", role: "end" }, origin: [20, 10, 10], at: [{ id: "left", x: -10, y: 0 }, { id: "right", x: 10, y: 0 }], diameter: 4 },
                    { id: "fill", type: "removeFaces", body: "plate", faces: { of: "holes", role: "wall", from: "left", count: 1 } },
                ],
            };
            const hollowed: Document = {
                schemaVersion: 1,
                features: [
                    { id: "block", type: "operation", operation: "occt.shapes.solid.createBox", params: { width: 20, length: 20, height: 10, center: [0, 5, 0] } },
                    { id: "round", type: "operation", operation: "occt.fillets.filletEdges", params: { shape: { body: "block" }, radius: 1 }, body: "block" },
                    { id: "hollow", type: "shell", body: "block", thickness: 0.5, open: { of: "block", role: "face", filter: { select: "facing", direction: [0, 1, 0] }, count: 1 } },
                ],
            };

            // Act
            const results = await Promise.all([moved, filled, hollowed].map(async document => {
                const built = occt.design.build({ document });
                const code = occt.design.toTypeScript({ document });
                return { built, code, parts: await execute(code, {}) };
            }));

            // Assert
            const [move, fill, hollow] = results;
            results.forEach(({ built, parts }) => {
                expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
                expect(parts.map(part => volume(part.shape))).toEqual(built.parts.map(part => expect.closeTo(volume(part.shape), 6)));
            });
            expect(move?.built.parts.map(part => volume(part.shape))).toEqual([expect.closeTo(32, 6), expect.closeTo(27 * Math.PI, 6)]);
            expect(move?.code).toContain("occt.features.pushPullFaces");
            expect(move?.code).toContain("occt.features.boss");
            expect(move?.code).toContain("occt.features.pocket");
            expect(fill?.code).toContain("occt.features.removeFaces");
            expect(fill?.built.parts.map(part => volume(part.shape))).toEqual([expect.closeTo(8000 - 40 * Math.PI, 4)]);
            expect(hollow?.code).toContain("occt.operations.offsetAdv");
            expect(hollow?.code).not.toContain("makeThickSolidByJoin");
        });

        it("should write a freeform face as the net it read, refined through each net it lists and moved under its continuity, so the program builds the same volume", async () => {
            // Arrange
            const reshaped = (moves: Models.OCCT.DesignFreeformMove[], refinedThrough?: Models.OCCT.DesignFreeformRefinement[]): Document => ({
                schemaVersion: 1,
                parameters: { lift: 3 },
                features: [
                    rectangle("base", 40, 20, { plane: "XY" }),
                    { id: "block", type: "extrude", profile: "base", distance: 10 },
                    { id: "bulge", type: "freeformFace", body: "block", face: { of: "block", role: "end" }, sides: { uStart: "position" }, counts: [7, 7], moves, ...(refinedThrough === undefined ? {} : { refinedThrough }) },
                ],
            });
            const documents = [reshaped([{ at: [3, 3], by: [0, 0, "lift"] }, { at: [1, 3], by: [0, 0, 1] }]), reshaped([]), reshaped([{ at: [3, 2], by: [0, 0, 2] }], [{ degree: [2, 2], counts: [4, "lift + 2"] }, { counts: [6, 6] }])];

            // Act
            const results = await Promise.all(documents.map(async document => {
                const built = occt.design.build({ document });
                const code = occt.design.toTypeScript({ document });
                return { built, code, parts: await execute(code, {}) };
            }));

            // Assert
            const [bulged, refined, through] = results;
            results.forEach(({ built, parts }) => {
                expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
                expect(parts.map(part => volume(part.shape))).toEqual(built.parts.map(part => expect.closeTo(volume(part.shape), 6)));
            });
            expect(volume(bulged!.built.parts[0]!.shape)).toBeGreaterThan(8000);
            expect(refined?.built.parts.map(part => volume(part.shape))).toEqual([expect.closeTo(8000, 6)]);
            expect(bulged?.code).toContain("bitbybit.nurbs.surface.movePoles");
            expect(bulged?.code).toContain("uStart: Bit.Inputs.Base.surfaceContinuityEnum.position, uEnd: Bit.Inputs.Base.surfaceContinuityEnum.tangent");
            expect(refined?.code).toContain("bitbybit.nurbs.surface.refine");
            expect(refined?.code).not.toContain("movePoles");
            expect(through?.code).toContain("elevateDegree({ surface: bulgeNet, degreeU: 2, degreeV: 2 });");
            expect(through?.code).toContain("refine({ surface: bulgeNet, poleCountU: 4, poleCountV: lift + 2 });");
            expect(through?.code).toContain("refine({ surface: bulgeNet, poleCountU: 6, poleCountV: 6 });");
            expect(volume(through!.built.parts[0]!.shape)).toBeGreaterThan(8000);
        });

        it("should hold only the ends of a turned wall when it writes a freeform face on it, so the program builds the same volume", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                features: [
                    rectangle("ring", 10, 20, { plane: "XZ" }),
                    { id: "drum", type: "revolve", profile: "ring", axis: { origin: [0, 0, 0], direction: [0, 0, 1] } },
                    { id: "bulge", type: "freeformFace", body: "drum", face: { of: "drum", role: "side", filter: { select: "ofType", type: "cylinder" }, count: 1 }, counts: [2, 5], moves: [{ at: [2, 2], by: [2, 2, 0] }] },
                ],
            };

            // Act
            const built = occt.design.build({ document });
            const code = occt.design.toTypeScript({ document });
            const parts = await execute(code, {});

            // Assert
            expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
            expect(parts.map(part => volume(part.shape))).toEqual(built.parts.map(part => expect.closeTo(volume(part.shape), 6)));
            expect(code).toContain("lockedPoles({ surface: bulgeNet, vStart: Bit.Inputs.Base.surfaceContinuityEnum.tangent, vEnd: Bit.Inputs.Base.surfaceContinuityEnum.tangent });");
            expect(code).not.toContain("uStart");
        });

        it("should write a subdivision body as the solid or the surface of its cage, its texture coordinates as given, joined as the build joins it, so the program builds the same shapes", async () => {
            // Arrange
            const creases = CUBE_TOP_EDGES.map(([a, b]) => ({ a, b, sharpness: "sharp" }));
            const lid: Models.OCCT.DesignSubdFeature = { id: "lid", type: "subd", cage: cubeCage("size", [0, 0, 0], { tags: { top: [CUBE_FACES.top] }, creases, symmetry: { origin: [0, 0, 0], normal: [1, 0, 0] }, uvs: { coordinates: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 2], [1, 2], [1, 3], [0, 3]] } }), continuity: "position", levels: "sharp" };
            const documents: Document[] = [
                { schemaVersion: 1, parameters: { size: 10, sharp: 2 }, features: [lid] },
                { schemaVersion: 1, features: [rectangle("base", 40, 20, { plane: "XY" }), { id: "block", type: "extrude", profile: "base", distance: 10 }, { id: "knob", type: "subd", cage: cubeCage(5, [20, 10, 10]), body: "block", join: "cut" }] },
                { schemaVersion: 1, features: [{ id: "sheet", type: "subd", cage: flatCage(10) }] },
            ];

            // Act
            const [solid, cut, surface] = await Promise.all(documents.map(async document => {
                const built = occt.design.build({ document });
                const code = occt.design.toTypeScript({ document });
                return { built, code, parts: await execute(code, {}) };
            }));

            // Assert
            [solid, cut].forEach(each => {
                expect(each!.built.report.filter(entry => entry.status !== "ok")).toEqual([]);
                expect(each!.parts.map(part => volume(part.shape))).toEqual(each!.built.parts.map(part => expect.closeTo(volume(part.shape), 6)));
            });
            const area = (shape: TopoDS_Shape): number => occt.shapes.shell.getShellSurfaceArea({ shape });
            expect(surface!.parts.map(part => area(part.shape))).toEqual(surface!.built.parts.map(part => expect.closeTo(area(part.shape), 6)));
            expect(solid!.code).toContain("occt.shapes.solid.fromSubd({ cage: { points: [[-size, -size, -size], ");
            expect(solid!.code).toContain("creases: [{ a: \"p4\", b: \"p5\", sharpness: sharp }, ");
            expect(solid!.code).toContain("tags: {\"top\":[\"f1\"]}, symmetry: { origin: [0, 0, 0], normal: [1, 0, 0] }, uvs: {\"coordinates\":[[0,0],[1,0],[1,1],[0,1],[0,2],[1,2],[1,3],[0,3]]} }, continuity: Bit.Inputs.Base.patchContinuityEnum.position, levels: sharp })");
            expect(cut!.code).toContain("occt.shapes.solid.fromSubd({ cage: { points: [[15, 5, 5], ");
            expect(surface!.code).toContain("occt.shapes.shell.fromSubd({ cage: { points: [[0, 0, 0], ");
            expect(surface!.code).not.toContain("solid.fromSubd");
        });

        it("should write a thickening as the thicken call on its source's cage, its rim loop too, and the solid of the result, and a construction as its cage alone, so the program builds the same solids", async () => {
            // Arrange
            const shell: Models.OCCT.DesignSubdFeature = { id: "shell", type: "subd", cage: openBoxCage("size"), construction: true };
            const helmet: Models.OCCT.DesignSubdThickenFeature = { id: "helmet", type: "subdThicken", source: "shell", thickness: "t", side: "outside", rimSharpness: 10, rimLoop: 2 };
            const documents: Document[] = [
                { schemaVersion: 1, parameters: { size: 10, t: 1 }, features: [shell, helmet] },
                { schemaVersion: 1, parameters: { size: 10, t: 1 }, features: [{ ...shell, construction: false }, { id: "helmet", type: "subdThicken", source: "shell", thickness: "t", levels: 3 }] },
            ];

            // Act
            const [construction, surface] = await Promise.all(documents.map(async document => {
                const built = occt.design.build({ document });
                const code = occt.design.toTypeScript({ document });
                return { built, code, parts: await execute(code, {}) };
            }));

            // Assert
            [construction, surface].forEach(each => {
                expect(each!.built.report.filter(entry => entry.status !== "ok")).toEqual([]);
                expect(each!.parts).toHaveLength(each!.built.parts.length);
            });
            expect(construction!.parts.map(part => volume(part.shape))).toEqual(construction!.built.parts.map(part => expect.closeTo(volume(part.shape), 6)));
            expect(volume(surface!.parts[1]!.shape)).toBeCloseTo(volume(surface!.built.parts[1]!.shape), 6);
            expect(construction!.code).toContain("const shellCage = { points: [[-size, -size, -size], ");
            expect(construction!.code).toContain("const helmetCage = bitbybit.subd.edit.thicken({ cage: shellCage, thickness: t, side: Bit.Inputs.Base.thickenSideEnum.outside, rimSharpness: 10, rimLoop: 2 });");
            expect(construction!.code).toContain("let helmet = await occt.shapes.solid.fromSubd({ cage: helmetCage });");
            expect(construction!.code).not.toContain("shell.fromSubd");
            expect(surface!.code).toContain("let shell = await occt.shapes.shell.fromSubd({ cage: shellCage });");
            expect(surface!.code).toContain("const helmetCage = bitbybit.subd.edit.thicken({ cage: shellCage, thickness: t });");
            expect(surface!.code).toContain("let helmet = await occt.shapes.solid.fromSubd({ cage: helmetCage, levels: 3 });");
        });

        it("should say above a thickening fitted to an even thickness that the program copies the first skin instead, and write the same thicken call", () => {
            // Arrange
            const shell: Models.OCCT.DesignSubdFeature = { id: "shell", type: "subd", cage: openBoxCage("size"), construction: true };
            const document: Document = { schemaVersion: 1, parameters: { size: 10, t: 1 }, features: [shell, { id: "helmet", type: "subdThicken", source: "shell", thickness: "t", evenThickness: true }] };

            // Act
            const code = occt.design.toTypeScript({ document });

            // Assert
            const lines = code.split("\n").map(line => line.trim());
            const thicken = lines.indexOf("const helmetCage = bitbybit.subd.edit.thicken({ cage: shellCage, thickness: t });");
            expect(thicken).toBeGreaterThan(0);
            expect(lines[thicken - 1]).toBe("// \"helmet\" fits its second skin to an even thickness when the document is built; here the second skin copies the first.");
            expect(code).not.toContain("evenThickness");
        });

        it("should write a transform as turns about its pivot and a shift, so the program puts the body where the build does", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                parameters: { lift: 4 },
                features: [
                    rectangle("base", 4, 2, { plane: "XY" }),
                    { id: "block", type: "extrude", profile: "base", distance: 3 },
                    { id: "place", type: "transform", body: "block", rotate: [30, 0, 45], pivot: [1, 1, 0], translate: [5, 0, "lift"] },
                ],
            };

            // Act
            const built = occt.design.build({ document });
            const code = occt.design.toTypeScript({ document });
            const parts = await execute(code, {});

            // Assert
            const box = (shape: TopoDS_Shape): number[] => occt.analysis.measure.tightBoundingBox({ shape }).center;
            expect(code).toContain("occt.transforms.rotateAroundCenter");
            expect(box(parts[0]!.shape)).toEqual(box(built.parts[0]!.shape).map(value => expect.closeTo(value, 6)));
        });

        it("should write holes sized by a fastener with the sizes the build drills, its head's counterbore or countersink included", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                features: [
                    rectangle("base", 60, 20, { plane: "XY" }),
                    { id: "plate", type: "extrude", profile: "base", distance: 10 },
                    { id: "seated", type: "hole", body: "plate", on: { of: "plate", role: "end" }, at: [[10, 10]], fastener: { size: "M5", head: "socket" } },
                    { id: "tapped", type: "hole", body: "plate", on: { of: "plate", role: "end" }, at: [[30, 10]], fastener: { size: "M6", fit: "tapped" }, depth: 8 },
                    { id: "flush", type: "hole", body: "plate", on: { of: "plate", role: "end" }, at: [[50, 10]], fastener: { size: "M5", head: "flat" } },
                ],
            };

            // Act
            const built = occt.design.build({ document });
            const code = occt.design.toTypeScript({ document });
            const parts = await execute(code);

            // Assert
            expect(code).not.toContain("undefined");
            expect(code).toContain("counterboredHoles");
            expect(code).toContain("countersunkHoles({");
            expect(code).toContain("countersinkDiameter: 11.2, countersinkAngle: 90");
            expect(parts.map(part => volume(part.shape))).toEqual(built.parts.map(part => expect.closeTo(volume(part.shape), 6)));
        });

        it("should join bodies the way the build does, so an edge picked after a pattern is the same edge in the program", async () => {
            // Arrange
            const document: Document = {
                schemaVersion: 1,
                features: [
                    rectangle("tooth", 2, 2, { plane: "XY" }, [5, -1]),
                    { id: "teeth", type: "extrude", profile: "tooth", distance: 2 },
                    rectangle("hub", 4, 4, { plane: "XY" }, [-2, -2]),
                    { id: "core", type: "extrude", profile: "hub", distance: 3, body: "teeth" },
                    { id: "crown", type: "polarPattern", body: "teeth", axis: { origin: [0, 0, 0], direction: [0, 0, 1] }, count: 5 },
                    { id: "edge", type: "chamfer", body: "teeth", distance: 0.5, edges: { between: [{ of: "teeth", role: "end" }, { of: "teeth", role: "side", from: "tooth.bottom" }], count: 1 } },
                ],
            };

            // Act
            const built = occt.design.build({ document });
            const code = occt.design.toTypeScript({ document });
            const parts = await execute(code);

            // Assert
            expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
            const centre = (shape: TopoDS_Shape): number[] => occt.shapes.solid.getSolidCenterOfMass({ shape });
            expect(code).toContain("booleanStrategyEnum.inGroups");
            expect(parts.map(part => centre(part.shape))).toEqual(built.parts.map(part => centre(part.shape).map(value => expect.closeTo(value, 9))));
        });

        it("should refuse a document that does not build or has problems", () => {
            // Arrange
            const failing: Document = {
                schemaVersion: 1,
                features: [rectangle("base", 4, 4, { plane: "XY" }), { id: "plate", type: "extrude", profile: "base", distance: 1 }, { id: "huge", type: "fillet", body: "plate", radius: 50, edges: { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 } }],
            };

            // Act
            const notBuilt = (): unknown => occt.design.toTypeScript({ document: failing });
            const broken = (): unknown => occt.design.toTypeScript({ document: { schemaVersion: 1, features: [{ id: "plate", type: "extrude", profile: "none", distance: 1 }] } });
            const badOverride = (): unknown => occt.design.toTypeScript({ document: failing, parameters: { nope: 1 } });
            const fastenedByParameter = (): unknown => occt.design.toTypeScript({ document: { schemaVersion: 1, parameters: { size: { value: "M6", type: "text" } }, features: [rectangle("base", 4, 4, { plane: "XY" }), { id: "plate", type: "extrude", profile: "base", distance: 1 }, { id: "holes", type: "hole", body: "plate", on: { of: "plate", role: "end" }, at: [[2, 2]], fastener: { size: { expr: "size" } } }] } });

            // Assert
            expect(notBuilt).toThrow(InputError);
            expect(notBuilt).toThrow(/^The design document does not build with these values, so it has no code: "huge": /);
            expect(broken).toThrow("The design document has a problem: /features/0/profile:");
            expect(badOverride).toThrow("/parameters/nope: \"nope\" is not a parameter of this document.");
            expect(fastenedByParameter).toThrow("/features/2: a hole sized by a fastener whose size is an expression is not written as TypeScript yet");
        });
    });
});
