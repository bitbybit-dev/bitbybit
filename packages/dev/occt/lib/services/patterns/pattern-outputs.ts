import type { BitbybitOcctModule, TopoDS_CompSolid, TopoDS_Compound, TopoDS_Face, TopoDS_Shape, TopoDS_Solid, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { released, releasedOnError } from "../base/release";
import type { PatternMade, ShapeAndReport } from "./pattern-types";

export function compoundMade(occ: BitbybitOcctModule, made: PatternMade): TopoDS_Compound {
    return released([made.shape], () => occ.CastToCompound(made.shape));
}

export function compSolidMade(occ: BitbybitOcctModule, made: PatternMade): TopoDS_CompSolid {
    return released([made.shape], () => occ.CastToCompSolid(made.shape));
}

export function faceMade(occ: BitbybitOcctModule, made: PatternMade): TopoDS_Face {
    return released([made.shape], () => occ.CastToFace(made.shape));
}

export function solidMade(occ: BitbybitOcctModule, made: PatternMade): TopoDS_Solid {
    return released([made.shape], () => occ.CastToSolid(made.shape));
}

export function wireMade(occ: BitbybitOcctModule, made: PatternMade): TopoDS_Wire {
    return released([made.shape], () => occ.CastToWire(made.shape));
}

export function reported<S extends TopoDS_Shape, R>(shape: S, record: string): ShapeAndReport<S, R> {
    return releasedOnError([shape], () => ({ shape, report: JSON.parse(record) as R }));
}
