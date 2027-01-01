import type * as Models from "../../api/models";
import { isRecord } from "@bitbybit-dev/base";
import type { DocumentFunction, DocumentFunctions, ExpressionNode, ExpressionValue } from "./expressions-types";
import { BUILT_IN_FUNCTIONS, ExpressionError, RESERVED_PARAMETER_NAMES, callsIn, evaluateExpression, namesIn, nestingOf, parseExpression } from "./expressions";
import { DesignProblem, pointer } from "./problems";
import { checkKeys, checkLabel, checkText } from "./structure";
import { DIMENSIONS, SUBD_CAGE_ID_KEYS } from "./constants";
import type { ConfigurationValues, DesignValueMap, DesignValues, ParameterChoice, ParameterSpec, ParameterType, ParsedExpression, TemplatePiece, ValuedDocument } from "./values-types";

export type { DesignValues, ParameterChoice, TemplatePiece } from "./values-types";

const PARAMETER_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PARAMETER_KEYS = ["value", "type", "unit", "min", "max", "step", "options", "label", "description", "group"];
const TYPES: readonly ParameterType[] = ["number", "boolean", "choice", "text"];

const FUNCTION_KEYS = ["args", "expr", "description"];

/** The most functions a document declares. */
export const MAX_FUNCTIONS = 100;

const MOST_FUNCTION_NESTING = 1000;

export function hasOnlyKey(value: unknown, key: string): value is Record<string, unknown> {
    if (!isRecord(value)) {
        return false;
    }
    const keys = Object.keys(value);
    return keys.length === 1 && keys[0] === key;
}

/** Parses an expression, turning a parse failure into a problem at `path`. */
export function parsed(text: string, path: string): ExpressionNode {
    try {
        return parseExpression(text);
    } catch (error) {
        if (error instanceof ExpressionError) {
            throw new DesignProblem(path, `${error.message} (at character ${error.position + 1} of "${text}")`);
        }
        throw error;
    }
}

function evaluated(tree: ExpressionNode, values: DesignValues, path: string): ExpressionValue {
    try {
        return evaluateExpression(tree, values, values.functions);
    } catch (error) {
        if (error instanceof ExpressionError) {
            throw new DesignProblem(path, error.message);
        }
        throw error;
    }
}

function finiteNumber(value: unknown, path: string, what: string): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new DesignProblem(path, `${what} is a finite number`);
    }
    return value;
}

function optionsOf(value: unknown, path: string): string[] {
    if (!Array.isArray(value) || value.length === 0) {
        throw new DesignProblem(path, "options is a list of { value, label? }");
    }
    const options = value.map((option, index) => {
        const optionPath = pointer(path, index);
        if (!isRecord(option)) {
            throw new DesignProblem(optionPath, "an option is { value, label? }");
        }
        checkKeys(option, ["value", "label"], optionPath, false);
        if (option["label"] !== undefined) {
            checkLabel(option["label"], pointer(optionPath, "label"));
        }
        return checkText(option["value"], pointer(optionPath, "value"), "an option's value");
    });
    const repeated = options.find((option, index) => options.indexOf(option) !== index);
    if (repeated !== undefined) {
        throw new DesignProblem(path, `"${repeated}" is an option twice`);
    }
    return options;
}

