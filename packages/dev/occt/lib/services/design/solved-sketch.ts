import { InputError, isRecord } from "@bitbybit-dev/base";
import type * as Inputs from "@bitbybit-dev/base/lib/api/inputs";
import { distance2, length2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { sketchIssues } from "@bitbybit-dev/base/lib/api/services/helpers/sketch/check-sketch";
import { roomOf } from "@bitbybit-dev/base/lib/api/services/helpers/sketch/flat-sketch";
import { measuredSizes } from "@bitbybit-dev/base/lib/api/services/helpers/sketch/measured-sizes";
import { solvedSketch } from "@bitbybit-dev/base/lib/api/services/helpers/sketch/solve-sketch";
import type * as Models from "../../api/models";
import { constrainedPens } from "./constrained-pens";
import { movedPens } from "./moved-pens";
import { evaluatedIn, pairOf } from "./pen-values";
import { DesignProblem, pointer } from "./problems";
import type { Vec2 } from "../sketch/outline";
import { checkCommandNames, pointerOfIssue } from "./sketch-constraint-check";
import { DRAWN_APART, MOST_REDRAWN } from "./sketch-constraints.constants";
import type { ConstrainedPens, Constraint, DrawnCurve, MovedDrawing, PlacedLoop, PlacedSketch, PulledPlaces, SketchCheck, SketchChoice, SketchDrawing, SketchFeature, Solution, SolvedSketchFeature } from "./sketch-constraints-types";
import type { DesignRun } from "./state";
import type { DesignValues } from "./values";
import { parameterValues } from "./values";

type WrittenConstraint = NonNullable<SketchFeature["constraints"]>[number];

const NAMED_BY_PLACE = /^constraints\[(\d+)\]$/;

const loopsOf = (feature: SketchFeature, path: string): PlacedLoop[] => {
    const { loops, start, pen = [] } = feature;
    const outline: PlacedLoop[] = loops === undefined && pen.length > 0 ? [{ loop: { ...(start === undefined ? {} : { start }), pen }, path, name: "pen" }] : [];
    const listed = (["loops", "guides"] as const).flatMap(key => (feature[key] ?? []).map((loop, index): PlacedLoop => ({ loop, path: pointer(path, key, index), name: `${key}[${index}].pen` })));
    return [...outline, ...listed];
};

const drawingOf = (feature: SketchFeature, path: string): SketchDrawing => ({
    loops: loopsOf(feature, path).filter(({ loop }) => loop.pen.length > 0),
    points: (feature.points ?? []).map((point, index) => ({ point, path: pointer(path, "points", index) })),
});

const valuesIn = (written: WrittenConstraint, path: string, parameters: DesignValues): Constraint => {
    const { id, ...rest } = written;
    return {
        ...rest,
        ...(id === undefined || id === "" ? {} : { id }),
        ...("value" in written && written.value !== undefined ? { value: evaluatedIn(written.value, pointer(path, "value"), parameters) } : {}),
        ...("at" in written && written.at !== undefined ? { at: pairOf(written.at, pointer(path, "at"), parameters) } : {}),
    } as Constraint;
};

const redrawnAs = (feature: SketchFeature, { loops, points }: MovedDrawing): SketchFeature => {
    const drawn = loops.slice(0, loops.length - (feature.guides?.length ?? 0));
    const helpers = {
        ...(feature.guides === undefined ? {} : { guides: loops.slice(drawn.length) }),
        ...(feature.points === undefined ? {} : { points: [...points] }),
    };
    if (feature.loops !== undefined) {
        return { ...feature, loops: [...drawn], ...helpers };
    }
    return { ...feature, ...drawn[0], ...helpers };
};

const withPlacesHeld = (constraints: readonly Constraint[], { constraints: drawn = [] }: Inputs.Constraints.ConstrainedSketch): Constraint[] =>
    constraints.map((constraint, index) => {
        const held = drawn[index]!;
        return constraint.type === "fixed" && held.type === "fixed" && held.at !== undefined ? { ...constraint, at: held.at } : constraint;
    });

const curvesOf = ({ pens }: ConstrainedPens): DrawnCurve[] => pens.flatMap(({ commands }) => commands.filter((command): command is DrawnCurve => command.piece !== undefined));

const isDrawnBySame = (first: ConstrainedPens, second: ConstrainedPens): boolean => {
    const [before, now] = [curvesOf(first), curvesOf(second)];
    return before.length === now.length && before.every(({ name }, index) => name === now[index]!.name);
};

const drawnElsewhere = (pens: ConstrainedPens, { points }: Inputs.Constraints.ConstrainedSketch): string | undefined => {
    const places = new Map(points.map(({ id, at }) => [id, at]));
    const drawn = curvesOf(pens);
    const size = drawn.reduce((most, { piece: { from, to } }) => Math.max(most, length2(from), length2(to)), 0);
    return drawn.find(({ name, piece, from, to }) => {
        const isApart = (at: Vec2, id: string, reach: number): boolean => {
            const place = places.get(id);
            return place === undefined || distance2(at, place) > DRAWN_APART * reach;
        };
        return isApart(piece.from, from, size) || isApart(piece.to, to, size) || (piece.kind === "arc" && isApart(piece.center, `${name}.centre`, size + piece.radius));
    })?.name;
};

const madeOrProblem = <Made>(make: () => Made): Made | DesignProblem => {
    try {
        return make();
    } catch (error) {
        if (error instanceof DesignProblem) {
            return error;
        }
        throw error;
    }
};

const notDrawn = (message: string): Omit<Solution, "measured"> => ({ solved: false, free: 0, loose: [], repeated: [], conflicts: [], missed: [], message });

export const solvedSketchFeature = (feature: SketchFeature, path: string, parameters: DesignValues, pulled?: PulledPlaces): SolvedSketchFeature => {
    const constraints = (feature.constraints ?? []).map((constraint, index) => valuesIn(constraint, pointer(path, "constraints", index), parameters));
    const drawing = drawingOf(feature, path);
    const { loops, points } = drawing;
    if (loops.length === 0 && points.length === 0) {
        return { feature, solution: { ...notDrawn("The sketch draws nothing yet."), solved: true, measured: [] } };
    }
    let pens = constrainedPens(drawing, constraints, parameters, pulled);
    const { pulled: pulledParts, isPulledAway } = pens;
    const [issue] = sketchIssues(pens.sketch);
    if (issue !== undefined) {
        throw new DesignProblem(pointerOfIssue(path, issue.path, pens.asked), issue.message);
    }
    const kept = withPlacesHeld(constraints, pens.sketch);
    const asDrawn = (solution: Omit<Solution, "measured">): SolvedSketchFeature => ({ feature, solution: { ...solution, measured: measuredSizes(constrainedPens(drawing, constraints, parameters).sketch) } });
    let astray: string | undefined;
    for (let round = 0, isSame = true; round < MOST_REDRAWN && isSame; round++) {
        const { sketch, ...found } = solvedSketch(pens.sketch, { still: pens.still, asked: pens.asked, pulled: pulledParts, isPulledAway });
        const solution = { ...found, loose: found.loose.filter(part => pens.names.has(part)) };
        if (!solution.solved) {
            return asDrawn(solution);
        }
        const moved = movedPens(pens, sketch);
        const again: SketchDrawing = {
            loops: loops.map((placed, index) => ({ ...placed, loop: moved.loops[index]!, isKeptClosed: pens.pens[index]!.isKeptClosed })),
            points: points.map((placed, index) => ({ ...placed, point: moved.points[index]! })),
        };
        const redrawn = madeOrProblem(() => constrainedPens(again, kept, parameters));
        if (redrawn instanceof DesignProblem) {
            return asDrawn(notDrawn(`No way was found to draw the sketch where its constraints put it: ${redrawn.message}`));
        }
        astray = drawnElsewhere(redrawn, sketch);
        if (astray === undefined) {
            const places = new Map(loops.map((placed, index) => [placed.path, moved.loops[index]!]));
            return { feature: redrawnAs(feature, { loops: loopsOf(feature, path).map(placed => places.get(placed.path) ?? placed.loop), points: moved.points }), solution };
        }
        isSame = isDrawnBySame(pens, redrawn);
        pens = redrawn;
    }
    return asDrawn(notDrawn(`No way was found to draw \`${astray}\` where its constraints put it.`));
};

const sizeOf = ({ points, circles = [] }: Inputs.Constraints.ConstrainedSketch): number => {
    const [[, width], [, height]] = [roomOf(points.map(({ at }) => at[0])), roomOf(points.map(({ at }) => at[1]))];
    return circles.reduce((most, { radius }) => Math.max(most, 2 * radius), length2([width, height]));
};

export const holdsWhereDrawn = (feature: SketchFeature, parameters: DesignValues, nearFor: (size: number) => number): boolean => {
    const solved = madeOrProblem(() => solvedSketchFeature(feature, "", parameters));
    if (solved instanceof DesignProblem || !solved.solution.solved) {
        return false;
    }
    const [before, after] = [feature, solved.feature].map(each => constrainedPens(drawingOf(each, ""), [], parameters).sketch);
    const near = nearFor(sizeOf(before!));
    const [places, radii] = [new Map(after!.points.map(({ id, at }) => [id, at])), new Map(after!.circles!.map(({ id, radius }) => [id, radius]))];
    return before!.points.every(({ id, at }) => distance2(at, places.get(id)!) <= near)
        && before!.circles!.every(({ id, radius }) => Math.abs(radius - radii.get(id)!) <= near);
};

const placeOfConflict = ({ constraints = [] }: SketchFeature, { conflicts }: Solution): string[] => {
    const places = conflicts.flat().map(name => {
        const place = NAMED_BY_PLACE.exec(name)?.[1];
        return place === undefined ? constraints.findIndex(({ id }) => id === name) : Number(place);
    });
    return places.filter(place => place >= 0).slice(0, 1).flatMap(place => ["constraints", String(place)]);
};

export const drawnWhereConstrained = (feature: SketchFeature, path: string, run: Pick<DesignRun, "parameters" | "notes">): SketchFeature => {
    if ((feature.constraints ?? []).length === 0) {
        return feature;
    }
    const { feature: moved, solution } = solvedSketchFeature(feature, path, run.parameters);
    if (!solution.solved) {
        throw new DesignProblem(pointer(path, ...placeOfConflict(feature, solution)), `${solution.message.charAt(0).toLowerCase()}${solution.message.slice(1).replace(/\.$/, "")}`);
    }
    if (solution.repeated.length > 0) {
        run.notes.push(solution.message);
    }
    return moved;
};

const isSketch = (feature: unknown): feature is SketchFeature => isRecord(feature) && feature["type"] === "sketch";

const sketchOf = (document: Models.OCCT.DesignDocument, sketch: string): PlacedSketch => {
    const features: readonly unknown[] = isRecord(document) && document["kind"] !== "assembly" && Array.isArray(document["features"]) ? document["features"] : [];
    const place = features.findIndex(feature => isRecord(feature) && feature["id"] === sketch);
    const feature = features[place];
    if (!isSketch(feature)) {
        throw new InputError(`"${sketch}" is not a sketch of this document.`, "sketch");
    }
    return { feature, path: pointer("/features", place) };
};

export const solvedSketchOf = (document: Models.OCCT.DesignDocument, sketch: string, choice: SketchChoice, check?: SketchCheck): Models.OCCT.DesignSolvedSketch => {
    const { feature: written, path } = sketchOf(document, sketch);
    const values = parameterValues(document, choice);
    check?.(written, path, values);
    checkCommandNames({ ...written }, path);
    const { feature, solution } = solvedSketchFeature(written, path, values, choice.pulled);
    return { feature, ...solution };
};
