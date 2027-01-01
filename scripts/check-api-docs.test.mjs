import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import ts from "typescript";
import { ROOT } from "./lib/surface.mjs";

const INPUTS_FILE = path.join(ROOT, "packages/dev/fixture/lib/api/inputs/fixture-inputs.ts");
const OTHER_INPUTS_FILE = path.join(ROOT, "packages/dev/fixture/lib/api/inputs/other-inputs.ts");
const LIB_FILE = path.join(ROOT, "packages/dev/fixture/lib/api/services/fixture.ts");

let instances = 0;
const freshAudit = () => import(`./check-api-docs.mjs?instance=${++instances}`);

const sourceOf = (file, text) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);

const auditOf = async (inputs, lib = "", notLengths = new Set()) => {
    const audit = await freshAudit();
    audit.collectInputs([sourceOf(INPUTS_FILE, inputs)], [sourceOf(LIB_FILE, lib)]);
    audit.checkDtos(notLengths);
    return audit;
};

const auditOfFiles = async (inputsByFile, lib = "") => {
    const audit = await freshAudit();
    audit.collectInputs(inputsByFile.map(([file, text]) => sourceOf(file, text)), [sourceOf(LIB_FILE, lib)]);
    audit.checkDtos();
    return audit;
};

const reported = (audit, rule) => audit.findings.filter((f) => f.rule === rule).map((f) => `${f.path}: ${f.message}`);

const boxWith = (property) => `export class BoxDto {\n${property}\n}\n`;

const takingBox = "export function makeBox(inputs: BoxDto): number { return 0; }\n";

describe("default-needs-initializer", () => {
    it("should report a default value only the JSDoc holds", async () => {
        // Arrange
        const tagOnly = boxWith("    /**\n     * Width in model units.\n     * @default 1\n     */\n    width?: number | undefined;");

        // Act
        const audit = await auditOf(tagOnly);

        // Assert
        assert.deepEqual(reported(audit, "default-needs-initializer"), ["BoxDto.width: @default 1 but no initializer, so `new BoxDto()` leaves it unset"]);
    });

    it("should stay silent on an initialized default and on @default undefined", async () => {
        // Arrange
        const spelledRight = boxWith("    /**\n     * @default 1\n     */\n    width?: number | undefined = 1;\n    /**\n     * @default undefined\n     * @optional true\n     */\n    depth?: number | undefined;");

        // Act
        const audit = await auditOf(spelledRight);

        // Assert
        assert.deepEqual(reported(audit, "default-needs-initializer"), []);
    });
});

describe("default-tag-missing", () => {
    it("should report an initializer no @default repeats", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * Width in model units.\n     */\n    width?: number | undefined = 1;"));

        // Assert
        assert.deepEqual(reported(audit, "default-tag-missing"), ["BoxDto.width: initialized to 1 but no @default says so"]);
    });

    it("should stay silent when @default repeats the initializer, and on a property with neither", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default 1\n     */\n    width?: number | undefined = 1;\n    /**\n     * The shape to box.\n     */\n    shape!: number;"));

        // Assert
        assert.deepEqual(reported(audit, "default-tag-missing"), []);
    });
});

describe("required-spelling", () => {
    it("should report a property that is neither initialized, optional nor definitely assigned", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * The shape to box.\n     */\n    shape: number;"));

        // Assert
        assert.deepEqual(reported(audit, "required-spelling"), ["BoxDto.shape: neither initialized nor optional, so it is required: spell it `name!: T;`"]);
    });

    it("should stay silent on the definite assignment spelling", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * The shape to box.\n     */\n    shape!: number;"));

        // Assert
        assert.deepEqual(reported(audit, "required-spelling"), []);
    });
});

describe("optional-spelling", () => {
    it("should report an optional property whose type leaves out undefined", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default undefined\n     * @optional true\n     */\n    indexes?: number[];"));

        // Assert
        assert.deepEqual(reported(audit, "optional-spelling"), ["BoxDto.indexes: spelled with `?` but its type does not say `| undefined`"]);
    });

    it("should stay silent when the type says undefined, and on a required property", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default undefined\n     * @optional true\n     */\n    indexes?: number[] | undefined;\n    /**\n     * The shape to box.\n     */\n    shape!: number;"));

        // Assert
        assert.deepEqual(reported(audit, "optional-spelling"), []);
    });

    it("should read undefined only as a member of the outer union, in any position", async () => {
        // Arrange
        const tagged = (name, type) => `    /**\n     * @default undefined\n     * @optional true\n     */\n    ${name}?: ${type};`;
        const spellings = boxWith([tagged("inner", "Array<number | undefined>"), tagged("listed", "(number | undefined)[]"), tagged("first", "undefined | number[]"), tagged("wrapped", "(number[] | undefined)")].join("\n"));

        // Act
        const audit = await auditOf(spellings);

        // Assert
        assert.deepEqual(reported(audit, "optional-spelling"), [
            "BoxDto.inner: spelled with `?` but its type does not say `| undefined`",
            "BoxDto.listed: spelled with `?` but its type does not say `| undefined`",
        ]);
    });
});

describe("optional-with-default", () => {
    it("should report @optional true beside a default", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default 1\n     * @optional true\n     */\n    width?: number | undefined = 1;"));

        // Assert
        assert.deepEqual(reported(audit, "optional-with-default"), ["BoxDto.width: @optional true on a property with a default; a default already makes it optional"]);
    });

    it("should stay silent on a default without @optional, and on @optional without a default", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default 1\n     */\n    width?: number | undefined = 1;\n    /**\n     * @default undefined\n     * @optional true\n     */\n    indexes?: number[] | undefined;"));

        // Assert
        assert.deepEqual(reported(audit, "optional-with-default"), []);
    });
});