function specOf(name: string, declared: unknown, path: string): ParameterSpec {
    if (!PARAMETER_NAME.test(name)) {
        throw new DesignProblem(path, `"${name}" is not a parameter name: use letters, digits and _, not starting with a digit`);
    }
    if (RESERVED_PARAMETER_NAMES.includes(name)) {
        throw new DesignProblem(path, `"${name}" is reserved: ${RESERVED_PARAMETER_NAMES.join(", ")} cannot name parameters`);
    }
    if (typeof declared === "boolean") {
        return { type: "boolean", value: declared, path };
    }
    if (typeof declared === "number" || typeof declared === "string") {
        return { type: typeof declared === "number" ? "number" : undefined, value: declared, path };
    }
    if (!isRecord(declared)) {
        throw new DesignProblem(path, "a parameter is a number, a boolean, an expression or { value, type, ... }");
    }
    checkKeys(declared, PARAMETER_KEYS, path, true);
    const type = declared["type"] ?? (typeof declared["value"] === "boolean" ? "boolean" : "number");
    const known = TYPES.find(candidate => candidate === type);
    if (known === undefined) {
        throw new DesignProblem(pointer(path, "type"), `one of ${TYPES.join(", ")} is expected`);
    }
    const spec: ParameterSpec = { type: known, value: declared["value"], path };
    for (const bound of ["min", "max", "step"] as const) {
        if (declared[bound] !== undefined) {
            if (spec.type !== "number") {
                throw new DesignProblem(pointer(path, bound), `${bound} is for number parameters`);
            }
            const value = finiteNumber(declared[bound], pointer(path, bound), bound);
            if (bound !== "step") {
                spec[bound] = value;
            }
        }
    }
    if (spec.min !== undefined && spec.max !== undefined && spec.min > spec.max) {
        throw new DesignProblem(pointer(path, "max"), `the maximum ${spec.max} is below the minimum ${spec.min}`);
    }
    if (spec.type === "choice") {
        spec.options = optionsOf(declared["options"], pointer(path, "options"));
    } else if (declared["options"] !== undefined) {
        throw new DesignProblem(pointer(path, "options"), "options are for choice parameters");
    }
    for (const key of ["unit", "group"]) {
        if (declared[key] !== undefined) {
            checkText(declared[key], pointer(path, key), key);
        }
    }
    for (const key of ["label", "description"]) {
        if (declared[key] !== undefined) {
            checkLabel(declared[key], pointer(path, key));
        }
    }
    return spec;
}

/** Whether a value is `{ "expr": "..." }`, the form text is computed in. */
export function isExpressionObject(value: unknown): value is Models.OCCT.DesignExpression {
    return isRecord(value) && Object.keys(value).length === 1 && typeof value["expr"] === "string";
}

/** The text a document value stands for: a string as it is written, `{ "expr": "..." }` as the text its expression gives. */
export function textOf(value: unknown, parameters: DesignValues, path: string): string {
    if (typeof value === "string") {
        return value;
    }
    if (!isExpressionObject(value)) {
        throw new DesignProblem(path, "text or { expr } is expected");
    }
    const result = evaluated(parsed(value.expr, pointer(path, "expr")), parameters, pointer(path, "expr"));
    if (typeof result !== "string") {
        throw new DesignProblem(pointer(path, "expr"), `text is expected, and the expression gives ${formatNumber(result)}`);
    }
    return result;
}

/**
 * The kind of value a declared parameter takes: its `type`, a boolean for a boolean value, and a
 * number otherwise, as for a value or an expression with no type given.
 */
export function parameterTypeOf(declared: unknown): ParameterType {
    if (isRecord(declared)) {
        return TYPES.find(type => type === declared["type"]) ?? (typeof declared["value"] === "boolean" ? "boolean" : "number");
    }
    return typeof declared === "boolean" ? "boolean" : "number";
}

function interpreted(spec: ParameterSpec, raw: unknown, path: string): ExpressionValue | ExpressionNode {
    if ((spec.type === "choice" || spec.type === "text") && isExpressionObject(raw)) {
        return parsed(raw.expr, pointer(path, "expr"));
    }
    switch (spec.type) {
        case "choice":
            if (typeof raw !== "string" || !spec.options!.includes(raw)) {
                throw new DesignProblem(path, `${JSON.stringify(raw)} is not one of the options: ${spec.options!.join(", ")}`);
            }
            return raw;
        case "text":
            return checkText(raw, path, "the value");
        case "boolean":
            if (typeof raw === "boolean") {
                return raw ? 1 : 0;
            }
            if (typeof raw === "number") {
                return finiteNumber(raw, path, "the value") === 0 ? 0 : 1;
            }
            if (typeof raw !== "string") {
                throw new DesignProblem(path, "true, false, a number or an expression is expected");
            }
            return parsed(raw, path);
        default:
            if (typeof raw === "number") {
                return finiteNumber(raw, path, "the value");
            }
            if (typeof raw !== "string") {
                throw new DesignProblem(path, "a number or an expression is expected");
            }
            return parsed(raw, path);
    }
}

