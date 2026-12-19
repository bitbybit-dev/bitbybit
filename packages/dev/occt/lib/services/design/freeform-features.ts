import { InputError, messageOf } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { release } from "../base/release";
import type { DesignOutcome } from "./cache";
import { FREEFORM_DEGREE } from "./constants";
import { heldSides } from "./freeform-sides";
import { bodyOf, faceCount, oneFaceOf } from "./helpers";
import { carryNames, give, nameOf } from "./names";
import { DesignProblem, pointer, unlessTrapped } from "./problems";
import type { BodyState, DesignPlan, DesignRun } from "./state";
import { bodyKey } from "./state";
import { editedCageOf } from "./subd-sources";
import { countOf, numberOf, pointOf } from "./values";

type Feature = Models.OCCT.DesignFreeformFaceFeature;
type Net = Inputs.Base.NurbsSurface;
type Pair = [number, number];

interface Read {
    net: Net;
    reversed: boolean;
}

const CONTINUITY: Readonly<Record<Models.OCCT.DesignSurfaceContinuity, Inputs.Base.surfaceContinuityEnum>> = {
    position: Inputs.Base.surfaceContinuityEnum.position,
    tangent: Inputs.Base.surfaceContinuityEnum.tangent,
    curvature: Inputs.Base.surfaceContinuityEnum.curvature,
};

const FIELDS_OF_INPUTS: Readonly<Record<string, readonly (string | number)[]>> = {
    degreeU: ["degree", 0],
    degreeV: ["degree", 1],
    poleCountU: ["counts", 0],
    poleCountV: ["counts", 1],
    poleIndexes: ["moves"],
};

function inDocumentTerms<T>(path: string, make: () => T): T {
    try {
        return make();
    } catch (error) {
        if (error instanceof InputError) {
            const field = error.property === undefined ? undefined : FIELDS_OF_INPUTS[error.property];
            throw new DesignProblem(field === undefined ? path : pointer(path, ...field), error.message);
        }
        throw error;
    }
}

function pairOf(given: readonly Models.OCCT.DesignNumber[], least: number, path: string, run: DesignRun): Pair {
    return [countOf(given[0], run.parameters, pointer(path, 0), least), countOf(given[1], run.parameters, pointer(path, 1), least)];
}

function netOf(body: BodyState, index: number, path: string, run: DesignRun): Read {
    const face = run.occt.shapes.face.getFace({ shape: body.shape, index });
    try {
        const read = run.occt.shapes.face.nurbsSurfaceOf({ shape: face, convert: true });
        if (!read.untrimmed) {
            throw new DesignProblem(pointer(path, "face"), "this face does not cover its whole surface, as a hole or a cut trims it; a freeform face's edges run along the sides of its surface");
        }
        return { net: read.surface, reversed: run.occt.shapes.shape.getOrientation({ shape: face }) === Inputs.OCCT.topAbsOrientationEnum.reversed };
    } finally {
        release(face);
    }
}

function raisedAndRefined(net: Net, degree: Pair, counts: Pair | undefined, path: string, run: DesignRun): Net {
    return inDocumentTerms(path, () => {
        const raised = run.base.nurbs.surface.elevateDegree({ surface: net, degreeU: degree[0], degreeV: degree[1] });
        return counts === undefined ? raised : run.base.nurbs.surface.refine({ surface: raised, poleCountU: counts[0], poleCountV: counts[1] });
    });
}

function refined(net: Net, feature: Feature, path: string, run: DesignRun): Net {
    const through = (feature.refinedThrough ?? []).reduce((each, step, at) => {
        const where = pointer(path, "refinedThrough", at);
        const degree = step.degree === undefined ? [each.degreeU, each.degreeV] as Pair : pairOf(step.degree, 1, pointer(where, "degree"), run);
        const counts = step.counts === undefined ? undefined : pairOf(step.counts, 2, pointer(where, "counts"), run);
        return raisedAndRefined(each, degree, counts, where, run);
    }, net);
    const degree = pairOf(feature.degree ?? [FREEFORM_DEGREE, FREEFORM_DEGREE], 1, pointer(path, "degree"), run);
    const counts = feature.counts === undefined ? undefined : pairOf(feature.counts, 2, pointer(path, "counts"), run);
    return raisedAndRefined(through, degree, counts, path, run);
}

