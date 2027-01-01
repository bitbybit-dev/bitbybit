import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { KernelOperationError } from "@bitbybit-dev/base";
import { occtFailure } from "../../kernel-failures";
import { holdingVolume, jointed, jointedBetween, mended, piped } from "./pipe-shells";
import { released } from "./release";
import { boxDiagonalOf, isEmptyVolume, isInsideOutVolume, signedSolidVolume } from "./solid-results";
import { turnsAlong } from "./straight-corners";
import type { PathTurn } from "./straight-corners-types";
import { inHalves, readWhole } from "./swept-paths";
import type { CornerFailure, CorneredRun, PathCorners, PipeMade, PipeResult, PipeRun } from "./swept-pipes-types";

const MOST_TOLERANCE_OF_PROFILE = 0.05;
const BOTH_ENDS = 2;
const ONLY_FLAT = true;
const STRAIGHT_ON = 1e-6;
const GENTLE_TURN = 0.13;
const LEAST_ROOM_AT_GENTLE_TURN = 1.5;

function edgesIn(occ: BitbybitOcctModule, shape: TopoDS_Shape): number {
    return occ.CountSubShapes(shape, occ.TopAbs_ShapeEnum.EDGE, false);
}

function isOutline(occ: BitbybitOcctModule, profile: TopoDS_Shape): boolean {
    return profile.ShapeType() === occ.TopAbs_ShapeEnum.WIRE;
}

function canFill({ occ, own }: PipeRun, profile: TopoDS_Shape): boolean {
    if (!isOutline(occ, profile)) {
        return true;
    }
    return occ.BRep_Tool_IsClosed(profile) && !own(occ.MakeFaceFromWireOnlyPlane(own(occ.CastToWire(profile)), ONLY_FLAT)).IsNull();
}

function hasEveryWall({ occ, path, profiles, fills }: CorneredRun, { closed }: PipeMade): boolean {
    const walls = edgesIn(occ, path) * Math.min(...profiles.map(profile => edgesIn(occ, profile)));
    const caps = path.Closed() || !fills ? 0 : BOTH_ENDS;
    return occ.CountSubShapes(closed.shape, occ.TopAbs_ShapeEnum.FACE, false) >= walls + caps;
}

function sizeOfProfiles({ occ, profiles }: PipeRun): number {
    return Math.max(...profiles.map(profile => boxDiagonalOf(occ, profile)));
}

function isSound(run: CorneredRun, pipe: PipeMade): boolean {
    const { occ } = run;
    const solid = pipe.closed.shape;
    const signedVolume = signedSolidVolume(occ, solid);
    const isFilled = signedVolume === undefined ? !run.fills : !isEmptyVolume(signedVolume) && !isInsideOutVolume(signedVolume);
    const { isValid, maxTolerance } = occ.ValidityReport(solid);
    return isValid && maxTolerance <= MOST_TOLERANCE_OF_PROFILE * sizeOfProfiles(run) && hasEveryWall(run, pipe) && isFilled;
}

function unlessFailed<T>(make: () => T): T | undefined {
    try {
        return make();
    } catch (thrown) {
        if (thrown instanceof KernelOperationError) {
            return undefined;
        }
        throw thrown;
    }
}

function whenSound(run: CorneredRun, make: () => PipeMade | undefined): PipeMade | undefined {
    const pipe = unlessFailed(make);
    return pipe !== undefined && isSound(run, pipe) ? pipe : undefined;
}

function isOneEdge(occ: BitbybitOcctModule, profile: TopoDS_Shape): boolean {
    return edgesIn(occ, profile) === 1;
}

function isStraightSided(occ: BitbybitOcctModule, profile: TopoDS_Shape): boolean {
    const sides = occ.EdgesOf(profile, true);
    return released(sides, () => sides.every(side => occ.GetEdgeCurveType(side) === occ.GeomAbs_CurveType.Line));
}

function pipedInHalves(run: CorneredRun, sweep: (halves: CorneredRun) => PipeMade | undefined): PipeMade | undefined {
    const { occ, own, profiles } = run;
    if (!run.fills || !profiles.every(profile => isOneEdge(occ, profile))) {
        return undefined;
    }
    const halves = profiles.flatMap(profile => inHalves(occ, own, own(occ.CastToWire(profile))) ?? []);
    const swept = halves.length === profiles.length ? sweep({ ...run, profiles: halves.map(({ wire }) => wire) }) : undefined;
    return swept && { closed: swept.closed, result: () => halves.reduce((pipe, pieces, index) => readWhole(occ, pipe, profiles[index]!, pieces), swept.result()) };
}

