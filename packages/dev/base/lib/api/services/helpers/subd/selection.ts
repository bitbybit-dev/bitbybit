import type * as Inputs from "../../../inputs";
import { unitOf } from "../geometry/frame-axes";
import { checkedNumber, checkedUnitDirection, checkedWhole } from "../geometry/input-checks";
import { angleOfCosine, radiansOf } from "../geometry/scalars";
import { dot3, vectorAt } from "../geometry/vectors";
import { checkedCage } from "./cage";
import { checkedBox, checkedEdge, checkedFaceList, checkedTagIds, checkedTagName } from "./guards";
import { checkedIdList } from "./ids";
import { loopWalk, ringWalk } from "./loops";
import { faceNormalOf, isSelectedFace, otherFaceOf, selectionMask } from "./regions";
import { FACING_ANGLE_SLACK, HALF_TURN_DEGREES, MAX_GROW_STEPS } from "./subd.constants";
import { cornersOf, edgeCountOf, faceCountOf, otherEnd } from "./topology";
import type { CheckedCage, OrientedEdge, SubdCage, SubdEdge, SubdTopology } from "./subd-types";

type Point3 = Inputs.Base.Point3;

const cageOf = (cage: unknown): CheckedCage => checkedCage(cage, "cage.");

const idsOf = (ids: readonly string[], mask: Uint8Array): string[] => ids.filter((_, at) => mask[at] === 1);

const namedEdge = (checked: CheckedCage, edge: OrientedEdge): SubdEdge => ({ a: checked.pointIds[edge.a]!, b: checked.pointIds[edge.b]! });

const edgeOfEnds = (topology: SubdTopology, edge: number): OrientedEdge => ({ a: topology.edgeEnds[edge * 2]!, b: topology.edgeEnds[edge * 2 + 1]!, edge });

const isInside = (point: Point3, low: Point3, high: Point3): boolean => point.every((value, axis) => value >= low[axis]! && value <= high[axis]!);

const pointsInside = (checked: CheckedCage, min: unknown, max: unknown): Uint8Array => {
    const [low, high] = checkedBox(min, max);
    return Uint8Array.from(checked.pointIds, (_, point) => (isInside(vectorAt(checked.positions, point), low, high) ? 1 : 0));
};

export const subdFacesFacing = (cage: unknown, direction: unknown, angle: unknown): string[] => {
    const checked = cageOf(cage);
    const toward = checkedUnitDirection(direction, "direction");
    const widest = radiansOf(checkedNumber(angle, "angle", 0, HALF_TURN_DEGREES)) + FACING_ANGLE_SLACK;
    const topology = checked.level.topology;
    const mask = Uint8Array.from({ length: faceCountOf(topology) }, (_, face) => {
        const normal = unitOf(faceNormalOf(checked.positions, topology, face));
        return normal !== undefined && angleOfCosine(dot3(normal, toward)) <= widest ? 1 : 0;
    });
    return idsOf(checked.faceIds, mask);
};

const pointsNamed = (checked: CheckedCage, points: unknown): Uint8Array => selectionMask(checked.pointIds.length, checkedIdList(points, checked.pointIndex, "point", "points", "points"));

const facesWithin = (checked: CheckedCage, chosen: Uint8Array): string[] => {
    const topology = checked.level.topology;
    const mask = Uint8Array.from({ length: faceCountOf(topology) }, (_, face) => (cornersOf(topology, face).every((point) => chosen[point] === 1) ? 1 : 0));
    return idsOf(checked.faceIds, mask);
};

export const subdFacesInBox = (cage: unknown, min: unknown, max: unknown): string[] => {
    const checked = cageOf(cage);
    return facesWithin(checked, pointsInside(checked, min, max));
};

export const subdFacesOfPoints = (cage: unknown, points: unknown): string[] => {
    const checked = cageOf(cage);
    return facesWithin(checked, pointsNamed(checked, points));
};

export const subdFacesTagged = (cage: unknown, tag: unknown): string[] => {
    const checked = cageOf(cage);
    const name = checkedTagName(tag, "tag");
    const tagged = new Set(checkedTagIds((cage as SubdCage).tags, name, "tag"));
    return checked.faceIds.filter((id) => tagged.has(id));
};

export const subdFacesByIds = (cage: unknown, faces: unknown): string[] => {
    const checked = cageOf(cage);
    return idsOf(checked.faceIds, selectionMask(checked.faceIds.length, checkedFaceList(faces, checked, "faces")));
};

export const subdPointsInBox = (cage: unknown, min: unknown, max: unknown): string[] => {
    const checked = cageOf(cage);
    return idsOf(checked.pointIds, pointsInside(checked, min, max));
};

export const subdPointsOfFaces = (cage: unknown, faces: unknown): string[] => {
    const checked = cageOf(cage);
    const topology = checked.level.topology;
    const mask = new Uint8Array(topology.pointCount);
    checkedFaceList(faces, checked, "faces").forEach((face) => cornersOf(topology, face).forEach((point) => {
        mask[point] = 1;
    }));
    return idsOf(checked.pointIds, mask);
};

const edgesWhere = (checked: CheckedCage, keep: (edge: number) => boolean): SubdEdge[] => {
    const topology = checked.level.topology;
    return Array.from({ length: edgeCountOf(topology) }, (_, edge) => edge).filter(keep).map((edge) => namedEdge(checked, edgeOfEnds(topology, edge)));
};

