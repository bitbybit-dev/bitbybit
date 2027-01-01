import { PlaneFaceControl } from "./plane-face-control";
import { PLANE_AT_REST, planeRail, planeStandOf, planeTiltDial, planeTurnDial } from "./plane-stand";
import type { PlaneStand } from "./plane-types";
import type { ScenePlaneOptions, ScenePlanePlace, ScenePlaneValues } from "./scene-kinds-types";
import type { StageControl, StageTools } from "./scene-stage-types";
import { TrackControl } from "./track-control";
import type { TrackOptions } from "./track-types";

export const isLostPlane = (place: ScenePlanePlace): boolean => planeStandOf(place, PLANE_AT_REST) === undefined;

export const planeGrips = ({ offset, turn, tilt, flipped }: ScenePlaneValues): string[][] =>
    [offset, turn, tilt, flipped].flatMap((key) => (key === undefined ? [] : [[key]]));

export function planeControls(tools: StageTools, options: ScenePlaneOptions): StageControl[] {
    const { id, values: { offset, turn, tilt }, update, place, marks } = options;
    const numberOf = (key: string | undefined): number => (key === undefined ? 0 : tools.numberNow(key) ?? 0);
    const keys = planeGrips(options.values).flat();
    const standNow = (): PlaneStand | undefined => (keys.some((key) => tools.describe(key) !== undefined)
        ? planeStandOf(typeof place === "function" ? place() : place, { offset: numberOf(offset), turn: numberOf(turn), tilt: numberOf(tilt) })
        : undefined);
    const tracks: TrackOptions[] = [];
    if (offset !== undefined) {
        tracks.push({ kind: "rail", id: `${id}.offset`, value: offset, update, resting: "mark", marks, place: () => planeRail(standNow()) });
    }
    if (turn !== undefined) {
        tracks.push({ kind: "dial", id: `${id}.turn`, value: turn, update, resting: "mark", place: () => planeTurnDial(standNow()) });
    }
    if (tilt !== undefined) {
        tracks.push({ kind: "dial", id: `${id}.tilt`, value: tilt, update, resting: "mark", place: () => planeTiltDial(standNow()) });
    }
    return [new PlaneFaceControl(tools, options, standNow), ...tracks.map((track, at) => new TrackControl(tools, track, { group: id, silent: at > 0 }))];
}
