import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { checkedPoint } from "../geometry/input-checks";
import { isRecord } from "./cage";
import { checkedIdList, shownId, tagIdsOf } from "./ids";
import { NO_EDGE } from "./subd.constants";
import { edgeBetween } from "./topology";
import type { CheckedCage, OrientedEdge } from "./subd-types";

type Point3 = Inputs.Base.Point3;

export const checkedTagName = (tag: unknown, property: string): string => {
    if (typeof tag !== "string" || tag === "") {
        throw new InputError(`\`${property}\` is not a text with at least one character.`, property);
    }
    return tag;
};

export const checkedTagIds = (tags: Readonly<Record<string, string[]>> | undefined, name: string, property: string): string[] => {
    const ids = tagIdsOf(tags, name);
    if (ids === undefined) {
        throw new InputError(`\`${property}\` is "${name}", which names no tag of the cage.`, property);
    }
    return ids;
};

export const checkedOptionalTag = (tag: unknown, property: string): string | undefined => (tag === undefined ? undefined : checkedTagName(tag, property));

export const checkedFaceList = (ids: unknown, checked: CheckedCage, property: string): number[] => checkedIdList(ids, checked.faceIndex, "face", property, property);

export const checkedPointList = (ids: unknown, checked: CheckedCage, property: string): number[] => {
    if (ids === undefined) {
        return checked.pointIds.map((_, point) => point);
    }
    return checkedIdList(ids, checked.pointIndex, "point", property, property);
};

export const checkedFaceId = (id: unknown, checked: CheckedCage, property: string): number => {
    const face = typeof id === "string" ? checked.faceIndex.get(id) : undefined;
    if (face === undefined) {
        throw new InputError(`\`${property}\` is ${shownId(id)}, which names no face of the cage.`, property);
    }
    return face;
};

export const checkedPointId = (id: unknown, checked: CheckedCage, name: string, property = name): number => {
    const point = typeof id === "string" ? checked.pointIndex.get(id) : undefined;
    if (point === undefined) {
        throw new InputError(`\`${name}\` is ${shownId(id)}, which names no point of the cage.`, property);
    }
    return point;
};

export const checkedEdge = (value: unknown, checked: CheckedCage, name: string, property: string): OrientedEdge => {
    if (!isRecord(value)) {
        throw new InputError(`\`${name}\` is not an edge: an object with \`a\` and \`b\`, the ids of the points it joins.`, property);
    }
    const a = checkedPointId(value["a"], checked, `${name}.a`, property);
    const b = checkedPointId(value["b"], checked, `${name}.b`, property);
    const edge = edgeBetween(checked.level.topology, a, b);
    if (edge === NO_EDGE) {
        throw new InputError(`\`${name}\` joins ${shownId(value["a"])} and ${shownId(value["b"])}, which share no edge.`, property);
    }
    return { a, b, edge };
};

export const checkedEdgeList = (value: unknown, checked: CheckedCage, property: string): OrientedEdge[] => {
    if (!Array.isArray(value)) {
        throw new InputError(`\`${property}\` is not a list of edges.`, property);
    }
    const first = new Map<number, number>();
    return value.map((entry: unknown, at) => {
        const edge = checkedEdge(entry, checked, `${property}[${at}]`, property);
        const earlier = first.get(edge.edge);
        if (earlier !== undefined) {
            throw new InputError(`\`${property}[${at}]\` is the edge \`${property}[${earlier}]\` is; each edge is listed once.`, property);
        }
        first.set(edge.edge, at);
        return edge;
    });
};

export const checkedBox = (min: unknown, max: unknown): [Point3, Point3] => {
    const low = checkedPoint(min, "min");
    const high = checkedPoint(max, "max");
    const axis = low.findIndex((value, at) => value > high[at]!);
    if (axis >= 0) {
        throw new InputError(`\`min[${axis}]\` is ${low[axis]!}, above \`max[${axis}]\`, ${high[axis]!}; the box would hold nothing.`, "min");
    }
    return [low, high];
};
