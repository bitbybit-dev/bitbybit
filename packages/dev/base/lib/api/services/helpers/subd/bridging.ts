import { InputError } from "../../../kernel-calls";
import { distance3 } from "../geometry/vectors";
import { draftOfCage, finishedCage, withTagged } from "./draft";
import { checkedFaceId, checkedOptionalTag, checkedPointId } from "./guards";
import { derivedId, idAllocator } from "./ids";
import { BRIDGE_FACE_MARK, FILL_FACE_MARK, NO_NEXT_POINT } from "./subd.constants";
import { boundaryLoopAt, boundaryNextOf } from "./topology";
import type { CageDraft, EditRequest, SubdCage } from "./subd-types";

const BRIDGE: EditRequest = { request: "Bridging `first` and `second`", property: "second" };
const FILL: EditRequest = { request: "Filling the hole at `point`", property: "point" };

const bestShift = (draft: CageDraft, first: readonly number[], second: readonly number[]): number => {
    const count = first.length;
    let best = 0;
    let least = Number.POSITIVE_INFINITY;
    for (let shift = 0; shift < count; shift++) {
        let sum = 0;
        for (let at = 0; at < count; at++) {
            sum += distance3(draft.points[first[at]!]!, draft.points[second[(shift - at + count) % count]!]!);
        }
        if (sum < least) {
            least = sum;
            best = shift;
        }
    }
    return best;
};

export const subdBridgeFaces = (cage: unknown, first: unknown, second: unknown, tag: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const one = checkedFaceId(first, checked, "first");
    const other = checkedFaceId(second, checked, "second");
    const named = checkedOptionalTag(tag, "tag");
    if (one === other) {
        throw new InputError(`\`second\` is "${checked.faceIds[other]!}", the face \`first\` names; a bridge joins two faces.`, "second");
    }
    const ring = draft.faces[one]!;
    const facing = draft.faces[other]!;
    if (ring.length !== facing.length) {
        throw new InputError(`\`first\` has ${ring.length} points and \`second\` has ${facing.length}; a bridge joins faces with as many points each.`, "second");
    }
    const shared = ring.find((point) => facing.includes(point));
    if (shared !== undefined) {
        throw new InputError(`\`first\` and \`second\` share the point "${checked.pointIds[shared]!}"; a bridge joins faces that share no point.`, "second");
    }
    const count = ring.length;
    const shift = bestShift(draft, ring, facing);
    const nextFaceId = idAllocator(draft.faceIds.filter((_, face) => face !== one && face !== other));
    const quads = ring.map((point, at) => [point, ring[(at + 1) % count]!, facing[(shift - at - 1 + 2 * count) % count]!, facing[(shift - at + count) % count]!]);
    const ids = quads.map((_, at) => nextFaceId(derivedId(checked.faceIds[one]!, `${BRIDGE_FACE_MARK}${at}`)));
    const keep = (_: unknown, face: number): boolean => face !== one && face !== other;
    return finishedCage({
        ...draft,
        faces: [...draft.faces.filter(keep), ...quads],
        faceIds: [...draft.faceIds.filter(keep), ...ids],
        faceOrigins: new Map(ids.map((id) => [id, one])),
        tags: withTagged(draft.tags, named, ids),
    }, BRIDGE);
};

export const subdFillHole = (cage: unknown, point: unknown, tag: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const start = checkedPointId(point, checked, "point");
    const named = checkedOptionalTag(tag, "tag");
    const next = boundaryNextOf(checked.level.topology);
    if (next[start] === NO_NEXT_POINT) {
        throw new InputError(`\`point\` is "${checked.pointIds[start]!}", which lies on no open boundary; a hole is filled from a point on its rim.`, "point");
    }
    const loop = boundaryLoopAt(next, start);
    const lowest = loop.reduce((best, at, slot) => (at < loop[best]! ? slot : best), 0);
    const face = [...loop.slice(lowest), ...loop.slice(0, lowest)].reverse();
    face.unshift(face.pop()!);
    const id = idAllocator(draft.faceIds)(derivedId(checked.pointIds[face[0]!]!, FILL_FACE_MARK));
    return finishedCage({
        ...draft,
        faces: [...draft.faces, face],
        faceIds: [...draft.faceIds, id],
        tags: withTagged(draft.tags, named, [id]),
    }, FILL);
};
