import { heldDirections, withoutHeld } from "./freedom";
import { base } from "./geometry";
import { ACCEPTED_MISS, LEAST_PULL } from "./kinematics.constants";
import type { HeldBack, LimitWall, MechanismModel, MechanismTask, ReachSettings } from "./kinematics-types";
import { acceptedMiss, reachProblem } from "./reach";

const { math, vector } = base;

const lengthOf = (values: readonly number[]): number => vector.norm({ vector: [...values] });

const along = (first: readonly number[], second: readonly number[]): number => vector.dot({ first: [...first], second: [...second] });

const nearerStep = (pull: readonly number[], walls: readonly LimitWall[]): number[] => {
    const slopes = pull.map((_, value) => walls.map(({ inward }) => inward[value]!));
    const stepOf = (pushes: number[]): number[] => slopes.map((row, value) => along(row, pushes) - pull[value]!);
    return walls.length === 0 ? stepOf([]) : stepOf(math.closestValues({ start: walls.map(() => 0), misses: stepOf, slopes: () => slopes, least: walls.map(() => 0) }).values);
};

const wallsAt = ({ paces, least, most, spinLimits }: MechanismModel, values: readonly number[], rooms: readonly number[], roomRows: readonly number[][]): LimitWall[] => {
    const endWall = (ends: readonly number[], side: number) => (value: number, at: number): LimitWall[] =>
        (Math.abs(value - ends[at]!) <= ACCEPTED_MISS * paces[at]! ? [{ inward: values.map((_, other) => (other === at ? side : 0)), value: at }] : []);
    return [
        ...values.flatMap(endWall(least, 1)), ...values.flatMap(endWall(most, -1)),
        ...rooms.flatMap((room, at): LimitWall[] => (room <= ACCEPTED_MISS ? [{ inward: roomRows[at]!, ...(at < spinLimits.length ? { swing: at } : {}) }] : [])),
    ];
};

const holdersIn = (rows: readonly number[][], misses: readonly number[], held: readonly number[][], walls: readonly LimitWall[]): LimitWall[] => {
    const miss = lengthOf(misses);
    const pull = withoutHeld(rows[0]!.map((_, value) => rows.reduce((sum, row, at) => sum + row[value]! * misses[at]!, 0) / miss), held);
    const flat = walls.map(wall => ({ ...wall, inward: withoutHeld([...wall.inward], held) }));
    return walls.filter(({ inward, value, swing }) => {
        const isJoint = value !== undefined || swing !== undefined;
        return isJoint && along(inward, nearerStep(pull, flat.filter(other => other.value !== value || other.swing !== swing))) < -LEAST_PULL;
    });
};

export const heldBack = (model: MechanismModel, tasks: readonly MechanismTask[], found: readonly number[], support: ReachSettings["support"] = []): HeldBack => {
    const values = [...found];
    const { misses, slopes, levels = [], limits, limitSlopes } = reachProblem(model, tasks, support);
    const paced = (rows: readonly number[][]): number[][] => rows.map(row => row.map((slope, value) => slope * model.paces[value]!));
    const [allMisses, allRows] = [misses(values), paced(slopes(values))];
    const walls = wallsAt(model, values, limits?.(values) ?? [], paced(limitSlopes?.(values) ?? []));
    const holders = levels.flatMap((count, at) => {
        const start = levels.slice(0, at).reduce((sum, rows) => sum + rows, 0);
        const missed = allMisses.slice(start, start + count);
        return walls.length === 0 || lengthOf(missed) <= acceptedMiss(model) ? [] : holdersIn(allRows.slice(start, start + count), missed, heldDirections(allRows.slice(0, start)), walls);
    });
    return {
        values: [...new Set(holders.flatMap(({ value }) => (value === undefined ? [] : [value])))],
        swings: [...new Set(holders.flatMap(({ swing }) => (swing === undefined ? [] : [swing])))],
    };
};
