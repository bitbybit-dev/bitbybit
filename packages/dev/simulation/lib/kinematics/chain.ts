import { DIRECTIONS, GROUND } from "./kinematics.constants";
import type { MechanismModel, MechanismTask, PoseChain, SharedValues, SolveGroup, TreeJoint } from "./kinematics-types";

const movedBy = ({ tree }: MechanismModel, link: number): readonly number[] => (link === GROUND ? [] : tree.movedBy[link]!);

const sourcesOf = ({ follows }: MechanismModel, moves: readonly number[]): Set<number> => new Set(moves.map(value => follows[value]!.source));

const valuesBetween = (model: MechanismModel, { parent, child }: TreeJoint): Set<number> => {
    const [held, hung] = [new Set(movedBy(model, parent)), new Set(movedBy(model, child))];
    return sourcesOf(model, [...held, ...hung].filter(value => held.has(value) !== hung.has(value)));
};

export const valuesInLoops = (model: MechanismModel): Set<number> => new Set(model.loops.flatMap(loop => [...valuesBetween(model, loop)]));

const joinedWhereShared = (sets: readonly ReadonlySet<number>[]): SharedValues[] => {
    const groups = new Set<SharedValues>();
    const groupOf = new Map<number, SharedValues>();
    sets.forEach((set, at) => {
        const met = [...new Set([...set].map(value => groupOf.get(value)))].filter(group => group !== undefined);
        const group = { members: new Set([...met.flatMap(({ members }) => [...members]), at]), values: new Set([...met.flatMap(({ values }) => [...values]), ...set]) };
        met.forEach(other => groups.delete(other));
        groups.add(group);
        group.values.forEach(value => groupOf.set(value, group));
    });
    return [...groups];
};

export const chainOf = (model: MechanismModel, link: number): PoseChain => {
    const sets = [...model.loops.map(loop => valuesBetween(model, loop)), sourcesOf(model, movedBy(model, link))];
    const { values, members } = joinedWhereShared(sets).find(group => group.members.has(model.loops.length))!;
    return { values, loops: model.loops.filter((_, at) => members.has(at)) };
};

export const independentGroups = (model: MechanismModel, tasks: readonly MechanismTask[], isSupported: boolean): SolveGroup[] => {
    const { loops, spinLimits, masses } = model;
    const sets = [
        ...loops.map(loop => valuesBetween(model, loop)),
        ...tasks.map(task => (task.task === "value" ? new Set([task.value]) : sourcesOf(model, movedBy(model, task.link)))),
        ...spinLimits.map(({ firstValue }) => sourcesOf(model, Array.from({ length: DIRECTIONS }, (_, at) => firstValue + at))),
        ...(isSupported ? [sourcesOf(model, masses.flatMap(({ link }) => movedBy(model, link)))] : []),
    ];
    return joinedWhereShared(sets).map(({ values, members }) => ({
        values: [...values].sort((first, second) => first - second),
        loops: loops.filter((_, at) => members.has(at)),
        tasks: tasks.filter((_, at) => members.has(loops.length + at)),
        spinLimits: spinLimits.filter((_, at) => members.has(loops.length + tasks.length + at)),
        isSupported: isSupported && members.has(sets.length - 1),
    }));
};
