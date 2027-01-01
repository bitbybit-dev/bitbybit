import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { unitsInMeter } from "../mechanisms/units";
import type { Maker, MakerRobot, MakersModels } from "./model-types";
import { shapesFileOf } from "./models";
import { checkSizes } from "./stand";

export const ofMaker = <Facts>({ made, withShapes }: Maker, { model, shapes, frame, unit }: MakerRobot, { models, factsOf, build }: MakersModels<Facts>): Simulation.Mechanism => {
    const facts = models.includes(model) ? factsOf(model) : undefined;
    if (facts === undefined) {
        throw new InputError(`\`model\` must be ${models.length === 1 ? models.join() : `one of these: ${models.join(", ")}`}.`, "model");
    }
    checkSizes({}, { frame, unit });
    const mechanism = { ...made(build(facts, unitsInMeter({ unit })), { frame, unit }), model };
    return shapes ? withShapes({ mechanism, file: shapesFileOf(model), frame }) : mechanism;
};

export const factsAsked = <Facts>({ model }: Simulation.Mechanism, factsOf: MakersModels<Facts>["factsOf"], what: "robot" | "gripper"): Facts => {
    const facts = factsOf(model);
    if (facts === undefined) {
        throw new InputError(`\`mechanism\` is ${model === undefined ? `no maker's ${what}, or one that is mounted on something or has something mounted on it, or one that was made larger or smaller; hand over the ${what} as its maker's command returns it` : `\`${model}\`, which is no ${what} this version knows`}.`, "mechanism");
    }
    return facts;
};
