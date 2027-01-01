import type { BitbybitOcctModule, EmbindEnumValue, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../occ-helper";
import * as Inputs from "../../api/inputs";
import { InputError } from "@bitbybit-dev/base";
import { dot3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { occtFailure } from "../../kernel-failures";
import { framesFromNumbers } from "../base/frames";
import { withKernelFailure } from "../base/kernel-refusals";

const MIDDLE = 0.5;
const MIDDLE_AND_CORNERS_UV = [MIDDLE, MIDDLE, 0, 0, 1, 0, 0, 1, 1, 1];
const OFF_PLANE_SHARE = 1e-6;
const PARALLEL_SLACK = 1e-9;
const SAMPLES_PER_EDGE = 4;

export const kernelJoinType = (occ: BitbybitOcctModule, joinType: Inputs.OCCT.joinTypeEnum): EmbindEnumValue => {
    switch (joinType) {
        case Inputs.OCCT.joinTypeEnum.intersection:
            return occ.GeomAbs_JoinType.Intersection;
        case Inputs.OCCT.joinTypeEnum.tangent:
            return occ.GeomAbs_JoinType.Tangent;
        default:
            return occ.GeomAbs_JoinType.Arc;
    }
};

export const planeFaceOf = (occ: BitbybitOcctModule, och: OccHelper, face: TopoDS_Face, wire: TopoDS_Wire): TopoDS_Face => {
    const frames = framesFromNumbers(occ.FramesOnFace(face, MIDDLE_AND_CORNERS_UV));
    const middle = frames[0]!;
    const offPlane = (point: Inputs.Base.Point3): number => Math.abs(dot3(subtract3(point, middle.origin), middle.normal));
    const slack = (point: Inputs.Base.Point3): number => OFF_PLANE_SHARE * Math.max(1, ...point.map(Math.abs), ...middle.origin.map(Math.abs));
    const bends = frames.some(frame =>
        dot3(frame.normal, middle.normal) < 1 - PARALLEL_SLACK || offPlane(frame.origin) > slack(frame.origin));
    if (bends) {
        throw new InputError("`face` is not flat; an open wire is offset in a plane.", "face");
    }
    const edges = occ.EdgesOf(wire, true);
    const samples = SAMPLES_PER_EDGE * Math.max(1, edges.length);
    edges.forEach(edge => edge.delete());
    const points = och.geomService.pointsAtNormalizedParameters(wire, Array.from({ length: samples + 1 }, (_, index) => index / samples));
    if (points.some(point => offPlane(point) > slack(point))) {
        throw new InputError("`shape` does not lie in the plane of `face`.", "shape");
    }
    const square = och.facesService.createSquareFace({ size: 1, center: middle.origin, direction: middle.normal });
    const plane = occ.MakeFaceFromFaceSurface(square, 0);
    square.delete();
    return plane;
};

export const offsetOf = (occ: BitbybitOcctModule, wire: TopoDS_Wire, plane: TopoDS_Face | undefined, joinType: EmbindEnumValue, distance: number): TopoDS_Shape | undefined => {
    const maker = new occ.BRepOffsetAPI_MakeOffset();
    try {
        if (plane !== undefined) {
            maker.Init(plane, joinType, true);
        } else {
            maker.InitJoin(joinType, true);
        }
        maker.AddWire(wire);
        withKernelFailure(occ, () => maker.Perform(distance, 0), () => occtFailure("occt.offset.failed"));
        return maker.IsDone() ? maker.Shape() : undefined;
    } finally {
        maker.delete();
    }
};

export const onlyWireOf = (occ: BitbybitOcctModule, offset: TopoDS_Shape | undefined): TopoDS_Wire => {
    if (offset === undefined || offset.IsNull()) {
        offset?.delete();
        throw occtFailure("occt.offset.failed");
    }
    const wires = occ.WiresOf(offset, true);
    offset.delete();
    if (wires.length !== 1) {
        wires.forEach(wire => wire.delete());
        throw occtFailure("occt.offset.failed");
    }
    return wires[0]!;
};