describe("optional-mismatch", () => {
    it("should report an optional property with neither @optional true nor a default value", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default undefined\n     */\n    indexes?: number[] | undefined;"));

        // Assert
        assert.deepEqual(reported(audit, "optional-mismatch"), ["BoxDto.indexes: spelled with `?` but has neither @optional true nor a @default value, so a node gates on it while a script may omit it"]);
    });
});

describe("exclusive-without-bound", () => {
    it("should report exclusiveMinimum with no minimum", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default 1\n     * @exclusiveMinimum true\n     */\n    width?: number | undefined = 1;"));

        // Assert
        assert.deepEqual(reported(audit, "exclusive-without-bound"), ["BoxDto.width: @exclusiveMinimum needs a finite @minimum beside it to make exclusive"]);
    });

    it("should report an exclusive bound that is infinite", async () => {
        // Arrange
        const infinite = boxWith("    /**\n     * @default 1\n     * @minimum -Infinity\n     * @maximum Infinity\n     * @exclusiveMinimum true\n     * @exclusiveMaximum true\n     */\n    width?: number | undefined = 1;");

        // Act
        const audit = await auditOf(infinite);

        // Assert
        assert.deepEqual(reported(audit, "exclusive-without-bound"), [
            "BoxDto.width: @exclusiveMinimum needs a finite @minimum beside it to make exclusive",
            "BoxDto.width: @exclusiveMaximum needs a finite @maximum beside it to make exclusive",
        ]);
    });

    it("should stay silent on an exclusive flag set to false", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default 1\n     * @exclusiveMinimum false\n     * @exclusiveMaximum false\n     */\n    width?: number | undefined = 1;"));

        // Assert
        assert.deepEqual(reported(audit, "exclusive-without-bound"), []);
    });

    it("should stay silent when each exclusive flag has a finite bound", async () => {
        // Arrange
        const bounded = boxWith("    /**\n     * @default 0.5\n     * @minimum 0\n     * @maximum 1\n     * @exclusiveMinimum true\n     * @exclusiveMaximum true\n     */\n    width?: number | undefined = 0.5;");

        // Act
        const audit = await auditOf(bounded);

        // Assert
        assert.deepEqual(reported(audit, "exclusive-without-bound"), []);
    });
});

