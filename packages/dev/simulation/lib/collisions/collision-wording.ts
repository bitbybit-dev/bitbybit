import { counted, englishList } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { NAMES_TOLD } from "../mechanisms/mechanisms.constants";
import { shown } from "../mechanisms/wording";
import type { ToldReport } from "./collision-types";
import { PAIRS_TOLD } from "./collisions.constants";

const named = (names: readonly string[]): string => {
    const told = names.slice(0, NAMES_TOLD).map(name => `\`${name}\``);
    return englishList(names.length > NAMES_TOLD ? [...told, counted(names.length - NAMES_TOLD, "other")] : told);
};

const lengthTold = (length: number, unit: ToldReport["unit"]): string => `${shown(length)}${unit === undefined ? "" : ` ${unit}`}`;

export const nearnessLabel = (distance: number, unit: ToldReport["unit"]): string => (distance === 0 ? "touching" : lengthTold(distance, unit));

const pairTold = ({ first, second, distance, touching }: Simulation.NearBodies, unit: ToldReport["unit"]): string =>
    (touching ? `\`${first}\` touches \`${second}\`.` : `\`${first}\` is ${lengthTold(distance, unit)} from \`${second}\`.`);

export const collisionMessage = ({ pairs, unchecked, loading, unit }: ToldReport): string => {
    const nearest = [...pairs].sort((first, second) => first.distance - second.distance);
    const more = nearest.length > PAIRS_TOLD ? [`${counted(nearest.length - PAIRS_TOLD, "more pair")} ${nearest.length - PAIRS_TOLD === 1 ? "is" : "are"} too near.`] : [];
    const shapeless = unchecked.filter(name => !loading.includes(name));
    return [
        ...nearest.slice(0, PAIRS_TOLD).map(pair => pairTold(pair, unit)), ...more,
        ...(loading.length === 0 ? [] : [`Not checked yet: the 3D shape of ${named(loading)} is still loading.`]),
        ...(shapeless.length === 0 ? [] : [`Not checked: ${named(shapeless)}, without a 3D shape here.`]),
    ].join(" ");
};
