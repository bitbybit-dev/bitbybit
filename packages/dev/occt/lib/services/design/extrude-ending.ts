import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import * as Inputs from "../../api/inputs";
import { extrudedUntil } from "../base/extrude-until";
import type { EndedSolid, Refuse, Stop, StopFace } from "../base/extrude-until-types";
import { ALONG_THE_SKETCH } from "./constants";
import { headingOf, wayBack } from "./extrude-extent";
import { bodyOf, contextOf, ownerOf, planeOfFaces } from "./helpers";
import { carryNames, facesNamed, nameOf } from "./names";
import type { FaceNames } from "./names";
import { cleanedUp, DesignProblem, pointer } from "./problems";
import { resolveFaces } from "./references";
import type { DesignRun, SketchState } from "./state";
import type { NamedShape, PrismSweep } from "./steps-types";

type Extrude = Models.OCCT.DesignExtrudeFeature;

export function endsAtAFace(feature: Extrude): boolean {
    return feature.until !== undefined || feature.untilNext === true;
}

export function stoppingBodyOf(feature: Extrude, path: string, run: DesignRun): string | undefined {
    return feature.until === undefined ? undefined : ownerOf(feature.until.of, pointer(path, "until", "of"), run);
}

export function leavesOutUnstopped(feature: Extrude): boolean {
    return feature.untilNext === true && feature.join === "cut";
}

function refusalAt(feature: Extrude, path: string): Refuse {
    const end = feature.until === undefined ? "untilNext" : "until";
    const problems: Record<Parameters<Refuse>[0], readonly [key: string, message: string]> = {
        alongProfile: ["direction", ALONG_THE_SKETCH],
        alongFace: [end, "the face runs along the extrude, so the extrude never meets it"],
        behind: [end, feature.until === undefined
            ? `the whole body lies on the other side of the sketch: ${wayBack(feature)} to go that way`
            : `the face lies on the other side of the sketch, or in its plane: ${wayBack(feature)} to go to the other side`],
        eitherWay: ["flip", "it lies on both sides of the sketch"],
        nothingAhead: [end, "nothing of the body lies ahead of the sketch to stop at: set flip to go the other way, or give a distance"],
        open: ["profile", `only a closed outline can end at a face: close the sketch "${feature.profile}", or give a distance`],
        partlyPast: [end, "part of the sketch has nothing of the body ahead of it to stop at: draw it within the body's outline, or give a distance"],
        past: [end, "the face, extended as far as it goes, does not stop the whole sketch"],
        throughProfile: [end, "the face, extended, runs through the sketch itself: draw the sketch to one side of it"],
    };
    return reason => {
        const [key, message] = problems[reason];
        return new DesignProblem(pointer(path, key), message);
    };
}

function namesOf(solids: readonly EndedSolid[], names: FaceNames, end: string): FaceNames {
    return solids.flatMap(({ faces, pieces, count, history }) => {
        const swept = names.slice(faces.first, faces.first + faces.count);
        const cut = history === undefined ? swept : carryNames(count, [{ names: swept, history }], new Map(), end);
        return pieces.flatMap(piece => cut.slice(piece.first, piece.first + piece.count));
    });
}

function endedAt(feature: Extrude, stop: Stop, sketch: SketchState, path: string, run: DesignRun, sweep: PrismSweep): NamedShape {
    const [start, end] = [nameOf(feature.id, "start"), nameOf(feature.id, "end")];
    const { shape, prism, solids } = extrudedUntil(run.och, {
        profile: sketch.shape,
        plane: { origin: sketch.frame.origin, normal: sketch.normal },
        ways: [headingOf(feature, sketch, path, run)],
        stop,
        skipsUnstopped: leavesOutUnstopped(feature),
        sweep: (along, length) => {
            const swept = sweep({ along, before: 0, length });
            return { ...swept, starts: facesNamed(swept.names, start), ends: facesNamed(swept.names, end) };
        },
        refuse: refusalAt(feature, path),
    });
    return { shape, names: namesOf(solids, prism.names, end) };
}

function faceStop(body: TopoDS_Shape, index: number, { type, centre, normal }: Models.OCCT.FaceSignature, run: DesignRun): StopFace {
    const face = run.occt.shapes.face.getFace({ shape: body, index });
    return type === Inputs.OCCT.surfaceTypeEnum.plane ? { face, plane: { origin: centre, normal } } : { face };
}

export function sweptToAFace(feature: Extrude, sketch: SketchState, path: string, run: DesignRun, sweep: PrismSweep): NamedShape {
    if (feature.until === undefined) {
        const body = feature.body!;
        run.trace?.set(path, { ending: { body } });
        return endedAt(feature, { body: bodyOf(body, run).shape }, sketch, path, run, sweep);
    }
    const at = pointer(path, "until");
    const owner = stoppingBodyOf(feature, path, run)!;
    const body = bodyOf(owner, run);
    const { index, signature } = planeOfFaces(resolveFaces(feature.until, contextOf(body, run), at), body, at, run);
    run.trace?.set(path, { ending: { body: owner, face: index } });
    const stop = faceStop(body.shape, index, signature, run);
    return cleanedUp(() => endedAt(feature, stop, sketch, path, run, sweep), () => { stop.face.delete(); });
}
