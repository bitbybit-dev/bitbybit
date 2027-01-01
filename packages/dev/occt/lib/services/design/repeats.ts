import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { madeFromEach, release, releasedOnError } from "../base/release";
import type { DesignOutcome } from "./cache";
import { FULL_TURN, NOTHING_TO_REPEAT } from "./constants";
import type { Farther } from "./extrude-extent-types";
import { bodyOf, faceCount, idleCopiesNote } from "./helpers";
import { copiedDrilling, drilledBody } from "./holes";
import { carryNames, copyNames } from "./names";
import { tripleOf, unitVector } from "./placement";
import { cleanedUp, cleanedUpOnError, DesignProblem, pointer } from "./problems";
import { movedAfterProblem, movesBody } from "./repeat-check";
import type { Copying, CopyCounts, Repeatable, RepeatableSweep, Repeated, RepeatedHoles, RepeatedShape, Repeating, RepeatingFeatures } from "./repeats-types";
import { movedSheet } from "./sheet-features";
import type { DesignPlan, DesignRun, FeatureSource } from "./state";
import { bodyKey, sketchKey } from "./state";
import { combined, idleTools, sketchesOf, sweptShape } from "./steps";
import type { NamedShape, Sweeping } from "./steps-types";
import { MAX_PATTERN_COUNT, countOf, directionOf, numberOf, pointOf } from "./values";

type Feature = Models.OCCT.DesignFeature;

export function isRepeating(feature: Feature): feature is Repeating {
    return feature.type === "linearPattern" || feature.type === "polarPattern" || feature.type === "mirror";
}

export function repeatsFeatures(feature: Feature): feature is RepeatingFeatures {
    return isRepeating(feature) && feature.features !== undefined;
}

function besideTheAxis(origin: Inputs.Base.Point3, run: DesignRun): Farther {
    return middle => 2 * run.base.vector.length({ vector: tripleOf(run.base.vector.sub({ first: middle, second: origin })) });
}

function alongALine(feature: Models.OCCT.DesignLinearPatternFeature, path: string, run: DesignRun): Copying {
    const count = countOf(feature.count, run.parameters, pointer(path, "count"), 2, MAX_PATTERN_COUNT);
    const spacing = numberOf(feature.spacing, run.parameters, pointer(path, "spacing"));
    const vector = unitVector(directionOf(feature.direction, run.parameters, pointer(path, "direction")), pointer(path, "direction"), run.base);
    const shift = (index: number): Inputs.Base.Vector3 => tripleOf(run.base.vector.mul({ vector, scalar: spacing * index }));
    return {
        copies: count - 1,
        copy: (shape, index) => run.occt.transforms.translate({ shape, translation: shift(index) }),
        placing: index => run.base.transforms.translationXYZ({ translation: shift(index) }),
        farther: () => Math.abs(spacing) * (count - 1),
    };
}

function aboutAnAxis(feature: Models.OCCT.DesignPolarPatternFeature, path: string, run: DesignRun): Copying {
    const count = countOf(feature.count, run.parameters, pointer(path, "count"), 2, MAX_PATTERN_COUNT);
    const center = pointOf(feature.axis.origin, run.parameters, pointer(path, "axis", "origin"));
    const axis = directionOf(feature.axis.direction, run.parameters, pointer(path, "axis", "direction"));
    const angle = feature.angle === undefined ? FULL_TURN : numberOf(feature.angle, run.parameters, pointer(path, "angle"));
    if (angle === 0 || Math.abs(angle) > FULL_TURN) {
        throw new DesignProblem(pointer(path, "angle"), `the angle is not 0 and at most ${FULL_TURN} either way, not ${angle}`);
    }
    const step = Math.abs(angle) === FULL_TURN ? angle / count : angle / (count - 1);
    return {
        copies: count - 1,
        copy: (shape, index) => run.occt.transforms.rotateAroundCenter({ shape, angle: step * index, center, axis }),
        placing: index => run.base.transforms.rotationCenterAxis({ angle: step * index, axis, center }),
        farther: besideTheAxis(center, run),
    };
}