describe("lengths in a unit", () => {
    const unit = "    /**\n     * @default metre\n     */\n    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.metre;";
    const usualUnit = "    /**\n     * @default undefined\n     * @optional true\n     * @usual millimetre\n     */\n    unit?: Base.unitOfLengthEnum | undefined;";
    const tagged = (tags, { type = "number", text = "The width, in `unit`.", initializer = " = 1" } = {}) => `    /**\n     * ${text}\n${["@default 1", ...tags].map((tag) => `     * ${tag}\n`).join("")}     */\n    width?: ${type} | undefined${initializer};`;
    const lengthIn = (name, type) => tagged([`@lengthIn ${name}`.trim()], { type });
    const messagesOf = async (rule, ...bodies) => (await Promise.all(bodies.map((body) => auditOf(boxWith(body))))).flatMap((audit) => reported(audit, rule));

    it("should report a length whose unit is no property of the class, or one of another type", async () => {
        // Act
        const messages = await messagesOf("length-in-unknown", lengthIn("unit"), `${lengthIn("depth").replace("`unit`", "`depth`")}\n    depth!: number;`);

        // Assert
        assert.deepEqual(messages, ["unit", "depth"].map((name) => `BoxDto.width: @lengthIn ${name} names no property of the class that holds a unit of length`));
    });

    it("should report a tag on what holds no length, a second tag, and a text that does not name the unit", async () => {
        // Arrange
        const wrong = [lengthIn("unit", "string"), lengthIn("unit", "Base.colorEnum"), tagged(["@lengthIn", "@lengthIn unit"]), tagged(["@lengthIn unit"], { text: "The width." })];

        // Act
        const messages = await messagesOf("length-in-unknown", ...wrong.map((property) => `${property}\n${unit}`));

        // Assert
        assert.deepEqual(messages, [
            "BoxDto.width: @lengthIn on a property of type string | undefined, which holds no length",
            "BoxDto.width: @lengthIn on a property of type Base.colorEnum | undefined, which holds no length",
            "BoxDto.width: says @lengthIn more than once",
            "BoxDto.width: is a length in `unit`, and its text does not say so",
        ]);
    });

    it("should report a bound that is another size in another unit, and take 0 and Infinity", async () => {
        // Arrange
        const bounded = (...tags) => `${tagged(["@lengthIn unit", ...tags])}\n${unit}`;

        // Act
        const messages = await messagesOf("length-in-unknown", bounded("@minimum 0.5", "@maximum 10"), bounded("@minimum 0", "@maximum Infinity"), bounded("@minimum -Infinity", "@maximum 0"));

        // Assert
        assert.deepEqual(messages, ["@minimum 0.5", "@maximum 10"].map((bound) => `BoxDto.width: is a length in \`unit\` with ${bound}, which is another size in every unit`));
    });

    it("should take numbers, points, frames and parts, with the unit in the class or in a parent", async () => {
        // Arrange
        const shared = `export abstract class SizedSharedDto {\n${unit}\n}\nexport class SmallBoxDto extends SizedSharedDto {\n${lengthIn("unit")}\n}\n`;
        const types = ["number", "Base.Point3", "Base.Frame", "number[]", "LegDto[]"];

        // Act
        const audits = await Promise.all([...types.map((type) => auditOf(boxWith(`${lengthIn("", type)}\n${unit}`))), auditOf(boxWith(`${lengthIn("unit")}\n${unit}`)), auditOf(shared)]);

        // Assert
        assert.deepEqual(audits.flatMap((audit) => [...reported(audit, "length-in-unknown"), ...reported(audit, "length-untold")]), []);
    });

    it("should report a number, a point or a frame beside a unit that says nothing of itself, and leave words and choices alone", async () => {
        // Arrange
        const silent = ["number", "Base.Point3[]", "Base.Frame", "string", "Base.colorEnum"].map((type) => `${tagged([], { type })}\n${unit}`);

        // Act
        const messages = await messagesOf("length-untold", ...silent, tagged([]));

        // Assert
        assert.equal(messages.length, 3);
        assert.match(messages[0], /^BoxDto\.width: stands beside a unit without saying whether it is a length in it/);
    });

    it("should report a point or a frame that says nothing beside a length in model units, and leave a number alone, which may be an angle or a count", async () => {
        // Arrange
        const origin = "    /**\n     * Where it stands.\n     * @default undefined\n     * @lengthIn\n     */\n    origin!: Base.Point3;";
        const beside = ["Base.Point3", "Base.Frame[]", "Base.Vector3", "number"].map((type) => `${tagged([], { type })}\n${origin}`);

        // Act
        const messages = await messagesOf("length-untold", ...beside, tagged([], { type: "Base.Point3" }));

        // Assert
        assert.deepEqual(messages.map((message) => message.split(": tag")[0]), Array(2).fill("BoxDto.width: stands beside another length without saying whether it is one"));
    });

    it("should report one inherited number once, however many classes put a unit beside it", async () => {
        // Arrange
        const shared = `export abstract class PlainDto {\n${tagged([])}\n}\nexport class RedDto extends PlainDto {\n${unit}\n}\nexport class BlueDto extends PlainDto {\n${unit}\n}\n`;

        // Act
        const audit = await auditOf(shared);

        // Assert
        assert.deepEqual(reported(audit, "length-untold").map((message) => message.split(":")[0]), ["PlainDto.width"]);
    });

    it("should take the reason given for a property or for a whole class, and report a reason nothing needs", async () => {
        // Arrange
        const box = `export namespace Fixture {\n${boxWith(`${tagged([])}\n${unit}`)}}\n`;

        // Act
        const audits = await Promise.all([["Fixture.BoxDto.width"], ["Fixture.BoxDto"], ["Fixture.BoxDto.width", "Fixture.BoxDto.height"]].map((names) => auditOf(box, "", new Set(names))));

        // Assert
        assert.deepEqual(audits.flatMap((audit) => reported(audit, "length-untold")), []);
        assert.deepEqual(audits.flatMap((audit) => reported(audit, "stale-length-reason")), ["Fixture.BoxDto.height: has a reason that is no longer needed; remove it"]);
    });

    it("should report a default told in words alone, and take one told with @usual", async () => {
        // Arrange
        const words = { text: "The width, in `unit`. Left out, 200 mm.", initializer: "" };
        const told = tagged(["@lengthIn unit", "@usual 200"], words);

        // Act
        const messages = await messagesOf("default-in-words", tagged(["@lengthIn unit"], words), tagged([], { text: "Left out, 0.15 for an oval.", initializer: "" }), `${told}\n${usualUnit}`);

        // Assert
        assert.deepEqual(messages, ["BoxDto.width: tells its default in words alone: make it the initializer, or say it with @usual when another property decides its unit"]);
    });

    it("should report a usual size beside a default, or without a unit that says what it is in", async () => {
        // Arrange
        const usual = tagged(["@lengthIn unit", "@usual 200"], { initializer: "" });

        // Act
        const messages = await messagesOf("default-in-words", `${tagged(["@lengthIn unit", "@usual 200"])}\n${usualUnit}`, `${usual}\n${unit}`, tagged(["@usual 200"], { initializer: "" }));

        // Assert
        assert.deepEqual(messages, [
            "BoxDto.width: has both a default and an @usual value; the default alone says it",
            "BoxDto.width: has an @usual value, but no @lengthIn naming a unit that has one too",
            "BoxDto.width: has an @usual value, but no @lengthIn naming a unit that has one too",
        ]);
    });
});

