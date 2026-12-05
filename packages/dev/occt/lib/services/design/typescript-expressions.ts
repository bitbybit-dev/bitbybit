import type { ExpressionNode } from "./expressions-types";
import { BUILT_IN_FUNCTIONS } from "./expressions";
import { CONSTANT_CODE } from "./typescript-export.constants";
import type { MathHelper } from "./typescript-math";
import { IN_DEGREES } from "./typescript-math";

/** TypeScript text and how tightly it binds, so it is wrapped in parentheses only where needed. */
export type Code = { text: string; level: number };

const LEVEL = { or: 1, and: 2, equality: 3, comparison: 4, sum: 5, product: 6, unary: 7, power: 8, atom: 9 };

interface OperatorText {
    text: string;
    level: number;
}

const OPERATORS: Record<string, OperatorText> = {
    "||": { text: "||", level: LEVEL.or }, "&&": { text: "&&", level: LEVEL.and },
    "==": { text: "===", level: LEVEL.equality }, "!=": { text: "!==", level: LEVEL.equality },
    "<": { text: "<", level: LEVEL.comparison }, "<=": { text: "<=", level: LEVEL.comparison }, ">": { text: ">", level: LEVEL.comparison }, ">=": { text: ">=", level: LEVEL.comparison },
    "+": { text: "+", level: LEVEL.sum }, "-": { text: "-", level: LEVEL.sum }, "*": { text: "*", level: LEVEL.product }, "/": { text: "/", level: LEVEL.product },
    "^": { text: "**", level: LEVEL.power },
};

function wrapped(code: Code, level: number): string {
    return code.level < level ? `(${code.text})` : code.text;
}

function unaryOperand(code: Code): string {
    return code.level === LEVEL.atom || code.level === LEVEL.unary ? code.text : `(${code.text})`;
}

function asNumber(condition: Code): Code {
    return { text: `(${wrapped(condition, LEVEL.or)} ? 1 : 0)`, level: LEVEL.atom };
}

const CONDITIONS = new Set(["==", "!=", "<", "<=", ">", ">=", "&&", "||"]);

/**
 * An expression as TypeScript over the constants `names` gives its parameters, with how tightly it
 * binds. A comparison, `&&`, `||` or `!` computes 1 or 0 in a document, so where its result is a
 * value it is written as `(… ? 1 : 0)`; where only its truth counts (a `condition`: the test of an
 * `if`, an operand of `&&`, `||` or `!`) it stays plain TypeScript.
 */