function mirroring(center: Inputs.Base.Point3, direction: Inputs.Base.Vector3, run: DesignRun): Inputs.Base.TransformMatrixes {
    return run.base.transforms.stretchDirFromCenter({ center, direction, scale: -1 });
}

function acrossAPlane(feature: Models.OCCT.DesignMirrorFeature, path: string, run: DesignRun): Copying {
    const origin = pointOf(feature.plane.origin, run.parameters, pointer(path, "plane", "origin"));
    const normal = directionOf(feature.plane.normal, run.parameters, pointer(path, "plane", "normal"));
    return {
        copies: 1,
        copy: shape => run.occt.transforms.mirrorAlongNormal({ shape, origin, normal }),
        placing: () => mirroring(origin, normal, run),
        farther: besideTheAxis(origin, run),
    };
}

function copyingOf(feature: Repeating, path: string, run: DesignRun): Copying {
    switch (feature.type) {
        case "linearPattern":
            return alongALine(feature, path, run);
        case "polarPattern":
            return aboutAnAxis(feature, path, run);
        default:
            return acrossAPlane(feature, path, run);
    }
}

function copyIndexes({ copies }: Copying): number[] {
    return Array.from({ length: copies }, (_, index) => index + 1);
}

function copiesOf(feature: Repeating, original: NamedShape, copying: Copying): NamedShape[] {
    const shapes = madeFromEach(copyIndexes(copying), index => copying.copy(original.shape, index));
    return shapes.map((shape, index) => ({ shape, names: copyNames(original.names, feature.id, index + 1) }));
}

function withCopies(body: NamedShape, join: RepeatedShape["join"], copies: readonly NamedShape[], run: DesignRun, counts?: CopyCounts): NamedShape {
    const result = combined(join, body.shape, copies.map(({ shape }) => shape), run);
    const sources = [body, ...copies].map(({ names }, index) => ({ names, history: result.histories[index]! }));
    return releasedOnError([result.shape], () => {
        if (counts !== undefined) {
            counts[join].made += copies.length;
            counts[join].idle += idleTools(join, result, body.shape, copies.map(({ shape }) => shape), run).length;
        }
        return { shape: result.shape, names: carryNames(faceCount(result.shape, run), sources, new Map()) };
    });
}

function mirrorImage(feature: Models.OCCT.DesignMirrorFeature, path: string, run: DesignRun): DesignOutcome {
    const body = bodyOf(feature.body, run);
    if (body.sheet !== undefined) {
        const center = pointOf(feature.plane.origin, run.parameters, pointer(path, "plane", "origin"));
        const direction = directionOf(feature.plane.normal, run.parameters, pointer(path, "plane", "normal"));
        const moved = movedSheet(body, mirroring(center, direction, run), run);
        return moved.kind === "body" ? { ...moved, names: copyNames(moved.names, feature.id, 1) } : moved;
    }
    const [image] = copiesOf(feature, body, acrossAPlane(feature, path, run));
    return { kind: "body", ...image! };
}

function repeatedBody(feature: Repeating, path: string, run: DesignRun): DesignOutcome {
    if (feature.type === "mirror" && feature.keepOriginal === false) {
        return mirrorImage(feature, path, run);
    }
    const body = bodyOf(feature.body, run);
    const copies = copiesOf(feature, body, copyingOf(feature, path, run));
    return cleanedUp(() => ({ kind: "body", ...withCopies(body, "add", copies, run) }), () => copies.forEach(({ shape }) => release(shape)));
}

export function asSweep(feature: RepeatableSweep): Sweeping {
    if (feature.type !== "boss" && feature.type !== "pocket") {
        return feature;
    }
    const { id, profile, body, distance } = feature;
    const extrude = { id, type: "extrude", profile, body } as const;
    if (feature.type === "boss") {
        return { ...extrude, distance: distance! };
    }
    return distance === undefined ? { ...extrude, through: true, flip: true, join: "cut" } : { ...extrude, distance: typeof distance === "number" ? -distance : `-(${distance})`, join: "cut" };
}

