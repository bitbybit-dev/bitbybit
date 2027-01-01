import type * as Models from "../../api/models";
import * as Inputs from "../../api/inputs";
import { distance3, dot3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { FACING_ALIKE, HALF } from "./constants";
import type { ImportContext } from "./import-types";
import { alikeAmounts } from "./measured-shape";
import type { MeasuredShape } from "./measured-shape";
import type { HistoryPick, HoldingFace } from "./rebuild-types";

type EdgeSignature = Models.OCCT.EdgeSignature;
type FaceSignature = Models.OCCT.FaceSignature;

const SMOOTH_DEGREES = 0.1;

function onEdge(points: Inputs.Base.Point3[], body: MeasuredShape, index: number, near: number): boolean[] {
    return body.awayFromEdge(index, points).map(distance => distance <= near);
}

function piecesOf(edge: EdgeSignature, stored: MeasuredShape, made: MeasuredShape): number[] | undefined {
    const near = stored.near;
    const points = stored.pointsAlong(edge.index);
    const covered = points.map(() => false);
    const pieces: number[] = [];
    const beside = made.edgesWithin(HALF * (edge.length + made.longestEdge) + near, edge.midpoint)
        .filter(own => distance3(own.midpoint, edge.midpoint) <= HALF * (own.length + edge.length) + near);
    for (const own of beside) {
        const held = onEdge(points, made, own.index, near);
        if (held.every(Boolean)) {
            return [own.index];
        }
        if (held.some(Boolean) && onEdge(made.pointsAlong(own.index), stored, edge.index, near).every(Boolean)) {
            pieces.push(own.index);
            held.forEach((isOn, index) => {
                covered[index] ||= isOn;
            });
        }
    }
    return covered.every(Boolean) ? pieces : undefined;
}

function meetingAtAnAngle(indexes: number[], made: MeasuredShape, context: ImportContext): number[] {
    const asked = { shape: made.shape, indexes, tangentAngle: SMOOTH_DEGREES };
    return [...context.occt.select.edges.convex(asked), ...context.occt.select.edges.concave(asked)].sort((a, b) => a - b);
}

export function edgesOnBody({ edges = [], faces = [] }: HistoryPick, stored: MeasuredShape, made: MeasuredShape, context: ImportContext): number[] | undefined {
    const picked = faces.map(number => stored.faceNumbered(number)).filter(index => index !== undefined);
    if (picked.length < faces.length) {
        return undefined;
    }
    const wanted = new Set([...edges, ...picked.length === 0 ? [] : context.occt.select.edges.ofFaces({ shape: stored.shape, indexes: picked })]);
    const found = new Set<number>();
    for (const index of wanted) {
        const edge = stored.edges[index];
        const same = edge === undefined ? undefined : made.sameEdge(edge, stored, stored.near);
        const own = same !== undefined ? [same.index] : edge === undefined ? undefined : piecesOf(edge, stored, made);
        if (own === undefined) {
            return undefined;
        }
        own.forEach(piece => found.add(piece));
    }
    return found.size === 0 ? [] : meetingAtAnAngle([...found], made, context);
}

function inPlaneWith(face: FaceSignature, near: number): (own: FaceSignature) => boolean {
    return own => own.type === Inputs.OCCT.surfaceTypeEnum.plane && dot3(own.normal, face.normal) >= FACING_ALIKE
        && Math.abs(dot3(subtract3(own.centre, face.centre), face.normal)) <= near;
}

function flatOnBody(face: FaceSignature, stored: MeasuredShape, made: MeasuredShape): number | undefined {
    const { index } = face;
    const near = stored.near;
    const level = made.faces.filter(inPlaneWith(face, near));
    const point = stored.pointOnFace(index);
    const holding = level.find(own => made.awayFromFace(own.index, [point])[0]! <= near);
    return (holding ?? level.find(own => stored.awayFromFace(index, [made.pointOnFace(own.index)])[0]! <= near))?.index;
}

export function planeOnBody(number: number, stored: MeasuredShape, made: MeasuredShape): number | undefined {
    const face = stored.faces[stored.faceNumbered(number) ?? -1];
    return face?.type === Inputs.OCCT.surfaceTypeEnum.plane ? flatOnBody(face, stored, made) : undefined;
}

function doBoxesMeet(one: FaceSignature["box"], other: FaceSignature["box"], near: number): boolean {
    return one.min.every((least, axis) => least <= other.max[axis]! + near && other.min[axis]! <= one.max[axis]! + near);
}

function curvedOnBody(face: FaceSignature, stored: MeasuredShape, made: MeasuredShape): number | undefined {
    const points = stored.pointsAcross(face.index, stored.near);
    const holding = made.faces.filter(own => own.type === face.type && doBoxesMeet(own.box, face.box, stored.near))
        .map(({ index }) => ({ index, held: made.awayFromFace(index, points).filter(away => away <= stored.near).length }))
        .reduce<HoldingFace>((most, own) => own.held > most.held ? own : most, { held: 0 });
    return holding.index;
}

export function faceOnBody(number: number, stored: MeasuredShape, made: MeasuredShape): number | undefined {
    const face = stored.faces[stored.faceNumbered(number) ?? -1];
    if (face?.type === Inputs.OCCT.surfaceTypeEnum.plane) {
        return flatOnBody(face, stored, made);
    }
    return face === undefined ? undefined : heldOnBody(face, stored, made);
}

function heldOnBody(face: FaceSignature, stored: MeasuredShape, made: MeasuredShape): number | undefined {
    return made.sameFace(face, stored.near)?.index ?? (face.type === Inputs.OCCT.surfaceTypeEnum.plane ? flatOnBody : curvedOnBody)(face, stored, made);
}

export function openedOnBody(faces: readonly number[], stored: MeasuredShape, made: MeasuredShape): number[] | undefined {
    const found = faces.map(number => {
        const face = stored.faces[stored.faceNumbered(number) ?? -1];
        return face === undefined ? undefined : heldOnBody(face, stored, made);
    }).filter(index => index !== undefined);
    return found.length === faces.length ? [...new Set(found)] : undefined;
}

function areaOf(faces: readonly FaceSignature[]): number {
    return faces.reduce((sum, { area }) => sum + area, 0);
}

function liesOnAnyOf(faces: readonly FaceSignature[], stored: MeasuredShape, made: MeasuredShape): (own: FaceSignature) => boolean {
    const near = stored.near;
    return own => {
        const beside = faces.filter(({ type, box }) => type === own.type && doBoxesMeet(box, own.box, near));
        const points = beside.length === 0 ? [] : made.pointsAcross(own.index, near);
        const away = beside.map(({ index }) => stored.awayFromFace(index, points));
        return beside.length > 0 && points.every((_, position) => away.some(distances => distances[position]! <= near));
    };
}

export function facesOnBody(faces: readonly number[], stored: MeasuredShape, made: MeasuredShape): number[] | undefined {
    const found = new Set<number>();
    const parted: FaceSignature[] = [];
    for (const index of faces) {
        const face = stored.faces[index];
        if (face === undefined) {
            return undefined;
        }
        const same = made.sameFace(face, stored.near);
        if (same === undefined) {
            parted.push(face);
        } else {
            found.add(same.index);
        }
    }
    const pieces = parted.length === 0 ? [] : made.faces.filter(({ index }) => !found.has(index)).filter(liesOnAnyOf(parted, stored, made));
    return alikeAmounts(areaOf(pieces), areaOf(parted)) ? [...found, ...pieces.map(({ index }) => index)] : undefined;
}
