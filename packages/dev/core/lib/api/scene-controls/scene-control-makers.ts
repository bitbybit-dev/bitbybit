import { isTriple } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { ArrowControl } from "./arrow-control";
import { arrowMistake } from "./arrow-stand";
import { CardsControl } from "./cards-control";
import { ChoiceControl } from "./choice-control";
import { choiceFormOf } from "./choice-layout";
import { DividerControl } from "./divider-control";
import { isDivided } from "./divider-cuts";
import { dividerFrontOf } from "./divider-front";
import { GizmoControl } from "./gizmo-control";
import { gizmoKeys, gizmoMistake, isGizmoValue } from "./gizmo-options";
import { isLostMover, moverControls, moverGrips } from "./mover-controls";
import { padMistake } from "./pad-area";
import { PadControl } from "./pad-control";
import { isLostPlane, planeControls, planeGrips } from "./plane-controls";
import type { SceneControlOptions } from "./scene-kinds-types";
import type { SceneControlKind } from "./scene-control-types";
import { limitMistake } from "./scene-limits";
import { isListInfo, LOST } from "./scene-number-info";
import type { StageControl, StageTools } from "./scene-stage-types";
import type { SceneValueInfo, SceneValuesPort } from "./scene-values-types";
import { ShapeControl } from "./shape-control";
import { shapeMistake } from "./shape-course";
import { TrackControl } from "./track-control";
import { placeMistake } from "./track-course";
import { lineOfCurve } from "./track-path";

const KINDS: Readonly<Record<SceneControlKind, string>> = {
    rail: "a number", dial: "a number", repeat: "a number", pad: "numbers", arrow: "numbers", mover: "numbers", plane: "numbers and a switch", shape: "lists of numbers",
    gizmo: "a position of three numbers and a turn of four, a quaternion",
    divider: "a list of numbers or their count", choice: "a switch, a number or a value with options", cards: "a value with options",
};

const isKind = (kind: string): kind is SceneControlKind => Object.keys(KINDS).includes(kind);

function gripsOf(options: SceneControlOptions): readonly (readonly string[])[] {
    switch (options.kind) {
        case "pad": case "arrow": case "shape": return [options.values];
        case "mover": return moverGrips(options.values);
        case "gizmo": return [gizmoKeys(options.values)];
        case "plane": return planeGrips(options.values);
        default: return [[options.value]];
    }
}

function suits(options: SceneControlOptions, key: string, info: SceneValueInfo): boolean {
    switch (options.kind) {
        case "plane": return typeof info.value === (key === options.values.flipped ? "boolean" : "number");
        case "divider": return isDivided(info);
        case "shape": return isListInfo(info);
        case "gizmo": return isGizmoValue(options.values, key, info.value);
        case "choice": return choiceFormOf(info) !== undefined;
        case "cards": return info.options !== undefined;
        default: return typeof info.value === "number";
    }
}

function readsLimits(options: SceneControlOptions, key: string, info: SceneValueInfo): boolean {
    switch (options.kind) {
        case "gizmo": return key === options.values.position;
        case "cards": return false;
        case "choice": return choiceFormOf(info) === "steps";
        default: return typeof info.value !== "boolean";
    }
}

const endlessLimit = (options: SceneControlOptions, key: string, info: SceneValueInfo | undefined): string | undefined =>
    (info && readsLimits(options, key, info) ? limitMistake(key, info, options.kind === "gizmo") : undefined);

const isShown = (options: SceneControlOptions, key: string, info: SceneValueInfo): boolean =>
    suits(options, key, info) && info.options?.length !== 0 && (typeof info.value !== "number" || Number.isFinite(info.value)) && endlessLimit(options, key, info) === undefined;

function lostPlace(options: SceneControlOptions): string | undefined {
    switch (options.kind) {
        case "rail": case "dial": case "repeat": return placeMistake(options);
        case "pad": return padMistake(options);
        case "arrow": return arrowMistake(options);
        case "shape": return shapeMistake(options);
        case "choice": return typeof options.place === "function" || options.place === undefined || isTriple(options.place) ? undefined : "The place of a choice needs three finite numbers.";
        case "divider": return typeof options.place === "function" || dividerFrontOf(options.place) ? undefined : "The front of a divider needs a length, a width and two directions that run apart.";
        case "mover": return typeof options.place !== "function" && isLostMover(options.place) ? "A mover needs a place to start from, its directions need a length, `along` and `across` must run apart, and its scale and radius must not be 0." : undefined;
        case "gizmo": return gizmoMistake(options);
        case "plane": return typeof options.place !== "function" && isLostPlane(options.place) ? "A plane needs a frame to stand in, with an origin, a normal and a direction that run apart, and a size above 0." : undefined;
        default: return undefined;
    }
}

function isOffCurve(options: SceneControlOptions, port: SceneValuesPort): boolean {
    if (options.kind === "rail" && "at" in options.place) {
        return lineOfCurve(options.place, port.describe(options.value) ?? LOST) === undefined;
    }
    if (options.kind === "pad" && "at" in options.place) {
        const [first, second] = options.values.map((key) => Number(port.describe(key)?.value)) as [number, number];
        return !isTriple(options.place.at(first, second));
    }
    return false;
}

function placedNow(options: SceneControlOptions): SceneControlOptions {
    return typeof options.place === "function" ? { ...options, place: options.place() } as SceneControlOptions : options;
}

export function standsNow(options: SceneControlOptions, port: SceneValuesPort, changed: readonly string[]): boolean {
    if (options.kind === "arrow" && options.readOnly) {
        return false;
    }
    const grips = gripsOf(options).filter((keys) => keys.some((key) => port.describe(key) !== undefined));
    const placed = placedNow(options);
    return grips.length > 0
        && grips.every((keys) => keys.every((key) => {
            const info = port.describe(key);
            return changed.includes(key) && info !== undefined && isShown(options, key, info);
        }))
        && lostPlace(placed) === undefined && !isOffCurve(placed, port);
}

export function mistakeOf(options: SceneControlOptions, port: SceneValuesPort): string | undefined {
    const kind: string = options.kind;
    if (!isKind(kind)) {
        return `There is no control of the kind "${kind}". The kinds are ${Object.keys(KINDS).join(", ")}.`;
    }
    const keys = gripsOf(options).flat();
    const wrong = keys.find((key) => {
        const info = port.describe(key);
        return info !== undefined && !suits(options, key, info);
    });
    if (wrong !== undefined) {
        return `The control "${kind}" changes ${KINDS[kind]}, and the value "${wrong}" does not fit that.`;
    }
    if (keys.length === 0) {
        return `A ${kind} needs at least one value to change.`;
    }
    return keys.map((key) => endlessLimit(options, key, port.describe(key))).find((mistake) => mistake !== undefined) ?? lostPlace(options);
}

export function newControls(tools: StageTools, options: SceneControlOptions): StageControl[] {
    switch (options.kind) {
        case "rail": case "dial": case "repeat": return [new TrackControl(tools, options)];
        case "divider": return [new DividerControl(tools, options)];
        case "pad": return [new PadControl(tools, options)];
        case "arrow": return [new ArrowControl(tools, options)];
        case "shape": return [new ShapeControl(tools, options)];
        case "mover": return moverControls(tools, options);
        case "gizmo": return [new GizmoControl(tools, options)];
        case "plane": return planeControls(tools, options);
        case "choice": return [new ChoiceControl(tools, options)];
        case "cards": return [new CardsControl(tools, options)];
    }
}
