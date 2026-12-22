import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { unitOf } from "../geometry/frame-axes";
import { miterOffset } from "../geometry/paths";
import { add3, cross3, scale3, subtract3, vectorAt } from "../geometry/vectors";
import { draftOfCage, finishedCage, tagLike, withTagged } from "./draft";
import { checkedNumber, checkedUnitDirection, checkedWithin } from "../geometry/input-checks";
import { checkedFaceList, checkedOptionalTag, creaseEdge } from "./guards";
import { derivedId, idAllocator } from "./ids";
import { cornerOfShell, faceNormalOf, isSelectedFace, regionShellOf, selectionMask } from "./regions";
import { BORDER_FACE_MARK, EXTRUDED_POINT_MARK, INSET_POINT_MARK, NO_REGION, SIDE_FACE_MARK } from "./subd.constants";
import { cornerIndexOf, cornersOf, faceCountOf, otherFaceOf } from "./topology";
import type { CageDraft, CheckedCage, EditRequest, PointCopy, PointLineage, RegionShell, ShellEdit, ShellPlan, SubdCage, SubdCrease, SubdTopology } from "./subd-types";

type Point3 = Inputs.Base.Point3;
type Vector3 = Inputs.Base.Vector3;

const EXTRUDE: EditRequest = { request: "Extruding `faces`", property: "faces" };
const INSET: EditRequest = { request: "Insetting `faces`", property: "faces" };

const shellEditOf = (checked: CheckedCage, draft: CageDraft, selected: Uint8Array): ShellEdit => ({ checked, draft, selected, shell: regionShellOf(checked.level.topology, selected) });

const chosenShellEdit = (cage: unknown, faces: unknown): ShellEdit => {
    const [checked, draft] = draftOfCage(cage);
    return shellEditOf(checked, draft, selectionMask(faceCountOf(checked.level.topology), checkedFaceList(faces, checked, "faces")));
};

const pointOf = (checked: CheckedCage, point: number): Point3 => vectorAt(checked.positions, point);

const shellCreases = (edit: ShellEdit, pointIds: readonly string[], firstCopy: number, refines: boolean): SubdCrease[] => {
    const { checked, draft, selected, shell } = edit;
    const topology = checked.level.topology;
    const rungs = new Map<number, SubdCrease>();
    const moved = draft.creases.map((crease) => {
        const ends = [checked.pointIndex.get(crease.a)!, checked.pointIndex.get(crease.b)!];
        const edge = creaseEdge(checked, crease);
        const face = topology.edgeFaces[edge * 2]!;
        if (!isSelectedFace(selected, face) || !isSelectedFace(selected, topology.edgeFaces[edge * 2 + 1]!)) {
            return crease;
        }
        const [a, b] = ends.map((point) => {
            const copy = cornerOfShell(topology, shell, cornerIndexOf(topology, face, point), firstCopy);
            if (refines && copy !== point) {
                const sharpness = Math.max(rungs.get(copy)?.sharpness ?? 0, crease.sharpness);
                rungs.set(copy, { a: checked.pointIds[point]!, b: pointIds[copy]!, sharpness });
            }
            return pointIds[copy]!;
        }) as [string, string];
        return { ...crease, a, b };
    });
    return [...moved, ...rungs.values()];
};

const shellApplied = (edit: ShellEdit, plan: ShellPlan): SubdCage => {
    const { checked, draft, shell } = edit;
    const topology = checked.level.topology;
    const points = draft.points.map((point, at) => (shell.regionOfPoint[at] === NO_REGION ? point : plan.placeInside(at, shell.regionOfPoint[at]!)));
    const pointIds = [...draft.pointIds];
    const nextPointId = idAllocator(pointIds);
    const pointOrigins = new Map<string, PointLineage>();
    shell.copies.forEach((copy) => {
        const id = nextPointId(derivedId(checked.pointIds[copy.point]!, plan.pointMark));
        points.push(plan.placeCopy(copy));
        pointIds.push(id);
        pointOrigins.set(id, { kind: "point", point: copy.point });
    });
    const firstCopy = draft.points.length;
    const faces = draft.faces.map((corners, face) => (shell.regionOfFace[face] === NO_REGION ? corners : corners.map((_, corner) => cornerOfShell(topology, shell, topology.faceStart[face]! + corner, firstCopy))));
    const faceIds = [...draft.faceIds];
    const nextFaceId = idAllocator(faceIds);
    const faceOrigins = new Map<string, number>();
    shell.sides.forEach(({ face, slot }) => {
        const after = (slot + 1) % draft.faces[face]!.length;
        const moved = faces[face]!;
        faces.push([draft.faces[face]![slot]!, draft.faces[face]![after]!, moved[after]!, moved[slot]!]);
        const id = nextFaceId(derivedId(checked.faceIds[face]!, `${plan.faceMark}${slot}`));
        faceIds.push(id);
        faceOrigins.set(id, face);
        if (plan.refines) {
            tagLike(draft.tags, checked.faceIds[face]!, id);
        }
    });
    const creases = shellCreases(edit, pointIds, firstCopy, plan.refines);
    return finishedCage({ ...draft, points, pointIds, faces, faceIds, creases, pointOrigins, faceOrigins, tags: withTagged(draft.tags, plan.tag, [...faceOrigins.keys()]) }, plan.request);
};

