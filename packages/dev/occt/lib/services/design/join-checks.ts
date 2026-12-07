import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { release } from "../base/release";
import { DesignProblem, unlessTrapped } from "./problems";
import type { JoinRun } from "./join-checks-types";

const VOLUME_SHARE = 1e-5;
const SHOWN_DIGITS = 4;

function volumeOf(shape: TopoDS_Shape, run: JoinRun): number {
    return unlessTrapped(run.occ, () => run.occt.shapes.solid.getSolidVolume({ shape }), () => Number.NaN);
}

function isOneSolid(shape: TopoDS_Shape, run: JoinRun): boolean {
    return run.occ.CountSubShapes(shape, run.occ.TopAbs_ShapeEnum.SOLID, false) === 1;
}

function shown(value: number): string {
    return String(Number(value.toPrecision(SHOWN_DIGITS)));
}

/**
 * Cuts or adds a tool to a body and holds the result to what such a join can give: a cut never grows
 * the body and an add never shrinks it, and neither changes it by more than the tool's whole volume.
 * A result that does is refused rather than kept. Only a body and a tool of one solid each are
 * measured: solids of one body may overlap, and the join then merges them.
 */
export function checkedJoin(join: "cut" | "add", body: TopoDS_Shape, tool: TopoDS_Shape, combine: () => Models.OCCT.ShapeWithHistories<TopoDS_Shape>, path: string, run: JoinRun): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
    if (!isOneSolid(body, run) || !isOneSolid(tool, run)) {
        return combine();
    }
    const before = volumeOf(body, run);
    const toolVolume = volumeOf(tool, run);
    const result = combine();
    if (!(before > 0 && toolVolume > 0)) {
        return result;
    }
    const after = volumeOf(result.shape, run);
    const change = join === "cut" ? before - after : after - before;
    const slack = VOLUME_SHARE * (before + toolVolume);
    if (change < -slack) {
        release(result.shape);
        throw new DesignProblem(path, `the ${join} came back with the body ${join === "cut" ? "grown" : "shrunk"} by ${shown(-change)} of volume, which no ${join} can do, so it is refused`);
    }
    if (change > toolVolume + slack) {
        release(result.shape);
        throw new DesignProblem(path, `the ${join} came back with the body ${join === "cut" ? "smaller" : "larger"} by ${shown(change)} of volume, more than the tool's whole ${shown(toolVolume)}, so it is refused`);
    }
    return result;
}
