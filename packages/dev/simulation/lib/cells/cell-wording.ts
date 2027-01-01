import { counted } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { shown } from "../mechanisms/wording";

const shownSeconds = (number: number): string => counted(shown(number), "second");

export const programMessage = (steps: number, seconds: number, [first, ...others]: readonly Simulation.CellMiss[], isStopped: boolean): string => {
    if (first === undefined) {
        return `${steps === 1 ? "The step is" : `All ${steps} steps are`} done in ${shownSeconds(seconds)}.`;
    }
    const more = others.length === 0 ? "" : ` ${counted(others.length, "more place")} on the way ${others.length === 1 ? "is" : "are"} not reached.`;
    const ending = isStopped ? " The program ends there." : "";
    return `Step ${first.step + 1} does not get where it should, at ${shownSeconds(first.time)}: ${first.message}${more}${ending}`;
};
