import type { BitbybitSettings } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import { checkAbove, checkFrame, checkUnit, refuseInputs } from "../mechanisms/check-values";
import { isLeftHanded } from "../mechanisms/handedness";
import type { Fields, Issues, Stand } from "../mechanisms/mechanism-types";
import { standing } from "./robot-frames";

export const standingIn = (settings: BitbybitSettings, mechanism: Simulation.Mechanism, { frame, unit }: Stand): Resolved.Simulation.CreateMechanismDto => ({ ...standing(mechanism, frame, isLeftHanded(settings)), unit });

export const checkStand = (issues: Issues, { frame, unit }: Stand): void => {
    checkUnit(issues, unit, "unit");
    if (frame !== undefined) {
        checkFrame(issues, frame, "frame");
    }
};

export const checkSizes = (sizes: Fields, stand: Stand, more?: (issues: Issues) => void): void => {
    const issues: Issues = [];
    Object.entries(sizes).filter(([, size]) => size !== undefined).forEach(([name, size]) => { checkAbove(issues, size, name); });
    checkStand(issues, stand);
    more?.(issues);
    refuseInputs(issues);
};
