import { isRecord } from "@bitbybit-dev/base";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { releasedOnError } from "../base/release";
import type { DesignOutcome } from "./cache";
import { IDLE_HOLES_NOTE } from "./constants";
import { bodyOf, faceCount, isStillAt, notedBoolean, NOTHING_LEFT_NOTE, startFrame } from "./helpers";
import { holeSizeOf, tappedWallsOf } from "./hole-fastener";
import { depthWithinReach, idleHoles } from "./hole-reach";
import type { DrilledBody, Drilling, HoleForm, HolePlace, HolePosition, HoleSize, WrittenOnSketch } from "./hole-types";
import { carryNames, copyNameOf, give, nameOf } from "./names";
import { carriedFrame, tripleOf } from "./placement";
import { DesignProblem, pointer } from "./problems";
import type { BodyState, DesignPlan, DesignRun } from "./state";
import { bodyKey, sketchKey } from "./state";
import type { NamedShape } from "./steps-types";
import { pairOf } from "./pen-values";
import { numberOf } from "./values";

type Hole = Models.OCCT.DesignHoleFeature;

type HolesWithHistory = Models.OCCT.ShapeWithHistories<NamedShape["shape"]>;

export function isOffFace(on: object): boolean {
    return "plane" in on || "frame" in on;
}

export function isOnSketch(on: unknown): on is WrittenOnSketch {
    return isRecord(on) && "sketch" in on;
}

export function checkHolePlacing(feature: Readonly<Record<string, unknown>>, path: string): void {
    const { on, flip } = feature;
    if (!isRecord(on)) {
        return;
    }
    const isPlacedBySketch = isOnSketch(on);
    if (!isOffFace(on) && !isPlacedBySketch) {
        if (flip === true) {
            throw new DesignProblem(pointer(path, "flip"), "a hole on a face goes into the body, so flip turns only holes on a plane, a frame or a sketch");
        }
        return;
    }
    const beside = ["origin", "direction"].find(key => feature[key] !== undefined);
    if (beside !== undefined) {
        throw new DesignProblem(pointer(path, beside), "origin and direction lay the axes on a face: a plane, a frame or a sketch has its own, so leave them out");
    }
    if (isPlacedBySketch && feature["at"] !== undefined) {
        throw new DesignProblem(pointer(path, "at"), "a hole on a sketch is drilled at the sketch's points: leave at out");
    }
}

export function sizeOf(feature: Hole, path: string, run: DesignRun): HoleSize {
    const { fastener, counterbore, countersink } = feature;
    const numberAt = (value: unknown, ...at: string[]): number => numberOf(value, run.parameters, pointer(path, ...at));
    const fastened = fastener === undefined ? undefined : holeSizeOf(fastener, run.parameters, pointer(path, "fastener"), run.unit);
    return {
        diameter: fastened?.diameter ?? numberAt(feature.diameter, "diameter"),
        counterbore: counterbore === undefined ? fastened?.counterbore : { diameter: numberAt(counterbore.diameter, "counterbore", "diameter"), depth: numberAt(counterbore.depth, "counterbore", "depth") },
        countersink: countersink === undefined ? fastened?.countersink : { diameter: numberAt(countersink.diameter, "countersink", "diameter"), angle: numberAt(countersink.angle, "countersink", "angle") },
        tapped: fastened?.tapped === true,
    };
}

function positionsOf({ on, at = [] }: Hole, path: string, run: DesignRun): HolePosition[] {
    if ("sketch" in on) {
        const drawn = run.sketches.get(on.sketch)!.points;
        return on.points === undefined ? [...drawn] : on.points.map(id => drawn.find(point => point.id === id)!);
    }
    return at.map((position, index): HolePosition => {
        const place = pointer(path, "at", index);
        return Array.isArray(position)
            ? { at: pairOf(position, place, run.parameters) }
            : { id: position.id, at: [numberOf(position.x, run.parameters, pointer(place, "x")), numberOf(position.y, run.parameters, pointer(place, "y"))] };
    });
}

function startsAtItsFrame({ on, flip }: Hole, start: Inputs.Base.Frame, body: BodyState, path: string, run: DesignRun): boolean {
    if (!("sketch" in on)) {
        return isOffFace(on);
    }
    const sketch = run.features.get(on.sketch)!.feature as Models.OCCT.DesignSketchFeature;
    return flip === true || !("face" in sketch.on) || !isStillAt(start, sketch.on.face, body, pointer(path, "on"), run);
}