describe("defaulted-spelling", () => {
    it("should report a default without ? on a class a method takes", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default 1\n     */\n    width = 1;"), takingBox);

        // Assert
        assert.deepEqual(reported(audit, "defaulted-spelling"), ["BoxDto.width: has a default but is not spelled with `?`, so an object literal must still pass it"]);
    });

    it("should stay silent on a class no method takes", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default 1\n     */\n    width = 1;"));

        // Assert
        assert.deepEqual(reported(audit, "defaulted-spelling"), []);
    });

    it("should stay silent on the ? spelling and on a constant tag", async () => {
        // Arrange
        const spelledRight = boxWith("    /**\n     * @default 1\n     */\n    width?: number | undefined = 1;\n    /**\n     * @default box\n     */\n    type = \"box\" as const;");

        // Act
        const audit = await auditOf(spelledRight, takingBox);

        // Assert
        assert.deepEqual(reported(audit, "defaulted-spelling"), []);
    });

    it("should hold a class held by a property of a taken class", async () => {
        // Arrange
        const holderAndInner = "export class HolderDto {\n    /**\n     * @default undefined\n     */\n    inner!: InnerDto;\n}\nexport class InnerDto {\n    /**\n     * @default 1\n     */\n    size = 1;\n}\n";

        // Act
        const audit = await auditOf(holderAndInner, "export function hold(inputs: HolderDto): void { return; }\n");

        // Assert
        assert.deepEqual(reported(audit, "defaulted-spelling"), ["InnerDto.size: has a default but is not spelled with `?`, so an object literal must still pass it"]);
    });

    it("should hold the parent of a taken class", async () => {
        // Arrange
        const sharedParent = "export abstract class BoxSharedDto {\n    /**\n     * @default 1\n     */\n    width = 1;\n}\nexport class BoxDto extends BoxSharedDto {\n    /**\n     * @default 1\n     */\n    depth?: number | undefined = 1;\n}\n";

        // Act
        const audit = await auditOf(sharedParent, takingBox);

        // Assert
        assert.deepEqual(reported(audit, "defaulted-spelling"), ["BoxSharedDto.width: has a default but is not spelled with `?`, so an object literal must still pass it"]);
    });

    it("should hold the parent of a taken class that declares no property of its own", async () => {
        // Arrange
        const emptySubclass = "export abstract class BoxSharedDto {\n    /**\n     * @default 1\n     */\n    width = 1;\n}\nexport class BoxDto extends BoxSharedDto {\n}\n";

        // Act
        const audit = await auditOf(emptySubclass, takingBox);

        // Assert
        assert.deepEqual(reported(audit, "defaulted-spelling"), ["BoxSharedDto.width: has a default but is not spelled with `?`, so an object literal must still pass it"]);
    });
});

describe("taken classes", () => {
    it("should take a class named anywhere in a parameter type, a parent and a held class", async () => {
        // Arrange
        const inputs = "export abstract class BoxSharedDto {\n    width?: number | undefined = 1;\n}\nexport class BoxDto extends BoxSharedDto {\n    inner!: InnerDto;\n}\nexport class InnerDto {\n    size?: number | undefined = 1;\n}\nexport class ListDto {\n    items!: number[];\n}\nexport class UnusedDto {\n    flag?: boolean | undefined = true;\n}\n";

        // Act
        const audit = await auditOf(inputs, "export function run(a: Promise<BoxDto>, b: Inputs.Fixture.ListDto[]): void { return; }\n");

        // Assert
        assert.deepEqual([...audit.takenClasses].sort(), ["BoxDto", "BoxSharedDto", "InnerDto", "ListDto"]);
    });

    it("should take the classes a type alias names, in a parameter and in a property", async () => {
        // Arrange
        const inputs = "export class LineSegment {\n    size?: number | undefined = 1;\n}\nexport class CurveSegment {\n    bend = 1;\n}\nexport type Segment = LineSegment | Nested;\nexport type Nested = CurveSegment | Segment;\nexport class PathDto {\n    segments!: Segment[];\n}\nexport class DirectSegment {\n    size = 1;\n}\nexport type Direct = DirectSegment;\n";

        // Act
        const audit = await auditOf(inputs, "export function draw(a: PathDto, b: Direct): void { return; }\n");

        // Assert
        assert.deepEqual({ taken: [...audit.takenClasses].sort(), spelling: reported(audit, "defaulted-spelling") }, {
            taken: ["CurveSegment", "DirectSegment", "LineSegment", "PathDto"],
            spelling: ["CurveSegment.bend: has a default but is not spelled with `?`, so an object literal must still pass it", "DirectSegment.size: has a default but is not spelled with `?`, so an object literal must still pass it"],
        });
    });
});

describe("ctor-param-required", () => {
    it("should report only a parameter that is neither optional, defaulted nor rest", async () => {
        // Arrange
        const constructorOfFour = "export class BoxDto {\n    constructor(width: number, depth?: number, height = 1, ...rest: number[]) {\n        this.width = width;\n        if (depth !== undefined) { this.depth = depth; }\n        this.height = height;\n        this.rest = rest;\n    }\n    width!: number;\n    depth?: number | undefined;\n    height?: number | undefined = 1;\n    rest?: number[] | undefined;\n}\n";

        // Act
        const audit = await auditOf(constructorOfFour);

        // Assert
        assert.deepEqual(reported(audit, "ctor-param-required"), ["BoxDto: constructor parameter \"width\" is required, so `new BoxDto()` - the DTO with its defaults - does not type-check"]);
    });
});

describe("ctor-param-property", () => {
    it("should refuse a constructor parameter that declares a property", async () => {
        // Arrange
        const parameterProperty = "export class BoxDto {\n    constructor(public width: number = 1, readonly depth?: number) {\n    }\n}\n";

        // Act
        const audit = await auditOf(parameterProperty);

        // Assert
        assert.deepEqual([...reported(audit, "ctor-param-property"), ...reported(audit, "ctor-param-required"), ...reported(audit, "ctor-param-mismatch")], [
            "BoxDto: constructor parameter \"width\" declares a property, which the spelling, default and constructor rules do not see; declare it in the class body and assign it",
            "BoxDto: constructor parameter \"depth\" declares a property, which the spelling, default and constructor rules do not see; declare it in the class body and assign it",
        ]);
    });
});

