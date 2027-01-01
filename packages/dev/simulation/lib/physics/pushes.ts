import { englishList, InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { times } from "../kinematics/geometry";
import { checkAbove, checkNumbers, checkPoint, isName, recordsOf, refuseInputs, say, within } from "../mechanisms/check-values";
import type { Fields, Issues } from "../mechanisms/mechanism-types";
import { linkNames } from "./given-scene";
import type { EnginePush, GivenScene, PhysicalScene, TimedPush } from "./physics-types";
import { PUSH_SECONDS, STEP } from "./physics.constants";

export const checkPush = (issues: Issues, push: Fields, path = ""): void => {
    if (!isName(push["link"])) {
        say(issues, within(path, "link"), "must be the name of a link");
    }
    checkPoint(issues, push["force"], within(path, "force"), "a force");
    checkNumbers(issues, push, ["time"], path);
    if (push["seconds"] !== undefined) {
        checkAbove(issues, push["seconds"], within(path, "seconds"));
    }
};

export const checkPushes = (issues: Issues, pushes: unknown): void => {
    recordsOf(issues, pushes, "pushes", "pushes").forEach((push, at) => { checkPush(issues, push, `pushes[${at}]`); });
};

export const refusePush = (push: Simulation.PhysicsPush): void => {
    const issues: Issues = [];
    checkPush(issues, { ...push });
    refuseInputs(issues);
};

export const refuseUnknownLink = (given: GivenScene, { link }: Pick<Simulation.PhysicsPush, "link">): void => {
    const known = linkNames(given);
    if (!known.includes(link)) {
        throw new InputError(`\`link\` names \`${link}\`, which is no link of the scene: it has ${englishList(known.map(name => `\`${name}\``))}.`, "link");
    }
};

export const ownPush = (push: Simulation.PhysicsPush): Simulation.PhysicsPush => ({ ...push, force: [...push.force] });

export const timedPush = (scene: PhysicalScene, push: Simulation.PhysicsPush): TimedPush => {
    refuseUnknownLink(scene, push);
    const { link, force, time = 0, seconds = PUSH_SECONDS } = push;
    return { node: scene.nodes.findIndex(({ name, body }) => body !== undefined && name === link), force, begins: time, ends: time + seconds };
};

export const pushesAt = (pushes: readonly TimedPush[], time: number): EnginePush[] => pushes.flatMap(({ node, force, begins, ends }) => {
    const share = (Math.min(ends, time + STEP) - Math.max(begins, time)) / STEP;
    return share > 0 ? [{ node, force: times(force, share) }] : [];
});
