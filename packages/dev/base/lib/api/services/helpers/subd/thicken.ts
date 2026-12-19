import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { unitOf } from "../geometry/frame-axes";
import { checkedChoice, checkedWithin } from "../geometry/input-checks";
import { symmetricEigen } from "../geometry/matrices";
import { rowCountOf, sparseRowsInto } from "../geometry/sparse-rows";
import { add3, dot3, length3, scale3, vectorAt } from "../geometry/vectors";
import { draftOfCage, finishedCage, withTagged } from "./draft";
import { subdInsetBorder } from "./extrude";
import { checkedOptionalTag } from "./guards";
import { derivedId, idAllocator } from "./ids";
import { limitRules } from "./limit";
import { subdividedPositions } from "./subdivide";
import { faceNormalOf, turnedFaceOf } from "./regions";
import { creasedEdgesAt, pointSharpness } from "./rules";
import { COORDINATES_3D, CORNER_PLANE_FLOOR, CREASE_EDGES, HALF, INFINITE_SHARPNESS, LEAST_SKIN_COSINE, RIM_FACE_MARK, REACH_LEVELS, THICKENED_MARK } from "./subd.constants";
import { edgeBetween, faceCountAt, faceCountOf, isBoundaryEdge } from "./topology";
import type { CageDraft, CheckedCage, EditRequest, SkinPoints, SubdCage, SubdCrease, SubdLevel, ThickenChoices, ThickenSide } from "./subd-types";

type Vector3 = Inputs.Base.Vector3;

const THICKEN: EditRequest = { request: "Thickening the cage", property: "cage" };
const RIM_LOOP: EditRequest = { request: "Running a loop near the rim", property: "rimLoop" };
const SIDES: readonly ThickenSide[] = ["inside", "outside", "both"];
const SHIFTS: Readonly<Record<ThickenSide, readonly [number, number]>> = { inside: [0, -1], outside: [0, 1], both: [HALF, -HALF] };

const foldAt = (checked: CheckedCage, point: number): InputError =>
    new InputError(`The faces around "${checked.pointIds[point]!}" fold back onto each other, so the cage has no side to thicken toward there.`, "cage");

const sidesOf = (checked: CheckedCage): Vector3[][] => {
    const topology = checked.level.topology;
    const normals = Array.from({ length: faceCountOf(topology) }, (_, face) => unitOf(faceNormalOf(checked.positions, topology, face)));
    return Array.from({ length: topology.pointCount }, (_, point) => {
        const sides: Vector3[] = [];
        for (let at = topology.pointFaceStart[point]!; at < topology.pointFaceStart[point + 1]!; at++) {
            const normal = normals[topology.pointFaces[at]!];
            if (normal !== undefined) {
                sides.push(normal);
            }
        }
        if (sides.length === 0) {
            throw new InputError(`The faces around "${checked.pointIds[point]!}" have no area, so the cage has no side to thicken toward there.`, "cage");
        }
        return sides;
    });
};

const wantedOffsetOf = (checked: CheckedCage, sides: readonly Vector3[], point: number): Vector3 => {
    const moments = [0, 1, 2].map((row) => [0, 1, 2].map((column) => sides.reduce((total, side) => total + side[row]! * side[column]!, 0)));
    const pull = sides.reduce<Vector3>((sum, side) => add3(sum, side), [0, 0, 0]);
    const pairs = symmetricEigen(moments);
    const floor = CORNER_PLANE_FLOOR * pairs[0]!.value;
    const offset = pairs.filter((pair) => pair.value > floor).reduce<Vector3>((total, pair) => add3(total, scale3(pair.vector, dot3(pair.vector, pull) / pair.value)), [0, 0, 0]);
    const direction = unitOf(offset);
    if (direction === undefined || sides.some((side) => dot3(side, direction) < LEAST_SKIN_COSINE)) {
        throw foldAt(checked, point);
    }
    return offset;
};

const sharpShare = (level: SubdLevel, point: number): number => {
    if (level.held[point] === 1) {
        return 1;
    }
    const creased = creasedEdgesAt(level, point);
    return creased.length < CREASE_EDGES ? 0 : Math.min(pointSharpness(level, creased), 1);
};