describe("ctor-param-mismatch", () => {
    it("should report a parameter never stored, stored under another name, or stored on an undeclared property", async () => {
        // Arrange
        const miswired = "export class BoxDto {\n    constructor(width?: number, colour?: number, size?: number, unused?: number) {\n        if (width !== undefined) { this.width = width; }\n        if (colour !== undefined) { this.color = colour; }\n        if (size !== undefined) { this.size = size; }\n    }\n    width?: number | undefined = 1;\n    color?: number | undefined = 1;\n}\n";

        // Act
        const audit = await auditOf(miswired);

        // Assert
        assert.deepEqual(reported(audit, "ctor-param-mismatch"), [
            "BoxDto: constructor parameter \"colour\" is stored as \"color\"",
            "BoxDto: constructor parameter \"size\" is stored on a property the class does not declare",
            "BoxDto: constructor parameter \"unused\" is never stored on the instance",
        ]);
    });

    it("should accept a parameter stored on a property a parent or grandparent declares, or passed to super", async () => {
        // Arrange
        const threeLevels = "export abstract class RootSharedDto {\n    tolerance?: number | undefined = 0.1;\n}\nexport abstract class BoxSharedDto extends RootSharedDto {\n    width?: number | undefined = 1;\n}\nexport class BoxDto extends BoxSharedDto {\n    constructor(depth?: number, width?: number, tolerance?: number, passed?: number) {\n        super(passed);\n        if (depth !== undefined) { this.depth = depth; }\n        if (width !== undefined) { this.width = width; }\n        if (tolerance !== undefined) { this.tolerance = tolerance; }\n    }\n    depth?: number | undefined = 1;\n}\n";

        // Act
        const audit = await auditOf(threeLevels);

        // Assert
        assert.deepEqual(reported(audit, "ctor-param-mismatch"), []);
    });
});

describe("parentOf", () => {
    it("should find the parent in the subclass's own file before a class of that name elsewhere", async () => {
        // Arrange
        const elsewhere = [OTHER_INPUTS_FILE, "export abstract class ShapeSharedDto {\n    other?: number | undefined = 1;\n}\n"];
        const sameFile = [INPUTS_FILE, "export abstract class ShapeSharedDto {\n    width?: number | undefined = 1;\n}\nexport class ShapeDto extends ShapeSharedDto {\n    depth?: number | undefined = 1;\n}\n"];

        // Act
        const audit = await auditOfFiles([elsewhere, sameFile]);
        const shape = audit.dtos.find((d) => d.name === "ShapeDto");

        // Assert
        assert.deepEqual(audit.inheritedPropNames(shape), ["width"]);
    });

    it("should find a qualified parent in the namespace its qualifier names, in another file", async () => {
        // Arrange
        const parentFile = [OTHER_INPUTS_FILE, "export namespace Base {\n    export abstract class ShapeSharedDto {\n        other?: number | undefined = 1;\n    }\n}\nexport namespace Other {\n    export abstract class ShapeSharedDto {\n        decoy?: number | undefined = 1;\n    }\n}\n"];
        const childFile = [INPUTS_FILE, "export class ShapeDto extends Base.ShapeSharedDto {\n    depth?: number | undefined = 1;\n}\nexport class LooseDto extends NotAnInputsDto {\n    size?: number | undefined = 1;\n}\n"];

        // Act
        const audit = await auditOfFiles([parentFile, childFile]);
        const shape = audit.dtos.find((d) => d.name === "ShapeDto");
        const loose = audit.dtos.find((d) => d.name === "LooseDto");

        // Assert
        assert.deepEqual({ shape: audit.inheritedPropNames(shape), loose: audit.parentOf.has(loose) }, { shape: ["other"], loose: false });
    });

    it("should find a parent of the same package before one of another package", async () => {
        // Arrange
        const otherPackage = [path.join(ROOT, "packages/dev/other/lib/api/inputs/other-inputs.ts"), "export namespace Base {\n    export abstract class ShapeSharedDto {\n        far?: number | undefined = 1;\n    }\n}\n"];
        const samePackage = [OTHER_INPUTS_FILE, "export namespace Base {\n    export abstract class ShapeSharedDto {\n        near?: number | undefined = 1;\n    }\n}\n"];
        const childFile = [INPUTS_FILE, "export class ShapeDto extends Base.ShapeSharedDto {\n    depth?: number | undefined = 1;\n}\n"];

        // Act
        const audit = await auditOfFiles([otherPackage, samePackage, childFile]);

        // Assert
        assert.deepEqual(audit.inheritedPropNames(audit.dtos.find((d) => d.name === "ShapeDto")), ["near"]);
    });

    it("should refuse a parent two classes at the same distance could be", async () => {
        // Arrange
        const first = [path.join(ROOT, "packages/dev/one/lib/api/inputs/one-inputs.ts"), "export namespace Base {\n    export abstract class ShapeSharedDto {\n        a?: number | undefined = 1;\n    }\n}\n"];
        const second = [path.join(ROOT, "packages/dev/two/lib/api/inputs/two-inputs.ts"), "export namespace Base {\n    export abstract class ShapeSharedDto {\n        b?: number | undefined = 1;\n    }\n}\n"];
        const childFile = [INPUTS_FILE, "export class ShapeDto extends Base.ShapeSharedDto {\n    depth?: number | undefined = 1;\n}\n"];

        // Act
        const audit = auditOfFiles([first, second, childFile]);

        // Assert
        await assert.rejects(audit, { message: "packages/dev/fixture/lib/api/inputs/fixture-inputs.ts: ShapeDto extends Base.ShapeSharedDto, which names 2 classes as near as each other (packages/dev/one/lib/api/inputs/one-inputs.ts, packages/dev/two/lib/api/inputs/two-inputs.ts)" });
    });
});

