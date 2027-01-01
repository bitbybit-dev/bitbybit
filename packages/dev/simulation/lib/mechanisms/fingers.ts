import type { Base } from "@bitbybit-dev/base";
import { isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { checkFields, checkNumbers, isName, say, within } from "./check-values";
import type { Fields, Issues, OwnValue } from "./mechanism-types";
import { LIMIT_SLACK } from "./mechanisms.constants";

type FingerJoint = Simulation.FingerJoint;
type Pair = Base.Point2;

const isPair = (value: unknown): value is Pair => Array.isArray(value) && value.length === 2 && value.every(isFiniteNumber);

const isListOfPairs = (value: unknown): value is Pair[] => Array.isArray(value) && value.every(isPair);

const isRising = (numbers: readonly number[]): boolean => numbers.every((number, at) => at === 0 || number > numbers[at - 1]!);

const isByWidth = (value: unknown): value is Pair[] => isListOfPairs(value) && value.length >= 2 && value[0]![0] >= 0 && isRising(value.map(([width]) => width));

const sayNoPairs = (issues: Issues, path: string, what: string): void => {
    say(issues, path, `must be two or more pairs of a width and a ${what}, the widths from 0 up and each wider than the one before`);
};

const checkTable = (issues: Issues, { table, ratio, shift }: Fields, path: string): void => {
    if (!isByWidth(table)) {
        sayNoPairs(issues, path, "value");
        return;
    }
    const values = table.map(([, value]) => value);
    if (!isRising(values) && !isRising([...values].reverse())) {
        say(issues, path, "has values that turn back: from one width to the next they all rise or all fall");
    }
    if (ratio !== undefined || shift !== undefined) {
        say(issues, path, "takes the place of `ratio` and `shift`; leave them out");
    }
};

export const checkFingers = (issues: Issues, fingers: unknown, path: string): void => {
    if (!isRecord(fingers) || !isName(fingers["joint"])) {
        say(issues, path, "must name the `joint` that closes them");
        return;
    }
    checkFields(issues, fingers, ["joint", "ratio", "shift", "table", "behind"], path, "the joint of fingers");
    checkNumbers(issues, fingers, ["ratio", "shift"], path);
    if (fingers["table"] !== undefined) {
        checkTable(issues, fingers, within(path, "table"));
    }
    if (fingers["behind"] !== undefined && !isByWidth(fingers["behind"])) {
        sayNoPairs(issues, within(path, "behind"), "distance");
    }
};

const slackOf = (most: number): number => LIMIT_SLACK * (Number.isFinite(most) ? Math.max(1, Math.abs(most)) : 1);

const withinReach = (number: number, min: number, max: number): number | undefined =>
    (number < min - slackOf(min) || number > max + slackOf(max) ? undefined : base.math.clamp({ number, min, max }));

const atWidth = (pairs: readonly Pair[], asked: number): number | undefined => {
    const width = withinReach(asked, pairs[0]![0], pairs.at(-1)![0]);
    if (width === undefined) {
        return undefined;
    }
    const next = Math.max(1, pairs.findIndex(([known]) => known >= width));
    const [lower, upper] = [pairs[next - 1]!, pairs[next]!];
    return width === upper[0] ? upper[1] : base.math.remap({ number: width, fromLow: lower[0], fromHigh: upper[0], toLow: lower[1], toHigh: upper[1] });
};

export const fingerValue = ({ ratio = 1, shift = 0, table }: FingerJoint, width: number, { least, most }: Pick<OwnValue, "least" | "most">): number | undefined => {
    const value = table === undefined ? width * ratio + shift : atWidth(table, width);
    return value === undefined ? undefined : withinReach(value, least, most);
};

export const tipsBehind = ({ fingers }: Pick<Simulation.MechanismConnector, "fingers">, { width }: Pick<Simulation.MechanismConnector, "width">): number =>
    (fingers?.behind === undefined || width === undefined ? 0 : atWidth(fingers.behind, width) ?? 0);

export const opensUpward = ({ ratio = 1, table }: FingerJoint): boolean => (table === undefined ? ratio > 0 : table.at(-1)![1] > table[0]![1]);
