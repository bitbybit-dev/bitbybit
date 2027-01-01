import type { TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import type { OccHelper } from "../../occ-helper";
import type { FilledProfile, Loop } from "./filled-profiles-types";
import { flatProfileOf, profilePointsOf } from "./flat-profile";
import { checkedShapes } from "./input-checks";
import type { KernelObjects } from "./release-types";
import { SameShapes } from "./same-shapes";
import { boxDiagonalOf } from "./solid-results";

const FLATNESS_GRID = 5;

export function countOf(och: OccHelper, shape: TopoDS_Shape, kind: "FACE" | "EDGE" | "VERTEX"): number {
    return och.occ.CountSubShapes(shape, och.occ.TopAbs_ShapeEnum[kind], kind === "EDGE");
}

function isFilled(och: OccHelper, profile: TopoDS_Shape): boolean {
    const { FACE, COMPOUND, SHELL } = och.occ.TopAbs_ShapeEnum;
    const kind = profile.ShapeType();
    return kind === FACE || (kind === COMPOUND && countOf(och, profile, "FACE") > 0 && och.occ.CountSubShapes(profile, SHELL, false) === 0);
}

export function someFilled(och: OccHelper, profiles: readonly TopoDS_Shape[]): boolean {
    return checkedShapes(profiles).some(profile => isFilled(och, profile));
}

function outermostFirst(och: OccHelper, loops: Loop[]): Loop[] {
    if (loops.length < 2) {
        return loops;
    }
    const widths = loops.map(({ wire }) => boxDiagonalOf(och.occ, wire));
    const outer = widths.indexOf(Math.max(...widths));
    return [loops[outer]!, ...loops.filter((_, index) => index !== outer)];
}

function loopsOf(och: OccHelper, face: TopoDS_Face, edges: SameShapes, own: KernelObjects["own"]): Loop[] {
    return outermostFirst(och, och.shapeGettersService.getWires({ shape: face }).map(own).map(wire => ({
        wire,
        edges: och.shapeGettersService.getEdges({ shape: wire }).map(edge => edges.indexOf(own(edge))!),
    })));
}

function isFlat(och: OccHelper, face: TopoDS_Face): boolean {
    if (och.occ.GetFaceSurfaceType(face) === "plane") {
        return true;
    }
    const inside = och.facesService.subdivideToPoints({ shape: face, nrDivisionsU: FLATNESS_GRID, nrDivisionsV: FLATNESS_GRID, shiftHalfStepU: false, shiftHalfStepV: false, removeStartEdgeU: false, removeEndEdgeU: false, removeStartEdgeV: false, removeEndEdgeV: false });
    return flatProfileOf([...inside, ...profilePointsOf(face, och.edgesService, och.shapeGettersService)], och.base) !== undefined;
}

function checkedFlat(och: OccHelper, shape: TopoDS_Shape, faces: readonly TopoDS_Face[], position: number): void {
    if (!faces.every(face => isFlat(och, face))) {
        throw new InputError(`\`shapes\` holds a face at position ${position} that is not flat, and a sweep or loft of faces takes flat ones. Pass its outline as a wire instead.`, "shapes");
    }
    const edgesIn = (within: TopoDS_Shape): number => och.occ.CountSubShapes(within, och.occ.TopAbs_ShapeEnum.EDGE, false);
    if (edgesIn(shape) !== faces.reduce((count, face) => count + edgesIn(face), 0)) {
        throw new InputError(`\`shapes\` holds a compound at position ${position} with loose wires or edges beside its faces. Make a face of each wire, or pass the wires on their own.`, "shapes");
    }
}

export function filledProfileOf(och: OccHelper, shape: TopoDS_Shape, position: number, own: KernelObjects["own"]): FilledProfile {
    if (!isFilled(och, shape)) {
        return { shape, face: undefined, regions: [[{ wire: shape, edges: Array.from({ length: countOf(och, shape, "EDGE") }, (_, edge) => edge) }]] };
    }
    const faces = och.shapeGettersService.getFaces({ shape }).map(own);
    checkedFlat(och, shape, faces, position);
    const edges = new SameShapes(och.occ, och.shapeGettersService.getEdges({ shape }).map(own));
    return { shape, face: faces[0], regions: faces.map(face => loopsOf(och, face, edges, own)) };
}