function checkedResult(spec: ParameterSpec, name: string, value: ExpressionValue, path: string): void {
    if (spec.type === "text" || spec.type === "choice") {
        if (typeof value !== "string") {
            throw new DesignProblem(path, `"${name}" is a ${spec.type} parameter and its expression gives a number`);
        }
        if (spec.type === "choice" && !spec.options!.includes(value)) {
            throw new DesignProblem(path, `"${name}" is ${JSON.stringify(value)}, not one of the options: ${spec.options!.join(", ")}`);
        }
        return;
    }
    if (spec.type !== "number" && spec.type !== "boolean") {
        return;
    }
    if (typeof value === "string") {
        throw new DesignProblem(path, `"${name}" is a ${spec.type} parameter and its expression gives text`);
    }
    if (spec.min !== undefined && value < spec.min) {
        throw new DesignProblem(path, `"${name}" is ${value}, below its minimum ${spec.min}`);
    }
    if (spec.max !== undefined && value > spec.max) {
        throw new DesignProblem(path, `"${name}" is ${value}, above its maximum ${spec.max}`);
    }
}

function configurationValues(configurations: unknown, id: string): ConfigurationValues {
    const list: unknown[] = Array.isArray(configurations) ? configurations : [];
    const index = list.findIndex(configuration => isRecord(configuration) && configuration["id"] === id);
    const found = list[index];
    if (!isRecord(found)) {
        throw new DesignProblem("/configurations", `"${id}" is not a configuration of this document`);
    }
    const values = found["values"];
    const path = pointer("/configurations", index, "values");
    if (!isRecord(values)) {
        throw new DesignProblem(path, "values is an object of parameter values");
    }
    return { values, path };
}

function argumentsOf(value: unknown, path: string): string[] {
    if (!Array.isArray(value)) {
        throw new DesignProblem(path, "args is a list of argument names, such as [\"x\", \"y\"]");
    }
    return value.map((arg, index) => {
        const argPath = pointer(path, index);
        if (typeof arg !== "string" || !PARAMETER_NAME.test(arg)) {
            throw new DesignProblem(argPath, `${JSON.stringify(arg)} is not an argument name: use letters, digits and _, not starting with a digit`);
        }
        if (RESERVED_PARAMETER_NAMES.includes(arg)) {
            throw new DesignProblem(argPath, `"${arg}" is reserved: ${RESERVED_PARAMETER_NAMES.join(", ")} cannot name arguments`);
        }
        if (value.indexOf(arg) !== index) {
            throw new DesignProblem(argPath, `"${arg}" is an argument twice`);
        }
        return arg;
    });
}

function functionOf(name: string, declared: unknown, path: string): DocumentFunction {
    if (!PARAMETER_NAME.test(name)) {
        throw new DesignProblem(path, `"${name}" is not a function name: use letters, digits and _, not starting with a digit`);
    }
    if (RESERVED_PARAMETER_NAMES.includes(name) || BUILT_IN_FUNCTIONS.includes(name)) {
        throw new DesignProblem(path, `"${name}" is reserved: ${[...RESERVED_PARAMETER_NAMES, ...BUILT_IN_FUNCTIONS].join(", ")} cannot name functions`);
    }
    if (!isRecord(declared)) {
        throw new DesignProblem(path, "a function is { args, expr, description? }");
    }
    checkKeys(declared, FUNCTION_KEYS, path, true);
    if (declared["description"] !== undefined) {
        checkLabel(declared["description"], pointer(path, "description"));
    }
    const args = argumentsOf(declared["args"], pointer(path, "args"));
    const exprPath = pointer(path, "expr");
    if (typeof declared["expr"] !== "string") {
        throw new DesignProblem(exprPath, "expr is the expression the function computes from its args");
    }
    const tree = parsed(declared["expr"], exprPath);
    const outside = namesIn(tree).find(read => !args.includes(read));
    if (outside !== undefined) {
        throw new DesignProblem(exprPath, `"${outside}" is not an argument of "${name}": a function reads only its args, so pass what it needs`);
    }
    return { args, tree };
}

