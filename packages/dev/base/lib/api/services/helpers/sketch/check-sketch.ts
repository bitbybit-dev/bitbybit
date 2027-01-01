import type * as Inputs from "../../../inputs";
import type * as Resolved from "../../../resolved-inputs";
import type { AskedKind, ConstraintForm, Fields, PartKind, PartPlace, PlacedFields } from "./sketch-types";
import { InputError } from "../../../kernel-calls/errors";
import { englishList } from "../../../kernel-calls/failure-message";
import { isFiniteNumber, isRecord } from "../../../kernel-calls/unknown-values";
import { listed, quoted } from "./sketch-wording";
import { ARC_FIELDS, CIRCLE_FIELDS, CONSTRAINT_FORMS, CORNER_POINTS, DIMENSIONS, FARTHEST, FULL_DEGREES, ISSUES_IN_MESSAGE, LEAST_LENGTH, LINE_FIELDS, MOST_ISSUES, PART_NAMES, PLACE_NAME, POINT_FIELDS, ROUNDING_STEPS, SKETCH_FIELDS } from "./sketch.constants";

type Issue = Inputs.Constraints.SketchIssue;

const isId = (value: unknown): value is string => typeof value === "string" && value !== "";

const isSize = (value: unknown): value is number => isFiniteNumber(value) && Math.abs(value) <= FARTHEST;

const isPair = (value: unknown): value is Inputs.Base.Point2 => Array.isArray(value) && value.length === 2 && value.every(isSize);

const apart = (first: Inputs.Base.Point2, second: Inputs.Base.Point2): number => Math.hypot(first[0] - second[0], first[1] - second[1]);

const formsNamed = ({ of, said }: ConstraintForm): string => said ?? of.map(form => englishList(form.map(kind => PART_NAMES[kind]))).join(", or ");

const isRound = (kind: PartKind | undefined): boolean => kind === "circle" || kind === "arc";

const suits = (kind: PartKind, asked: AskedKind): boolean => kind === asked || (asked === "round" && isRound(kind));

const suitsForm = (kinds: readonly PartKind[], form: readonly AskedKind[]): boolean => form.length === kinds.length && form.every((asked, at) => suits(kinds[at]!, asked));

const FIELDS_OF: ReadonlyMap<string, readonly string[]> = new Map([["distance", ["far"]], ["fixed", ["at"]], ["symmetric", ["about"]]]);

class SketchCheck {
    private readonly issues: Issue[] = [];
    private readonly parts = new Map<string, PartPlace>();
    private readonly named = new Set<string>();
    private spread = 0;
    private rounding = 0;

    run(sketch: unknown): Issue[] {
        if (!isRecord(sketch)) {
            this.say("", "must be an object with `points` and what is drawn between them");
            return this.issues;
        }
        this.checkFields(sketch, SKETCH_FIELDS, "", "a sketch");
        this.checkPoints(this.recordsOf(sketch["points"], "points", true));
        this.checkLines(this.recordsOf(sketch["lines"], "lines"));
        this.checkCircles(this.recordsOf(sketch["circles"], "circles"));
        this.checkArcs(this.recordsOf(sketch["arcs"], "arcs"));
        for (const { fields, path } of this.recordsOf(sketch["constraints"], "constraints")) {
            this.checkConstraint(fields, path);
        }
        return this.issues;
    }

    private checkPoints(points: readonly PlacedFields[]): void {
        for (const { fields: point, path } of points) {
            this.checkFields(point, POINT_FIELDS, path, "a point");
            const place = point["at"];
            if (!isPair(place)) {
                this.say(`${path}.at`, `must be two finite numbers, X and Y, neither beyond ${FARTHEST}`);
            }
            this.addPart(point["id"], path, { kind: "point", at: isPair(place) ? place : undefined });
        }
        const places = points.map(({ fields }) => fields["at"]).filter(isPair);
        for (const place of places) {
            this.spread = Math.max(this.spread, apart(place, places[0]!));
            this.rounding = Math.max(this.rounding, ROUNDING_STEPS * Number.EPSILON * Math.max(Math.abs(place[0]), Math.abs(place[1])));
        }
    }

    private checkLines(lines: readonly PlacedFields[]): void {
        for (const { fields: line, path } of lines) {
            this.checkFields(line, LINE_FIELDS, path, "a line");
            const ends = ["start", "end"].map(end => this.pointOf(line[end], `${path}.${end}`));
            this.checkApart(ends, `${path}.end`, "lies on the start of the line, which gives it no direction to begin with; draw its ends apart");
            this.addPart(line["id"], path, { kind: "line" });
        }
    }

    private checkCircles(circles: readonly PlacedFields[]): void {
        for (const { fields: circle, path } of circles) {
            this.checkFields(circle, CIRCLE_FIELDS, path, "a circle");
            this.pointOf(circle["center"], `${path}.center`);
            this.checkAbove(circle["radius"], `${path}.radius`);
            this.addPart(circle["id"], path, { kind: "circle" });
        }
    }

