import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { checkedPoint } from "../geometry/input-checks";
import { isRecord } from "./cage";
import { checkedEnds, checkedIdList, checkedIdOf, tagIdsOf } from "./ids";
import { edgeBetween } from "./topology";
import type { CheckedCage, OrientedEdge, SubdEdge } from "./subd-types";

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

export const checkedFaceId = (id: unknown, checked: CheckedCage, property: string): number => checkedIdOf(id, checked.faceIndex, "face", property, property);

export const checkedPointId = (id: unknown, checked: CheckedCage, name: string, property = name): number => checkedIdOf(id, checked.pointIndex, "point", name, property);

export const checkedEdge = (value: unknown, checked: CheckedCage, name: string, property: string): OrientedEdge => {
    if (!isRecord(value)) {
        throw new InputError(`\`${name}\` is not an edge: an object with \`a\` and \`b\`, the ids of the points it joins.`, property);
    }
    return checkedEnds(value, checked.pointIndex, checked.level.topology, name, property);
};

export const creaseEdge = (checked: CheckedCage, { a, b }: SubdEdge): number => edgeBetween(checked.level.topology, checked.pointIndex.get(a)!, checked.pointIndex.get(b)!);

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
