import { englishList } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { shown } from "../mechanisms/wording";
import type { RanFacts } from "./physics-types";
import { AT_LIMIT } from "./physics.constants";

type Load = Simulation.MotorLoad;

const MOST_NAMED = 4;
const PERCENT = 100;

const forceShown = (force: number, { turns }: Load): string => `${shown(force)} ${turns ? "Nm" : "N"}`;

const named = ({ joint }: Load): string => `\`${joint}\``;

const whenShown = ({ time }: Load): string => (time === 0 ? "at the start" : `after ${shown(time)} s`);

const linksNamed = (links: readonly string[]): string => (links.length > MOST_NAMED ? `${links.length} links` : englishList(links.map(link => `\`${link}\``)));

const saidTogether = (sentences: readonly string[]): string => sentences.filter(said => said !== "").join(" ");

const estimatedMessage = (links: readonly string[]): string => {
    const isOne = links.length === 1;
    return links.length === 0 ? "" : `No weight is given for ${linksNamed(links)}, so ${isOne ? "it is" : "they are"} weighed by ${isOne ? "its" : "their"} shape.`;
};

export const lostMessage = (links: readonly string[]): string => {
    const isOne = links.length === 1;
    return links.length === 0 ? "" : `The ${isOne ? "shape" : "shapes"} of ${linksNamed(links)} did not load, so ${isOne ? "it is" : "they are"} left out of what touches and what weighs.`;
};

const weighedMessages = (estimated: readonly string[], lost: readonly string[]): string[] => [estimatedMessage(estimated.filter(link => !lost.includes(link))), lostMessage(lost)];

export const unweighedMessage = (link: string): string => `The shape of \`${link}\` did not load, so it cannot be weighed: give its \`mass\`, \`center\` and \`inertia\`, or a shape that loads.`;

export const WAITING = "The physics engine is loading.";

const SLOW = "This scene takes longer than real time, so the clock waits for it.";

export const insideMessage = ([first, ...others]: readonly string[]): string => {
    if (first === undefined) {
        return "";
    }
    const more = others.length === 0 ? "" : `, and ${others.length} more ${others.length === 1 ? "pair" : "pairs"},`;
    return `${first}${more} start inside each other, so they are thrown apart.`;
};

export const brokenMessage = (time: number): string =>
    `It became unstable after ${shown(time)} s and stopped there: something is pressed together, or pulled, faster than it can follow. Look for parts that start inside each other, very light links that carry heavy ones, and motors far too strong for what they move.`;

export const limitsMessage = (loads: readonly Load[]): string => {
    const [first, ...others] = loads.filter(({ share = 0 }) => share >= AT_LIMIT);
    if (first === undefined) {
        return "";
    }
    return others.length === 0 ? `${named(first)} gives all of its ${forceShown(first.limit!, first)}.` : `${englishList([first, ...others].map(load => `${named(load)} (${forceShown(load.limit!, load)})`))} give all they can.`;
};

export const liveMessage = (loads: readonly Load[], broke: number | undefined, isSlow: boolean, always: readonly string[]): string =>
    saidTogether([...(broke === undefined ? [limitsMessage(loads), isSlow ? SLOW : ""] : [brokenMessage(broke)]), ...always]);

export const ranMessage = ({ ok, seconds, loads, estimated, lost, inside }: RanFacts): string => {
    const limits = limitsMessage(loads);
    return saidTogether([ok ? `It ran for ${shown(seconds)} s.` : brokenMessage(seconds), insideMessage(inside), limits === "" ? "" : `At its hardest ${limits}`, ...weighedMessages(estimated, lost)]);
};

export const tooLongMessage = (seconds: number, longest: number, cornerSeconds: number): string =>
    `\`motion\` lasts ${shown(seconds)} s, and with a \`cornerSeconds\` of ${shown(cornerSeconds)} \`physics.checkLoads\` looks at ${shown(longest)} s at most; give a shorter part of the motion, or a larger \`cornerSeconds\`.`;

export const loadsMessage = (loads: readonly Load[], estimated: readonly string[], lost: readonly string[]): string => {
    const over = loads.filter(({ share = 0 }) => share > 1);
    const known = loads.filter(({ share }) => share !== undefined);
    const hardest = [...known].sort((first, second) => second.share! - first.share!)[0];
    const said = loads.length === 0 ? "Nothing here has a motor."
        : over.length > 0 ? over.map(load => `${named(load)} is asked for ${forceShown(load.most, load)} ${whenShown(load)}, more than the ${forceShown(load.limit!, load)} it can give.`).join(" ")
        : hardest === undefined ? "None of the motors says what it can give, so there is nothing to compare with."
        : `Every motor can give what it is asked for; ${named(hardest)} comes closest, with ${shown(hardest.share! * PERCENT)}% of its ${forceShown(hardest.limit!, hardest)} ${whenShown(hardest)}.`;
    return saidTogether([said, ...weighedMessages(estimated, lost)]);
};
