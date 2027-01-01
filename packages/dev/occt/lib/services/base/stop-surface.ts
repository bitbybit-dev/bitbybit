import type { TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type { Base } from "../../api/inputs";
import type { OccHelper } from "../../occ-helper";
import { ENDLESS_FROM, LEAST_LEAN, reachOver, reachPast, spanOf } from "./extrude-reach";
import type { Plane, Reach, Refuse, StopFace } from "./extrude-until-types";
import { pointsFromCoordinates } from "./kernel-arrays";
import { kernelObjects, released } from "./release";
import type { Ring, StopSurface, StraightSides } from "./stop-surface-types";
import { isOfType } from "./surface-types";

const SURFACE_TOLERANCE = 1e-7;
const HALFWAY = 0.5;
const HALF_TURN = 180;
const { cylinder, cone } = Inputs.OCCT.surfaceTypeEnum;

function pointsOn(och: OccHelper, face: TopoDS_Face, parameters: readonly number[]): Base.Point3[] {
    return pointsFromCoordinates(och.occ.FacePointsAtUV(face, parameters)!);
}

function unboundedFaceOf(och: OccHelper, face: TopoDS_Face): TopoDS_Face {
    const surface = och.surfaceFromFace({ shape: face });
    return released([surface], () => och.facesService.faceFromSurface({ shape: surface, tolerance: SURFACE_TOLERANCE }));
}

function hasEnds(och: OccHelper, face: TopoDS_Face): boolean {
    return Object.values(och.facesService.getUVBounds(face)).every(bound => Math.abs(bound) < ENDLESS_FROM);
}

function turned(och: OccHelper, from: Ring, to: Ring): TopoDS_Face {
    const { own, releaseAll } = kernelObjects();
    try {
        const side = own(och.edgesService.lineEdge({ start: from.seam, end: to.seam }));
        const axis = own(och.entitiesService.gpAx1(from.centre, och.base.vector.sub({ first: to.centre, second: from.centre }) as Base.Vector3));
        const made = own(new och.occ.BRepPrimAPI_MakeRevol(side, axis));
        return och.occ.CastToFace(own(made.Shape()));
    } finally {
        releaseAll();
    }
}

function roundSidesOf(och: OccHelper, face: TopoDS_Face): StraightSides {
    const { vector, point } = och.base;
    const { uMin, uMax, vMin, vMax } = och.facesService.getUVBounds(face);
    const middle = (uMin + uMax) / 2;
    const ringAt = (v: number): Ring => {
        const [seam, across] = pointsOn(och, face, [middle + Math.PI, v, middle, v]);
        return { seam: seam!, centre: point.averagePoint({ points: [seam!, across!] }) };
    };
    const radiusAt = (v: number): number => {
        const { seam, centre } = ringAt(v);
        return vector.dist({ first: seam, second: centre });
    };
    const widening = (radiusAt(vMax) - radiusAt(vMin)) / (vMax - vMin);
    const tip = vMin - radiusAt(vMin) / widening;
    const [first, last] = [ringAt(vMin), ringAt(vMax)];
    const axis = vector.sub({ first: last.centre, second: first.centre }) as Base.Vector3;
    return {
        axis,
        opening: vector.angleBetween({ first: axis, second: vector.sub({ first: last.seam, second: first.seam }) }),
        within: margin => turned(och, ringAt(widening > 0 ? Math.max(tip, vMin - margin) : vMin - margin), ringAt(widening < 0 ? Math.min(tip, vMax + margin) : vMax + margin)),
    };
}

function sweptSidesOf(och: OccHelper, face: TopoDS_Face): StraightSides | undefined {
    const { vector } = och.base;
    const { uMin, uMax, vMin, vMax } = och.facesService.getUVBounds(face);
    const [axis, another] = [uMin, (uMin + uMax) / 2].map(u => {
        const [first, last] = pointsOn(och, face, [u, vMin, u, vMax]);
        return vector.sub({ first: last!, second: first! }) as Base.Vector3;
    });
    if (vector.dist({ first: axis!, second: another! }) > SURFACE_TOLERANCE) {
        return undefined;
    }
    return {
        axis: axis!,
        opening: 0,
        within: margin => {
            const { own, releaseAll } = kernelObjects();
            try {
                const whole = own(unboundedFaceOf(och, face));
                const bounds = och.facesService.getUVBounds(whole);
                const [outline] = och.occ.IsoCurvesOnFace(whole, false, [HALFWAY]).map(own);
                const [drawn, start, end] = pointsOn(och, face, [bounds.vMin + (bounds.vMax - bounds.vMin) * HALFWAY, vMin - margin, vMax + margin].flatMap(v => [uMin, v]));
                const from = own(och.transformsService.translate({ shape: outline!, translation: vector.sub({ first: start!, second: drawn! }) as Base.Vector3 }));
                const swept = own(och.operationsService.extrude({ shape: from, direction: vector.sub({ first: end!, second: start! }) as Base.Vector3 }));
                return och.occ.CastToFace(swept);
            } finally {
                releaseAll();
            }
        },
    };
}

function straightSidesOf(och: OccHelper, face: TopoDS_Face): StraightSides | undefined {
    if (isOfType(och.occ, face, cylinder) || isOfType(och.occ, face, cone)) {
        return roundSidesOf(och, face);
    }
    const whole = unboundedFaceOf(och, face);
    return released([whole], () => hasEnds(och, whole) ? undefined : sweptSidesOf(och, face));
}

function straightSurface(och: OccHelper, profile: TopoDS_Shape, plane: Plane, face: TopoDS_Face, { axis, opening, within }: StraightSides): StopSurface {
    const { math, vector } = och.base;
    const asLongAsTheFace = within(0);
    const [target, outline] = released([asLongAsTheFace], () => [asLongAsTheFace, profile].map(shape => och.operationsService.boundingBoxOfShape({ shape })));
    const spread = vector.length({ vector: target!.size }) + vector.length({ vector: outline!.size }) + vector.dist({ first: target!.center, second: outline!.center });
    return {
        reachAlong: (along, lean) => {
            const { past, meets } = reachPast(och, face, plane, lean);
            const angle = vector.angleBetween({ first: along, second: axis });
            const closing = Math.sin(math.degToRad({ number: Math.abs(Math.min(angle, HALF_TURN - angle) - opening) }));
            return { past: past + spread / Math.max(LEAST_LEAN, closing), meets };
        },
        asFarAs: past => within(past + spread),
    };
}

function boundedSurface(och: OccHelper, plane: Plane, face: TopoDS_Face): StopSurface {
    const surfaceOfFace = (): TopoDS_Face => {
        const whole = unboundedFaceOf(och, face);
        return hasEnds(och, whole) ? whole : released([whole], () => och.occ.CastToFace(face));
    };
    return {
        reachAlong: (_, lean) => {
            const whole = surfaceOfFace();
            return released([whole], () => ({ past: reachPast(och, whole, plane, lean).past, meets: reachPast(och, face, plane, lean).meets }));
        },
        asFarAs: surfaceOfFace,
    };
}

function flatSurface(och: OccHelper, profile: TopoDS_Shape, { origin, normal }: Plane, refuse: Refuse): StopSurface {
    const { vector } = och.base;
    const { least, most, size } = spanOf(och, profile, { origin, normal });
    return {
        reachAlong: (along): Reach => {
            const heading = vector.dot({ first: along, second: normal });
            if (Math.abs(heading) < LEAST_LEAN) {
                throw refuse("alongFace");
            }
            return reachOver(heading > 0 ? -least : most, Math.abs(least + most) / 2 + size, heading);
        },
        asFarAs: past => {
            const { center } = och.operationsService.boundingBoxOfShape({ shape: profile });
            const above = vector.dot({ first: vector.sub({ first: center, second: origin }), second: normal });
            const foot = vector.sub({ first: center, second: vector.mul({ vector: normal, scalar: above }) }) as Base.Point3;
            return och.facesService.createSquareFace({ size: 2 * (past + size), center: foot, direction: normal });
        },
    };
}

export function stopSurfaceOf(och: OccHelper, profile: TopoDS_Shape, plane: Plane, stop: StopFace, refuse: Refuse): StopSurface {
    if (stop.plane !== undefined) {
        return flatSurface(och, profile, stop.plane, refuse);
    }
    const sides = straightSidesOf(och, stop.face);
    return sides === undefined ? boundedSurface(och, plane, stop.face) : straightSurface(och, profile, plane, stop.face, sides);
}
