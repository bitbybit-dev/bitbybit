/** The value of an expression: a number, or text from a text or choice parameter or a quoted literal. */
export type ExpressionValue = number | string;

export type BinaryOperator = "+" | "-" | "*" | "/" | "^" | "<" | "<=" | ">" | ">=" | "==" | "!=" | "&&" | "||";

/** A parsed expression: a tree of numbers, text, names, operators, function calls and `lookup()`'s lists. */
export type ExpressionNode =
    | { kind: "number"; value: number }
    | { kind: "text"; value: string }
    | { kind: "name"; name: string }
    | { kind: "negate"; operand: ExpressionNode }
    | { kind: "not"; operand: ExpressionNode }
    | { kind: "binary"; operator: BinaryOperator; left: ExpressionNode; right: ExpressionNode }
    | CallNode
    | ListNode;

/** A function call in an expression: its name and the expressions it gives as values. */
export interface CallNode {
    kind: "call";
    name: string;
    args: ExpressionNode[];
}

/** A list `[a, b, c]`, which only `lookup()` takes as its keys and values. */
export interface ListNode {
    kind: "list";
    items: ExpressionNode[];
}

export type Token =
    | { kind: "number"; value: number; at: number }
    | { kind: "text"; value: string; at: number }
    | { kind: "name"; value: string; at: number }
    | { kind: "symbol"; value: string; at: number };

export interface LeastArity {
    atLeast: number;
}

export interface ExpressionFunction {
    arity: number | LeastArity;
    apply: (...values: number[]) => number | string;
}

/** A function a document declares: the names of its arguments and the tree of the expression over them. */
export interface DocumentFunction {
    args: readonly string[];
    tree: ExpressionNode;
}

/** A document's functions by name. */
export type DocumentFunctions = ReadonlyMap<string, DocumentFunction>;

/** How many more calls of a document's functions one value may make, shared by every call it makes. */
export interface CallBudget {
    left: number;
}

export interface Scope {
    values: ReadonlyMap<string, ExpressionValue>;
    functions: DocumentFunctions | undefined;
    calls: number;
    budget: CallBudget;
}
