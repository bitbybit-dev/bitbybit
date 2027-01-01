import type { BRepBuilderAPI_TransitionMode, BitbybitOcctModule, TopoDS_Shape, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { occtFailure } from "../../kernel-failures";
import { withKernelFailure } from "./kernel-refusals";
import { keptIndexes, reindexedHistory, repairedIndexes } from "./repaired-history";
import { isEmptyVolume, isInsideOutVolume, signedSolidVolume } from "./solid-results";
import { isPartOf } from "./swept-paths";
import type { CornerFailure, GluedPipe, PipeMade, PipeResult, PipeRun } from "./swept-pipes-types";

const WITH_GEOMETRY = true;

export function requireVolume(occ: BitbybitOcctModule, solid: TopoDS_Shape): void {
    const signedVolume = signedSolidVolume(occ, solid);
    if (isEmptyVolume(signedVolume)) {
        throw occtFailure("occt.pipe.alongPath");
    }
    if (isInsideOutVolume(signedVolume)) {
        throw occtFailure("occt.pipe.insideOut");
    }
}

export function holdingVolume(occ: BitbybitOcctModule, pipe: PipeMade): PipeMade {
    requireVolume(occ, pipe.closed.shape);
    return pipe;
}

function openedWalls({ occ, own, path }: PipeRun, { shape: solid, historyOf }: PipeResult): PipeResult {
    const { firstFaces, lastFaces } = historyOf(path);
    const caps = new Set([...firstFaces, ...lastFaces]);
    const builder = own(new occ.BRep_Builder());
    const shape = own(occ.BRep_Builder_MakeShell(builder));
    occ.FacesOf(solid, false).map(own).filter((_, index) => !caps.has(index)).forEach(wall => builder.Add(shape, wall));
    shape.SetClosed(caps.size === 0);
    return { shape, historyOf: input => reindexedHistory(historyOf(input), keptIndexes(occ, solid, shape)) };
}

function madeAs(run: PipeRun, closed: PipeResult): PipeMade {
    return { closed, result: () => run.makeSolid ? closed : openedWalls(run, closed) };
}

export function piped(run: PipeRun, corners: BRepBuilderAPI_TransitionMode): PipeMade {
    const { occ, own, path, profiles, placings } = run;
    const maker = own(new occ.BRepOffsetAPI_MakePipeShell(path));
    withKernelFailure(occ, () => {
        maker.SetTransitionMode(corners);
        profiles.forEach((profile, index) => maker.AddPlacedAs(profile, placings[index]!, false, false));
        maker.Build();
    }, () => occtFailure("occt.pipe.failed"));
    if (!maker.IsDone()) {
        throw occtFailure("occt.pipe.failed");
    }
    maker.MakeSolid();
    const solid = own(maker.Shape());
    return madeAs(run, { shape: solid, historyOf: input => occ.HistoryOfPipeShell(maker, input, solid) });
}

function glued(run: PipeRun, glue: (outlines: TopoDS_Wire[]) => GluedPipe): PipeMade | CornerFailure | undefined {
    const { occ, own, path, profiles } = run;
    const { outcome, shape, histories: [ofPath, ...ofOutlines] } = withKernelFailure(occ, () => glue(profiles.map(profile => own(occ.CastToWire(profile)))), () => occtFailure("occt.pipe.failed"));
    if (shape === null) {
        return outcome === "legTooShort" ? "occt.pipe.pieceTooShort" : undefined;
    }
    return madeAs(run, { shape: own(shape), historyOf: input => input.IsSame(path) ? ofPath! : ofOutlines[profiles.findIndex(profile => isPartOf(occ, input, profile))]! });
}

export function jointed(run: PipeRun): PipeMade | CornerFailure | undefined {
    const { occ, path, placings: [placing], frenet } = run;
    return glued(run, ([outline]) => occ.PipeJointed(path, outline!, placing!, frenet));
}

export function jointedBetween(run: PipeRun): PipeMade | CornerFailure | undefined {
    const { occ, path, placings } = run;
    return glued(run, outlines => occ.PipeBlended(path, outlines, [...placings]));
}

function repaired({ occ, own }: PipeRun, { shape: broken, historyOf }: PipeResult): PipeResult {
    const copy = own(occ.BRepBuilderAPI_Copy_Shape(broken, WITH_GEOMETRY));
    const shape = own(withKernelFailure(occ, () => occ.ShapeFix_Shape_Perform(copy), () => occtFailure("occt.pipe.brokenCorner")));
    return {
        shape,
        historyOf: input => {
            const indexes = repairedIndexes(occ, copy, shape);
            if (indexes === undefined) {
                throw occtFailure("occt.pipe.historyUnnumbered");
            }
            return reindexedHistory(historyOf(input), indexes);
        },
    };
}

export function mended(run: PipeRun, { closed }: PipeMade): PipeMade {
    return madeAs(run, repaired(run, closed));
}