const limitOffsetsOf = (checked: CheckedCage, wanted: readonly Vector3[]): Vector3[] => {
    const finer = subdividedPositions(checked.level, Float64Array.from(wanted.flat()), REACH_LEVELS);
    const rows = limitRules(finer.level);
    const limit = sparseRowsInto(rows, finer.positions, new Float64Array(rowCountOf(rows) * COORDINATES_3D));
    return wanted.map((_, point) => vectorAt(limit, point));
};

const offsetsOf = (checked: CheckedCage, thickness: number): Vector3[] => {
    const wanted = sidesOf(checked).map((sides, point) => wantedOffsetOf(checked, sides, point));
    const reached = limitOffsetsOf(checked, wanted);
    return wanted.map((offset, point) => {
        const along = length3(offset);
        const share = sharpShare(checked.level, point);
        return scale3(offset, (thickness * (1 - share + share * along) * along) / dot3(reached[point]!, offset));
    });
};

const skinPointsOf = (count: number, side: ThickenSide): SkinPoints => {
    const kept = Int32Array.from({ length: count }, (_, point) => point);
    const added = Int32Array.from({ length: count }, (_, point) => count + point);
    return side === "outside" ? { outer: added, inner: kept } : { outer: kept, inner: added };
};

const reversed = (corners: readonly number[]): number[] => [corners[0]!, ...corners.slice(1).reverse()];

const rimsOf = (checked: CheckedCage, draft: CageDraft, skins: SkinPoints): [number[][], [number, number][]] => {
    const topology = checked.level.topology;
    const faces: number[][] = [];
    const edges: [number, number][] = [];
    draft.faces.forEach((corners, face) => {
        const first = topology.faceStart[face]!;
        corners.forEach((a, slot) => {
            if (isBoundaryEdge(topology, topology.sideEdges[first + slot]!)) {
                const b = corners[(slot + 1) % corners.length]!;
                faces.push([skins.outer[b]!, skins.outer[a]!, skins.inner[a]!, skins.inner[b]!]);
                edges.push([face, slot]);
            }
        });
    });
    return [faces, edges];
};

const creasesOf = (checked: CheckedCage, draft: CageDraft, pointIds: readonly string[], rims: readonly number[][], sharpness: number): SubdCrease[] => {
    const topology = checked.level.topology;
    const count = draft.points.length;
    const copied = draft.creases
        .filter((crease) => !isBoundaryEdge(topology, edgeBetween(topology, checked.pointIndex.get(crease.a)!, checked.pointIndex.get(crease.b)!)))
        .flatMap((crease) => [crease, { a: pointIds[count + checked.pointIndex.get(crease.a)!]!, b: pointIds[count + checked.pointIndex.get(crease.b)!]!, sharpness: crease.sharpness }]);
    const rimmed = sharpness === 0 ? [] : rims.flatMap(([b, a, inA, inB]) => [
        { a: pointIds[a!]!, b: pointIds[b!]!, sharpness },
        { a: pointIds[inA!]!, b: pointIds[inB!]!, sharpness },
    ]);
    return [...copied, ...rimmed];
};

const isSharpRim = (sharpness: number): boolean => sharpness >= INFINITE_SHARPNESS;

const loneIdsOf = (checked: CheckedCage, draft: CageDraft): string[] => draft.pointIds.filter((_, point) => faceCountAt(checked.level.topology, point) === 1);

const cornersOf = (checked: CheckedCage, draft: CageDraft, pointIds: readonly string[], sharpness: number): string[] => {
    const lone = isSharpRim(sharpness) ? loneIdsOf(checked, draft) : [];
    const kept = [...new Set([...draft.corners, ...lone])];
    return [...kept, ...kept.map((id) => pointIds[draft.points.length + checked.pointIndex.get(id)!]!)];
};

const checkedChoices = (side: unknown, rimSharpness: unknown, skinTag: unknown, rimTag: unknown, rimLoop: unknown): ThickenChoices => ({
    placement: checkedChoice(side, SIDES, "side"),
    sharpness: checkedWithin(rimSharpness, "rimSharpness", { atLeast: 0, atMost: INFINITE_SHARPNESS }),
    skinNamed: checkedOptionalTag(skinTag, "skinTag"),
    rimNamed: checkedOptionalTag(rimTag, "rimTag"),
    loop: rimLoop === undefined ? undefined : checkedWithin(rimLoop, "rimLoop", { above: 0 }),
});

