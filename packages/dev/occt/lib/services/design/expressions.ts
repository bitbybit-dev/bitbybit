import { MathBitByBit } from "@bitbybit-dev/base";
import { FULL_TURN, HALF_TURN, QUARTER_SINES, RIGHT_ANGLE } from "./constants";
import type { BinaryOperator, CallNode, DocumentFunction, DocumentFunctions, ExpressionFunction, ExpressionNode, ExpressionValue, ListNode, Scope, Token } from "./expressions-types";

const math = new MathBitByBit();

const EXACT_SINES = new Map<number, number>([...QUARTER_SINES].flatMap(([angle, sine]) => [
    [angle, sine], [HALF_TURN - angle, sine], [HALF_TURN + angle, sine === 0 ? 0 : -sine], [(FULL_TURN - angle) % FULL_TURN, sine === 0 ? 0 : -sine],
]));

function folded(degrees: number): number {
    return ((degrees % FULL_TURN) + FULL_TURN) % FULL_TURN + 0;
}

function sine(degrees: number): number {
    const angle = folded(degrees);
    return EXACT_SINES.get(angle) ?? Math.sin(math.degToRad({ number: angle }));
}

function cosine(degrees: number): number {
    return sine(degrees + RIGHT_ANGLE);
}

function inverse(value: number, exact: ReadonlyMap<number, number>, fallback: (value: number) => number): number {
    return exact.get(value) ?? math.radToDeg({ number: fallback(value) });
}

const EXACT_ARCSINES = new Map<number, number>([...QUARTER_SINES].flatMap(([angle, value]) => [[value, angle], [-value, angle === 0 ? 0 : -angle]]));

const EXACT_ARCCOSINES = new Map<number, number>([...QUARTER_SINES].flatMap(([angle, value]) => [[value, RIGHT_ANGLE - angle], [-value, RIGHT_ANGLE + angle]]));

function rounded(value: number): number {
    return Math.sign(value) * Math.round(Math.abs(value)) + 0;
}

const IF_ARITY = 3;

const LOOKUP_MODES = ["step", "linear"];

const MOST_FUNCTION_CALLS = 64;

const MOST_CALLS_IN_ONE_VALUE = 10_000;

function fraction(value: number, denominator: number): string {
    if (!Number.isInteger(denominator) || denominator < 1) {
        throw new ExpressionError(`fraction() rounds to a whole denominator of at least 1, such as 64, not ${String(denominator)}`, 0);
    }
    if (!(Math.abs(value) * denominator <= Number.MAX_SAFE_INTEGER)) {
        throw new ExpressionError(`fraction() cannot write ${String(value)} in parts of ${String(denominator)}: it is too large`, 0);
    }
    return math.toFractionText({ number: value, denominator });
}

function remainder(value: number, divisor: number): number {
    if (!(divisor > 0)) {
        throw new ExpressionError(`mod() divides by a number above 0, not ${String(divisor)}`, 0);
    }
    return math.wrap({ number: value, min: 0, max: divisor }) + 0;
}

function clamped(value: number, low: number, high: number): number {
    if (low > high) {
        throw new ExpressionError(`clamp() takes its low limit at or below its high one, not ${String(low)} above ${String(high)}`, 0);
    }
    return math.clamp({ number: value, min: low, max: high });
}

