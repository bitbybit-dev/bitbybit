import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { copyOf } from "../kinematics/geometry";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";
import { linksOf, looseLinks, movedLinks } from "../mechanisms/moved";
import { quoted } from "../mechanisms/wording";
import { LOOSE } from "./cells.constants";

const freeName = (names: ReadonlySet<string>, count = 1): string => {
    const name = count === 1 ? LOOSE : `${LOOSE} ${count}`;
    return names.has(name) ? freeName(names, count + 1) : name;
};

export const loosened = (mechanism: Simulation.Mechanism): Simulation.Mechanism => {
    const [moved, loose] = [movedLinks(mechanism), looseLinks(mechanism)];
    const standing = linksOf(mechanism).filter(link => !moved.has(link));
    const fixed = mechanism.joints.filter(({ parent, child, closesLoop }) => parent === undefined && closesLoop !== true && !loose.has(child)).map(({ name }) => name);
    if (loose.size > 0 && standing.length === 0 && fixed.length === 0) {
        return mechanism;
    }
    if (fixed.length > 0) {
        throw new InputError(`\`loose\` does not suit this mechanism: ${quoted(fixed)} ${fixed.length === 1 ? "holds" : "hold"} it to the ground. Name the link it stands on as the \`parent\` there.`, "loose");
    }
    const [link, ...others] = standing;
    if (link === undefined || others.length > 0) {
        throw new InputError(`\`loose\` needs one link that carries the others, and ${others.length === 0 ? "the mechanism has no link" : `${quoted(standing)} are not joined`}.`, "loose");
    }
    return { ...mechanism, joints: [{ name: freeName(new Set(mechanism.joints.map(({ name }) => name))), type: "free", child: link, frame: copyOf(OWN_FRAME) }, ...mechanism.joints] };
};
