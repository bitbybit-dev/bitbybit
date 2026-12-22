import { InputError, isRecord } from "@bitbybit-dev/base";
import { checkedIndexes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import { bindingNamed, refusalNaming, withKernelRefusals } from "./kernel-refusals";
import type { FaceSpan } from "./mesh-arrays-types";
import type { CheckedUnwrap, MeshCounts, NodeUnwraps, UnwrappedNodes } from "./mesh-unwraps-types";
import { stanceOf } from "./unwrap-stance";

const UNWRAPS = "unwraps";
const NOT_FACE_SETS = `\`${UNWRAPS}\` is not a list of face sets, each an object with \`faces\`, \`exceptFaces\`, \`seams\` and \`frame\` when it needs them.`;

function checkedUnwraps(value: unknown, turn: Inputs.Base.TransformMatrix | undefined): CheckedUnwrap[] {
    if (!Array.isArray(value) || !value.every(isRecord)) {
        throw new InputError(NOT_FACE_SETS, UNWRAPS);
    }
    return value.map((unwrap: Inputs.OCCT.UnwrapFacesDto) => ({
        id: unwrap.id,
        faces: unwrap.faces === undefined ? undefined : checkedIndexes(unwrap.faces, UNWRAPS),
        exceptFaces: unwrap.exceptFaces === undefined ? undefined : checkedIndexes(unwrap.exceptFaces, UNWRAPS),
        seams: unwrap.seams === undefined ? undefined : checkedIndexes(unwrap.seams, UNWRAPS),
        stance: stanceOf(unwrap.frame, UNWRAPS, turn),
    }));
}

export function unwrapsOfEach(value: unknown, shapes: number): readonly (Inputs.OCCT.UnwrapFacesDto[] | undefined)[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value) || value.length !== shapes) {
        const given = Array.isArray(value) ? `holds ${value.length} lists` : "is not a list";
        throw new InputError(`\`${UNWRAPS}\` ${given}: it holds one list of face sets for each of the ${shapes} shapes, an empty one for a shape that needs none.`, UNWRAPS);
    }
    return value;
}

function chosenBelow(count: number, chosen: readonly number[] | undefined, leftOut: readonly number[] = []): number[] {
    const kept = chosen === undefined ? undefined : new Set(chosen);
    const skipped = new Set(leftOut);
    return Array.from({ length: count }, (_, index) => index).filter(index => (kept === undefined || kept.has(index)) && !skipped.has(index));
}

export function nodeUnwrapsOf(occ: BitbybitOcctModule, shape: TopoDS_Shape, value: unknown, turn?: Inputs.Base.TransformMatrix): NodeUnwraps | undefined {
    if (value === undefined) {
        return undefined;
    }
    const unwraps = checkedUnwraps(value, turn);
    const named = (binding: string): (message: string) => Error | undefined => refusalNaming(bindingNamed(binding), "shapeToMesh");
    return (buffers, counts: MeshCounts) => unwraps.map(({ id, faces: given, exceptFaces, seams: cuts, stance }): UnwrappedNodes => {
        const faces = chosenBelow(counts.faces, given, exceptFaces);
        if (faces.length === 0) {
            return { id, faces, seams: [], coordinates: new Float64Array(0), faceCharts: new Int32Array(0), overlaps: new Int32Array(0), chartCount: 0, width: 0, height: 0 };
        }
        const seams = cuts === undefined ? Array.from(withKernelRefusals(occ, () => occ.UnwrapSeams(shape, faces), named("UnwrapSeams"))) : chosenBelow(counts.edges, cuts);
        return { id, faces, seams, ...withKernelRefusals(occ, () => occ.UnwrapAtMeshNodes(buffers, faces, seams, stance), named("UnwrapAtMeshNodes")) };
    });
}

export function unwrappedFacesOf<A>(unwrapped: UnwrappedNodes, spans: ReadonlyMap<number, FaceSpan>, uvsOf: (span: FaceSpan) => A): Inputs.OCCT.UnwrappedFacesDto<A> {
    return {
        ...(unwrapped.id === undefined ? {} : { id: unwrapped.id }),
        faces: unwrapped.faces,
        uvs: unwrapped.faces.map(face => uvsOf(spans.get(face)!)),
        pieces: unwrapped.faces.map(face => unwrapped.faceCharts[face]!),
        pieceCount: unwrapped.chartCount,
        overlapping: Array.from(unwrapped.overlaps),
        seams: unwrapped.seams,
        width: unwrapped.width,
        height: unwrapped.height,
    };
}