const FUNCTIONS = new Map<string, ExpressionFunction>(Object.entries({
    min: { arity: { atLeast: 1 }, apply: Math.min },
    max: { arity: { atLeast: 1 }, apply: Math.max },
    abs: { arity: 1, apply: Math.abs },
    sqrt: { arity: 1, apply: Math.sqrt },
    sin: { arity: 1, apply: sine },
    cos: { arity: 1, apply: cosine },
    tan: { arity: 1, apply: value => sine(value) / cosine(value) },
    asin: { arity: 1, apply: value => inverse(value, EXACT_ARCSINES, Math.asin) },
    acos: { arity: 1, apply: value => inverse(value, EXACT_ARCCOSINES, Math.acos) },
    atan: { arity: 1, apply: value => math.radToDeg({ number: Math.atan(value) }) },
    atan2: { arity: 2, apply: (y, x) => math.radToDeg({ number: Math.atan2(y, x) }) },
    round: { arity: 1, apply: rounded },
    floor: { arity: 1, apply: Math.floor },
    ceil: { arity: 1, apply: Math.ceil },
    fraction: { arity: 2, apply: fraction },
    pow: { arity: 2, apply: Math.pow },
    mod: { arity: 2, apply: remainder },
    clamp: { arity: 3, apply: clamped },
    hypot: { arity: { atLeast: 1 }, apply: Math.hypot },
    sign: { arity: 1, apply: value => math.sign({ number: value }) + 0 },
}));

const CONSTANTS = new Map<string, number>([["pi", Math.PI], ["tau", 2 * Math.PI], ["e", Math.E], ["true", 1], ["false", 0]]);

const RESERVED_NAMES = new Set(["inf", "nan"]);

/** Every name a parameter may not take: the constants, the reserved words, `if`, and `configuration`, which holds the configuration in use. */
export const RESERVED_PARAMETER_NAMES: readonly string[] = [...CONSTANTS.keys(), ...RESERVED_NAMES, "if", "configuration"];

/** The functions expressions know themselves, `if` and `lookup` among them, which a document's own functions may not be named. */
export const BUILT_IN_FUNCTIONS: readonly string[] = [...FUNCTIONS.keys(), "if", "lookup"];

/** The longest expression read, in characters: longer ones belong in several parameters or in functions. */
export const MAX_EXPRESSION_LENGTH = 8000;

/** How deeply parentheses, calls and signs may nest in one expression. */
export const MAX_EXPRESSION_DEPTH = 64;

/** Why an expression could not be read or evaluated, with the character it went wrong at. */
export class ExpressionError extends Error {
    constructor(message: string, readonly position: number) {
        super(message);
        this.name = "ExpressionError";
    }
}

const SYMBOLS = ["<=", ">=", "==", "!=", "&&", "||", "+", "-", "*", "/", "^", "(", ")", ",", "<", ">", "!", "[", "]"];

const NUMBER = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;

function matchedAt(pattern: RegExp, text: string, at: number): string | undefined {
    pattern.lastIndex = at;
    return pattern.exec(text)?.[0];
}

function tokensOf(text: string): Token[] {
    const tokens: Token[] = [];
    let at = 0;
    while (at < text.length) {
        const char = text[at]!;
        if (/\s/.test(char)) {
            at++;
            continue;
        }
        const number = matchedAt(NUMBER, text, at);
        if (number !== undefined) {
            tokens.push({ kind: "number", value: Number(number), at });
            at += number.length;
            continue;
        }
        const name = matchedAt(NAME, text, at);
        if (name !== undefined) {
            tokens.push({ kind: "name", value: name, at });
            at += name.length;
            continue;
        }
        if (char === "'") {
            const end = text.indexOf("'", at + 1);
            if (end === -1) {
                throw new ExpressionError("the quoted text has no closing '", at);
            }
            tokens.push({ kind: "text", value: text.slice(at + 1, end), at });
            at = end + 1;
            continue;
        }
        const symbol = SYMBOLS.find(candidate => text.startsWith(candidate, at));
        if (symbol !== undefined) {
            tokens.push({ kind: "symbol", value: symbol, at });
            at += symbol.length;
            continue;
        }
        throw new ExpressionError(`"${char}" is not part of an expression`, at);
    }
    return tokens;
}

const LEVELS: readonly (readonly BinaryOperator[])[] = [["||"], ["&&"], ["==", "!="], ["<", "<=", ">", ">="], ["+", "-"], ["*", "/"]];

const KEPT_TREES = 2048;

const keptTrees = new Map<string, ExpressionNode>();

