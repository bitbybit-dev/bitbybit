import type * as Inputs from "@bitbybit-dev/base/lib/api/inputs";
import { isRecord } from "@bitbybit-dev/base";
import { sketchIssues } from "@bitbybit-dev/base/lib/api/services/helpers/sketch/check-sketch";
import type { KnownNames } from "./document-check-types";
import { checkDrawing, checkGuides } from "./pen-check";
import { DesignProblem, pointer } from "./problems";
import { checkSketchPoints, groundProblem } from "./sketch-point-check";
import { COMMAND_PARTS, OF_A_LENGTH, ORIGIN, SKETCH_AXES, SKETCH_GROUND } from "./sketch-constraints.constants";
import type { Fields, WrittenPen } from "./sketch-constraints-types";
import { checkNumber } from "./value-checks";
import { NAME_ID } from "./constants";

const ANY_SIZE = 1;
const OF_A_CONSTRAINT = /^constraints\[(\d+)\]/;
const NAMING = "a part is named by its command's id, an end as \"<id>.start\" or \"<id>.end\", the middle of a circle, an arc or a gear as \"<id>.centre\", a point by its own id, or it is the sketch's origin, xAxis or yAxis";

export const pointerOfIssue = (path: string, issue: string, asked: number): string => {
    const place = OF_A_CONSTRAINT.exec(issue)?.[1];
    return place === undefined || Number(place) >= asked ? path : pointer(path, ...issue.split(/[.[\]]+/).filter(part => part !== ""));
};

class SketchParts {
    private readonly points: Inputs.Constraints.SketchPoint[] = [];
    private readonly lines: Inputs.Constraints.SketchLine[] = [];
    private readonly circles: Inputs.Constraints.SketchCircle[] = [];
    private readonly arcs: Inputs.Constraints.SketchArc[] = [];
    private readonly others = new Map<string, string>();
    private readonly names = new Set<string>(SKETCH_GROUND);

    constructor(pens: readonly WrittenPen[], points: readonly string[]) {
        this.addPoint(ORIGIN);
        for (const axis of SKETCH_AXES) {
            this.lines.push({ id: axis, start: ORIGIN, end: this.addPoint(`${axis}.end`) });
        }
        pens.forEach(({ pen }, index) => {
            this.addPen(pen, `pen${index}`);
        });
        points.forEach(id => this.names.add(this.addPoint(id)));
    }

    has(name: string): boolean {
        return this.names.has(name);
    }

    ownName(name: string): string {
        return this.others.get(name) ?? name;
    }

    withConstraints(constraints: readonly Fields[]): unknown {
        const { points, lines, circles, arcs } = this;
        const ownName = (part: unknown): unknown => (typeof part === "string" ? this.ownName(part) : part);
        return { points, lines, circles, arcs, constraints: constraints.map(({ of, about, ...rest }) => ({ ...rest, of: Array.isArray(of) ? of.map(ownName) : of, ...(about === undefined ? {} : { about: ownName(about) }) })) };
    }

    private addPen(pen: readonly Fields[], unnamed: string): void {
        let last: string | undefined;
        let first: string | undefined;
        for (const [index, { type, id }] of pen.entries()) {
            const parts = COMMAND_PARTS[String(type)]!;
            const isNamed = typeof id === "string" && id !== "";
            const name = isNamed ? id : `${unnamed}[${index}]`;
            if (isNamed) {
                [...(parts.kind === undefined ? [] : [name]), ...parts.points.map(point => `${name}.${point}`)].forEach(part => this.names.add(part));
            }
            const placeOf = (point: string): string => {
                const shared = point === "start" ? last : point === "end" && type === "close" ? first : undefined;
                if (shared === undefined) {
                    return this.addPoint(`${name}.${point}`);
                }
                this.others.set(`${name}.${point}`, shared);
                return shared;
            };
            const places = parts.points.map(placeOf);
            if (parts.kind === "line") {
                this.lines.push({ id: name, start: places[0]!, end: places[1]! });
            } else if (parts.kind === "circle") {
                this.circles.push({ id: name, center: places[0]!, radius: ANY_SIZE });
            } else if (parts.kind === "arc") {
                this.arcs.push({ id: name, center: places[2]!, start: places[0]!, end: places[1]! });
            }
            if (parts.points.includes("end")) {
                first ??= places[0];
                last = places[1];
            }
        }
    }

    private addPoint(id: string): string {
        const at = this.points.length;
        this.points.push({ id, at: [at, at * at] });
        return id;
    }
}

