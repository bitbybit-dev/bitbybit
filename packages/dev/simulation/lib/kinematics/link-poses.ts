import { armAngles } from "./arm-angles";
import { chainOf } from "./chain";
import { bindingOf, linkFreedom, movingAmong } from "./freedom";
import { placeBringing } from "./geometry";
import { FULL_TURN, MEETING_SLACK, MOST_ARM_POSES, POLISHING_PASSES, SAME_POSE, SEARCH_PASSES, SEARCH_STARTS, SEEN_SHARE } from "./kinematics.constants";
import type { LinkPoses, LinkTask, MechanismModel, ValuePart } from "./kinematics-types";
import { acceptedMiss, mechanismClosed, mechanismReached, startOf } from "./reach";

const NO_END: LinkPoses = { poses: [], isComplete: false, isEndless: true, beyondLimits: 0 };

const partsOf = ({ tree }: MechanismModel): ValuePart[] => tree.steps.flatMap(({ values }) => values.map(({ part }) => part));

const nearestTurn = (value: number, near: number, least: number, most: number): number | undefined => {
    const turned = value + FULL_TURN * Math.round((near - value) / FULL_TURN);
    const inside = turned < least ? turned + FULL_TURN * Math.ceil((least - turned) / FULL_TURN) : turned > most ? turned - FULL_TURN * Math.ceil((turned - most) / FULL_TURN) : turned;
    return inside < least || inside > most ? undefined : inside;
};

const turnsRound = (model: MechanismModel): boolean[] => {
    const parts = partsOf(model);
    return model.paces.map((_, source) => model.follows.every((follow, value) => follow.source !== source || (parts[value] === "turn" && Number.isInteger(follow.ratio))));
};

const addIfNew = (poses: number[][], pose: number[], { driven, paces }: MechanismModel, comesRound: readonly boolean[]): void => {
    const isThere = (known: readonly number[], at: number): boolean => {
        const gap = known[at]! - pose[at]!;
        return Math.abs(comesRound[at] === true ? gap - FULL_TURN * Math.round(gap / FULL_TURN) : gap) <= SAME_POSE * paces[at]!;
    };
    const counted = driven.length === 0 ? pose.map((_, at) => at) : driven;
    if (!poses.some(known => counted.every(at => isThere(known, at)))) {
        poses.push(pose);
    }
};

const directPoses = (model: MechanismModel, task: LinkTask, near: readonly number[]): LinkPoses | undefined => {
    const { tree, follows, least, most, paces } = model;
    const parts = partsOf(model);
    const moving = tree.movedBy[task.link]!;
    const isDriven = moving.every(value => parts[value] === "turn" && follows[value]!.ratio === 1);
    if (!isDriven || new Set(moving.map(value => follows[value]!.source)).size !== moving.length) {
        return undefined;
    }
    const driving = tree.steps.filter(({ firstValue, values }) => values.length > 0 && moving.includes(firstValue));
    const rests = driving.map(({ firstValue, values }) => values[0]!.modelled - follows[firstValue]!.shift);
    const sources = driving.map(({ firstValue }) => follows[firstValue]!.source);
    const lines = driving.map(({ joint: { axes } }) => ({ origin: axes.origin, along: axes.z }));
    const found = armAngles(lines, placeBringing(task.axes, task.goal), sources.map((source, at) => near[source]! - rests[at]!), acceptedMiss(model, task.goal.origin) * model.size);
    if (found === undefined) {
        return undefined;
    }
    const poses: number[][] = [];
    const comesRound = turnsRound(model);
    let beyondLimits = 0;
    let isComplete = found.areAllFound;
    for (const angles of found.found) {
        const pose = [...near];
        let isWithin = true;
        sources.forEach((source, at) => {
            const slack = MEETING_SLACK * paces[source]!;
            const value = angles[at]! + rests[at]!;
            const turned = nearestTurn(value, near[source]!, least[source]! - slack, most[source]! + slack);
            pose[source] = turned ?? value;
            isWithin &&= turned !== undefined;
        });
        const isSingular = linkFreedom(model, task.link, task.axes, pose).share <= SEEN_SHARE;
        const exact = isWithin || isSingular ? mechanismReached(model, [task], pose, { passes: POLISHING_PASSES }) : undefined;
        if (exact?.isReached === true) {
            addIfNew(poses, exact.values, model, comesRound);
        } else {
            beyondLimits++;
        }
        isComplete &&= !isSingular;
    }
    return { poses, isComplete, isEndless: false, beyondLimits };
};

const searchedPoses = (model: MechanismModel, task: LinkTask, near: readonly number[], moving: ReadonlySet<number>, enough: number): LinkPoses => {
    const { least, most } = model;
    const comesRound = turnsRound(model);
    const poses: number[][] = [];
    for (let attempt = 0; attempt < SEARCH_STARTS && poses.length < enough; attempt++) {
        const start = attempt === 0 ? near : startOf(model, attempt, near, moving);
        const found = mechanismReached(model, [task], start, { passes: SEARCH_PASSES });
        if (found.isReached) {
            addIfNew(poses, found.values.map((value, at) => (comesRound[at] === true ? nearestTurn(value, near[at]!, least[at]!, most[at]!) ?? value : value)), model, comesRound);
        }
    }
    return { poses, isComplete: false, isEndless: false, beyondLimits: 0 };
};

export const linkPoses = (model: MechanismModel, task: LinkTask, near: readonly number[]): LinkPoses => {
    const { values, loops } = chainOf(model, task.link);
    const closed = mechanismClosed(model, near).values;
    const free = movingAmong(model, values) - bindingOf({ ...model, loops }, closed);
    if (free > linkFreedom(model, task.link, task.axes, closed).ways) {
        return NO_END;
    }
    const moveFrom = (pose: readonly number[]): number => pose.reduce((sum, value, at) => sum + ((value - closed[at]!) / model.paces[at]!) ** 2, 0);
    const direct = loops.length === 0 ? directPoses(model, task, closed) : undefined;
    const isKnown = direct !== undefined && (direct.isComplete || direct.poses.length > 0);
    const found = isKnown ? direct : { ...searchedPoses(model, task, closed, values, direct === undefined ? Infinity : MOST_ARM_POSES), beyondLimits: direct?.beyondLimits ?? 0 };
    return { ...found, poses: [...found.poses].sort((first, second) => moveFrom(first) - moveFrom(second)) };
};