function pipedMitred(run: CorneredRun): PipeMade | undefined {
    const { occ, profiles } = run;
    return !run.fills || profiles.every(profile => isStraightSided(occ, profile)) ? whenSound(run, () => piped(run, occ.BRepBuilderAPI_TransitionMode.RightCorner)) : undefined;
}

function pipedStraightOn(run: CorneredRun): PipeMade | undefined {
    const pipe = holdingVolume(run.occ, piped(run, run.occ.BRepBuilderAPI_TransitionMode.Transformed));
    return hasEveryWall(run, pipe) ? pipe : undefined;
}

function pipedRoundCorners(run: CorneredRun): PipeMade | undefined {
    const rounded = unlessFailed(() => piped(run, run.occ.BRepBuilderAPI_TransitionMode.RoundCorner));
    return whenSound(run, () => rounded) ?? whenSound(run, () => rounded && mended(run, rounded));
}

function refuseAlongPath(run: PipeRun): void {
    if (run.liesAlong()) {
        throw occtFailure("occt.pipe.alongPath");
    }
}

function turnsOf({ occ, path }: PipeRun): PathTurn[] {
    return turnsAlong(occ, path).filter(({ turn }) => turn > STRAIGHT_ON);
}

function isTooShortToRound(run: PipeRun): boolean {
    const halfOfProfile = sizeOfProfiles(run) / 2;
    return turnsOf(run).some(({ turn, room }) => room < halfOfProfile * Math.tan(turn / 2));
}

function turnsTooLittleToRound(run: PipeRun): boolean {
    const leastRoom = LEAST_ROOM_AT_GENTLE_TURN * sizeOfProfiles(run);
    return turnsOf(run).some(({ turn, room }) => turn < GENTLE_TURN && room < leastRoom);
}

function whyNotRounded(run: PipeRun): CornerFailure {
    if (turnsTooLittleToRound(run)) {
        return "occt.pipe.tinyCorners";
    }
    return isTooShortToRound(run) ? "occt.pipe.pieceTooShort" : "occt.pipe.brokenCorner";
}

function blended(run: CorneredRun, { isSlight }: PathCorners): PipeMade | undefined {
    const straightOn = isSlight ? pipedStraightOn(run) : undefined;
    if (straightOn !== undefined) {
        return straightOn;
    }
    refuseAlongPath(run);
    const joint = run.fills && run.profiles.every(profile => isOutline(run.occ, profile)) ? jointedBetween(run) : undefined;
    if (typeof joint === "string") {
        throw occtFailure(joint);
    }
    if (joint !== undefined && isSound(run, joint)) {
        return joint;
    }
    const mitred = pipedMitred(run);
    return mitred === undefined && !isTooShortToRound(run) ? pipedInHalves(run, pipedRoundCorners) ?? pipedRoundCorners(run) : mitred;
}

function carriedUnfilled(run: CorneredRun, { isSmooth, isSlight }: PathCorners): PipeMade | undefined {
    const whole = isSmooth ? pipedStraightOn(run) : pipedMitred(run);
    if (whole !== undefined) {
        return whole;
    }
    refuseAlongPath(run);
    return pipedRoundCorners(run) ?? (isSlight ? whenSound(run, () => pipedStraightOn(run)) : undefined);
}

function carriedOn(run: CorneredRun, { isSmooth, isSlight, canMitre }: PathCorners): PipeMade | undefined {
    const smooth = isSmooth ? pipedStraightOn(run) : undefined;
    if (smooth !== undefined && isSound(run, smooth)) {
        return smooth;
    }
    const mitred = canMitre && !run.frenet ? pipedMitred(run) : undefined;
    if (mitred !== undefined) {
        return mitred;
    }
    refuseAlongPath(run);
    const joint = jointed(run);
    if (typeof joint === "object") {
        return joint;
    }
    const straightOn = smooth ?? (isSlight ? whenSound(run, () => pipedStraightOn(run)) : undefined);
    if (joint !== undefined && straightOn === undefined) {
        throw occtFailure(joint);
    }
    return straightOn;
}

export function carriedRound(run: PipeRun, corners: PathCorners): PipeResult {
    const fills = run.profiles.every(profile => canFill(run, profile));
    const carried = run.profiles.length > 1 ? blended : fills ? carriedOn : carriedUnfilled;
    const pipe = carried({ ...run, fills }, corners);
    if (pipe === undefined) {
        throw occtFailure(carried === carriedOn ? "occt.pipe.brokenCorner" : whyNotRounded(run));
    }
    return pipe.result();
}
