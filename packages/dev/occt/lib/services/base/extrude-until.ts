import type { TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import type { Base } from "../../api/inputs";
import type * as Models from "../../api/models";
import type { OccHelper } from "../../occ-helper";
import { leanFrom, reachPast } from "./extrude-reach";
import type { CutPiece, CutSolid, EndedPrism, EndedSolid, ExtrudeUntil, Reach, Refuse, Stop, StopFace, SweptPrism } from "./extrude-until-types";
import { released, releasedOnError } from "./release";
import { stopSurfaceOf } from "./stop-surface";

const SPLIT_TOLERANCE = 1e-7;
const NEAREST_SHARE_OF_SIZE = 1e-5;

function splitBy(och: OccHelper, stop: TopoDS_Shape, solid: TopoDS_Shape): Models.OCCT.ShapeWithHistories<TopoDS_Shape> | undefined {
    const copy = och.occ.BRepBuilderAPI_Copy_Shape(stop, false);
    return released([copy], () => {
        try {
            return och.operationsService.splitShapeWithShapesWithHistory({ shape: solid, shapes: [copy], localFuzzyTolerance: SPLIT_TOLERANCE, nonDestructive: false });
        } catch (error) {
            if (error instanceof InputError) {
                return undefined;
            }
            throw error;
        }
    });
}

function facesOfTheCut(och: OccHelper, { shape, histories }: Models.OCCT.ShapeWithHistories<TopoDS_Shape>, owned: TopoDS_Shape[]): TopoDS_Face[] {
    const kept = new Set(histories[0]!.faces.flat());
    const parts = och.shapeGettersService.getShapesOfCompound({ shape });
    owned.push(...parts);
    const faces = parts.flatMap(part => {
        const found = och.shapeGettersService.getFaces({ shape: part });
        owned.push(...found);
        return found;
    });
    const cut = faces.filter((_, index) => !kept.has(index));
    return cut.filter((face, index) => !cut.slice(0, index).some(other => other.IsSame(face)));
}

function nearestTo(och: OccHelper, face: TopoDS_Face, surface: TopoDS_Face, solid: TopoDS_Shape): TopoDS_Shape | undefined {
    const split = splitBy(och, surface, solid);
    if (split === undefined) {
        return undefined;
    }
    const owned: TopoDS_Shape[] = [split.shape];
    return released(owned, () => {
        const cut = och.converterService.makeCompound({ shapes: facesOfTheCut(och, split, owned) });
        owned.push(cut);
        const joined = och.occ.ShapeUpgrade_UnifySameDomain_Perform(cut, false, true, false);
        owned.push(joined);
        const sheets = och.shapeGettersService.getFaces({ shape: joined });
        owned.push(...sheets);
        const gaps = sheets.map(sheet => och.occ.ExtremaBetween(sheet, face)[0]!.distance);
        const size = och.base.vector.length({ vector: och.operationsService.boundingBoxOfShape({ shape: face }).size });
        const farthest = Math.min(...gaps) + NEAREST_SHARE_OF_SIZE * size;
        return och.converterService.makeCompound({ shapes: sheets.filter((_, index) => gaps[index]! <= farthest) });
    });
}

function facesCounted(och: OccHelper, shape: TopoDS_Shape): number {
    return och.occ.CountSubShapes(shape, och.occ.TopAbs_ShapeEnum.FACE, false);
}

function uncut(och: OccHelper, { shape }: SweptPrism): CutSolid {
    const count = facesCounted(och, shape);
    return { count, pieces: [{ shape: shape.clone(), first: 0, count, goesPast: true }] };
}

function cutBy(och: OccHelper, stop: TopoDS_Shape, solid: SweptPrism): CutSolid {
    const split = splitBy(och, stop, solid.shape);
    if (split === undefined) {
        return uncut(och, solid);
    }
    return released([split.shape], () => {
        const history = split.histories[0]!;
        const [starts, ends] = [solid.starts, solid.ends].map(faces => new Set(faces.flatMap(face => history.faces[face]!)));
        const parts = och.shapeGettersService.getShapesOfCompound({ shape: split.shape });
        return releasedOnError(parts, () => {
            let next = 0;
            const cut = parts.map(shape => {
                const first = next;
                const count = facesCounted(och, shape);
                next += count;
                const holds = (faces: ReadonlySet<number>): boolean => [...faces].some(face => face >= first && face < first + count);
                return { shape, first, count, onProfile: holds(starts!), goesPast: holds(ends!) };
            });
            cut.filter(({ onProfile }) => !onProfile).forEach(({ shape }) => { shape.delete(); });
            return { history, count: next, pieces: cut.filter(({ onProfile }) => onProfile).map(({ onProfile: _, ...piece }) => piece) };
        });
    });
}

function cutAtFace(och: OccHelper, { face, plane }: StopFace, surface: TopoDS_Face, solid: SweptPrism): CutSolid {
    if (plane !== undefined) {
        return cutBy(och, surface, solid);
    }
    const nearest = nearestTo(och, face, surface, solid.shape);
    return nearest === undefined ? uncut(och, solid) : released([nearest], () => cutBy(och, nearest, solid));
}

function keptOf(pieces: readonly CutPiece[], stop: Stop, skipsUnstopped: boolean, refuse: Refuse): readonly CutPiece[] {
    const stopped = pieces.filter(({ goesPast }) => !goesPast);
    if (skipsUnstopped) {
        return stopped;
    }
    if ("body" in stop) {
        if (stopped.length < pieces.length) {
            throw refuse("partlyPast");
        }
        return stopped;
    }
    if (pieces.length > 1) {
        throw refuse("throughProfile");
    }
    if (stopped.length === 0) {
        throw refuse("past");
    }
    return stopped;
}

function endedPrism<P extends SweptPrism>(och: OccHelper, { stop, skipsUnstopped, refuse }: ExtrudeUntil<P>, prism: P, cut: (solid: SweptPrism) => CutSolid): EndedPrism<P> {
    const solids = och.shapeGettersService.getSolids({ shape: prism.shape });
    const made: TopoDS_Shape[] = [...solids];
    return released(made, () => {
        const counts = solids.map(solid => facesCounted(och, solid));
        if (och.base.vector.sum({ vector: counts }) !== facesCounted(och, prism.shape)) {
            throw refuse("open");
        }
        let next = 0;
        const kept: TopoDS_Shape[] = [];
        const ended = solids.map((solid, index): EndedSolid => {
            const faces = { first: next, count: counts[index]! };
            next += faces.count;
            const within = (listed: readonly number[]): number[] => listed.map(face => face - faces.first).filter(face => face >= 0 && face < faces.count);
            const { pieces, count, history } = cut({ shape: solid, starts: within(prism.starts), ends: within(prism.ends) });
            made.push(...pieces.map(piece => piece.shape));
            const stopped = keptOf(pieces, stop, skipsUnstopped, refuse);
            kept.push(...stopped.map(piece => piece.shape));
            return { faces, count, history, pieces: stopped.map(piece => ({ first: piece.first, count: piece.count })) };
        });
        if (kept.length === 0) {
            throw refuse("nothingAhead");
        }
        return { shape: kept.length === 1 ? kept[0]!.clone() : och.converterService.makeCompound({ shapes: kept }), prism, solids: ended };
    });
}

export function extrudedUntil<P extends SweptPrism>(och: OccHelper, extrude: ExtrudeUntil<P>): EndedPrism<P> {
    const { profile, plane, stop, ways, sweep, refuse } = extrude;
    const surface = "body" in stop ? undefined : stopSurfaceOf(och, profile, plane, stop, refuse);
    const reachAlong = (along: Base.Vector3): Reach => {
        const lean = leanFrom(och, plane, along, refuse);
        return "body" in stop ? reachPast(och, stop.body, plane, lean) : surface!.reachAlong(along, lean);
    };
    const [way, other] = ways.map(along => ({ along, reach: reachAlong(along) })).filter(({ reach }) => reach.meets);
    if (way === undefined || other !== undefined) {
        throw refuse(way === undefined ? "behind" : "eitherWay");
    }
    const { past } = way.reach;
    const prism = sweep(way.along, past);
    return released([prism.shape], () => {
        if ("body" in stop) {
            return endedPrism(och, extrude, prism, solid => cutBy(och, stop.body, solid));
        }
        const tool = surface!.asFarAs(past);
        return released([tool], () => endedPrism(och, extrude, prism, solid => cutAtFace(och, stop, tool, solid)));
    });
}
