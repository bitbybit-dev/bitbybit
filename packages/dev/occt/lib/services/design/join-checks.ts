import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { release } from "../base/release";
import { DesignProblem, unlessTrapped } from "./problems";
import type { CheckedJoin, CheckedUnion, Combine, JoinRun } from "./join-checks-types";

const VOLUME_SHARE = 1e-5;
const IDLE_SHARE = 1e-9;
const SHOWN_DIGITS = 4;
const EDGES_KEPT = [false, true] as const;

function volumeOf(shape: TopoDS_Shape, run: JoinRun): number {
    return unlessTrapped(run.occ, () => run.occt.shapes.solid.getSolidVolume({ shape }), () => Number.NaN);
}

function isOneSolid(shape: TopoDS_Shape, run: JoinRun): boolean {
    return run.occ.CountSubShapes(shape, run.occ.TopAbs_ShapeEnum.SOLID, false) === 1;
}

function shown(value: number): string {
    return String(Number(value.toPrecision(SHOWN_DIGITS)));
}

function impossibleChange(join: "cut" | "add", change: number, toolVolume: number, slack: number): string | undefined {
    if (change < -slack) {
        return `the ${join} came back with the body ${join === "cut" ? "grown" : "shrunk"} by ${shown(-change)} of volume, which no ${join} can do, so it is refused`;
    }
    return change > toolVolume + slack
        ? `the ${join} came back with the body ${join === "cut" ? "smaller" : "larger"} by ${shown(change)} of volume, more than the tool's whole ${shown(toolVolume)}, so it is refused`
        : undefined;
}

/**
 * Cuts or adds a tool to a body and holds the result to what such a join can give: a cut never grows
 * the body and an add never shrinks it, and neither changes it by more than the tool's whole volume.
 * A result that does is never used. Only a body and a tool of one solid each are held to it: solids
 * of one body may overlap, and the join then merges them. A join that left the volume as it was is idle.
 */
export function checkedJoin(join: "cut" | "add", body: TopoDS_Shape, tool: TopoDS_Shape, combine: Combine, path: string, run: JoinRun): CheckedJoin {
    const isHeld = isOneSolid(body, run) && isOneSolid(tool, run);
    const before = volumeOf(body, run);
    const toolVolume = volumeOf(tool, run);
    const slack = VOLUME_SHARE * (before + toolVolume);
    const problems: string[] = [];
    for (const keepEdges of EDGES_KEPT) {
        const result = combine(keepEdges);
        const after = before > 0 && toolVolume > 0 ? volumeOf(result.shape, run) : Number.NaN;
        const change = join === "cut" ? before - after : after - before;
        const problem = isHeld ? impossibleChange(join, change, toolVolume, slack) : undefined;
        if (problem === undefined) {
            return { ...result, isIdle: Math.abs(change) <= IDLE_SHARE * Math.min(before, toolVolume) };
        }
        release(result.shape);
        problems.push(problem);
    }
    throw new DesignProblem(path, problems[0]!);
}

export function checkedUnion(pieces: readonly TopoDS_Shape[], combine: Combine, path: string, run: JoinRun): CheckedUnion {
    const volumes = pieces.map(piece => volumeOf(piece, run));
    const together = volumes.reduce((sum, volume) => sum + volume, 0);
    const slack = VOLUME_SHARE * together;
    for (const keepEdges of EDGES_KEPT) {
        const made = combine(keepEdges);
        const shared = together - volumeOf(made.shape, run);
        if (shared >= -slack && shared <= together - Math.max(...volumes) + slack && run.occt.shapeFix.isValid({ shape: made.shape })) {
            return { made, shared: shared > slack ? shared : 0 };
        }
        release(made.shape);
    }
    throw new DesignProblem(path, "its outlines could not be fused into one valid body: sweep them in features of their own");
}
