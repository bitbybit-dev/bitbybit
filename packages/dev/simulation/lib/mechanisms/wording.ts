import type { Base } from "@bitbybit-dev/base";
import { counted, englishList, plural } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, lengthOf } from "../kinematics/geometry";
import type { HurriedJoint } from "../motion/motion-types";
import type { ReachReport, RobotLoad } from "./mechanism-types";
import { CLOSE_MARGIN, LOST_MARGIN, SHOWN_DIGITS, SHOWN_DIRECTION_DECIMALS } from "./mechanisms.constants";

const { math, vector } = base;

export const quoted = (names: readonly string[]): string => englishList(names.map(name => `\`${name}\``));

export const shown = (number: number): number => math.roundToSignificantDigits({ number, digits: SHOWN_DIGITS });

const shownDirection = (shownVector: Base.Vector3): string => {
    const parts = (vector.normalized({ vector: shownVector }) ?? shownVector).map(part => math.roundAndRemoveTrailingZeros({ number: part, decimalPlaces: SHOWN_DIRECTION_DECIMALS }) + 0);
    return `[${parts.join(", ")}]`;
};

const limitsReached = (stopped: readonly string[]): string =>
    (stopped.length === 0 ? "" : `, with ${quoted(stopped)} at ${plural(stopped.length, "its limit", "their limits")}`);

const targetNamed = (target: Simulation.MechanismTarget, at: number): string =>
    `target ${at + 1}, ${target.type === "value" ? `the joint \`${target.joint}\`` : `the connector \`${target.connector}\``}`;

const shortOf = ({ targets, misses, angles, size }: ReachReport, at: number): string => {
    const { distance, angle } = misses[at]!;
    const isAngle = angles.has(at);
    const parts = [
        ...(distance > size * LOST_MARGIN || angle === 0 ? [`${isAngle ? counted(shown(distance), "degree") : shown(distance)} away`] : []),
        ...(angle > LOST_MARGIN ? [`${counted(shown(angle), "degree")} off`] : []),
    ];
    return `${parts.join(" and ")} from ${targetNamed(targets[at]!, at)}`;
};

export const hurriedMessage = (hurried: readonly HurriedJoint[]): string => hurried
    .map(({ joint, speed, fastest, isTurn }) => `\`${joint}\` would have to ${isTurn ? `turn ${counted(shown(speed), "degree")}` : `move ${shown(speed)}`} a second; ${shown(fastest)} is the fastest it can.`).join(" ");

export const openLoopsMessage = (stopped: readonly string[] = []): string => `The loops cannot close from here${limitsReached(stopped)}.`;

export const reachMessage = (report: ReachReport): string => {
    const { targets, misses, isReached, isClosed, isBalanced, isSettled, stopped } = report;
    if (isReached) {
        return targets.length === 0 ? "Every loop is closed and every limit kept." : targets.length === 1 ? "The target is met." : "Every target is met.";
    }
    const missed = misses.flatMap(({ reached }, at) => (reached ? [] : [shortOf(report, at)]));
    const said = [
        ...(isClosed ? [] : [openLoopsMessage(stopped)]),
        ...(isClosed && missed.length > 0 ? [`Stopped ${missed.join(", and ")}${limitsReached(stopped)}.`] : []),
        ...(isBalanced ? [] : ["The middle of the mass does not come above the support from here."]),
        ...(isSettled ? [] : ["The passes ran out; reach again from these values to go on."]),
    ];
    return said.join(" ");
};

export const posesMessage = (count: number, isComplete: boolean, isEndless: boolean, beyondLimits: number): string => {
    if (isEndless) {
        return "There is no end of poses: the mechanism can keep moving while the connector stands still. `reach` finds one of them.";
    }
    const beyond = beyondLimits === 0 ? "" : ` ${counted(beyondLimits, "more pose")} would need a joint beyond its limit.`;
    if (count === 0) {
        return `${isComplete ? "No pose stands the connector there" : "No pose was found that stands the connector there"}.${beyond}`;
    }
    return `${counted(count, "pose")}${isComplete ? "" : " found, and there may be more"}.${beyond}`;
};

export const freedomMessage = (ways: number, margin: number, { move, turn }: Pick<Simulation.ConnectorFreedom, "move" | "turn">): string => {
    if (ways === 0) {
        return "The connector stands still: no joint moves it.";
    }
    if (margin > CLOSE_MARGIN) {
        return `The connector moves in ${counted(ways, "way")}.`;
    }
    const way = lengthOf(move) >= lengthOf(turn) ? `move along ${shownDirection(move)}` : `turn about ${shownDirection(turn)}`;
    return margin <= LOST_MARGIN ? `The connector cannot ${way} from here, whatever the joints do.` : `The connector can hardly ${way} from here: its joints would have to run very fast.`;
};

const kilograms = (mass: number): string => `${shown(mass)} kg`;

export const loadMessage = (mass: number, carried?: RobotLoad): string => {
    if (carried === undefined) {
        return `The tool weighs ${kilograms(mass)}. What the robot carries is not known: it is no maker's robot as its command returns it.`;
    }
    const { payload, left, model } = carried;
    const rest = left < 0 ? `${kilograms(-left)} more than` : `which leaves ${kilograms(left)} of`;
    return `The tool weighs ${kilograms(mass)}, ${rest} the ${kilograms(payload)} the maker says the ${model} carries. Its load diagram may allow less, by how far out the weight is.`;
};