    private checkArcs(arcs: readonly PlacedFields[]): void {
        for (const { fields: arc, path } of arcs) {
            this.checkFields(arc, ARC_FIELDS, path, "an arc");
            const center = this.pointOf(arc["center"], `${path}.center`);
            for (const end of ["start", "end"]) {
                this.checkApart([center, this.pointOf(arc[end], `${path}.${end}`)], `${path}.${end}`, "lies on the center of the arc, which gives it no radius to begin with; draw it apart from the center");
            }
            if (arc["clockwise"] !== undefined && typeof arc["clockwise"] !== "boolean") {
                this.say(`${path}.clockwise`, "must be true or false");
            }
            this.addPart(arc["id"], path, { kind: "arc" });
        }
    }

    private checkConstraint(constraint: Fields, path: string): void {
        const { id, type, of, holds } = constraint;
        const form = typeof type === "string" ? CONSTRAINT_FORMS.get(type) : undefined;
        if (id !== undefined) {
            if (!isId(id)) {
                this.say(`${path}.id`, "must be a name, or be left out");
            } else if (PLACE_NAME.test(id)) {
                this.say(`${path}.id`, "looks like a place in the list, which a constraint without a name goes by; choose another name");
            } else if (this.named.has(id)) {
                this.say(`${path}.id`, `${quoted(id)} names an earlier constraint; each name is used once`);
            } else {
                this.named.add(id);
            }
        }
        if (form === undefined) {
            this.say(`${path}.type`, `must be one of ${[...CONSTRAINT_FORMS.keys()].join(", ")}`);
            return;
        }
        this.checkFields(constraint, ["id", "type", "of", "holds", ...form.value === undefined ? [] : ["value"], ...FIELDS_OF.get(String(type)) ?? []], path, `a \`${String(type)}\` constraint`);
        if (holds !== undefined && typeof holds !== "boolean") {
            this.say(`${path}.holds`, "must be true or false");
        }
        this.checkOf(of, form, `${path}.of`, String(type));
        if (form.value !== undefined && (constraint["value"] !== undefined || holds !== false)) {
            this.checkValue(constraint, form.value, `${path}.value`);
        }
        if (constraint["far"] !== undefined) {
            this.checkFar(constraint["far"], of, `${path}.far`);
        }
        if (type === "fixed" && constraint["at"] !== undefined) {
            this.checkHeldPlace(constraint["at"], of, `${path}.at`);
        }
        if (type === "symmetric") {
            this.checkAbout(constraint["about"], of, `${path}.about`);
        }
    }

    private checkValue({ type, of, value }: Fields, range: ConstraintForm["value"], path: string): void {
        const isArcAngle = type === "angle" && this.kindOf(Array.isArray(of) ? of[0] : undefined) === "arc";
        if (range === "above 0" || isArcAngle) {
            this.checkAbove(value, path);
        } else if (!isSize(value)) {
            this.say(path, `must be a finite number, not beyond ${FARTHEST}`);
        }
        if (isArcAngle && isSize(value) && value >= FULL_DEGREES) {
            this.say(path, `must be below ${FULL_DEGREES}, since an arc that goes all the way round is a circle`);
        }
    }

    private checkFar(far: unknown, of: unknown, path: string): void {
        const parts: readonly unknown[] = Array.isArray(of) ? of : [];
        if (!Array.isArray(far) || !far.every(part => isId(part) && parts.includes(part) && isRound(this.kindOf(part)))) {
            this.say(path, "must be a list of ids of circles and arcs that `of` names, or be left out");
        }
    }

    private checkHeldPlace(place: unknown, of: unknown, path: string): void {
        if (!isPair(place)) {
            this.say(path, `must be two finite numbers, X and Y, neither beyond ${FARTHEST}, or be left out`);
        } else if (Array.isArray(of) && ["line", "circle", "arc"].includes(String(this.kindOf(of[0])))) {
            this.say(path, "is for a point only; a line, a circle or an arc is held where it is drawn, or by its points");
        }
    }

    private checkAbout(about: unknown, of: unknown, path: string): void {
        const kind = this.kindOf(about);
        if (kind !== "point" && kind !== "line") {
            this.say(path, "must be the id of a line or a point of the sketch");
        } else if (Array.isArray(of) && of.includes(about)) {
            this.say(path, "names one of the parts that should mirror each other");
        }
    }

    private kindOf(id: unknown): PartKind | undefined {
        return isId(id) ? this.parts.get(id)?.kind : undefined;
    }

    private checkOf(of: unknown, form: ConstraintForm, path: string, type: string): void {
        if (!Array.isArray(of) || !of.every(isId)) {
            this.say(path, `must be a list of ids: ${formsNamed(form)}`);
            return;
        }
        const unknown = of.filter(id => !this.parts.has(id));
        if (unknown.length > 0) {
            this.say(path, `names ${listed(unknown.map(quoted))}, which the sketch does not have`);
            return;
        }
        const kinds = of.map(id => this.parts.get(id)!.kind);
        if (!form.of.some(each => suitsForm(kinds, each) || (form.isEitherWay === true && suitsForm([...kinds].reverse(), each)))) {
            this.say(path, `does not suit \`${type}\`, which takes ${formsNamed(form)}`);
        } else if (new Set(of).size < of.length) {
            this.say(path, "names the same part twice");
        } else if (type === "angle" && of.length === CORNER_POINTS) {
            this.checkCorner(of, path);
        }
    }

