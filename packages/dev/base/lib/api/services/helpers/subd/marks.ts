import { draftOfCage, finishedOnSameFaces } from "./draft";
import { checkedNumber } from "../geometry/input-checks";
import { checkedEdgeList, checkedFaceList, checkedTagIds, checkedTagName, creaseEdge } from "./guards";
import { checkedIdList, tagIdsOf } from "./ids";
import { INFINITE_SHARPNESS } from "./subd.constants";
import type { CageDraft, CheckedCage, EditRequest, SubdCage, SubdCrease } from "./subd-types";

const CREASE: EditRequest = { request: "Creasing `edges`", property: "edges" };
const UNCREASE: EditRequest = { request: "Uncreasing `edges`", property: "edges" };
const TAG: EditRequest = { request: "Tagging `faces`", property: "faces" };
const UNTAG: EditRequest = { request: "Untagging `faces`", property: "faces" };
const HOLD: EditRequest = { request: "Holding `ids`", property: "ids" };
const RELEASE: EditRequest = { request: "Releasing `ids`", property: "ids" };

const creasesOff = (checked: CheckedCage, draft: CageDraft, edges: ReadonlySet<number>): SubdCrease[] => draft.creases.filter((crease) => !edges.has(creaseEdge(checked, crease)));

export const subdCrease = (cage: unknown, edges: unknown, sharpness: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const chosen = checkedEdgeList(edges, checked, "edges");
    const sharp = checkedNumber(sharpness, "sharpness", 0, INFINITE_SHARPNESS);
    const kept = creasesOff(checked, draft, new Set(chosen.map((edge) => edge.edge)));
    const added = sharp === 0 ? [] : chosen.map((edge) => ({ a: checked.pointIds[edge.a]!, b: checked.pointIds[edge.b]!, sharpness: sharp }));
    return finishedOnSameFaces(checked, { ...draft, creases: [...kept, ...added] }, CREASE);
};

export const subdUncrease = (cage: unknown, edges: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    if (edges === undefined) {
        return finishedOnSameFaces(checked, { ...draft, creases: [] }, UNCREASE);
    }
    const chosen = checkedEdgeList(edges, checked, "edges");
    return finishedOnSameFaces(checked, { ...draft, creases: creasesOff(checked, draft, new Set(chosen.map((edge) => edge.edge))) }, UNCREASE);
};

export const subdTagFaces = (cage: unknown, tag: unknown, faces: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const name = checkedTagName(tag, "tag");
    const chosen = checkedFaceList(faces, checked, "faces").map((face) => checked.faceIds[face]!);
    const earlier = tagIdsOf(draft.tags, name) ?? [];
    const present = new Set(earlier);
    const added = chosen.filter((id) => !present.has(id));
    return finishedOnSameFaces(checked, { ...draft, tags: { ...draft.tags, [name]: [...earlier, ...added] } }, TAG);
};

export const subdUntag = (cage: unknown, tag: unknown, faces: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const name = checkedTagName(tag, "tag");
    const tagged = checkedTagIds(draft.tags, name, "tag");
    if (faces === undefined) {
        const others = Object.entries(draft.tags ?? {}).filter(([other]) => other !== name);
        return finishedOnSameFaces(checked, { ...draft, tags: others.length === 0 ? undefined : Object.fromEntries(others) }, UNTAG);
    }
    const removed = new Set(checkedFaceList(faces, checked, "faces").map((face) => checked.faceIds[face]!));
    return finishedOnSameFaces(checked, { ...draft, tags: { ...draft.tags, [name]: tagged.filter((id) => !removed.has(id)) } }, UNTAG);
};

export const subdHoldPoints = (cage: unknown, ids: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const chosen = checkedIdList(ids, checked.pointIndex, "point", "ids", "ids").map((point) => checked.pointIds[point]!);
    const held = new Set(draft.corners);
    return finishedOnSameFaces(checked, { ...draft, corners: [...draft.corners, ...chosen.filter((id) => !held.has(id))] }, HOLD);
};

export const subdReleasePoints = (cage: unknown, ids: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    if (ids === undefined) {
        return finishedOnSameFaces(checked, { ...draft, corners: [] }, RELEASE);
    }
    const released = new Set(checkedIdList(ids, checked.pointIndex, "point", "ids", "ids").map((point) => checked.pointIds[point]!));
    return finishedOnSameFaces(checked, { ...draft, corners: draft.corners.filter((id) => !released.has(id)) }, RELEASE);
};
