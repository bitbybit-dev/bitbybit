import type * as Inputs from "../../../inputs";
import { vectorAt } from "../geometry/vectors";
import { uvCageOf } from "./cage-uvs";
import { draftOfCage, finishedCage } from "./draft";
import { creaseEdge } from "./guards";
import { cornerQuadId, derivedId, edgePointId, idAllocator } from "./ids";
import { childSharpness } from "./rules";
import { FACE_POINT_MARK, INFINITE_SHARPNESS, MAX_CAGE_POINTS } from "./subd.constants";
import { checkedLevels, subdividedPositions } from "./subdivide";
import { cornersOf, edgeCountOf, faceCountOf } from "./topology";
import type { CageDraft, CheckedCage, CornerUv, DraftUvs, EditRequest, SubdCage, SubdCrease } from "./subd-types";

const SUBDIVIDE: EditRequest = { request: "Subdividing the cage", property: "levels" };

const halvedSharpness = (sharpness: number): number => (sharpness >= INFINITE_SHARPNESS ? INFINITE_SHARPNESS : childSharpness(sharpness));

const subdividedUvs = (uvs: DraftUvs): CornerUv[][] => {
    const uvCage = uvCageOf(uvs.checked, uvs.source);
    const { level, positions } = subdividedPositions(uvCage.level, uvCage.positions, 1);
    const cornerUv = (point: number): CornerUv => {
        const [u, v] = vectorAt(positions, point);
        return { key: String(point), uv: [u, v] };
    };
    return Array.from({ length: faceCountOf(level.topology) }, (_, face) => cornersOf(level.topology, face).map(cornerUv));
};

const subdividedOnce = (checked: CheckedCage, draft: CageDraft): SubdCage => {
    const { topology } = checked.level;
    const { level: finer, positions } = subdividedPositions(checked.level, checked.positions, 1);
    const nextPointId = idAllocator(draft.pointIds);
    const edgeIds = Array.from({ length: edgeCountOf(topology) }, (_, edge) => nextPointId(edgePointId(draft.pointIds[topology.edgeEnds[edge * 2]!]!, draft.pointIds[topology.edgeEnds[edge * 2 + 1]!]!)));
    const centerIds = draft.faceIds.map((id) => nextPointId(derivedId(id, FACE_POINT_MARK)));
    const nextFaceId = idAllocator([]);
    const children = draft.faces.map((corners, face) => corners.map((_, corner) => nextFaceId(cornerQuadId(draft.faceIds[face]!, corner))));
    const creases = draft.creases.flatMap((crease): SubdCrease[] => {
        const sharpness = halvedSharpness(crease.sharpness);
        if (sharpness <= 0) {
            return [];
        }
        const middle = edgeIds[creaseEdge(checked, crease)]!;
        return [{ a: crease.a, b: middle, sharpness }, { a: middle, b: crease.b, sharpness }];
    });
    const childrenOf = new Map(draft.faceIds.map((id, face) => [id, children[face]!]));
    return finishedCage({
        ...draft,
        points: Array.from({ length: finer.topology.pointCount }, (_, point): Inputs.Base.Point3 => vectorAt(positions, point)),
        pointIds: [...draft.pointIds, ...edgeIds, ...centerIds],
        faces: Array.from({ length: faceCountOf(finer.topology) }, (_, face) => cornersOf(finer.topology, face)),
        faceIds: children.flat(),
        creases,
        tags: draft.tags === undefined ? undefined : Object.fromEntries(Object.entries(draft.tags).map(([tag, ids]) => [tag, ids.flatMap((id) => childrenOf.get(id)!)])),
        uvs: draft.uvs === undefined ? undefined : { ...draft.uvs, edited: subdividedUvs(draft.uvs) },
    }, SUBDIVIDE);
};

export const subdSubdivideCage = (cage: unknown, levels: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    checkedLevels(checked.level.topology, levels as number, MAX_CAGE_POINTS, "levels");
    let current = subdividedOnce(checked, draft);
    for (let step = 1; step < (levels as number); step++) {
        current = subdividedOnce(...draftOfCage(current));
    }
    return current;
};