const loopedNearRim = (checked: CheckedCage, draft: CageDraft, choices: ThickenChoices): [CheckedCage, CageDraft] => {
    if (choices.loop === undefined) {
        return [checked, draft];
    }
    const corners = isSharpRim(choices.sharpness) ? [...new Set([...draft.corners, ...loneIdsOf(checked, draft)])] : draft.corners;
    return draftOfCage(subdInsetBorder(checked, { ...draft, corners }, choices.loop, RIM_LOOP));
};

const refusedIfTurned = (before: CheckedCage, after: CheckedCage, loop: number | undefined): void => {
    const turned = loop === undefined ? undefined : turnedFaceOf(before, after);
    if (turned !== undefined) {
        throw new InputError(`A loop ${String(loop)} in from the open edge would turn face "${turned}" over: the faces beside the edge are narrower than that there.`, "rimLoop");
    }
};

const thickenedCage = (checked: CheckedCage, draft: CageDraft, offsets: readonly Vector3[], choices: ThickenChoices): SubdCage => {
    const { placement, sharpness, skinNamed, rimNamed } = choices;
    const [keptShift, addedShift] = SHIFTS[placement];
    const skins = skinPointsOf(draft.points.length, placement);
    const pointIds = [...draft.pointIds];
    const nextPointId = idAllocator(pointIds);
    draft.pointIds.forEach((id) => pointIds.push(nextPointId(derivedId(id, THICKENED_MARK))));
    const points = [keptShift, addedShift].flatMap((shift) => draft.points.map((point, at) => add3(point, scale3(offsets[at]!, shift))));
    const outerFaces = draft.faces.map((corners) => corners.map((corner) => skins.outer[corner]!));
    const innerFaces = draft.faces.map((corners) => reversed(corners.map((corner) => skins.inner[corner]!)));
    const [keptFaces, addedFaces] = placement === "outside" ? [innerFaces, outerFaces] : [outerFaces, innerFaces];
    const [rims, rimEdges] = rimsOf(checked, draft, skins);
    const nextFaceId = idAllocator(draft.faceIds);
    const skinIds = draft.faceIds.map((id) => nextFaceId(derivedId(id, THICKENED_MARK)));
    const rimIds = rimEdges.map(([face, slot]) => nextFaceId(derivedId(draft.faceIds[face]!, `${RIM_FACE_MARK}${slot}`)));
    return finishedCage({
        ...draft,
        points,
        pointIds,
        faces: [...keptFaces, ...addedFaces, ...rims],
        faceIds: [...draft.faceIds, ...skinIds, ...rimIds],
        creases: creasesOf(checked, draft, pointIds, rims, sharpness),
        corners: cornersOf(checked, draft, pointIds, sharpness),
        tags: withTagged(withTagged(draft.tags, skinNamed, skinIds), rimNamed, rimIds),
    }, THICKEN);
};

export const subdThicken = (cage: unknown, thickness: unknown, side: unknown, rimSharpness: unknown, skinTag: unknown, rimTag: unknown, rimLoop?: unknown): SubdCage => {
    const [given, givenDraft] = draftOfCage(cage);
    const across = checkedWithin(thickness, "thickness", { above: 0 });
    const choices = checkedChoices(side, rimSharpness, skinTag, rimTag, rimLoop);
    const [checked, draft] = loopedNearRim(given, givenDraft, choices);
    refusedIfTurned(given, checked, choices.loop);
    return thickenedCage(checked, draft, offsetsOf(checked, across), choices);
};

export const subdThickenedStructure = (cage: unknown, side: unknown, rimSharpness: unknown, skinTag: unknown, rimTag: unknown, rimLoop?: unknown): SubdCage => {
    const [given, givenDraft] = draftOfCage(cage);
    const choices = checkedChoices(side, rimSharpness, skinTag, rimTag, rimLoop);
    const [checked, draft] = loopedNearRim(given, givenDraft, choices);
    return thickenedCage(checked, draft, draft.points.map((): Vector3 => [0, 0, 0]), choices);
};