/**
 * Reads an expression into a tree, or throws an `ExpressionError` saying where it stopped making sense.
 * The trees of the last texts read are kept, so a text read again is not parsed again; a tree is
 * never changed after it is made.
 */
export function parseExpression(text: string): ExpressionNode {
    const kept = keptTrees.get(text);
    if (kept !== undefined) {
        return kept;
    }
    const tree = parsedFresh(text);
    if (keptTrees.size >= KEPT_TREES) {
        const oldest = keptTrees.keys().next();
        if (oldest.done !== true) {
            keptTrees.delete(oldest.value);
        }
    }
    keptTrees.set(text, tree);
    return tree;
}

function parsedFresh(text: string): ExpressionNode {
    if (text.length > MAX_EXPRESSION_LENGTH) {
        throw new ExpressionError(`an expression is at most ${MAX_EXPRESSION_LENGTH} characters long: put parts of it in parameters or in functions`, MAX_EXPRESSION_LENGTH);
    }
    const tokens = tokensOf(text);
    let next = 0;
    let depth = 0;
    const deeper = <T>(at: number, read: () => T): T => {
        depth++;
        if (depth > MAX_EXPRESSION_DEPTH) {
            throw new ExpressionError(`parentheses, calls, signs and powers nest at most ${MAX_EXPRESSION_DEPTH} deep`, at);
        }
        const result = read();
        depth--;
        return result;
    };
    const peek = (): Token | undefined => tokens[next];
    const isSymbol = (value: string): boolean => {
        const token = peek();
        return token !== undefined && token.kind === "symbol" && token.value === value;
    };
    const expect = (value: string): void => {
        if (!isSymbol(value)) {
            throw new ExpressionError(`"${value}" is missing`, peek()?.at ?? text.length);
        }
        next++;
    };
    const level = (index: number): ExpressionNode => {
        const operators = LEVELS[index];
        if (operators === undefined) {
            return unary();
        }
        let left = level(index + 1);
        let operator = operators.find(isSymbol);
        while (operator !== undefined) {
            next++;
            left = { kind: "binary", operator, left, right: level(index + 1) };
            operator = operators.find(isSymbol);
        }
        return left;
    };
    const unary = (): ExpressionNode => {
        const at = peek()?.at ?? text.length;
        if (isSymbol("-")) {
            next++;
            return deeper(at, () => ({ kind: "negate", operand: unary() }));
        }
        if (isSymbol("!")) {
            next++;
            return deeper(at, () => ({ kind: "not", operand: unary() }));
        }
        if (isSymbol("+")) {
            next++;
            return deeper(at, unary);
        }
        return power();
    };
    const power = (): ExpressionNode => {
        const base = primary();
        const at = peek()?.at ?? text.length;
        if (isSymbol("^")) {
            next++;
            return { kind: "binary", operator: "^", left: base, right: deeper(at, unary) };
        }
        return base;
    };
    const list = (at: number, what: string): ListNode => {
        if (!isSymbol("[")) {
            throw new ExpressionError(`lookup() takes its ${what} as a list such as [1, 2, 3]`, peek()?.at ?? text.length);
        }
        next++;
        if (isSymbol("]")) {
            throw new ExpressionError(`lookup() takes at least one of its ${what}`, peek()!.at);
        }
        const items = [deeper(at, () => level(0))];
        while (isSymbol(",")) {
            next++;
            items.push(deeper(at, () => level(0)));
        }
        expect("]");
        return { kind: "list", items };
    };
    const lookup = (at: number): ExpressionNode => {
        next++;
        const args = [deeper(at, () => level(0))];
        expect(",");
        const keys = list(at, "keys");
        expect(",");
        const values = list(at, "values");
        args.push(keys, values);
        if (isSymbol(",")) {
            next++;
            args.push(deeper(at, () => level(0)));
        }
        expect(")");
        if (keys.items.length !== values.items.length) {
            throw new ExpressionError(`lookup() takes a value for each key: ${keys.items.length} keys, ${values.items.length} values`, at);
        }
        return { kind: "call", name: "lookup", args };
    };
    const call = (name: string, at: number): ExpressionNode => {
        if (name === "lookup") {
            return lookup(at);
        }
        next++;
        const args: ExpressionNode[] = [];
        if (!isSymbol(")")) {
            args.push(deeper(at, () => level(0)));
            while (isSymbol(",")) {
                next++;
                args.push(deeper(at, () => level(0)));
            }
        }
        expect(")");
        const arity = name === "if" ? IF_ARITY : FUNCTIONS.get(name)?.arity;
        if (arity === undefined) {
            return { kind: "call", name, args };
        }
        if (typeof arity === "number" && args.length !== arity) {
            throw new ExpressionError(`"${name}" takes ${arity} value${arity === 1 ? "" : "s"}, not ${args.length}`, at);
        }
        if (typeof arity === "object" && args.length < arity.atLeast) {
            throw new ExpressionError(`"${name}" takes at least ${arity.atLeast} value${arity.atLeast === 1 ? "" : "s"}, not ${args.length}`, at);
        }
        return { kind: "call", name, args };
    };
    const primary = (): ExpressionNode => {
        const token = peek();
        if (token === undefined) {
            throw new ExpressionError("the expression ends too soon", text.length);
        }
        next++;
        switch (token.kind) {
            case "number":
                return { kind: "number", value: token.value };
            case "text":
                return { kind: "text", value: token.value };
            case "name":
                return isSymbol("(") ? call(token.value, token.at) : { kind: "name", name: token.value };
            default:
                if (token.value === "(") {
                    const inner = deeper(token.at, () => level(0));
                    expect(")");
                    return inner;
                }
                if (token.value === "[") {
                    throw new ExpressionError("a list [...] is only lookup()'s keys or values", token.at);
                }
                throw new ExpressionError(`"${token.value}" cannot start a value`, token.at);
        }
    };
    const tree = level(0);
    const rest = peek();
    if (rest !== undefined) {
        throw new ExpressionError(`"${rest.value}" is left over after the expression`, rest.at);
    }
    return tree;
}