export const subdEdgesOfFaces = (cage: unknown, faces: unknown): SubdEdge[] => {
    const checked = cageOf(cage);
    const topology = checked.level.topology;
    const selected = selectionMask(faceCountOf(topology), checkedFaceList(faces, checked, "faces"));
    return edgesWhere(checked, (edge) => isSelectedFace(selected, topology.edgeFaces[edge * 2]!) || isSelectedFace(selected, topology.edgeFaces[edge * 2 + 1]!));
};

const edgesWithin = (checked: CheckedCage, chosen: Uint8Array): SubdEdge[] => {
    const ends = checked.level.topology.edgeEnds;
    return edgesWhere(checked, (edge) => chosen[ends[edge * 2]!] === 1 && chosen[ends[edge * 2 + 1]!] === 1);
};

export const subdEdgesInBox = (cage: unknown, min: unknown, max: unknown): SubdEdge[] => {
    const checked = cageOf(cage);
    return edgesWithin(checked, pointsInside(checked, min, max));
};

export const subdEdgesOfPoints = (cage: unknown, points: unknown): SubdEdge[] => {
    const checked = cageOf(cage);
    return edgesWithin(checked, pointsNamed(checked, points));
};

export const subdEdgeLoop = (cage: unknown, edge: unknown): SubdEdge[] => {
    const checked = cageOf(cage);
    return loopWalk(checked.level.topology, checkedEdge(edge, checked, "edge", "edge")).edges.map((step) => namedEdge(checked, step));
};

export const subdEdgeRing = (cage: unknown, edge: unknown): SubdEdge[] => {
    const checked = cageOf(cage);
    return ringWalk(checked.level.topology, checkedEdge(edge, checked, "edge", "edge")).edges.map((step) => namedEdge(checked, step));
};

const facesGrownOnce = (topology: SubdTopology, selected: Uint8Array): Uint8Array => {
    const grown = Uint8Array.from(selected);
    for (let face = 0; face < selected.length; face++) {
        if (selected[face] !== 1) {
            continue;
        }
        for (let slot = topology.faceStart[face]!; slot < topology.faceStart[face + 1]!; slot++) {
            const next = otherFaceOf(topology, topology.sideEdges[slot]!, face);
            if (next >= 0) {
                grown[next] = 1;
            }
        }
    }
    return grown;
};

const pointsGrownOnce = (topology: SubdTopology, selected: Uint8Array): Uint8Array => {
    const grown = Uint8Array.from(selected);
    for (let point = 0; point < selected.length; point++) {
        if (selected[point] !== 1) {
            continue;
        }
        for (let at = topology.pointEdgeStart[point]!; at < topology.pointEdgeStart[point + 1]!; at++) {
            grown[otherEnd(topology, topology.pointEdges[at]!, point)] = 1;
        }
    }
    return grown;
};

const inverted = (mask: Uint8Array): Uint8Array => Uint8Array.from(mask, (value) => 1 - value);

const stepped = (selected: Uint8Array, steps: unknown, growing: boolean, grownOnce: (mask: Uint8Array) => Uint8Array): Uint8Array => {
    const count = checkedWhole(steps, "steps", 0, MAX_GROW_STEPS);
    const once = growing ? grownOnce : (mask: Uint8Array): Uint8Array => inverted(grownOnce(inverted(mask)));
    let current = selected;
    for (let step = 0; step < count; step++) {
        const next = once(current);
        if (next.every((value, at) => value === current[at])) {
            break;
        }
        current = next;
    }
    return current;
};

const steppedFaces = (cage: unknown, faces: unknown, steps: unknown, growing: boolean): string[] => {
    const checked = cageOf(cage);
    const topology = checked.level.topology;
    const selected = selectionMask(faceCountOf(topology), checkedFaceList(faces, checked, "faces"));
    return idsOf(checked.faceIds, stepped(selected, steps, growing, (mask) => facesGrownOnce(topology, mask)));
};

const steppedPoints = (cage: unknown, points: unknown, steps: unknown, growing: boolean): string[] => {
    const checked = cageOf(cage);
    const topology = checked.level.topology;
    const selected = selectionMask(topology.pointCount, checkedIdList(points, checked.pointIndex, "point", "points", "points"));
    return idsOf(checked.pointIds, stepped(selected, steps, growing, (mask) => pointsGrownOnce(topology, mask)));
};

export const subdGrow = (cage: unknown, faces: unknown, steps: unknown): string[] => steppedFaces(cage, faces, steps, true);

export const subdShrink = (cage: unknown, faces: unknown, steps: unknown): string[] => steppedFaces(cage, faces, steps, false);

export const subdGrowPoints = (cage: unknown, points: unknown, steps: unknown): string[] => steppedPoints(cage, points, steps, true);

export const subdShrinkPoints = (cage: unknown, points: unknown, steps: unknown): string[] => steppedPoints(cage, points, steps, false);

export const subdBoundaryOf = (cage: unknown, faces: unknown): SubdEdge[] => {
    const checked = cageOf(cage);
    const topology = checked.level.topology;
    const selected = selectionMask(faceCountOf(topology), checkedFaceList(faces, checked, "faces"));
    const edges: SubdEdge[] = [];
    for (let face = 0; face < selected.length; face++) {
        if (selected[face] !== 1) {
            continue;
        }
        const corners = cornersOf(topology, face);
        corners.forEach((point, corner) => {
            const slot = topology.faceStart[face]! + corner;
            if (!isSelectedFace(selected, otherFaceOf(topology, topology.sideEdges[slot]!, face))) {
                edges.push({ a: checked.pointIds[point]!, b: checked.pointIds[corners[(corner + 1) % corners.length]!]! });
            }
        });
    }
    return edges;
};