const regionSums = (checked: CheckedCage, shell: RegionShell): [Vector3[], Point3[]] => {
    const topology = checked.level.topology;
    const normals: Vector3[] = Array.from({ length: shell.regionCount }, () => [0, 0, 0]);
    const pointSets = Array.from({ length: shell.regionCount }, () => new Set<number>());
    for (let face = 0; face < faceCountOf(topology); face++) {
        const region = shell.regionOfFace[face]!;
        if (region !== NO_REGION) {
            normals[region] = add3(normals[region]!, faceNormalOf(checked.positions, topology, face));
            cornersOf(topology, face).forEach((point) => pointSets[region]!.add(point));
        }
    }
    const centers = pointSets.map((set) => {
        const sum = [...set].reduce<Point3>((total, point) => add3(total, pointOf(checked, point)), [0, 0, 0]);
        return scale3(sum, 1 / set.size);
    });
    return [normals, centers];
};

const firstFaceOfRegion = (shell: RegionShell, region: number): number => shell.regionOfFace.indexOf(region);

const regionOffsets = (edit: ShellEdit, normals: readonly Vector3[], distance: number, direction: Vector3 | undefined): Vector3[] => normals.map((normal, region) => {
    if (direction !== undefined) {
        return scale3(direction, distance);
    }
    const unit = unitOf(normal);
    if (unit === undefined) {
        const face = edit.checked.faceIds[firstFaceOfRegion(edit.shell, region)]!;
        throw new InputError(`\`direction\` is left out, and the normals of the faces joined to "${face}" cancel out, so they have no average to extrude along; give a direction.`, "direction");
    }
    return scale3(unit, distance);
});

export const subdExtrudeFaces = (cage: unknown, faces: unknown, distance: unknown, direction: unknown, scale: unknown, tag: unknown): SubdCage => {
    const edit = chosenShellEdit(cage, faces);
    const along = checkedNumber(distance, "distance");
    const unit = direction === undefined ? undefined : checkedUnitDirection(direction, "direction");
    const factor = checkedWithin(scale, "scale", { above: 0 });
    const named = checkedOptionalTag(tag, "tag");
    const [normals, centers] = regionSums(edit.checked, edit.shell);
    const offsets = regionOffsets(edit, normals, along, unit);
    const placed = (point: number, region: number): Point3 => {
        const position = pointOf(edit.checked, point);
        if (factor === 1) {
            return add3(position, offsets[region]!);
        }
        const center = centers[region]!;
        return add3(add3(center, scale3(subtract3(position, center), factor)), offsets[region]!);
    };
    return shellApplied(edit, {
        pointMark: EXTRUDED_POINT_MARK,
        faceMark: SIDE_FACE_MARK,
        placeCopy: (copy) => placed(copy.point, copy.region),
        placeInside: placed,
        tag: named,
        refines: false,
        request: EXTRUDE,
    });
};

const boundaryNeighbours = (topology: SubdTopology, selected: Uint8Array, copy: PointCopy): [number, number] | undefined => {
    let before: number | undefined;
    let after: number | undefined;
    copy.faces.forEach((face) => {
        const first = topology.faceStart[face]!;
        const count = topology.faceStart[face + 1]! - first;
        for (let corner = 0; corner < count; corner++) {
            if (topology.faceCorners[first + corner] !== copy.point) {
                continue;
            }
            const previous = first + ((corner + count - 1) % count);
            if (!isSelectedFace(selected, otherFaceOf(topology, topology.sideEdges[first + corner]!, face))) {
                after = topology.faceCorners[first + ((corner + 1) % count)]!;
            }
            if (!isSelectedFace(selected, otherFaceOf(topology, topology.sideEdges[previous]!, face))) {
                before = topology.faceCorners[previous]!;
            }
        }
    });
    return before === undefined || after === undefined ? undefined : [before, after];
};

const insetPlace = (checked: CheckedCage, selected: Uint8Array, copy: PointCopy, distance: number): Point3 => {
    const topology = checked.level.topology;
    const position = pointOf(checked, copy.point);
    const neighbours = boundaryNeighbours(topology, selected, copy);
    const normal = unitOf(copy.faces.reduce<Vector3>((sum, face) => add3(sum, faceNormalOf(checked.positions, topology, face)), [0, 0, 0]));
    if (neighbours === undefined || normal === undefined) {
        return position;
    }
    const incoming = unitOf(subtract3(position, pointOf(checked, neighbours[0])));
    const outgoing = unitOf(subtract3(pointOf(checked, neighbours[1]), position));
    const inwardIn = incoming === undefined ? undefined : unitOf(cross3(normal, incoming));
    const inwardOut = outgoing === undefined ? undefined : unitOf(cross3(normal, outgoing));
    const offset = miterOffset([inwardIn, inwardOut].filter((side): side is Vector3 => side !== undefined), distance);
    return offset === undefined ? position : add3(position, offset);
};

const insetPlan = (edit: ShellEdit, distance: number, tag: string | undefined, request: EditRequest, refines: boolean): ShellPlan => ({
    pointMark: INSET_POINT_MARK,
    faceMark: BORDER_FACE_MARK,
    placeCopy: (copy) => insetPlace(edit.checked, edit.selected, copy, distance),
    placeInside: (point) => pointOf(edit.checked, point),
    tag,
    refines,
    request,
});

export const subdInsetFaces = (cage: unknown, faces: unknown, distance: unknown, tag: unknown): SubdCage => {
    const edit = chosenShellEdit(cage, faces);
    const across = checkedWithin(distance, "distance", { above: 0 });
    const named = checkedOptionalTag(tag, "tag");
    return shellApplied(edit, insetPlan(edit, across, named, INSET, false));
};

export const subdInsetBorder = (checked: CheckedCage, draft: CageDraft, distance: number, request: EditRequest): SubdCage => {
    const edit = shellEditOf(checked, draft, new Uint8Array(faceCountOf(checked.level.topology)).fill(1));
    return shellApplied(edit, insetPlan(edit, distance, undefined, request, true));
};
