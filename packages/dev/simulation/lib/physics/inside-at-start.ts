import type { ContactDepth, EngineData, EngineModel, NodePair, PhysicalScene } from "./physics-types";
import { INSIDE_SHARE } from "./physics.constants";

const contactsOf = (data: EngineData): ContactDepth[] => {
    const contacts = data.contact;
    const read = Array.from({ length: contacts.size() }, (_, at): ContactDepth => {
        const contact = contacts.get(at)!;
        const { geom1, geom2, dist } = contact;
        contact.delete();
        return { geom1, geom2, dist };
    });
    contacts.delete();
    return read;
};

export const bodiesInside = ({ geom_bodyid: bodies, geom_rbound: sizes }: EngineModel, data: EngineData): [number, number][] =>
    contactsOf(data).filter(({ geom1, geom2, dist }) => -dist > INSIDE_SHARE * Math.min(...[geom1, geom2].map(geom => sizes[geom]! || Infinity)))
        .map(({ geom1, geom2 }) => [bodies[geom1]!, bodies[geom2]!]);

export const objectsInside = ({ nodes, isAlone }: PhysicalScene, pairs: readonly NodePair[]): string[] => {
    const named = (at: number): string => `\`${isAlone ? nodes[at]!.name : nodes[at]!.piece.name}\``;
    return [...new Set(pairs.map(([first, second]) => (first === undefined ? `${named(second)} and the floor` : `${named(first)} and ${named(second)}`)))];
};
