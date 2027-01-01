import type { Base } from "@bitbybit-dev/base";
import { isTriple, unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { add3, cross3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { MoverWay } from "./mover-types";
import { PadControl } from "./pad-control";
import type { SceneMoverOptions, SceneMoverPlace, SceneMoverValues, ScenePadPlane, SceneRailMeasure } from "./scene-kinds-types";
import { isSize } from "./scene-number-info";
import type { StageControl, StageTools } from "./scene-stage-types";
import { TrackControl } from "./track-control";
import type { TrackOptions } from "./track-types";

const WAYS: readonly MoverWay[] = ["along", "across", "up"];

const scaleAlong = ({ scale = 1 }: SceneMoverPlace, way: MoverWay): number => (typeof scale === "number" ? scale : scale[WAYS.indexOf(way)]!);

export const isLostMover = (place: SceneMoverPlace): boolean =>
    !isTriple(place.from) || !unitOf(cross3(place.along, place.across)) || !unitOf(place.up) || !isSize(place.radius) || !WAYS.every((way) => isSize(scaleAlong(place, way)));

const keysAmong = (...keys: (string | undefined)[]): string[] => keys.filter((key) => key !== undefined);

export const moverGrips = ({ along, across, up, turn }: SceneMoverValues): string[][] =>
    [keysAmong(along, across), keysAmong(up), keysAmong(turn)].filter(({ length }) => length > 0);

export function moverControls(tools: StageTools, { id, values, update, place }: SceneMoverOptions): StageControl[] {
    const made: StageControl[] = [];
    const now = (): SceneMoverPlace => (typeof place === "function" ? place() : place);
    const standing = (frame: SceneMoverPlace, without: readonly MoverWay[]): Base.Point3 => WAYS.reduce<Base.Point3>((at, way) => {
        const key = without.includes(way) ? undefined : values[way];
        const steps = key === undefined ? undefined : tools.numberNow(key);
        const direction = unitOf(frame[way]);
        return steps === undefined || !direction ? at : add3(at, scale3(direction, steps * scaleAlong(frame, way)));
    }, frame.from);
    const addTrack = (options: TrackOptions): void => {
        made.push(new TrackControl(tools, options, { group: id, silent: made.length > 0 }));
    };
    const railAlong = (way: MoverWay, lift: number) => (): SceneRailMeasure => {
        const frame = now();
        const from = standing(frame, [way]);
        const direction = unitOf(frame[way]);
        return { from: direction ? add3(from, scale3(direction, lift * frame.radius)) : from, direction: frame[way], scale: scaleAlong(frame, way) };
    };
    const { along, across, up, turn } = values;
    if (along !== undefined && across !== undefined) {
        const floor = (): ScenePadPlane => {
            const frame = now();
            return { from: standing(frame, ["along", "across"]), directions: [frame.along, frame.across], scale: [scaleAlong(frame, "along"), scaleAlong(frame, "across")] };
        };
        made.push(new PadControl(tools, { kind: "pad", id: `${id}.floor`, values: [along, across], update, resting: "mark", place: floor }, id));
    } else if (along !== undefined) {
        addTrack({ kind: "rail", id: `${id}.along`, value: along, update, resting: "mark", place: railAlong("along", 0) });
    } else if (across !== undefined) {
        addTrack({ kind: "rail", id: `${id}.across`, value: across, update, resting: "mark", place: railAlong("across", 0) });
    }
    if (up !== undefined) {
        addTrack({ kind: "rail", id: `${id}.up`, value: up, update, resting: "mark", place: railAlong("up", 1) });
    }
    if (turn !== undefined) {
        addTrack({
            kind: "dial", id: `${id}.turn`, value: turn, update, resting: "mark", place: () => {
                const frame = now();
                return { center: standing(frame, []), axis: frame.turnAxis ?? frame.up, zero: frame.along, radius: frame.radius };
            },
        });
    }
    return made;
}