function checkCalls(functions: DocumentFunctions): void {
    functions.forEach((own, name) => callsIn(own.tree).forEach(call => {
        const callee = functions.get(call.name);
        const path = pointer("/functions", name, "expr");
        if (callee === undefined) {
            throw new DesignProblem(path, `"${call.name}" is not a function expressions know`);
        }
        if (callee.args.length !== call.args.length) {
            throw new DesignProblem(path, `"${call.name}" takes ${callee.args.length} value${callee.args.length === 1 ? "" : "s"}, not ${call.args.length}`);
        }
    }));
    const done = new Set<string>();
    const visit = (name: string, chain: readonly string[]): void => {
        if (done.has(name)) {
            return;
        }
        const start = chain.indexOf(name);
        if (start !== -1) {
            const through = chain.slice(start + 1);
            throw new DesignProblem(pointer("/functions", name, "expr"), `"${name}" calls itself${through.length === 0 ? "" : ` through ${through.map(each => `"${each}"`).join(", ")}`}`);
        }
        callsIn(functions.get(name)!.tree).forEach(call => visit(call.name, [...chain, name]));
        done.add(name);
    };
    functions.forEach((_, name) => visit(name, []));
    checkNesting(functions);
}

function checkNesting(functions: DocumentFunctions): void {
    const nesting = new Map<string, number>();
    const nestOf = (name: string): number => {
        const known = nesting.get(name);
        if (known !== undefined) {
            return known;
        }
        const tree = functions.get(name)!.tree;
        const nest = nestingOf(tree) + Math.max(0, ...callsIn(tree).map(call => nestOf(call.name)));
        nesting.set(name, nest);
        return nest;
    };
    functions.forEach((_, name) => {
        const nest = nestOf(name);
        if (nest > MOST_FUNCTION_NESTING) {
            throw new DesignProblem(pointer("/functions", name, "expr"), `"${name}" nests ${nest} deep with the functions it calls, more than ${MOST_FUNCTION_NESTING}: call fewer functions inside one another`);
        }
    });
}

/**
 * A document's `functions`, each `{ args, expr }` read and checked: names that no parameter, constant
 * or built-in function has, an expression over its args alone, calls of functions that exist with
 * as many values as they take, and no function that calls itself, directly or through others.
 */
export function designFunctions(declared: unknown): DocumentFunctions {
    if (declared === undefined) {
        return new Map();
    }
    if (!isRecord(declared)) {
        throw new DesignProblem("/functions", "functions is an object of named { args, expr }");
    }
    if (Object.keys(declared).length > MAX_FUNCTIONS) {
        throw new DesignProblem("/functions", `a document declares at most ${MAX_FUNCTIONS} functions`);
    }
    const functions = new Map(Object.entries(declared).map(([name, entry]) => [name, functionOf(name, entry, pointer("/functions", name))]));
    checkCalls(functions);
    return functions;
}

/**
 * The value of every parameter: the document's, replaced by the chosen configuration's and then by
 * `overrides`, each read as the parameter's type says and each expression evaluated after the
 * parameters it reads. Expressions also read `configuration`, the chosen configuration's id or "".
 * A value of the wrong kind, outside its limits or not among its options, an unknown name, and a
 * parameter that reads itself through others are problems. `derived`, when given, receives the
 * parameters each expression-valued one reads; the others, a constant expression such as "2 * 100"
 * among them, are declared values.
 */
