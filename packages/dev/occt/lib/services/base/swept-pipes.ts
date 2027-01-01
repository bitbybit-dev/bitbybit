import { occtFailure } from "../../kernel-failures";
import { withKernelFailure } from "./kernel-refusals";
import { carriedRound } from "./pipe-corners";
import { requireVolume } from "./pipe-shells";
import { cornersOfPath } from "./straight-corners";
import { longArcsCut, readWhole } from "./swept-paths";
import type { MitredRun, PipeResult, PipeRun } from "./swept-pipes-types";

export function mitredPipe({ occ, own, path, profile, placing, makeSolid, capsFirst }: MitredRun): PipeResult | undefined {
    const { outcome, shape, histories: [ofPath, ofProfile] } = withKernelFailure(occ, () => occ.PipeMitred(path, profile, placing, makeSolid, capsFirst), () => occtFailure("occt.pipe.failed"));
    if (outcome === "legTooShort") {
        throw occtFailure("occt.pipe.pieceTooShort");
    }
    if (shape === null) {
        return undefined;
    }
    own(shape);
    if (makeSolid) {
        requireVolume(occ, shape);
    }
    return { shape, historyOf: input => input.IsSame(path) ? ofPath! : ofProfile! };
}

export function pipedPipe(run: PipeRun): PipeResult {
    const { occ, own, path } = run;
    const corners = cornersOfPath(occ, path);
    const pieces = corners.isSmooth ? undefined : longArcsCut(occ, own, path);
    return pieces === undefined ? carriedRound(run, corners) : readWhole(occ, carriedRound({ ...run, path: pieces.wire }, corners), path, pieces);
}

export function sweptPipe(run: PipeRun): PipeResult {
    const { occ, own, path, profiles: [profile, ...others], placings: [placing], makeSolid } = run;
    return (others.length === 0 ? mitredPipe({ occ, own, path, profile: profile!, placing: placing!, makeSolid, capsFirst: false }) : undefined) ?? pipedPipe(run);
}