const pensOf = (feature: Fields, path: string): WrittenPen[] => {
    const loops = ["loops", "guides"].flatMap(key => (Array.isArray(feature[key]) ? feature[key] as unknown[] : []).map((loop, index): [unknown, string] => [isRecord(loop) ? loop["pen"] : undefined, pointer(path, key, index, "pen")]));
    return [[feature["pen"], pointer(path, "pen")] as const, ...loops].flatMap(([pen, place]) => (Array.isArray(pen) ? [{ pen: pen as Fields[], path: place }] : []));
};

export const checkCommandNames = (feature: Fields, path: string): void => {
    for (const { pen, path: place } of pensOf(feature, path)) {
        for (const [index, { id }] of pen.entries()) {
            if (typeof id === "string" && SKETCH_GROUND.includes(id)) {
                throw new DesignProblem(pointer(place, index, "id"), groundProblem(id, "command"));
            }
        }
    }
};

const checkParts = (constraint: Fields, path: string, parts: SketchParts): void => {
    const of: readonly unknown[] = Array.isArray(constraint["of"]) ? constraint["of"] : [];
    const named = [...of.map((name, index) => [name, pointer(path, "of", index)] as const), [constraint["about"], pointer(path, "about")] as const];
    const unknown = named.find(([name]) => typeof name === "string" && !parts.has(name));
    if (unknown !== undefined) {
        throw new DesignProblem(unknown[1], `${JSON.stringify(unknown[0])} is not a part of this sketch: ${NAMING}`);
    }
    const names = of.filter((name): name is string => typeof name === "string");
    const axis = OF_A_LENGTH.includes(String(constraint["type"])) ? names.find(name => SKETCH_AXES.includes(name)) : undefined;
    if (axis !== undefined) {
        throw new DesignProblem(pointer(path, "of", of.indexOf(axis)), `the sketch's ${axis} has no ends, so it has no length, no middle and no mirror image`);
    }
    for (const [index, name] of names.entries()) {
        const before = names.slice(0, index).find(other => other !== name && parts.ownName(other) === parts.ownName(name));
        if (before !== undefined) {
            throw new DesignProblem(pointer(path, "of"), `"${before}" and "${name}" are the same point already: a command starts where the one before it ends, and close ends where the pen started`);
        }
    }
};

const withAnyNumbers = (constraint: Fields, path: string, parts: SketchParts, known: KnownNames): Fields => {
    const { id, value, at } = constraint;
    if (id !== undefined && id !== "" && (typeof id !== "string" || !NAME_ID.test(id))) {
        throw new DesignProblem(pointer(path, "id"), "a constraint's id starts with a letter or _ and holds letters, digits, _ and -");
    }
    checkParts(constraint, path, parts);
    const checked = (number: unknown, place: string): unknown => {
        checkNumber(number, place, known);
        return typeof number === "string" ? ANY_SIZE : number;
    };
    const { id: _named, ...rest } = constraint;
    return {
        ...rest,
        ...(id === undefined || id === "" ? {} : { id }),
        ...(value === undefined ? {} : { value: checked(value, pointer(path, "value")) }),
        ...(Array.isArray(at) ? { at: at.map((coordinate: unknown, index) => checked(coordinate, pointer(path, "at", index))) } : {}),
    };
};

export function checkSketchConstraints(feature: Fields, path: string, known: KnownNames, drawn: ReadonlySet<string>): void {
    const commands = feature["guides"] === undefined ? drawn : checkGuides(feature["guides"], pointer(path, "guides"), known, drawn);
    const { points = [] } = feature;
    if (feature["points"] !== undefined) {
        checkSketchPoints(points, pointer(path, "points"), known, commands);
    }
    const constraints = feature["constraints"];
    if (constraints === undefined) {
        return;
    }
    const at = pointer(path, "constraints");
    if (!Array.isArray(constraints)) {
        throw new DesignProblem(at, "constraints is a list of what has to hold between the parts of the sketch");
    }
    checkCommandNames(feature, path);
    const parts = new SketchParts(pensOf(feature, path), (points as readonly Fields[]).map(({ id }) => String(id)));
    const read = constraints.map((constraint: unknown, index) => {
        if (!isRecord(constraint)) {
            throw new DesignProblem(pointer(at, index), "a constraint is an object with a type and the parts it is of");
        }
        return withAnyNumbers(constraint, pointer(at, index), parts, known);
    });
    const [issue] = sketchIssues(parts.withConstraints(read));
    if (issue !== undefined) {
        throw new DesignProblem(pointerOfIssue(path, issue.path, constraints.length), issue.message);
    }
}

/** Checks one sketch while it is being drawn: all `validate` asks of its pens and constraints, except that an outline may still be empty. */
export function checkSketchBeingDrawn(feature: Fields, path: string, names: KnownNames): void {
    const known: KnownNames = { ...names, isBeingDrawn: true };
    checkSketchConstraints(feature, path, known, checkDrawing(feature, path, known));
}