export function parameterValues(document: ValuedDocument, choice: ParameterChoice, derived?: Map<string, readonly string[]>): DesignValueMap {
    const { parameters, configurations } = document;
    const functions = designFunctions(document.functions);
    if (parameters !== undefined && !isRecord(parameters)) {
        throw new DesignProblem("/parameters", "parameters is an object of named values");
    }
    if (parameters !== undefined && Object.keys(parameters).length > MAX_PARAMETERS) {
        throw new DesignProblem("/parameters", `a document declares at most ${MAX_PARAMETERS} parameters`);
    }
    const specs = new Map(Object.entries(parameters ?? {}).map(([name, declared]) => [name, specOf(name, declared, pointer("/parameters", name))]));
    const shared = [...functions.keys()].find(name => specs.has(name));
    if (shared !== undefined) {
        throw new DesignProblem(pointer("/functions", shared), `"${shared}" names a parameter too: a function and a parameter need names of their own`);
    }
    const raws = new Map([...specs].map(([name, spec]) => [name, { raw: spec.value, path: spec.path }]));
    const replace = (values: Readonly<Record<string, unknown>>, pathOf: (name: string) => string): void => {
        for (const [name, raw] of Object.entries(values)) {
            if (!specs.has(name)) {
                throw new DesignProblem(pathOf(name), `"${name}" is not a parameter of this document`);
            }
            raws.set(name, { raw, path: pathOf(name) });
        }
    };
    if (choice.configuration !== undefined) {
        const chosen = configurationValues(configurations, choice.configuration);
        replace(chosen.values, name => pointer(chosen.path, name));
    }
    replace(choice.overrides ?? {}, name => pointer("/parameters", name));
    const values: DesignValueMap = Object.assign(new Map<string, ExpressionValue>([["configuration", choice.configuration ?? ""]]), { functions });
    const trees = new Map<string, ParsedExpression>();
    raws.forEach(({ raw, path }, name) => {
        const value = interpreted(specs.get(name)!, raw, path);
        if (typeof value === "object") {
            trees.set(name, { tree: value, path });
            const reads = namesIn(value);
            if (reads.length > 0) {
                derived?.set(name, reads);
            }
        } else {
            values.set(name, value);
        }
    });
    const visiting = new Set<string>();
    const resolve = (name: string, path: string): ExpressionValue => {
        const known = values.get(name);
        if (known !== undefined) {
            return known;
        }
        const entry = trees.get(name);
        if (entry === undefined) {
            throw new DesignProblem(path, `"${name}" is not a parameter`);
        }
        if (visiting.has(name)) {
            throw new DesignProblem(pointer("/parameters", name), `"${name}" depends on itself`);
        }
        visiting.add(name);
        const inputs: DesignValueMap = Object.assign(new Map<string, ExpressionValue>(), { functions });
        for (const used of namesIn(entry.tree)) {
            inputs.set(used, resolve(used, entry.path));
        }
        visiting.delete(name);
        const value = evaluated(entry.tree, inputs, entry.path);
        values.set(name, value);
        return value;
    };
    trees.forEach((entry, name) => resolve(name, entry.path));
    specs.forEach((spec, name) => checkedResult(spec, name, values.get(name)!, raws.get(name)!.path));
    return values;
}

/** The number a document value stands for: a finite number as it is, a string as an expression over `parameters`. */
export function numberOf(value: unknown, parameters: DesignValues, path: string): number {
    if (typeof value === "number") {
        return finiteNumber(value, path, "the value");
    }
    if (typeof value !== "string") {
        throw new DesignProblem(path, "a number or an expression is expected");
    }
    const result = evaluated(parsed(value, path), parameters, path);
    if (typeof result === "string") {
        throw new DesignProblem(path, "a number is expected, and the expression gives text");
    }
    return result;
}

/** The value a document number or expression stands for, text included, as a parameter of another document takes it. */
export function valueOf(value: unknown, parameters: DesignValues, path: string): number | string | boolean {
    if (typeof value === "boolean" || typeof value === "number") {
        return typeof value === "number" ? finiteNumber(value, path, "the value") : value;
    }
    if (typeof value !== "string") {
        throw new DesignProblem(path, "a number, a boolean or an expression is expected");
    }
    return evaluated(parsed(value, path), parameters, path);
}

/** Whether a switch such as `suppressed` is on: a boolean as it is, an expression when it is not 0. */
export function truthOf(value: unknown, parameters: DesignValues, path: string): boolean {
    return typeof value === "boolean" ? value : numberOf(value, parameters, path) !== 0;
}

/** Three numbers a document point or vector stands for. */
export function pointOf(value: unknown, parameters: DesignValues, path: string): [number, number, number] {
    if (!Array.isArray(value) || value.length !== DIMENSIONS) {
        throw new DesignProblem(path, "a point or vector is three numbers or expressions");
    }
    return [numberOf(value[0], parameters, pointer(path, 0)), numberOf(value[1], parameters, pointer(path, 1)), numberOf(value[2], parameters, pointer(path, 2))];
}