/** The names of the parameters an expression reads, each once, in the order they are first read. */
export function namesIn(node: ExpressionNode): string[] {
    const names = new Set<string>();
    const pending: ExpressionNode[] = [node];
    while (pending.length > 0) {
        const current = pending.pop()!;
        switch (current.kind) {
            case "name":
                if (!CONSTANTS.has(current.name) && !RESERVED_NAMES.has(current.name)) {
                    names.add(current.name);
                }
                break;
            case "negate":
            case "not":
                pending.push(current.operand);
                break;
            case "binary":
                pending.push(current.right, current.left);
                break;
            case "call":
                pending.push(...[...current.args].reverse());
                break;
            case "list":
                pending.push(...[...current.items].reverse());
                break;
        }
    }
    return [...names];
}

/** How deep an expression's tree nests: 1 for a number, text or a name, and one more for each operator, call or list around it. */
export function nestingOf(node: ExpressionNode): number {
    switch (node.kind) {
        case "negate":
        case "not":
            return 1 + nestingOf(node.operand);
        case "binary":
            return 1 + Math.max(nestingOf(node.left), nestingOf(node.right));
        case "call":
            return 1 + Math.max(0, ...node.args.map(nestingOf));
        case "list":
            return 1 + Math.max(0, ...node.items.map(nestingOf));
        default:
            return 1;
    }
}

/** The calls of functions the expressions do not know themselves, a document's own, in the order they are made. */
export function callsIn(node: ExpressionNode): CallNode[] {
    const calls: CallNode[] = [];
    const pending: ExpressionNode[] = [node];
    while (pending.length > 0) {
        const current = pending.pop()!;
        switch (current.kind) {
            case "negate":
            case "not":
                pending.push(current.operand);
                break;
            case "binary":
                pending.push(current.right, current.left);
                break;
            case "call":
                if (!BUILT_IN_FUNCTIONS.includes(current.name)) {
                    calls.push(current);
                }
                pending.push(...[...current.args].reverse());
                break;
            case "list":
                pending.push(...[...current.items].reverse());
                break;
        }
    }
    return calls;
}