export function isDrilled(feature: Repeatable | RepeatingFeatures): feature is Models.OCCT.DesignHoleFeature {
    return feature.type === "hole";
}

function isHoles(item: Repeated): item is RepeatedHoles {
    return "drilling" in item;
}

function isShape(item: Repeated): item is RepeatedShape {
    return !isHoles(item);
}

function releaseShapesOf(items: readonly Repeated[]): void {
    items.filter(isShape).forEach(({ shape }) => release(shape));
}

function copiesMade(feature: RepeatingFeatures, path: string, run: DesignRun, counted: Map<string, number>): number {
    const originals = feature.features.reduce((sum, id) => sum + originalsCount(id, run, counted), 0);
    return originals === 0 ? 0 : originals * copyingOf(feature, path, run).copies;
}

function countedOriginals(id: string, run: DesignRun, counted: Map<string, number>): number {
    const { feature, path } = run.features.get(id)!;
    if (run.suppressed.has(id)) {
        return 0;
    }
    if (repeatsFeatures(feature)) {
        return copiesMade(feature, path, run, counted);
    }
    return isDrilled(feature as Repeatable) ? run.drillings.get(id)!().places.length : 1;
}

export function originalsCount(id: string, run: DesignRun, counted: Map<string, number>): number {
    const count = counted.get(id) ?? countedOriginals(id, run, counted);
    counted.set(id, count);
    return count;
}

function originalsOf(id: string, farther: Farther, run: DesignRun, counted: Map<string, number>): Repeated[] {
    const { feature, path } = run.features.get(id)!;
    if (repeatsFeatures(feature)) {
        return copiesOfFeatures(feature, path, farther, run, counted);
    }
    if (isDrilled(feature as Repeatable)) {
        return [{ drilling: run.drillings.get(id)!() }];
    }
    const sweep = asSweep(feature as RepeatableSweep);
    return [{ ...sweptShape(sweep, path, run, farther), join: sweep.body !== undefined && sweep.join === "cut" ? "cut" : "add" }];
}

function repeatedCopies(feature: RepeatingFeatures, original: Repeated, copying: Copying, run: DesignRun): Repeated[] {
    return isHoles(original)
        ? copyIndexes(copying).map(index => ({ drilling: copiedDrilling(original.drilling, copying.placing(index), feature.id, index, run) }))
        : copiesOf(feature, original, copying).map(copy => ({ ...copy, join: original.join }));
}

function copiesOfFeatures(feature: RepeatingFeatures, path: string, farther: Farther, run: DesignRun, counted: Map<string, number>): Repeated[] {
    const copying = copyingOf(feature, path, run);
    const originals: Repeated[] = [];
    return cleanedUp(() => {
        feature.features.filter(id => originalsCount(id, run, counted) > 0)
            .forEach(id => originals.push(...originalsOf(id, middle => farther(middle) + copying.farther(middle), run, counted)));
        const copies: Repeated[] = [];
        return cleanedUpOnError(() => {
            originals.forEach(original => copies.push(...repeatedCopies(feature, original, copying, run)));
            return copies;
        }, () => releaseShapesOf(copies));
    }, () => releaseShapesOf(originals));
}

export function inTurn<T>(items: readonly T[], isAlike: (first: T, second: T) => boolean): [T, ...T[]][] {
    return items.reduce<[T, ...T[]][]>((groups, item) => {
        const last = groups.at(-1);
        if (last !== undefined && isAlike(last[0], item)) {
            last.push(item);
        } else {
            groups.push([item]);
        }
        return groups;
    }, []);
}

function goTogether(first: Repeated, second: Repeated): boolean {
    return isHoles(first) ? isHoles(second) && first.drilling.form === second.drilling.form : !isHoles(second) && first.join === second.join;
}

