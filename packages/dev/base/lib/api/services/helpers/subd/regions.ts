import type * as Inputs from "../../../inputs";
import { newellNormal } from "../geometry/triangulation";
import { dot3 } from "../geometry/vectors";
import { NO_COPY, NO_FACE, NO_REGION } from "./subd.constants";
import { cornerIndexOf, cornersOf, faceCountOf, fansAt, isBoundaryPoint } from "./topology";
import type { CheckedCage, PointCopy, RegionShell, SideSlot, SubdTopology } from "./subd-types";

type Vector3 = Inputs.Base.Vector3;

export const selectionMask = (count: number, chosen: readonly number[]): Uint8Array => {
    const mask = new Uint8Array(count);
    chosen.forEach((at) => {
        mask[at] = 1;
    });
    return mask;
};

export const faceNormalOf = (positions: ArrayLike<number>, topology: SubdTopology, face: number): Vector3 => newellNormal(positions, cornersOf(topology, face));

export const turnedFaceOf = (before: CheckedCage, after: CheckedCage): string | undefined => before.faceIds.find((id, face) => {
    const was = faceNormalOf(before.positions, before.level.topology, face);
    const now = faceNormalOf(after.positions, after.level.topology, after.faceIndex.get(id)!);
    return dot3(was, was) > 0 && dot3(was, now) <= 0;
});

export const otherFaceOf = (topology: SubdTopology, edge: number, face: number): number => {
    const first = topology.edgeFaces[edge * 2]!;
    return first === face ? topology.edgeFaces[edge * 2 + 1]! : first;
};

export const isSelectedFace = (selected: Uint8Array, face: number): boolean => face !== NO_FACE && selected[face] === 1;

const regionsOf = (topology: SubdTopology, selected: Uint8Array): [Int32Array, number] => {
    const regionOfFace = new Int32Array(faceCountOf(topology)).fill(NO_REGION);
    let count = 0;
    for (let seed = 0; seed < regionOfFace.length; seed++) {
        if (selected[seed] !== 1 || regionOfFace[seed] !== NO_REGION) {
            continue;
        }
        const pending = [seed];
        regionOfFace[seed] = count;
        while (pending.length > 0) {
            const face = pending.pop()!;
            for (let slot = topology.faceStart[face]!; slot < topology.faceStart[face + 1]!; slot++) {
                const next = otherFaceOf(topology, topology.sideEdges[slot]!, face);
                if (isSelectedFace(selected, next) && regionOfFace[next] === NO_REGION) {
                    regionOfFace[next] = count;
                    pending.push(next);
                }
            }
        }
        count++;
    }
    return [regionOfFace, count];
};

const isInsideSelection = (topology: SubdTopology, point: number, selected: Uint8Array): boolean => {
    if (isBoundaryPoint(topology, point)) {
        return false;
    }
    for (let at = topology.pointFaceStart[point]!; at < topology.pointFaceStart[point + 1]!; at++) {
        if (selected[topology.pointFaces[at]!] !== 1) {
            return false;
        }
    }
    return true;
};

const sidesOf = (topology: SubdTopology, selected: Uint8Array): SideSlot[] => {
    const sides: SideSlot[] = [];
    for (let face = 0; face < faceCountOf(topology); face++) {
        if (selected[face] !== 1) {
            continue;
        }
        const first = topology.faceStart[face]!;
        for (let slot = first; slot < topology.faceStart[face + 1]!; slot++) {
            if (!isSelectedFace(selected, otherFaceOf(topology, topology.sideEdges[slot]!, face))) {
                sides.push({ face, slot: slot - first });
            }
        }
    }
    return sides;
};

export const regionShellOf = (topology: SubdTopology, selected: Uint8Array): RegionShell => {
    const [regionOfFace, regionCount] = regionsOf(topology, selected);
    const regionOfPoint = new Int32Array(topology.pointCount).fill(NO_REGION);
    const copyOfCorner = new Int32Array(topology.faceCorners.length).fill(NO_COPY);
    const copies: PointCopy[] = [];
    for (let point = 0; point < topology.pointCount; point++) {
        const fans = fansAt(topology, point, (face) => selected[face] === 1);
        if (fans.length === 0) {
            continue;
        }
        if (isInsideSelection(topology, point, selected)) {
            regionOfPoint[point] = regionOfFace[fans[0]![0]!]!;
            continue;
        }
        fans.forEach((faces) => {
            faces.forEach((face) => {
                copyOfCorner[cornerIndexOf(topology, face, point)] = copies.length;
            });
            copies.push({ point, region: regionOfFace[faces[0]!]!, faces });
        });
    }
    return { regionOfFace, regionOfPoint, regionCount, copyOfCorner, copies, sides: sidesOf(topology, selected) };
};

export const cornerOfShell = (topology: SubdTopology, shell: RegionShell, slot: number, firstCopy: number): number => {
    const copy = shell.copyOfCorner[slot]!;
    return copy === NO_COPY ? topology.faceCorners[slot]! : firstCopy + copy;
};
