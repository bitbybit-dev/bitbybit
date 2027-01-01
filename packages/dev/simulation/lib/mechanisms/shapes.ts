import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { GivenShape } from "./mechanism-types";
import { addOnsOf, linksOf } from "./moved";
import { scaleOfFile } from "./units";
import { quoted } from "./wording";

type Mechanism = Simulation.Mechanism;
type Link = Simulation.MechanismLink;

export const givenShape = ({ file, part, scale, bodies, unit }: GivenShape, frame: Base.Frame): Simulation.LinkShape | undefined => (file === undefined && part === undefined && bodies === undefined ? undefined : {
    ...(file === undefined ? {} : { file }), ...(part === undefined ? {} : { part }), ...(bodies === undefined ? {} : { bodies }), ...scaleOfFile(bodies === undefined ? { unit } : {}, scale), frame,
});

const isListOfNames = (names: unknown): boolean => Array.isArray(names) && names.every(name => typeof name === "string");

const withLinks = (mechanism: Mechanism, link: string | undefined, changed: (link: Link) => Link): Mechanism => {
    const names = linksOf(mechanism);
    if (link !== undefined && !names.includes(link)) {
        throw new InputError(`\`link\` names \`${link}\`, which is no link of the mechanism: it has ${quoted(names)}.`, "link");
    }
    const { links = [] } = mechanism;
    const known = new Map(links.map(own => [own.name, own]));
    const made = new Map((link === undefined ? names : [link]).map(name => [name, changed(known.get(name) ?? { name })]));
    return { ...mechanism, links: [...links.map(own => made.get(own.name) ?? own), ...[...made.values()].filter(({ name }) => !known.has(name))] };
};

const inSight = ({ hidden: _hidden, ...link }: Link): Link => link;

export const shapedMechanism = (mechanism: Mechanism, link: string | undefined, shapeOf: (link: string) => Simulation.LinkShape): Mechanism =>
    withLinks(mechanism, link, own => (link === undefined && own.hidden ? own : { ...inSight(own), shape: shapeOf(own.name) }));

export const mechanismWithAddOn = (mechanism: Mechanism, link: string | undefined, addOn: Simulation.LinkAddOn): Mechanism => {
    if (link === undefined) {
        throw new InputError(`\`link\` must name the link it is fastened to: the mechanism has ${quoted(linksOf(mechanism))}.`, "link");
    }
    if (addOnsOf(mechanism).includes(addOn.name)) {
        throw new InputError(`\`name\` is \`${addOn.name}\`, which another add-on of the mechanism has already; give this one a name of its own.`, "name");
    }
    return withLinks(mechanism, link, own => ({ ...inSight(own), addOns: [...own.addOns ?? [], addOn] }));
};

export const mechanismWithoutAddOns = (mechanism: Mechanism, names: readonly string[] | undefined): Mechanism => {
    if (names !== undefined && !isListOfNames(names)) {
        throw new InputError("`names` must be a list of names, such as [\"add-on\"].", "names");
    }
    const known = addOnsOf(mechanism);
    const strange = names?.find(name => !known.includes(name));
    if (strange !== undefined) {
        throw new InputError(`\`names\` holds \`${strange}\`, which is no add-on of the mechanism: it has ${known.length === 0 ? "none" : quoted(known)}.`, "names");
    }
    const { links } = mechanism;
    return links === undefined ? mechanism : {
        ...mechanism,
        links: links.map(({ addOns = [], ...link }) => {
            const left = addOns.filter(({ name }) => names !== undefined && !names.includes(name));
            return left.length === 0 ? link : { ...link, addOns: left };
        }),
    };
};