describe("DTO property counts", () => {
    it("should count a DTO's own and inherited properties, leaving out shapes and kernel handles", async () => {
        // Arrange
        const sharedAndOwn = "export abstract class CountSharedDto {\n    size?: number | undefined = 1;\n    shape!: TopoDSShapePointer;\n}\nexport class CountDto extends CountSharedDto {\n    count?: number | undefined = 1;\n    entity!: JSCADEntity;\n}\n";

        // Act
        const audit = await auditOf(sharedAndOwn);

        // Assert
        assert.deepEqual({ shared: audit.dtoPropCount.get(`${INPUTS_FILE}#CountSharedDto`), counted: audit.dtoPropCount.get(`${INPUTS_FILE}#CountDto`) }, { shared: 1, counted: 2 });
    });

    it("should count the properties of every ancestor", async () => {
        // Arrange
        const threeLevels = "export abstract class RootSharedDto {\n    tolerance?: number | undefined = 0.1;\n}\nexport abstract class BoxSharedDto extends RootSharedDto {\n    width?: number | undefined = 1;\n}\nexport class BoxDto extends BoxSharedDto {\n    depth?: number | undefined = 1;\n}\n";

        // Act
        const audit = await auditOf(threeLevels);

        // Assert
        assert.equal(audit.dtoPropCount.get(`${INPUTS_FILE}#BoxDto`), 3);
    });

    it("should ask a method whose DTO counts two properties with the inherited one for an example", async () => {
        // Arrange
        const sharedAndOwn = "export abstract class BoxSharedDto {\n    width?: number | undefined = 1;\n}\nexport class BoxDto extends BoxSharedDto {\n    depth?: number | undefined = 1;\n}\n";
        const service = sourceOf(LIB_FILE, "export class Shapes {\n    /**\n     * Creates a box solid with its sides parallel to the axes.\n     * @param inputs - Box size\n     * @returns A new solid\n     */\n    box(inputs: BoxDto): number { return 0; }\n}\n");
        const member = service.statements[0].members[0];
        const audit = await auditOf(sharedAndOwn);

        // Act
        audit.checkMethod({ kind: "M", file: LIB_FILE, line: 7, path: "shapes.box", name: "box", className: "Shapes", doc: audit.docOf(member), params: ["inputs"], returns: "number", dtoName: "BoxDto", blocks: 1, dtoProps: audit.dtoPropCount.get(`${INPUTS_FILE}#BoxDto`) });

        // Assert
        assert.deepEqual(reported(audit, "missing-example"), ["shapes.box: takes 2 properties and has no @example"]);
    });

    it("should count a DTO name two packages declare apart, and give a method the one its namespace and package reach", async () => {
        // Arrange
        const baseFile = [path.join(ROOT, "packages/dev/base/lib/api/inputs/text-inputs.ts"), "export namespace Text {\n    export class TextDto {\n        text?: string | undefined = \"\";\n    }\n}\n"];
        const jscadFile = [path.join(ROOT, "packages/dev/jscad/lib/api/inputs/jscad-text-inputs.ts"), "export namespace JSCAD {\n    export class TextDto {\n        text?: string | undefined = \"\";\n        height?: number | undefined = 1;\n        width?: number | undefined = 1;\n    }\n}\n"];
        const audit = await auditOfFiles([baseFile, jscadFile]);
        const methodIn = (pkg, dtoNamespace) => ({ file: path.join(ROOT, `packages/dev/${pkg}/lib/api/services/text.ts`), dtoName: "TextDto", dtoNamespace });

        // Act
        const counts = [audit.dtoPropsOf(methodIn("base", "Text")), audit.dtoPropsOf(methodIn("jscad", "JSCAD")), audit.dtoPropsOf(methodIn("jscad", undefined)), audit.dtoPropsOf(methodIn("base", "JSCAD"))];

        // Assert
        assert.deepEqual(counts, [1, 3, 3, 3]);
    });
});

