import type { Base } from "@bitbybit-dev/base";
import { along, crossed, gapOf, inRadians, lengthOf, placedAxes, turnFrom, turnOnto, turnVectorOf } from "./geometry";
import { GROUND } from "./kinematics.constants";
import type { AxisName, HeldParts, JointMotion, KnownSlopes, LinkTask, Match, MechanismModel, Mismatch, Placement, PlaceTask, Rule, SpinLimit, TreeJoint, ValueTask } from "./kinematics-types";
import { addMoveSlopes, linkPlace } from "./tree";

const ALL: readonly AxisName[] = ["x", "y", "z"];
const TURNS: Readonly<Record<HeldParts["turns"], readonly AxisName[]>> = { all: ALL, axis: ["x", "y"], none: [] };
const HELD_BY_LOOP: Readonly<Record<JointMotion, HeldParts>> = {
    fastened: { moves: ALL, turns: "all" },
    revolute: { moves: ALL, turns: "axis" },
    ball: { moves: ALL, turns: "none" },
    slider: { moves: ["x", "y"], turns: "all" },
    cylindrical: { moves: ["x", "y"], turns: "axis" },
    planar: { moves: ["z"], turns: "axis" },
    free: { moves: [], turns: "none" },
};
const HELD_BY_TASK: Readonly<Record<PlaceTask, HeldParts>> = {
    point: { moves: ALL, turns: "none" },
    direction: { moves: [], turns: "axis" },
    axis: { moves: ALL, turns: "axis" },
    frame: { moves: ALL, turns: "all" },
};

export const loopMatch = ({ motion, parent, child, axes, childAxes = axes }: TreeJoint): Match => ({ ...HELD_BY_LOOP[motion], link: child, axes: childAxes, onLink: parent, onAxes: axes, weight: 1 });

export const taskMatch = ({ task, link, axes, goal, weight }: LinkTask): Match => ({ ...HELD_BY_TASK[task], link, axes, onLink: GROUND, onAxes: goal, weight });

export const mismatch = (placement: Placement, { link, axes, onLink, onAxes, turns }: Match): Mismatch => {
    const here = placedAxes(linkPlace(placement, link), axes);
    const held = placedAxes(linkPlace(placement, onLink), onAxes);
    const turn: Base.Vector3 = turns === "none" ? [0, 0, 0] : turnVectorOf(turns === "all" ? turnFrom(held.turn, here.turn) : turnOnto(held.z, here.z));
    return { here, held, gap: gapOf(here.origin, held.origin), turn };
};

const whileTheyStand = ({ link, onLink }: Match, read: (placement: Placement) => number[][]): ((placement: Placement) => number[][]) => {
    let known: KnownSlopes | undefined;
    return placement => {
        const [place, onPlace] = [linkPlace(placement, link), linkPlace(placement, onLink)];
        if (known?.place !== place || known.onPlace !== onPlace) {
            known = { place, onPlace, rows: read(placement) };
        }
        return known.rows;
    };
};

const emptyRow = ({ values }: MechanismModel): number[] => new Array<number>(values).fill(0);

export const matchRule = (model: MechanismModel, match: Match): Rule => {
    const { link, onLink, moves, weight } = match;
    const turns = TURNS[match.turns];
    const moveShare = weight / model.size;
    return {
        rows: moves.length + turns.length,
        misses: placement => {
            const { held, gap, turn } = mismatch(placement, match);
            return [...moves.map(axis => along(gap, held[axis]) * moveShare), ...turns.map(axis => along(turn, held[axis]) * weight)];
        },
        slopes: whileTheyStand(match, placement => {
            const here = placedAxes(linkPlace(placement, link), match.axes);
            const held = placedAxes(linkPlace(placement, onLink), match.onAxes);
            const rowOf = (turning: Base.Vector3, moving: Base.Vector3 | undefined, share: number): number[] => {
                const row = emptyRow(model);
                addMoveSlopes(model, placement, link, turning, moving, share, row);
                addMoveSlopes(model, placement, onLink, turning, moving, -share, row);
                return row;
            };
            return [...moves.map(axis => rowOf(crossed(here.origin, held[axis]), held[axis], moveShare)), ...turns.map(axis => rowOf(held[axis], undefined, weight))];
        }),
    };
};

export const valueRule = (model: MechanismModel, { value, goal, weight }: ValueTask): Rule => {
    const share = weight / model.paces[value]!;
    const row = emptyRow(model).map((_, at) => (at === value ? share : 0));
    return { rows: 1, misses: ({ values }) => [(values[value]! - goal) * share], slopes: () => [row] };
};

export const spinLimitRule = (model: MechanismModel, { firstValue, most }: SpinLimit): Rule => {
    const sources = ALL.map((_, at) => model.follows[firstValue + at]!.source);
    const spinOf = ({ values }: Placement): Base.Vector3 => sources.map(source => values[source]!) as Base.Vector3;
    return {
        rows: 1,
        misses: placement => [inRadians(most - lengthOf(spinOf(placement)))],
        slopes: placement => {
            const spin = spinOf(placement);
            const angle = lengthOf(spin);
            const row = emptyRow(model);
            sources.forEach((source, at) => {
                row[source] = angle === 0 ? 0 : inRadians(-spin[at]! / angle);
            });
            return [row];
        },
    };
};
