import type * as Inputs from "../../../inputs";
import { vectorAt } from "../geometry/vectors";
import { draftOfCage, finishedCage } from "./draft";
import { cornerQuadId, derivedId, edgePointId, idAllocator } from "./ids";
import { childSharpness } from "./rules";
import { FACE_POINT_MARK, INFINITE_SHARPNESS, MAX_CAGE_POINTS } from "./subd.constants";
import { checkedLevels, subdividedPositions } from "./subdivide";
import { edgeBetween, edgeCountOf, faceCountOf } from "./topology";
import type { EditRequest, SubdCage, SubdCrease } from "./subd-types";

const SUBDIVIDE: EditRequest = { request: "Subdividing the cage", property: "levels" };

const halvedSharpness = (sharpness: number): number => (sharpness >= INFINITE_SHARPNESS ? INFINITE_SHARPNESS : childSharpness(sharpness));

const subdividedOnce = (cage: SubdCage): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const { level } = checked;
    const topology = level.topology;
    const edgeCount = edgeCountOf(topology);
    const positions = subdividedPositions(level, checked.positions, 1).positions;
    const nextPointId = idAllocator(draft.pointIds);
    const edgeIds = Array.from({ length: edgeCount }, (_, edge) => nextPointId(edgePointId(draft.pointIds[topology.edgeEnds[edge * 2]!]!, draft.pointIds[topology.edgeEnds[edge * 2 + 1]!]!)));
    const centerIds = draft.faceIds.map((id) => nextPointId(derivedId(id, FACE_POINT_MARK)));
    const nextFaceId = idAllocator([]);
    const children = draft.faces.map((corners, face) => corners.map((_, corner) => nextFaceId(cornerQuadId(draft.faceIds[face]!, corner))));
    const faces = draft.faces.flatMap((corners, face) => corners.map((point, corner) => {
        const slot = topology.faceStart[face]! + corner;
        const before = corner === 0 ? slot + corners.length - 1 : slot - 1;
        return [point, topology.pointCount + topology.sideEdges[slot]!, topology.pointCount + edgeCount + face, topology.pointCount + topology.sideEdges[before]!];
    }));
    const creases = draft.creases.flatMap((crease): SubdCrease[] => {
        const sharpness = halvedSharpness(crease.sharpness);
        if (sharpness <= 0) {
            return [];
        }
        const middle = edgeIds[edgeBetween(topology, checked.pointIndex.get(crease.a)!, checked.pointIndex.get(crease.b)!)]!;
        return [{ a: crease.a, b: middle, sharpness }, { a: middle, b: crease.b, sharpness }];
    });
    const childrenOf = new Map(draft.faceIds.map((id, face) => [id, children[face]!]));
    return finishedCage({
        ...draft,
        points: Array.from({ length: topology.pointCount + edgeCount + faceCountOf(topology) }, (_, point): Inputs.Base.Point3 => vectorAt(positions, point)),
        pointIds: [...draft.pointIds, ...edgeIds, ...centerIds],
        faces,
        faceIds: children.flat(),
        creases,
        tags: draft.tags === undefined ? undefined : Object.fromEntries(Object.entries(draft.tags).map(([tag, ids]) => [tag, ids.flatMap((id) => childrenOf.get(id)!)])),
    }, SUBDIVIDE);
};

export const subdSubdivideCage = (cage: unknown, levels: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    checkedLevels(checked.level.topology, levels as number, MAX_CAGE_POINTS, "levels");
    let current: SubdCage = { ...draft };
    for (let step = 0; step < (levels as number); step++) {
        current = subdividedOnce(current);
    }
    return current;
};