export function expressionCode(node: ExpressionNode, names: ReadonlyMap<string, string>, helper: (kind: MathHelper) => string, condition = false): Code {
    switch (node.kind) {
        case "number":
            return { text: String(node.value), level: LEVEL.atom };
        case "text":
            return { text: JSON.stringify(node.value), level: LEVEL.atom };
        case "name":
            return { text: CONSTANT_CODE.get(node.name) ?? names.get(node.name) ?? node.name, level: LEVEL.atom };
        case "negate": {
            const text = unaryOperand(expressionCode(node.operand, names, helper));
            return { text: text.startsWith("-") ? `-(${text})` : `-${text}`, level: LEVEL.unary };
        }
        case "not": {
            const negated = { text: `!${unaryOperand(expressionCode(node.operand, names, helper, true))}`, level: LEVEL.unary };
            return condition ? negated : asNumber(negated);
        }
        case "binary": {
            const operator = OPERATORS[node.operator]!;
            const logical = node.operator === "&&" || node.operator === "||";
            const left = expressionCode(node.left, names, helper, logical);
            const right = expressionCode(node.right, names, helper, logical);
            const leftText = node.operator === "^" ? wrapped(left, LEVEL.atom) : wrapped(left, operator.level);
            const rightText = node.operator === "^" ? wrapped(right, LEVEL.power) : wrapped(right, operator.level + (operator.level >= LEVEL.sum ? 1 : 0));
            const code = { text: `${leftText} ${operator.text} ${rightText}`, level: operator.level };
            return CONDITIONS.has(node.operator) && !condition ? asNumber(code) : code;
        }
        case "list":
            return { text: `[${node.items.map(item => expressionCode(item, names, helper).text).join(", ")}]`, level: LEVEL.atom };
        case "call": {
            if (node.name === "if") {
                const [test, then, otherwise] = [expressionCode(node.args[0]!, names, helper, true), expressionCode(node.args[1]!, names, helper, condition), expressionCode(node.args[2]!, names, helper, condition)];
                return { text: `(${wrapped(test, LEVEL.or)} ? ${wrapped(then, LEVEL.or)} : ${wrapped(otherwise, LEVEL.or)})`, level: LEVEL.atom };
            }
            const args = node.args.map(arg => expressionCode(arg, names, helper));
            if (!BUILT_IN_FUNCTIONS.includes(node.name)) {
                return { text: `${names.get(functionKey(node.name)) ?? node.name}(${args.map(arg => arg.text).join(", ")})`, level: LEVEL.atom };
            }
            switch (node.name) {
                case "lookup": {
                    const [key, keys, values, ...mode] = args;
                    return { text: `${helper("lookup")}(${[key!.text, keys!.text, lazyValues(node.args[2]!, names, helper) ?? values!.text, ...mode.map(arg => arg.text)].join(", ")})`, level: LEVEL.atom };
                }
                case "sign":
                    return { text: `Math.sign(${args[0]!.text}) + 0`, level: LEVEL.sum };
                case "mod":
                    return { text: `bitbybit.math.wrap({ number: ${args[0]!.text}, min: 0, max: ${args[1]!.text} })`, level: LEVEL.atom };
                case "clamp":
                    return { text: `bitbybit.math.clamp({ number: ${args[0]!.text}, min: ${args[1]!.text}, max: ${args[2]!.text} })`, level: LEVEL.atom };
                case "sin":
                case "cos":
                case "tan":
                case "asin":
                case "acos":
                case "round":
                    return { text: `${helper(node.name)}(${args[0]!.text})`, level: LEVEL.atom };
                case "atan":
                case "atan2":
                    return { text: `Math.${node.name}(${args.map(arg => arg.text).join(", ")})${IN_DEGREES}`, level: LEVEL.product };
                case "fraction":
                    return { text: `bitbybit.math.toFractionText({ number: ${args[0]!.text}, denominator: ${args[1]!.text} })`, level: LEVEL.atom };
                default:
                    return { text: `Math.${node.name}(${args.map(arg => arg.text).join(", ")})`, level: LEVEL.atom };
            }
        }
    }
}

/** The key a document's function is named under among the names expressions are written with, apart from any argument or parameter of the same name. */
export function functionKey(name: string): string {
    return `${name}()`;
}

function isLiteral(node: ExpressionNode): boolean {
    return node.kind === "number" || node.kind === "text" || (node.kind === "negate" && node.operand.kind === "number");
}

function lazyValues(values: ExpressionNode, names: ReadonlyMap<string, string>, helper: (kind: MathHelper) => string): string | undefined {
    if (values.kind !== "list" || values.items.every(isLiteral)) {
        return undefined;
    }
    return `[${values.items.map(item => isLiteral(item) ? expressionCode(item, names, helper).text : `() => ${expressionCode(item, names, helper).text}`).join(", ")}]`;
}

function nameIn(node: ExpressionNode, args: readonly string[]): string | undefined {
    return node.kind === "name" && args.includes(node.name) ? node.name : undefined;
}

/** The arguments of a function that its expression compares with text or looks up among text keys, which its TypeScript declares as strings. */
export function textArguments(node: ExpressionNode, args: readonly string[]): Set<string> {
    const found = new Set<string>();
    const pending: ExpressionNode[] = [node];
    while (pending.length > 0) {
        const current = pending.pop()!;
        switch (current.kind) {
            case "negate":
            case "not":
                pending.push(current.operand);
                break;
            case "binary": {
                const sides = [[current.left, current.right], [current.right, current.left]] as const;
                sides.forEach(([side, other]) => {
                    const name = nameIn(side, args);
                    if (name !== undefined && (current.operator === "==" || current.operator === "!=") && other.kind === "text") {
                        found.add(name);
                    }
                });
                pending.push(current.left, current.right);
                break;
            }
            case "call": {
                const key = current.name === "lookup" ? nameIn(current.args[0]!, args) : undefined;
                const keys = current.args[1];
                if (key !== undefined && keys?.kind === "list" && keys.items.some(item => item.kind === "text")) {
                    found.add(key);
                }
                pending.push(...current.args);
                break;
            }
            case "list":
                pending.push(...current.items);
                break;
        }
    }
    return found;
}
