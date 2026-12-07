export const IN_RADIANS = " * Math.PI / 180";

export const IN_DEGREES = " * 180 / Math.PI";

/** A function a document's expressions compute differently from JavaScript's `Math`. */
export type MathHelper = "sin" | "cos" | "tan" | "asin" | "acos" | "round" | "lookup";

const MATH_ORDER: readonly MathHelper[] = ["sin", "cos", "tan", "asin", "acos", "round", "lookup"];

const EXACT_TABLE = "[[0, 0], [30, 0.5], [45, Math.SQRT1_2], [60, Math.sqrt(3) / 2], [90, 1]]";

const INVERSE_TABLE = "[[0, 0], [0.5, 30], [Math.SQRT1_2, 45], [Math.sqrt(3) / 2, 60], [1, 90]]";

interface MathHelperCode {
    name: string;
    uses?: MathHelper;
    code: (names: ReadonlyMap<MathHelper, string>) => string;
}

export const MATH_HELPERS: Record<MathHelper, MathHelperCode> = {
    sin: {
        name: "sinDegrees",
        code: () => [
            "(degrees: number): number => {",
            "    const angle = ((degrees % 360) + 360) % 360 + 0;",
            "    const quarter = angle <= 90 ? angle : angle <= 180 ? 180 - angle : angle <= 270 ? angle - 180 : 360 - angle;",
            `    const exact = ${EXACT_TABLE}.find(([at]) => at === quarter);`,
            `    return exact === undefined ? Math.sin(angle${IN_RADIANS}) : (angle > 180 ? -exact[1]! : exact[1]!) + 0;`,
            "}",
        ].join("\n"),
    },
    cos: { name: "cosDegrees", uses: "sin", code: names => `(degrees: number): number => ${names.get("sin")!}(degrees + 90)` },
    tan: { name: "tanDegrees", uses: "cos", code: names => `(degrees: number): number => ${names.get("sin")!}(degrees) / ${names.get("cos")!}(degrees)` },
    asin: {
        name: "asinDegrees",
        code: () => [
            "(value: number): number => {",
            `    const exact = ${INVERSE_TABLE}.find(([at]) => at === Math.abs(value));`,
            `    return exact === undefined ? Math.asin(value)${IN_DEGREES} : (value < 0 ? -exact[1]! : exact[1]!) + 0;`,
            "}",
        ].join("\n"),
    },
    acos: {
        name: "acosDegrees",
        code: () => [
            "(value: number): number => {",
            `    const exact = ${INVERSE_TABLE}.find(([at]) => at === Math.abs(value));`,
            `    return exact === undefined ? Math.acos(value)${IN_DEGREES} : value < 0 ? 90 + exact[1]! : 90 - exact[1]!;`,
            "}",
        ].join("\n"),
    },
    round: { name: "roundHalfAway", code: () => "(value: number): number => Math.sign(value) * Math.round(Math.abs(value)) + 0" },
    lookup: {
        name: "lookupIn",
        code: () => [
            "<T extends number | string>(key: number | string, keys: readonly (number | string)[], values: readonly (T | (() => T))[], mode = \"step\"): T => {",
            "    const valueAt = (index: number): T => {",
            "        const value = values[index]!;",
            "        return typeof value === \"function\" ? value() : value;",
            "    };",
            "    if (typeof key === \"string\") {",
            "        const index = keys.indexOf(key);",
            "        if (index === -1) {",
            "            throw new Error(`lookup() has no key '${key}'`);",
            "        }",
            "        return valueAt(index);",
            "    }",
            "    const below = keys.reduce<number>((found, each, index) => (each as number) <= key ? index : found, -1);",
            "    if (below === -1 || (mode === \"linear\" && key > (keys[keys.length - 1] as number))) {",
            "        throw new Error(`lookup() has no key around ${key}`);",
            "    }",
            "    if (mode !== \"linear\" || key === keys[below]) {",
            "        return valueAt(below);",
            "    }",
            "    const t = bitbybit.math.inverseLerp({ start: keys[below] as number, end: keys[below + 1] as number, value: key });",
            "    return bitbybit.math.lerp({ start: valueAt(below) as number, end: valueAt(below + 1) as number, t }) as T;",
            "}",
        ].join("\n"),
    },
};

/** The names the maths helpers are written under when nothing else holds them. */
export const MATH_HELPER_NAMES: ReadonlySet<string> = new Set(Object.values(MATH_HELPERS).map(helper => helper.name));

/** The declarations of the maths helpers `names` gives names, in an order where each follows those it calls. */
export function mathHelperDeclarations(names: ReadonlyMap<MathHelper, string>): string[] {
    return [...names].sort(([a], [b]) => MATH_ORDER.indexOf(a) - MATH_ORDER.indexOf(b)).map(([kind, name]) => `const ${name} = ${MATH_HELPERS[kind].code(names)};`);
}

/** Whether a helper calls another, which must then be declared too. */
export function mathHelperUses(kind: MathHelper): MathHelper | undefined {
    return MATH_HELPERS[kind].uses;
}