function periodicOf(net: Net): [boolean, boolean] {
    return [net.periodicU === true, net.periodicV === true];
}

function lockedOf(net: Net, feature: Feature, run: DesignRun): boolean[][] {
    const sides = Object.fromEntries(heldSides(feature, periodicOf(net)).map(([side, continuity]) => [side, CONTINUITY[continuity]]));
    return run.base.nurbs.surface.lockedPoles({ surface: net, ...sides });
}

function indexOf(value: Models.OCCT.DesignNumber, last: number, what: string, path: string, run: DesignRun): number {
    const index = numberOf(value, run.parameters, path);
    if (!Number.isInteger(index) || index < 0 || index > last) {
        throw new DesignProblem(path, `the ${what} is ${index}, and the refined net's ${what}s run from 0 to ${last}`);
    }
    return index;
}

function moved(net: Net, locked: readonly (readonly boolean[])[], feature: Feature, path: string, run: DesignRun): Net {
    const moves = feature.moves ?? [];
    if (moves.length === 0) {
        return net;
    }
    const poleIndexes = moves.map((move, at): Pair => {
        const where = pointer(path, "moves", at, "at");
        const row = indexOf(move.at[0], net.poles.length - 1, "row", pointer(where, 0), run);
        const column = indexOf(move.at[1], net.poles[0]!.length - 1, "column", pointer(where, 1), run);
        if (locked[row]![column]!) {
            throw new DesignProblem(where, `the control point at row ${row}, column ${column} is held by the continuity of a side of the face: move a point further in, raise the counts for more points, or ask less continuity of that side`);
        }
        return [row, column];
    });
    const translations = moves.map((move, at) => pointOf(move.by, run.parameters, pointer(path, "moves", at, "by")));
    return inDocumentTerms(path, () => run.base.nurbs.surface.movePoles({ surface: net, poleIndexes, translations }));
}

function reshaped(feature: Feature, path: string, run: DesignRun): DesignOutcome {
    const body = bodyOf(feature.body, run);
    const index = oneFaceOf(feature.face, body, pointer(path, "face"), run);
    const madeBy = (body.names[index] ?? []).map(name => name.slice(0, name.indexOf(":"))).find(id => body.cages?.has(id) === true);
    if (madeBy !== undefined) {
        throw new DesignProblem(pointer(path, "face"), run.cageFeatures.has(madeBy)
            ? `this face follows the cage of "${editedCageOf(madeBy, run)}": move the cage's points to shape it, rather than a freeform face`
            : `this face comes from "${madeBy}", which made it from a body with faces that follow a subd cage and kept no names to tell them apart: a freeform face reshapes only faces no cage made`);
    }
    const read = netOf(body, index, path, run);
    run.trace?.set(path, { indexes: [index], periodic: periodicOf(read.net) });
    const net = refined(read.net, feature, path, run);
    const held = lockedOf(net, feature, run);
    const listed: Models.OCCT.DesignBuiltNet = { id: feature.id, surface: net, held, reversed: read.reversed };
    run.nets?.set(feature.id, listed);
    const surface = moved(net, held, feature, path, run);
    const blamed = (feature.moves ?? []).length > 0 ? pointer(path, "moves") : pointer(path, "face");
    const made = unlessTrapped(run.occ, () => run.occt.shapes.face.replaceSurfaceWithHistory({ shape: body.shape, index, surface }), error => {
        throw new DesignProblem(blamed, `the reshaped face could not take the old one's place: ${messageOf(error)}`);
    });
    const history = made.histories[0]!;
    const given = new Map<number, string[]>();
    give(given, history.faces[index] ?? [], nameOf(feature.id, "face"));
    return { kind: "body", shape: made.shape, names: carryNames(faceCount(made.shape, run), [{ names: body.names, history }], given), net: listed };
}

/** Reshapes one face of the body a freeform face feature names, by the control points of its surface. */
export function freeformPlan(feature: Feature, path: string, run: DesignRun): DesignPlan {
    return { reads: [bodyKey(feature.body)], make: () => reshaped(feature, path, run) };
}
