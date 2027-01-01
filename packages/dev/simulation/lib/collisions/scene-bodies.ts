import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { nameIn } from "../cells/cell-pose";
import type { Body, SceneBodies, SceneItem } from "./collision-types";
import { isCellPose, joinedLinks, objectOf } from "./joined-links";

type Pose = Simulation.MechanismPose;

const numbered = (name: string, taken: Map<string, number>): string => {
    let own = name;
    let count = taken.get(name) ?? 1;
    while (taken.has(own)) {
        count += 1;
        own = `${name} (${count})`;
    }
    taken.set(name, count);
    taken.set(own, taken.get(own) ?? 1);
    return own;
};

const isBare = ({ shape, hidden }: Simulation.LinkPose): boolean => shape === undefined && hidden !== true;

const itemsOf = (pose: Pose, at: number): SceneItem[] => {
    const isCell = isCellPose(pose);
    return pose.links.flatMap((carried): SceneItem[] => {
        const { link, matrix, shape, addOns = [] } = carried;
        const object = isCell ? [objectOf(link)] : [];
        const own = { pose: at, link, matrix };
        return [
            ...(shape !== undefined || isBare(carried) ? [{ ...own, name: link, names: [link, ...object], isAddOn: false, isPiece: false, shape }] : []),
            ...addOns.map((addOn): SceneItem => {
                const name = isCell ? nameIn(objectOf(link), addOn.name) : addOn.name;
                const isPiece = addOn.piece === true;
                return { ...own, name, names: [addOn.name, ...object], isAddOn: !isPiece, isPiece, shape: addOn };
            }),
        ];
    });
};

const shortNamed = (items: readonly SceneItem[], pose: Pose): readonly SceneItem[] => {
    if (!isCellPose(pose)) {
        return items;
    }
    const counts = new Map<string, number>();
    items.forEach(({ link }) => { counts.set(objectOf(link), (counts.get(objectOf(link)) ?? 0) + 1); });
    return items.map(item => (item.shape !== undefined && counts.get(objectOf(item.link)) === 1 ? { ...item, name: objectOf(item.link) } : item));
};

const toldApart = (items: readonly SceneItem[]): SceneItem[] => {
    const taken = new Map<string, number>();
    const linkNames = new Map<string, string>();
    const linkOf = ({ pose, link }: SceneItem): string => JSON.stringify([pose, link]);
    const told = items.map(item => {
        const name = numbered(item.name, taken);
        if (!item.isAddOn && !item.isPiece) {
            linkNames.set(linkOf(item), name);
        }
        return { ...item, name };
    });
    return told.map(item => ({ ...item, names: [...(item.isPiece ? [linkNames.get(linkOf(item))!] : []), ...item.names.filter(name => !taken.has(name))] }));
};

const allowance = (items: readonly SceneItem[], allowed: readonly Simulation.AllowedContact[]): (first: Body, second: Body) => boolean => {
    const known = new Set(items.flatMap(({ names, name }) => [...names, name]));
    allowed.forEach((contact, at) => {
        [contact.first, contact.second].filter(name => !known.has(name)).forEach(name => {
            throw new InputError(`\`allowed[${at}]\` names \`${name}\`, which is no link, add-on or object of the poses.`, "allowed");
        });
    });
    const isNamed = ({ name, names }: Body, asked: string): boolean => name === asked || names.includes(asked);
    return (first, second) => allowed.some(contact => (isNamed(first, contact.first) && isNamed(second, contact.second)) || (isNamed(first, contact.second) && isNamed(second, contact.first)));
};

export const othersToMeet = <T extends Body>(bodies: readonly T[]): (readonly T[])[] => {
    const moving = bodies.filter(({ isStill }) => !isStill);
    let passed = 0;
    return bodies.map(({ isStill }, at) => {
        passed += isStill ? 0 : 1;
        return isStill ? moving.slice(passed) : bodies.slice(at + 1);
    });
};

export const sceneBodies = (poses: readonly Pose[], allowed: readonly Simulation.AllowedContact[]): SceneBodies => {
    const joined = poses.map(joinedLinks);
    const items = toldApart(poses.flatMap((pose, at) => shortNamed(itemsOf(pose, at), pose)));
    const bodies = items.flatMap(({ shape, ...item }): Body[] => (shape === undefined ? [] : [{ ...item, shape, isStill: joined[item.pose]!.isGrounded(item.link) }]));
    const bare = items.filter(({ shape }) => shape === undefined).map(({ name }) => name);
    const isAllowed = allowance(items, allowed);
    const mayMeet = (first: Body, second: Body): boolean => {
        if (first.pose !== second.pose) {
            return !(first.isStill && second.isStill);
        }
        const { isJoined, isTogether } = joined[first.pose]!;
        return !isTogether(first.link, second.link) && (first.isAddOn || second.isAddOn || !isJoined(first.link, second.link));
    };
    return { bodies, bare, mayMeet: (first, second) => mayMeet(first, second) && !isAllowed(first, second) };
};