function withHoles(body: NamedShape, copies: readonly RepeatedHoles[], run: DesignRun, counts: CopyCounts): NamedShape {
    const places = copies.flatMap(({ drilling }) => drilling.places);
    const { shape, names, idle } = drilledBody(body, { form: copies[0]!.drilling.form, places }, run);
    counts.cut.made += places.length;
    counts.cut.idle += idle;
    return { shape, names };
}

function repeatedOnto(body: NamedShape, group: readonly [Repeated, ...Repeated[]], run: DesignRun, counts: CopyCounts): NamedShape {
    const [first] = group;
    return isHoles(first) ? withHoles(body, group.filter(isHoles), run, counts) : withCopies(body, first.join, group.filter(isShape), run, counts);
}

function repeatedFeatures(feature: RepeatingFeatures, path: string, run: DesignRun): DesignOutcome {
    const body: NamedShape = bodyOf(feature.body, run);
    const counted = new Map<string, number>();
    const total = copiesMade(feature, path, run, counted);
    if (total > MAX_PATTERN_COUNT) {
        throw new DesignProblem(pointer(path, "features"), `it would make ${total} copies, and at most ${MAX_PATTERN_COUNT} are made`);
    }
    const copies = copiesOfFeatures(feature, path, () => 0, run, counted);
    return cleanedUp(() => {
        if (copies.length === 0) {
            run.notes.push(NOTHING_TO_REPEAT);
            return { kind: "body", shape: body.shape.clone(), names: body.names.map(names => [...names]) };
        }
        const counts: CopyCounts = { add: { made: 0, idle: 0 }, cut: { made: 0, idle: 0 } };
        const { shape, names } = inTurn(copies, goTogether).reduce((before, group) => cleanedUp(() => repeatedOnto(before, group, run, counts), () => {
            if (before !== body) {
                release(before.shape);
            }
        }), body);
        run.notes.push(...(["add", "cut"] as const).flatMap(join => counts[join].idle === 0 ? [] : [idleCopiesNote(join, counts[join].idle, counts[join].made)]));
        return { kind: "body", shape, names };
    }, () => releaseShapesOf(copies));
}

function repeatedIn(feature: RepeatingFeatures, run: DesignRun, found = new Map<string, FeatureSource>()): FeatureSource[] {
    feature.features.forEach(id => {
        if (run.suppressed.has(id) || found.has(id)) {
            return;
        }
        const source = run.features.get(id)!;
        found.set(id, source);
        if (repeatsFeatures(source.feature)) {
            repeatedIn(source.feature, run, found);
        }
    });
    return [...found.values()];
}

function refuseMoved(feature: RepeatingFeatures, path: string, run: DesignRun): void {
    const earlier = [...run.features.values()];
    feature.features.forEach((id, index) => {
        const made = earlier.findIndex(source => source.feature.id === id);
        const mover = earlier.slice(made + 1).find(source => movesBody(source.feature) && "body" in source.feature && source.feature.body === feature.body && !run.suppressed.has(source.feature.id));
        if (mover !== undefined) {
            throw new DesignProblem(pointer(path, "features", index), movedAfterProblem(id, mover.feature.id));
        }
    });
}

export function repeatPlan(feature: Repeating, path: string, run: DesignRun): DesignPlan {
    if (!repeatsFeatures(feature)) {
        return { reads: [bodyKey(feature.body)], make: () => repeatedBody(feature, path, run) };
    }
    refuseMoved(feature, path, run);
    const repeated = repeatedIn(feature, run).map(source => source.feature);
    const originals = repeated.filter(each => !isRepeating(each)) as Repeatable[];
    const sketches = originals.flatMap(each => isDrilled(each) ? [] : sketchesOf(asSweep(each)));
    return { reads: [bodyKey(feature.body), ...new Set(sketches.map(sketchKey))], drills: originals.filter(isDrilled).map(each => each.id), inherited: repeated, make: () => repeatedFeatures(feature, path, run) };
}