describe("pair-parity", () => {
    it("should report a property a singular and its plural in one file declare differently", async () => {
        // Arrange
        const pair = "export class SphereDto {\n    /**\n     * @default 1\n     * @minimum 0\n     */\n    radius?: number | undefined = 1;\n    /**\n     * @default 0\n     */\n    offset?: number | undefined = 0;\n}\nexport class SphereCentersDto {\n    /**\n     * @default 2\n     * @minimum 0\n     */\n    radius?: number | undefined = 2;\n    /**\n     * @default 0\n     */\n    offset?: number | undefined = 0;\n}\n";

        // Act
        const audit = await auditOf(pair);

        // Assert
        assert.deepEqual(reported(audit, "pair-parity"), ["SphereCentersDto.radius: differs from SphereDto.radius in default"]);
    });

    it("should pair a singular with its plural in s, es and Shapes", async () => {
        // Arrange
        const plurals = "export class BoxDto {\n    /**\n     * @minimum 0\n     */\n    width?: number | undefined = 1;\n}\nexport class BoxesDto {\n    /**\n     * @minimum 1\n     */\n    width?: number | undefined = 1;\n}\nexport class DrawDto {\n    /**\n     * @default 1\n     */\n    size?: number | undefined = 1;\n}\nexport class DrawsDto {\n    /**\n     * @default 1\n     */\n    size?: number[] | undefined = [1];\n}\nexport class DrawShapesDto {\n    /**\n     * @default 2\n     */\n    size?: number | undefined = 2;\n}\n";

        // Act
        const audit = await auditOf(plurals);

        // Assert
        assert.deepEqual(reported(audit, "pair-parity"), ["BoxesDto.width: differs from BoxDto.width in minimum", "DrawsDto.size: differs from DrawDto.size in type", "DrawShapesDto.size: differs from DrawDto.size in default"]);
    });

    it("should pair a name of several words with the plural of its first and its last word", async () => {
        // Arrange
        const pair = "export class FrameOnCurveAtParamDto {\n    /**\n     * @default perpendicular\n     */\n    kind?: string | undefined = \"perpendicular\";\n}\nexport class FramesOnCurveAtParamsDto {\n    /**\n     * @default rotationMinimizing\n     */\n    kind?: string | undefined = \"rotationMinimizing\";\n}\n";

        // Act
        const audit = await auditOf(pair);

        // Assert
        assert.deepEqual(reported(audit, "pair-parity"), ["FramesOnCurveAtParamsDto.kind: differs from FrameOnCurveAtParamDto.kind in default"]);
    });

    it("should compare a property one of the pair inherits from a concrete parent", async () => {
        // Arrange
        const inherited = "export class RadiusDto {\n    /**\n     * @default 1\n     */\n    radius?: number | undefined = 1;\n}\nexport class SphereDto extends RadiusDto {\n    center!: number[];\n}\nexport class SphereCentersDto {\n    /**\n     * @default 2\n     */\n    radius?: number | undefined = 2;\n}\nexport class CubeDto {\n    /**\n     * @default 3\n     */\n    size?: number | undefined = 3;\n}\nexport class CubeCentersDto extends SizeDto {\n}\nexport class SizeDto {\n    /**\n     * @default 4\n     */\n    size?: number | undefined = 4;\n}\n";

        // Act
        const audit = await auditOf(inherited);

        // Assert
        assert.deepEqual(reported(audit, "pair-parity"), ["SphereCentersDto.radius: differs from SphereDto.radius in default", "SizeDto.size: as CubeCentersDto.size, differs from CubeDto.size in default"]);
    });

    it("should stay silent on a pair in two files and on a pair sharing an abstract parent", async () => {
        // Arrange
        const singular = [OTHER_INPUTS_FILE, "export class SphereDto {\n    /**\n     * @default 1\n     */\n    radius?: number | undefined = 1;\n}\n"];
        const pluralAndShared = [INPUTS_FILE, "export class SphereCentersDto {\n    /**\n     * @default 2\n     */\n    radius?: number | undefined = 2;\n}\nexport abstract class CubeSharedDto {\n    /**\n     * @default 1\n     */\n    size?: number | undefined = 1;\n}\nexport class CubeDto extends CubeSharedDto {\n    center!: number[];\n}\nexport class CubeCentersDto extends CubeSharedDto {\n    centers!: number[][];\n}\n"];

        // Act
        const audit = await auditOfFiles([singular, pluralAndShared]);

        // Assert
        assert.deepEqual(reported(audit, "pair-parity"), []);
    });
});

describe("default-mismatch", () => {
    it("should report a @default that names another value than the initializer", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default 2\n     */\n    width?: number | undefined = 1;"));

        // Assert
        assert.deepEqual(reported(audit, "default-mismatch"), ["BoxDto.width: @default 2 but the initializer is 1"]);
    });

    it("should tell an infinity from its negation", async () => {
        // Act
        const audit = await auditOf(boxWith("    /**\n     * @default Infinity\n     */\n    limit?: number | undefined = -Infinity;"));

        // Assert
        assert.deepEqual(reported(audit, "default-mismatch"), ["BoxDto.limit: @default Infinity but the initializer is -Infinity"]);
    });

    it("should read an enum member initializer by its member name or its value", async () => {
        // Arrange
        const enumDefaults = "export enum directionEnum { up = \"upward\", down = \"downward\" }\nexport class BoxDto {\n    /**\n     * @default up\n     */\n    first?: directionEnum | undefined = directionEnum.up;\n    /**\n     * @default upward\n     */\n    second?: directionEnum | undefined = directionEnum.up;\n    /**\n     * @default down\n     */\n    third?: directionEnum | undefined = directionEnum.up;\n}\n";

        // Act
        const audit = await auditOf(enumDefaults);

        // Assert
        assert.deepEqual(reported(audit, "default-mismatch"), ["BoxDto.third: @default down but the initializer is directionEnum.up"]);
    });

    it("should read an initializer that qualifies its enum by namespace", async () => {
        // Arrange
        const qualified = "export namespace Base {\n    export enum alignEnum { left = \"left\", right = \"right\" }\n}\nexport class BoxDto {\n    /**\n     * @default right\n     */\n    first?: Base.alignEnum | undefined = Base.alignEnum.left;\n    /**\n     * @default left\n     */\n    second?: Base.alignEnum | undefined = Base.alignEnum.left;\n}\n";

        // Act
        const audit = await auditOf(qualified);

        // Assert
        assert.deepEqual(reported(audit, "default-mismatch"), ["BoxDto.first: @default right but the initializer is Base.alignEnum.left"]);
    });

    it("should agree on lists, infinities, escaped line breaks and an unreadable initializer", async () => {
        // Arrange
        const agreeing = boxWith("    /**\n     * @default [0, 0, 1]\n     */\n    direction?: number[] | undefined = [0, 0, 1];\n    /**\n     * @default Infinity\n     */\n    limit?: number | undefined = Infinity;\n    /**\n     * @default a\\nb\n     */\n    text?: string | undefined = \"a\\nb\";\n    /**\n     * @default 7\n     */\n    computed?: number | undefined = compute();");

        // Act
        const audit = await auditOf(agreeing);

        // Assert
        assert.deepEqual(reported(audit, "default-mismatch"), []);
    });
});