/** A vector that must have a length. */
export function directionOf(value: unknown, parameters: DesignValues, path: string): [number, number, number] {
    const vector = pointOf(value, parameters, path);
    if (Math.hypot(...vector) === 0) {
        throw new DesignProblem(path, "the direction has no length");
    }
    return vector;
}

/** The most parameters one document declares; parameters that read each other resolve one level of the stack per link. */
export const MAX_PARAMETERS = 1000;

/** The most copies one pattern makes: each is a shape the kernel fuses, and a pattern of a pattern multiplies them. */
export const MAX_PATTERN_COUNT = 1000;

/** A count: a whole number of at least `least` and at most `most`. */
export function countOf(value: unknown, parameters: DesignValues, path: string, least: number, most = Number.POSITIVE_INFINITY): number {
    const count = numberOf(value, parameters, path);
    if (!Number.isInteger(count) || count < least) {
        throw new DesignProblem(path, `a whole number of at least ${least} is expected, not ${count}`);
    }
    if (count > most) {
        throw new DesignProblem(path, `a count of at most ${most} is expected, not ${count}`);
    }
    return count;
}

const SHOWN_DIGITS = 12;

/** A number written for people: at most twelve significant digits, so sums such as 0.1 + 0.2 read 0.3. */
export function formatNumber(value: number): string {
    return String(Number(value.toPrecision(SHOWN_DIGITS)));
}

/** The pieces of a property template: plain text, and the expressions inside `{ }`; `{{` and `}}` write braces. */
export function templatePieces(template: string, path: string): TemplatePiece[] {
    const pieces: TemplatePiece[] = [];
    let text = "";
    let at = 0;
    while (at < template.length) {
        const char = template[at]!;
        if ((char === "{" || char === "}") && template[at + 1] === char) {
            text += char;
            at += 2;
        } else if (char === "{") {
            const end = template.indexOf("}", at + 1);
            if (end === -1) {
                throw new DesignProblem(path, `the { at character ${at + 1} has no closing }`);
            }
            pieces.push({ text }, { expression: template.slice(at + 1, end) });
            text = "";
            at = end + 1;
        } else if (char === "}") {
            throw new DesignProblem(path, `the } at character ${at + 1} has no opening {: write }} for a brace`);
        } else {
            text += char;
            at++;
        }
    }
    pieces.push({ text });
    return pieces.filter(piece => !("text" in piece) || piece.text !== "");
}

/** A property's value with every expression in it evaluated. */
export function propertyValue(value: unknown, parameters: DesignValues, path: string): string | number | boolean {
    if (typeof value === "boolean") {
        return value;
    }
    if (typeof value === "number") {
        return finiteNumber(value, path, "the value");
    }
    if (typeof value === "string") {
        return templatePieces(value, path).map(piece => {
            if ("text" in piece) {
                return piece.text;
            }
            const result = evaluated(parsed(piece.expression, path), parameters, path);
            return typeof result === "number" ? formatNumber(result) : result;
        }).join("");
    }
    if (hasOnlyKey(value, "expr")) {
        return numberOf(value["expr"], parameters, pointer(path, "expr"));
    }
    throw new DesignProblem(path, "a property is text, a number, a boolean or { \"expr\": \"...\" }");
}

function quietNames(read: () => string[]): string[] {
    try {
        return read();
    } catch {
        return [];
    }
}

const TEXT_KEYS = new Set([
    "type", "id", "name", "of", "about", "role", "from", "body", "profile", "profiles", "tools", "features", "path", "select", "join", "asset", "format", "operation", "plane", "material", "color", "edgeColor",
    "emissive", "label", "description", "group", "unit", "connector", "component", "document", "part", "configuration", "uri", "sha256", "mediaType", "kind", "up", "standard",
    "gauge", "outline", "side", "source", "method", "lengthReference", "position", "taperFrom", "sketch", "far", "relief", "cornerRelief", "startCornerRelief", "endCornerRelief", "style", "fixed", "gives",
]);