function drillingOf(feature: Hole, path: string, body: BodyState, run: DesignRun): Drilling {
    const start = startFrame(feature.on, feature, body, path, run);
    const startsAtFrame = startsAtItsFrame(feature, start, body, path, run);
    const normal = feature.flip === true ? tripleOf(run.base.vector.neg({ vector: start.normal }).map(component => component + 0)) : start.normal;
    const places = positionsOf(feature, path, run).map(({ id, at }): HolePlace => ({
        frame: { origin: run.base.frame.pointToWorld({ frame: start, point: [...at, 0] }), normal, direction: start.direction },
        names: [nameOf(feature.id, "wall"), ...(id === undefined ? [] : [nameOf(feature.id, "wall", id)])],
        threadNames: feature.fastener?.fit === "tapped" ? [nameOf(feature.id, "thread")] : [],
    }));
    const form: HoleForm = {
        size: sizeOf(feature, path, run),
        depth: feature.depth === undefined ? 0 : numberOf(feature.depth, run.parameters, pointer(path, "depth")),
        tipAngle: feature.tipAngle === undefined ? 0 : numberOf(feature.tipAngle, run.parameters, pointer(path, "tipAngle")),
        startsAtFrame,
    };
    run.trace?.set(path, { frame: start, startsAtFrame });
    return { form, places };
}

export function copiedDrilling({ form, places }: Drilling, transformation: Inputs.Base.TransformMatrixes, copier: string, index: number, run: DesignRun): Drilling {
    const renamed = (names: readonly string[]): string[] => names.map(name => copyNameOf(name, copier, index));
    return { form, places: places.map(({ frame, names, threadNames }) => ({ frame: carriedFrame(frame, transformation, run.base), names: renamed(names), threadNames: renamed(threadNames) })) };
}

function madeHoles(shape: NamedShape["shape"], drilling: Drilling, run: DesignRun): HolesWithHistory {
    const { form: { size, tipAngle, startsAtFrame }, places } = drilling;
    const common = { shape, frames: places.map(({ frame }) => frame), diameter: size.diameter, depth: depthWithinReach(shape, drilling, run), tipAngle, startsAtFrame };
    if (size.counterbore !== undefined) {
        return run.occt.features.counterboredHolesWithHistory({ ...common, counterboreDiameter: size.counterbore.diameter, counterboreDepth: size.counterbore.depth });
    }
    if (size.countersink !== undefined) {
        return run.occt.features.countersunkHolesWithHistory({ ...common, countersinkDiameter: size.countersink.diameter, countersinkAngle: size.countersink.angle });
    }
    return run.occt.features.holesWithHistory(common);
}

export function drilledBody(body: NamedShape, drilling: Drilling, run: DesignRun): DrilledBody {
    const { shape, histories } = notedBoolean(madeHoles(body.shape, drilling, run), run);
    return releasedOnError([shape], () => {
        const given = new Map<number, string[]>();
        const walls = histories.slice(1).map(history => history.faces.flat());
        walls.forEach((faces, index) => {
            const { frame, names, threadNames } = drilling.places[index]!;
            give(given, faces, ...names);
            if (threadNames.length > 0) {
                give(given, tappedWallsOf(shape, faces, frame, drilling.form.size.diameter / 2, run), ...threadNames);
            }
        });
        const missed = drilling.places.filter((_, index) => walls[index]!.length === 0);
        return { shape, names: carryNames(faceCount(shape, run), [{ names: body.names, history: histories[0]! }], given), idle: idleHoles(body.shape, histories[0]!, drilling.form, missed, run) };
    });
}

function drilled(body: BodyState, drilling: Drilling, run: DesignRun): DesignOutcome {
    const { shape, names, idle } = drilledBody(body, drilling, run);
    if (names.length === 0) {
        run.notes.push(NOTHING_LEFT_NOTE);
    } else if (idle === drilling.places.length) {
        run.notes.push(IDLE_HOLES_NOTE);
    }
    return { kind: "body", shape, names };
}

export function holePlan(feature: Hole, path: string, run: DesignRun): DesignPlan {
    const before = run.bodies.get(feature.body);
    let drilling: Drilling | undefined;
    run.drillings.set(feature.id, () => drilling ??= drillingOf(feature, path, before!, { ...run, rebinding: { ...run.rebinding, entries: [], hints: undefined } }));
    return {
        reads: [bodyKey(feature.body), ...("sketch" in feature.on ? [sketchKey(feature.on.sketch)] : [])],
        make: () => {
            const body = bodyOf(feature.body, run);
            drilling = drillingOf(feature, path, body, run);
            return drilled(body, drilling, run);
        },
    };
}
