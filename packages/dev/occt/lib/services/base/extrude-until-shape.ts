import type { TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import type { Base } from "../../api/inputs";
import type { OccHelper } from "../../occ-helper";
import { ENDLESS_FROM } from "./extrude-reach";
import { extrudedUntil } from "./extrude-until";
import type { ShapeExtrudedUntil } from "./extrude-until-shape-types";
import type { Plane, Refuse, Stop, SweptPrism } from "./extrude-until-types";
import { flatProfileOf, profilePointsOf } from "./flat-profile";
import { historyFromKernel } from "./history";
import { pointsFromCoordinates } from "./kernel-arrays";
import { kernelObjects, released, releasedOnError } from "./release";
import type { KernelObjects } from "./release-types";
import { facesOfType, isOfType } from "./surface-types";

const { plane: FLAT, other: UNKNOWN } = Inputs.OCCT.surfaceTypeEnum;
const CORNER_OF_ITS_PLANE = [0, 0, 1, 0, 0, 1];
const DIVISIONS_OF_A_FREE_FACE = 8;

function refusalOf(untilIsFace: boolean, hasDirection: boolean): Refuse {
    const until = untilIsFace ? "`until`, extended as far as its surface goes," : "`until`";
    const refusals: Record<Parameters<Refuse>[0], readonly [reason: string, property: string]> = {
        alongProfile: ["`direction` runs along the plane of `shape`, so the extrusion would never leave it.", "direction"],
        alongFace: ["`until` is a flat face that runs along the extrusion, so the two never meet: give a `direction` that crosses it.", "until"],
        behind: [hasDirection ? "`until` lies behind `shape` or in its plane, seen along `direction`: turn the direction round, or leave it out." : "`until` lies in the plane of `shape`, so there is nothing to extrude to.", "until"],
        eitherWay: ["`until` lies on both sides of `shape`: give a `direction` to say which way to go.", "direction"],
        nothingAhead: ["`until` stops no part of `shape` all over, so nothing is left to extrude.", "until"],
        open: ["`shape` holds a wire or an edge beside its faces, which has no inside to extrude: give the faces alone.", "shape"],
        partlyPast: ["A part of `shape` has nothing of `until` ahead of it to stop at: make the profile smaller, or set `skipUnstopped` to leave out what is not stopped all over.", "until"],
        past: [`${until} does not stop all of \`shape\`: make the profile smaller, or end at a larger face.`, "until"],
        throughProfile: [`${until} runs through \`shape\` itself: move the profile to one side of it, or set \`skipUnstopped\` to keep only what it stops.`, "until"],
    };
    return reason => new InputError(...refusals[reason]);
}

function facesIn(och: OccHelper, shape: TopoDS_Shape, property: string, instead: string): TopoDS_Face[] {
    const faces = och.shapeGettersService.getFaces({ shape });
    return releasedOnError(faces, () => {
        if (faces.length === 0) {
            throw new InputError(`\`${property}\` holds no face: ${instead}`, property);
        }
        if (facesOfType(och.occ, shape, UNKNOWN).some(index => och.occ.FacePointsAtUV(faces[index]!, [0, 0]) === null)) {
            throw new InputError(`\`${property}\` holds a mesh, which has triangles but no surface: load the file as faces, as \`io.loadStl\` does with \`asFaces\`.`, property);
        }
        return faces;
    });
}

function checkedEnds(och: OccHelper, shape: TopoDS_Shape, property: string, instead: string): void {
    if (och.operationsService.boundingBoxOfShape({ shape }).size.some(size => size > ENDLESS_FROM)) {
        throw new InputError(`\`${property}\` goes on without end: ${instead}`, property);
    }
}

function pointsOf(och: OccHelper, shape: TopoDS_Shape, faces: readonly TopoDS_Face[]): Base.Point3[] {
    const flat = new Set(facesOfType(och.occ, shape, FLAT));
    return [
        ...profilePointsOf(shape, och.edgesService, och.shapeGettersService),
        ...faces.filter((_, index) => !flat.has(index)).flatMap(face => och.facesService.subdivideToPoints({
            shape: face, nrDivisionsU: DIVISIONS_OF_A_FREE_FACE, nrDivisionsV: DIVISIONS_OF_A_FREE_FACE, shiftHalfStepU: false, shiftHalfStepV: false, removeStartEdgeU: false, removeEndEdgeU: false, removeStartEdgeV: false, removeEndEdgeV: false,
        })),
    ];
}

function planeOf(och: OccHelper, shape: TopoDS_Shape): Plane {
    const faces = facesIn(och, shape, "shape", "make a face of the outline first, as `shapes.face.createFaceFromWire` does.");
    const points = released(faces, () => {
        checkedEnds(och, shape, "shape", "give a face that has edges.");
        return pointsOf(och, shape, faces);
    });
    const plane = flatProfileOf(points, och.base);
    if (plane === undefined) {
        throw new InputError("`shape` is not flat: an extrusion that ends at a shape starts from one flat face, or from faces in one plane.", "shape");
    }
    return plane;
}

function planeUnder(och: OccHelper, face: TopoDS_Face): Plane {
    const { vector } = och.base;
    const [origin, alongU, alongV] = pointsFromCoordinates(och.occ.FacePointsAtUV(face, CORNER_OF_ITS_PLANE)!);
    const [first, second] = [alongU, alongV].map(point => vector.sub({ first: point!, second: origin! }));
    return { origin: origin!, normal: vector.normalized({ vector: vector.cross({ first: first!, second: second! }) }) as Base.Vector3 };
}

function stopOf(och: OccHelper, until: TopoDS_Shape, own: KernelObjects["own"]): Stop {
    facesIn(och, until, "until", "give a face, or a solid, a shell or a compound that has faces.").forEach(own);
    const isFace = until.ShapeType() === och.occ.TopAbs_ShapeEnum.FACE;
    if (isFace && isOfType(och.occ, until, FLAT)) {
        const face = own(och.occ.CastToFace(until));
        return { face, plane: planeUnder(och, face) };
    }
    checkedEnds(och, until, "until", "only a single flat face may, so give a face that has edges.");
    return isFace ? { face: own(och.occ.CastToFace(until)) } : { body: until };
}

function prismOf(och: OccHelper, profile: TopoDS_Shape, along: Base.Vector3, length: number): SweptPrism {
    let ends: Pick<SweptPrism, "ends" | "starts"> | undefined;
    const shape = och.operationsService.extrude({ shape: profile, direction: och.base.vector.mul({ vector: along, scalar: length }) as Base.Vector3 }, (maker, result, swept) => {
        const { firstFaces, lastFaces } = historyFromKernel(och.occ.HistoryOfPrism(maker, swept, result));
        ends = { starts: firstFaces, ends: lastFaces };
    });
    return { shape, ...ends! };
}

export function extrudedUntilShape(och: OccHelper, { shape, until, direction, skipUnstopped }: ShapeExtrudedUntil): TopoDS_Shape {
    const { own, releaseAll } = kernelObjects();
    try {
        const plane = planeOf(och, shape);
        const stop = stopOf(och, until, own);
        const made = extrudedUntil(och, {
            profile: shape,
            plane,
            ways: direction === undefined ? [plane.normal, och.base.vector.neg({ vector: plane.normal }) as Base.Vector3] : [direction],
            stop,
            skipsUnstopped: skipUnstopped,
            sweep: (along, length) => prismOf(och, shape, along, length),
            refuse: refusalOf("face" in stop, direction !== undefined),
        });
        return releasedOnError([made.shape], () => och.converterService.castAndRelease(made.shape));
    } finally {
        releaseAll();
    }
}