const WORD_OR_VECTOR_KEYS = new Set(["direction"]);

function isNameUnder(key: string | undefined, listed: boolean): boolean {
    return key !== undefined && (TEXT_KEYS.has(key) || (WORD_OR_VECTOR_KEYS.has(key) && !listed));
}

function namesInExpression(text: string): string[] {
    return quietNames(() => namesIn(parseExpression(text)));
}

function namesInProperty(value: unknown): string[] {
    if (typeof value === "string") {
        return quietNames(() => templatePieces(value, "").flatMap(piece => "expression" in piece ? namesIn(parseExpression(piece.expression)) : []));
    }
    return namesInParam(value);
}

function namesInParam(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.flatMap(namesInParam);
    }
    if (!isRecord(value)) {
        return [];
    }
    if (hasOnlyKey(value, "expr") && typeof value["expr"] === "string") {
        return namesInExpression(value["expr"]);
    }
    const isReference = (hasOnlyKey(value, "faces") && isRecord(value["faces"])) || (hasOnlyKey(value, "edges") && isRecord(value["edges"]));
    return isReference ? namesInPart(value) : Object.values(value).flatMap(namesInParam);
}

function namesInPart(value: unknown, key?: string, listed = false, inCage = false): string[] {
    if (typeof value === "string") {
        return isNameUnder(key, listed) ? [] : namesInExpression(value);
    }
    if (Array.isArray(value)) {
        return value.flatMap(item => namesInPart(item, key, true, inCage));
    }
    if (!isRecord(value)) {
        return [];
    }
    const cage = inCage || key === "cage";
    const isPlacedBySketch = key === "on" && "sketch" in value;
    return Object.entries(value).flatMap(([innerKey, item]) => {
        if ((cage && SUBD_CAGE_ID_KEYS.has(innerKey)) || (isPlacedBySketch && innerKey === "points")) {
            return [];
        }
        if (innerKey === "properties" && isRecord(item)) {
            return Object.values(item).flatMap(namesInProperty);
        }
        return innerKey === "params" ? namesInParam(item) : namesInPart(item, innerKey, false, cage);
    });
}

/**
 * The parameters an expression or a template anywhere in `value` reads, by where each string sits:
 * a string under a key that names something (`type`, ids, `of`, `role`, a material, a colour, a unit,
 * a sheet feature's words such as `side`) is a name, and so is a `direction` that is one string, such
 * as a flange's `up`, where a list under it is a vector of expressions; in a subd cage its point, face
 * and crease-end ids, corners and tags are names, and so are the `points` of a hole placed on a
 * sketch; elsewhere a string is an expression, a reference's `filter` included, where a text input's
 * word reads as a name only if a parameter has it. The keys inside `properties` and `params` are the
 * author's own, so none of them names anything: in `properties` a string is a template, and in
 * `params` a string is a literal, only `{ "expr" }` computes, and the faces or edges a script is given
 * read as references do. Only names `parameters` declares are returned; a set of names or a map of
 * values both serve.
 */
export function parametersIn(value: unknown, parameters: Pick<ReadonlySet<string>, "has">): Set<string> {
    return new Set(namesInPart(value).filter(name => parameters.has(name)));
}

/**
 * The declared values behind `names`: each name's own value when it is given, and for one an
 * expression computes, the declared values behind the parameters it reads (`derived`, as
 * `parameterValues` fills it), so values computed from others never reach an identity themselves.
 */
export function declaredValues(names: Iterable<string>, parameters: DesignValues, derived: ReadonlyMap<string, readonly string[]>): Record<string, ExpressionValue> {
    const declared = new Map<string, ExpressionValue>();
    const seen = new Set<string>();
    const visit = (name: string): void => {
        if (seen.has(name) || !parameters.has(name)) {
            return;
        }
        seen.add(name);
        const inputs = derived.get(name);
        if (inputs === undefined) {
            declared.set(name, parameters.get(name)!);
        } else {
            inputs.forEach(visit);
        }
    };
    [...names].forEach(visit);
    return Object.fromEntries([...declared].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0));
}