/**
 * The value of an expression with `values` for its names and `functions` for the calls of a
 * document's own functions. Comparisons and `&&`, `||` and `!` give 1 or 0, and 0 is false; text may
 * only be compared with `==` and `!=`, chosen by `if` or looked up. A name without a value, a call of
 * a function neither the expressions nor `functions` know or with the wrong number of values,
 * arithmetic on text, and a step that gives a number that is not finite throw, at that step, even
 * inside a condition. A function's expression reads only its arguments.
 */
export function evaluateExpression(node: ExpressionNode, values: ReadonlyMap<string, ExpressionValue>, functions?: DocumentFunctions): ExpressionValue {
    return evaluate(node, { values, functions, calls: 0, budget: { left: MOST_CALLS_IN_ONE_VALUE } });
}

function finite(value: number, step: string): number {
    if (!Number.isFinite(value)) {
        throw new ExpressionError(`${step} gives ${String(value)}, not a finite number`, 0);
    }
    return value;
}

function numeric(value: ExpressionValue, use: string): number {
    if (typeof value === "string") {
        throw new ExpressionError(`text cannot be used in ${use}`, 0);
    }
    return value;
}

function truth(value: boolean): number {
    return value ? 1 : 0;
}

function evaluate(node: ExpressionNode, scope: Scope): ExpressionValue {
    switch (node.kind) {
        case "number":
        case "text":
            return node.value;
        case "name": {
            if (RESERVED_NAMES.has(node.name)) {
                throw new ExpressionError(`"${node.name}" is reserved and has no value`, 0);
            }
            const value = CONSTANTS.get(node.name) ?? scope.values.get(node.name);
            if (value === undefined) {
                throw new ExpressionError(`"${node.name}" is not a parameter`, 0);
            }
            return typeof value === "number" ? finite(value, `"${node.name}"`) : value;
        }
        case "negate":
            return -numeric(evaluate(node.operand, scope), "arithmetic");
        case "not":
            return truth(numeric(evaluate(node.operand, scope), "a condition") === 0);
        case "binary":
            return binary(node.operator, evaluate(node.left, scope), () => evaluate(node.right, scope));
        case "list":
            throw new ExpressionError("a list [...] is only lookup()'s keys or values", 0);
        case "call":
            return called(node, scope);
    }
}

function called(node: CallNode, scope: Scope): ExpressionValue {
    if (node.name === "if") {
        const condition = numeric(evaluate(node.args[0]!, scope), "a condition");
        return evaluate(node.args[condition === 0 ? 2 : 1]!, scope);
    }
    if (node.name === "lookup") {
        return lookedUp(node.args, scope);
    }
    const builtIn = FUNCTIONS.get(node.name);
    if (builtIn !== undefined) {
        const result = builtIn.apply(...node.args.map(arg => numeric(evaluate(arg, scope), "arithmetic")));
        return typeof result === "number" ? finite(result, `${node.name}()`) : result;
    }
    const own = scope.functions?.get(node.name);
    if (own === undefined) {
        throw new ExpressionError(`"${node.name}" is not a function expressions know`, 0);
    }
    return calledOwn(node.name, own, node.args, scope);
}

