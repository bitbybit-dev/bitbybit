import { occtFailure } from "../../kernel-failures";
import { cornersOfPath } from "./straight-corners";
import type { BarRun } from "./swept-bars-types";
import { mitredPipe, pipedPipe } from "./swept-pipes";
import type { PipeResult } from "./swept-pipes-types";

function pipedBar({ occ, own, path, profile, trihedron, forceApproxC1 }: BarRun): PipeResult {
    const maker = own(new occ.BRepOffsetAPI_MakePipe(path, profile, trihedron, forceApproxC1));
    maker.Build();
    if (!maker.IsDone()) {
        throw occtFailure("occt.pipe.failed");
    }
    const shape = own(maker.Shape());
    return { shape, historyOf: input => occ.HistoryOfPipe(maker, input, shape) };
}

export function sweptBar(run: BarRun): PipeResult {
    const { occ, own, path, outline, makeSolid, frenet } = run;
    const mitred = mitredPipe({ occ, own, path, profile: outline, placing: outline, makeSolid, capsFirst: true });
    if (mitred !== undefined) {
        return mitred;
    }
    return cornersOfPath(occ, path).isSmooth
        ? pipedBar(run)
        : pipedPipe({ occ, own, path, profiles: [outline], placings: [outline], liesAlong: () => false, makeSolid, frenet });
}
