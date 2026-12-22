import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { unitOf } from "../geometry/frame-axes";
import { dot3, scale3, subtract3 } from "../geometry/vectors";
import { checkedSymmetry } from "./cage";
import { draftOfCage, finishedCage, refusal } from "./draft";
import { checkedWithin } from "../geometry/input-checks";
import { derivedId, idAllocator } from "./ids";
import { MIRROR_MARK } from "./subd.constants";
import type { CageDraft, CagePlane, EditRequest, PointLineage, SubdCage, SubdCrease, SubdSymmetry } from "./subd-types";

type Point3 = Inputs.Base.Point3;

const MIRROR: EditRequest = { request: "Mirroring the cage", property: "plane" };
const SYMMETRIZE: EditRequest = { request: "Symmetrizing the cage", property: "plane" };
const ON_PLANE = 0;
const KEPT_SIDE = 1;
const DROPPED_SIDE = -1;

const planeOf = (plane: unknown, cage: SubdCage): [CagePlane, SubdSymmetry] => {
    const given = plane ?? cage.symmetry;
    if (given === undefined) {
        throw new InputError("`plane` is left out and the cage has no `symmetry`; give the plane to mirror in.", "plane");
    }
    checkedSymmetry(given, plane === undefined ? "cage.symmetry" : "plane", plane === undefined ? "cage" : "plane");
    const symmetry = given as SubdSymmetry;
    return [{ origin: symmetry.origin, normal: unitOf(symmetry.normal)! }, symmetry];
};

const sidesOf = (draft: CageDraft, plane: CagePlane, tolerance: number): [Int8Array, Point3[]] => {
    const sides = new Int8Array(draft.points.length);
    const points = draft.points.map((point, at) => {
        const distance = dot3(subtract3(point, plane.origin), plane.normal);
        if (Math.abs(distance) <= tolerance) {
            sides[at] = ON_PLANE;
            return subtract3(point, scale3(plane.normal, distance));
        }
        sides[at] = distance > 0 ? KEPT_SIDE : DROPPED_SIDE;
        return point;
    });
    return [sides, points];
};

const refuseFlatFaces = (draft: CageDraft, sides: Int8Array, request: EditRequest): void => {
    const flat = draft.faces.findIndex((corners) => corners.every((corner) => sides[corner] === ON_PLANE));
    if (flat >= 0) {
        throw refusal(request, `mirror face "${draft.faceIds[flat]!}" onto itself, since it lies in the plane`);
    }
};

const mirrored = (draft: CageDraft, sides: Int8Array, plane: CagePlane, symmetry: SubdSymmetry, request: EditRequest): SubdCage => {
    refuseFlatFaces(draft, sides, request);
    const points = [...draft.points];
    const pointIds = [...draft.pointIds];
    const nextPointId = idAllocator(pointIds);
    const pointOrigins = new Map<string, PointLineage>();
    const image = draft.points.map((point, at) => {
        if (sides[at] === ON_PLANE) {
            return at;
        }
        points.push(subtract3(point, scale3(plane.normal, 2 * dot3(subtract3(point, plane.origin), plane.normal))));
        const id = nextPointId(derivedId(draft.pointIds[at]!, MIRROR_MARK));
        pointIds.push(id);
        pointOrigins.set(id, { kind: "point", point: at });
        return points.length - 1;
    });
    const nextFaceId = idAllocator(draft.faceIds);
    const faceImage = new Map(draft.faceIds.map((id) => [id, nextFaceId(derivedId(id, MIRROR_MARK))]));
    const pointIndex = new Map(draft.pointIds.map((id, at) => [id, at]));
    const imageId = (id: string): string => pointIds[image[pointIndex.get(id)!]!]!;
    const creases: SubdCrease[] = [...draft.creases, ...draft.creases.map((crease) => ({ a: imageId(crease.a), b: imageId(crease.b), sharpness: crease.sharpness }))];
    const tags = draft.tags === undefined ? undefined : Object.fromEntries(Object.entries(draft.tags).map(([tag, ids]) => [tag, [...ids, ...ids.map((id) => faceImage.get(id)!)]]));
    return finishedCage({
        points,
        pointIds,
        faces: [...draft.faces, ...draft.faces.map((corners) => corners.map((corner) => image[corner]!).reverse())],
        faceIds: [...draft.faceIds, ...draft.faceIds.map((id) => faceImage.get(id)!)],
        pointOrigins,
        faceOrigins: new Map(draft.faceIds.map((id, face) => [faceImage.get(id)!, face])),
        creases,
        corners: [...draft.corners, ...draft.corners.map(imageId)],
        tags,
        symmetry: draft.symmetry ?? { origin: [...symmetry.origin], normal: [...symmetry.normal] },
        uvs: draft.uvs,
    }, request);
};

export const subdMirror = (cage: unknown, plane: unknown, tolerance: unknown): SubdCage => {
    const [, draft] = draftOfCage(cage);
    const [axes, symmetry] = planeOf(plane, cage as SubdCage);
    const [sides, points] = sidesOf(draft, axes, checkedWithin(tolerance, "tolerance", { above: 0 }));
    return mirrored({ ...draft, points }, sides, axes, symmetry, MIRROR);
};

export const subdSymmetrize = (cage: unknown, plane: unknown, tolerance: unknown): SubdCage => {
    const [, draft] = draftOfCage(cage);
    const [axes, symmetry] = planeOf(plane, cage as SubdCage);
    const [sides, points] = sidesOf(draft, axes, checkedWithin(tolerance, "tolerance", { above: 0 }));
    refuseFlatFaces(draft, sides, SYMMETRIZE);
    const crossing = draft.faces.findIndex((corners) => corners.some((corner) => sides[corner] === KEPT_SIDE) && corners.some((corner) => sides[corner] === DROPPED_SIDE));
    if (crossing >= 0) {
        throw refusal(SYMMETRIZE, `cut face "${draft.faceIds[crossing]!}", which crosses the plane; split the cage along the plane first, with an edge loop`);
    }
    const kept = draft.faces.map((corners) => corners.some((corner) => sides[corner] === KEPT_SIDE));
    const half = finishedCage({
        ...draft,
        points,
        faces: draft.faces.filter((_, face) => kept[face]),
        faceIds: draft.faceIds.filter((_, face) => kept[face]),
    }, SYMMETRIZE);
    const [, halfDraft] = draftOfCage(half);
    const [halfSides] = sidesOf(halfDraft, axes, checkedWithin(tolerance, "tolerance", { above: 0 }));
    return mirrored(halfDraft, halfSides, axes, symmetry, SYMMETRIZE);
};