    private checkCorner([from, corner, to]: readonly string[], path: string): void {
        const placeOf = (id: string): Inputs.Base.Point2 | undefined => this.parts.get(id)!.at;
        const met = [from!, to!].find(end => this.isInOnePlace([placeOf(corner!), placeOf(end)]));
        if (met !== undefined) {
            this.say(path, `has ${quoted(corner!)} and ${quoted(met)} drawn in one place, which gives the angle no direction to begin with; draw them apart`);
        }
    }

    private addPart(id: unknown, path: string, place: PartPlace): void {
        if (!isId(id)) {
            this.say(`${path}.id`, "must be a name");
        } else if (this.parts.has(id)) {
            this.say(`${path}.id`, `${quoted(id)} names an earlier part of the sketch; each name is used once`);
        } else {
            this.parts.set(id, place);
        }
    }

    private pointOf(id: unknown, path: string): Inputs.Base.Point2 | undefined {
        return this.partOf(id, path, "point")?.at;
    }

    private partOf(id: unknown, path: string, kind: PartKind): PartPlace | undefined {
        const part = isId(id) ? this.parts.get(id) : undefined;
        if (part?.kind !== kind) {
            this.say(path, `must be the id of ${PART_NAMES[kind]} of the sketch`);
            return undefined;
        }
        return part;
    }

    private checkApart(places: readonly (Inputs.Base.Point2 | undefined)[], path: string, message: string): void {
        if (this.isInOnePlace(places)) {
            this.say(path, message);
        }
    }

    private isInOnePlace([first, second]: readonly (Inputs.Base.Point2 | undefined)[]): boolean {
        return first !== undefined && second !== undefined && apart(first, second) <= Math.max(LEAST_LENGTH * this.spread, this.rounding);
    }

    private checkAbove(value: unknown, path: string): void {
        if (!isSize(value) || value <= 0) {
            this.say(path, `must be a finite number above 0, not beyond ${FARTHEST}`);
        }
    }

    private checkFields(fields: Fields, known: readonly string[], path: string, noun: string): void {
        for (const field of Object.keys(fields)) {
            if (!known.includes(field)) {
                this.say(path === "" ? field : `${path}.${field}`, `is not a property of ${noun}, which has ${known.join(", ")}`);
            }
        }
    }

    private recordsOf(value: unknown, path: string, isNeeded = false): readonly PlacedFields[] {
        if (value === undefined && !isNeeded) {
            return [];
        }
        if (!Array.isArray(value) || (isNeeded && value.length === 0)) {
            this.say(path, isNeeded ? "must be a list of at least one" : "must be a list, or be left out");
            return [];
        }
        return value.flatMap((fields: unknown, at) => {
            const place = `${path}[${at}]`;
            if (isRecord(fields)) {
                return [{ fields, path: place }];
            }
            this.say(place, "must be an object");
            return [];
        });
    }

    private say(path: string, message: string): void {
        if (this.issues.length < MOST_ISSUES) {
            this.issues.push({ path, message });
        }
    }
}

export const sketchIssues = (sketch: unknown): Issue[] => new SketchCheck().run(sketch);

export const refuseWrongPulls = (pulled: unknown, { points, circles = [] }: Inputs.Constraints.ConstrainedSketch): void => {
    if (!Array.isArray(pulled) || !pulled.every(isId)) {
        throw new InputError("`pulled` must be a list of ids of points or circles.", "pulled");
    }
    const known = new Set([...points, ...circles].map(({ id }) => id));
    const unknown = pulled.find(id => !known.has(id));
    if (unknown !== undefined) {
        throw new InputError(`\`pulled\` names ${quoted(unknown)}, which is no point or circle of the sketch.`, "pulled");
    }
};

export const refuseWrongSize = ({ type, of, far }: Pick<Resolved.Constraints.MeasureSketchDto, "type" | "of" | "far">, sketch: Inputs.Constraints.ConstrainedSketch): void => {
    if (!DIMENSIONS.includes(String(type))) {
        throw new InputError(`\`type\` must be one of ${DIMENSIONS.join(", ")}.`, "type");
    }
    const [issue] = sketchIssues({ ...sketch, constraints: [{ type, of, holds: false, ...far !== undefined && { far } }] });
    if (issue !== undefined) {
        const input = issue.path.slice(issue.path.lastIndexOf(".") + 1);
        throw new InputError(`\`${input}\` ${issue.message}.`, input);
    }
};

export const refuseWrongSketch = (sketch: unknown): void => {
    const issues = sketchIssues(sketch);
    if (issues.length > 0) {
        const said = issues.slice(0, ISSUES_IN_MESSAGE).map(({ path, message }) => (path === "" ? `it ${message}` : `\`${path}\` ${message}`)).join("; ");
        throw new InputError(`\`sketch\` cannot be used: ${said}${issues.length > ISSUES_IN_MESSAGE ? `; and ${issues.length - ISSUES_IN_MESSAGE} more` : ""}.`, "sketch");
    }
};