const expressionOf = (text) => {
    const sf = sourceOf(INPUTS_FILE, `const value = ${text};`);
    return [sf.statements[0].declarationList.declarations[0].initializer, sf];
};

describe("evaluateInitializer", () => {
    it("should read literals, their negation and the value keywords", async () => {
        // Arrange
        const audit = await freshAudit();
        const read = (text) => audit.evaluateInitializer(...expressionOf(text));

        // Act & Assert
        assert.deepEqual(
            [read("\"text\""), read("`text`"), read("1e-7"), read("-2"), read("-Infinity"), read("true"), read("false"), read("undefined"), read("NaN")],
            ["text", "text", 1e-7, -2, -Infinity, true, false, undefined, NaN],
        );
    });

    it("should read through assertions and parentheses into lists and objects", async () => {
        // Arrange
        const audit = await freshAudit();
        const read = (text) => audit.evaluateInitializer(...expressionOf(text));

        // Act & Assert
        assert.deepEqual([read("1 as number"), read("(2)"), read("[0, 0, 1] satisfies number[]"), read("[1, [2, 3]]"), read("{ \"a\": 1, b: \"x\" }")], [1, 2, [0, 0, 1], [1, [2, 3]], { a: 1, b: "x" }]);
    });

    it("should call anything else unreadable", async () => {
        // Arrange
        const audit = await freshAudit();
        const read = (text) => audit.evaluateInitializer(...expressionOf(text));

        // Act & Assert
        assert.deepEqual(
            [read("someName"), read("compute()"), read("-\"a\""), read("[1, someName]"), read("{ ...rest }"), read("{ a: someName }"), read("unknownEnum.up")],
            [audit.UNREADABLE, audit.UNREADABLE, audit.UNREADABLE, audit.UNREADABLE, audit.UNREADABLE, audit.UNREADABLE, audit.UNREADABLE],
        );
    });

    it("should read a member of a collected enum as its name and its value", async () => {
        // Arrange
        const audit = await freshAudit();
        audit.collectEnums(sourceOf(INPUTS_FILE, "export enum mixedEnum { text = \"words\", count = 2, bare }\n"));
        const read = (text) => audit.evaluateInitializer(...expressionOf(text));

        // Act & Assert
        assert.deepEqual([read("mixedEnum.text"), read("mixedEnum.count"), read("mixedEnum.bare"), read("mixedEnum.missing")], [
            { enumName: "mixedEnum", member: "text", value: "words" },
            { enumName: "mixedEnum", member: "count", value: 2 },
            { enumName: "mixedEnum", member: "bare", value: 3 },
            audit.UNREADABLE,
        ]);
    });

    it("should read a member through the namespace that qualifies its enum", async () => {
        // Arrange
        const audit = await freshAudit();
        audit.collectEnums(sourceOf(INPUTS_FILE, "export namespace Base {\n    export enum alignEnum { left = \"left\", right = \"right\" }\n}\nexport namespace Draw {\n    export enum alignEnum { left = \"start\" }\n}\n"));
        const read = (text) => audit.evaluateInitializer(...expressionOf(text));

        // Act
        const values = [read("Base.alignEnum.right"), read("Draw.alignEnum.left"), read("Inputs.Base.alignEnum.left"), read("Base.alignEnum.missing")];

        // Assert
        assert.deepEqual(values, [
            { enumName: "Base.alignEnum", member: "right", value: "right" },
            { enumName: "Draw.alignEnum", member: "left", value: "start" },
            { enumName: "Inputs.Base.alignEnum", member: "left", value: "left" },
            audit.UNREADABLE,
        ]);
    });
});

describe("enumValues", () => {
    it("should number members without an initializer as TypeScript does", async () => {
        // Arrange
        const audit = await freshAudit();
        const node = (text) => { const sf = sourceOf(INPUTS_FILE, text); return [sf.statements[0], sf]; };

        // Act
        const values = [
            [...audit.enumValues(...node("enum e { a, b, c }")).values()],
            [...audit.enumValues(...node("enum e { a = 5, b, c = -1, d }")).values()],
            [...audit.enumValues(...node("enum e { a = \"x\", b = compute(), c }")).values()],
        ];

        // Assert
        assert.deepEqual(values, [[0, 1, 2], [5, 6, -1, 0], ["x", audit.UNREADABLE, audit.UNREADABLE]]);
    });
});

describe("parseDefaultTag", () => {
    it("should read a @default as the generators do", async () => {
        // Arrange
        const audit = await freshAudit();

        // Act & Assert
        assert.deepEqual(
            ["true", "false", "undefined", "1e-7", "-2", "[0, 0, 1]", "{\"a\": 1}", "[a, b]", "[0] + 1", "{0} items", "\"quoted\"", "plain", ""].map(audit.parseDefaultTag),
            [true, false, undefined, 1e-7, -2, [0, 0, 1], { a: 1 }, { unparsable: "[a, b]" }, "[0] + 1", "{0} items", "quoted", "plain", ""],
        );
    });
});