function calledOwn(name: string, own: DocumentFunction, args: readonly ExpressionNode[], scope: Scope): ExpressionValue {
    if (args.length !== own.args.length) {
        throw new ExpressionError(`"${name}" takes ${own.args.length} value${own.args.length === 1 ? "" : "s"}, not ${args.length}`, 0);
    }
    if (scope.calls >= MOST_FUNCTION_CALLS) {
        throw new ExpressionError(`functions call one another at most ${MOST_FUNCTION_CALLS} deep`, 0);
    }
    if (scope.budget.left === 0) {
        throw new ExpressionError(`a value calls functions at most ${MOST_CALLS_IN_ONE_VALUE} times`, 0);
    }
    scope.budget.left--;
    const values = new Map(own.args.map((arg, index) => [arg, evaluate(args[index]!, scope)]));
    return evaluate(own.tree, { values, functions: scope.functions, calls: scope.calls + 1, budget: scope.budget });
}

function itemsOf(node: ExpressionNode): ExpressionNode[] {
    return node.kind === "list" ? node.items : [node];
}

function lookedUp(args: readonly ExpressionNode[], scope: Scope): ExpressionValue {
    const key = evaluate(args[0]!, scope);
    const keys = itemsOf(args[1]!).map(item => evaluate(item, scope));
    const values = itemsOf(args[2]!);
    const mode = args[3] === undefined ? "step" : evaluate(args[3], scope);
    if (typeof mode !== "string" || !LOOKUP_MODES.includes(mode)) {
        throw new ExpressionError(`lookup() reads in ${LOOKUP_MODES.map(each => `'${each}'`).join(" or ")} mode, not ${String(mode)}`, 0);
    }
    if (typeof key === "string") {
        const index = keys.indexOf(key);
        if (mode === "linear" || index === -1) {
            throw new ExpressionError(mode === "linear" ? "a linear lookup() reads a number, not text" : `lookup() has no key '${key}'`, 0);
        }
        return evaluate(values[index]!, scope);
    }
    const numbers = keys.map(each => numeric(each, "lookup()'s keys when it looks up a number"));
    if (numbers.some((each, index) => index > 0 && each <= numbers[index - 1]!)) {
        throw new ExpressionError("lookup() takes its number keys from the smallest up, each larger than the one before", 0);
    }
    const below = numbers.reduce((found, each, index) => each <= key ? index : found, -1);
    if (mode === "step") {
        if (below === -1) {
            throw new ExpressionError(`lookup() has no key at or below ${String(key)}: the first is ${String(numbers[0])}`, 0);
        }
        return evaluate(values[below]!, scope);
    }
    if (below === -1 || key > numbers[numbers.length - 1]!) {
        throw new ExpressionError(`a linear lookup() reads from its first key to its last, ${String(numbers[0])} to ${String(numbers[numbers.length - 1])}, not ${String(key)}`, 0);
    }
    const start = numeric(evaluate(values[below]!, scope), "a linear lookup()'s values");
    if (key === numbers[below]) {
        return start;
    }
    const end = numeric(evaluate(values[below + 1]!, scope), "a linear lookup()'s values");
    const t = math.inverseLerp({ start: numbers[below]!, end: numbers[below + 1]!, value: key });
    return finite(math.lerp({ start, end, t }), "lookup()");
}

function binary(operator: BinaryOperator, left: ExpressionValue, right: () => ExpressionValue): ExpressionValue {
    switch (operator) {
        case "==":
            return truth(left === right());
        case "!=":
            return truth(left !== right());
        case "&&":
            return truth(numeric(left, "a condition") !== 0 && numeric(right(), "a condition") !== 0);
        case "||":
            return truth(numeric(left, "a condition") !== 0 || numeric(right(), "a condition") !== 0);
        default:
            return finite(arithmetic(operator, numeric(left, "arithmetic"), numeric(right(), "arithmetic")), `"${operator}"`);
    }
}

function arithmetic(operator: BinaryOperator, left: number, right: number): number {
    switch (operator) {
        case "+":
            return left + right;
        case "-":
            return left - right;
        case "*":
            return left * right;
        case "/":
            return left / right;
        case "^":
            return Math.pow(left, right);
        case "<":
            return truth(left < right);
        case "<=":
            return truth(left <= right);
        case ">":
            return truth(left > right);
        default:
            return truth(left >= right);
    }
}
