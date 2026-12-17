import { InputError } from "@bitbybit-dev/base";
import type { Lists } from "@bitbybit-dev/base";
import { checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedSurface } from "@bitbybit-dev/base/lib/api/services/helpers/nurbs/forms";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { Base } from "../../api/inputs";
import type * as Models from "../../api/models";
import { bindingNamed, refusalNaming, withKernelRefusals } from "./kernel-refusals";
import { pointsFromCoordinates } from "./kernel-arrays";

export type NetArguments = [
    degreeU: number,
    degreeV: number,
    countU: number,
    countV: number,
    poles: number[],
    weights: number[],
    knotsU: number[],
    multiplicitiesU: number[],
    knotsV: number[],
    multiplicitiesV: number[],
    periodicU: boolean,
    periodicV: boolean,
];

export type PatchArguments = [sizes: number[], poles: number[], weights: number[], knots: number[], multiplicities: number[], seams: number[]];

interface KernelNet {
    kind: Models.OCCT.SurfaceTypeName;
    uDegree: number;
    vDegree: number;
    uCount: number;
    vCount: number;
    poles: number[];
    weights?: number[];
    uKnots: number[];
    uMultiplicities: number[];
    vKnots: number[];
    vMultiplicities: number[];
    uPeriodic: boolean;
    vPeriodic: boolean;
    untrimmed: boolean;
}

const SIDES: readonly Base.NurbsSeam["side"][] = ["uStart", "uEnd", "vStart", "vEnd"];

export function checkedNurbsSurface(value: unknown, name: string, property = name): Base.NurbsSurface {
    try {
        checkedSurface(value as Base.NurbsSurface, `${name}.`);
    } catch (refusal) {
        if (refusal instanceof InputError && refusal.property !== property) {
            throw new InputError(refusal.message, property);
        }
        throw refusal;
    }
    return value as Base.NurbsSurface;
}

export function netArguments(surface: Base.NurbsSurface): NetArguments {
    return [
        surface.degreeU,
        surface.degreeV,
        surface.poles.length,
        surface.poles[0]!.length,
        surface.poles.flat(2),
        surface.weights?.flat() ?? [],
        surface.knotsU,
        surface.multiplicitiesU,
        surface.knotsV,
        surface.multiplicitiesV,
        surface.periodicU === true,
        surface.periodicV === true,
    ];
}

export function faceNurbsSurfaceOf(json: string, lists: Lists): Models.OCCT.FaceNurbsSurface {
    const net = JSON.parse(json) as KernelNet;
    const rowsOf = <T>(list: T[], nrElements: number): T[][] => lists.groupNth({ list, nrElements, keepRemainder: false });
    const surface: Base.NurbsSurface = {
        degreeU: net.uDegree,
        degreeV: net.vDegree,
        poles: rowsOf(pointsFromCoordinates(net.poles), net.vCount),
        knotsU: net.uKnots,
        multiplicitiesU: net.uMultiplicities,
        knotsV: net.vKnots,
        multiplicitiesV: net.vMultiplicities,
        periodicU: net.uPeriodic,
        periodicV: net.vPeriodic,
    };
    if (net.weights !== undefined) {
        surface.weights = rowsOf(net.weights, net.vCount);
    }
    return { surface, kind: net.kind, untrimmed: net.untrimmed };
}

export function checkedPatches(value: unknown, property: string): Base.NurbsSurface[] {
    if (!Array.isArray(value) || value.length === 0) {
        throw new InputError(`\`${property}\` must be a list of at least one NURBS surface.`, property);
    }
    return value.map((patch: unknown, position) => {
        const surface = checkedNurbsSurface(patch, `${property}[${position}]`, property);
        if (surface.periodicU === true || surface.periodicV === true) {
            throw new InputError(`\`${property}[${position}]\` closes on itself along ${surface.periodicU === true ? "U" : "V"}; each patch needs four sides, so give it as a surface that does not.`, property);
        }
        return surface;
    });
}

function isSeam(value: unknown, patchCount: number): value is Base.NurbsSeam {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const seam = value as Record<string, unknown>;
    const isPatch = (patch: unknown): boolean => typeof patch === "number" && Number.isInteger(patch) && patch >= 0 && patch < patchCount;
    const isSide = (side: unknown): boolean => SIDES.includes(side as Base.NurbsSeam["side"]);
    return isPatch(seam["patch"]) && isSide(seam["side"]) && isPatch(seam["otherPatch"]) && isSide(seam["otherSide"]);
}

export function checkedSeams(value: unknown, patchCount: number, property: string): Base.NurbsSeam[] {
    if (!Array.isArray(value)) {
        throw new InputError(`\`${property}\` is not a list of seams.`, property);
    }
    const faulty = value.findIndex(seam => !isSeam(seam, patchCount));
    if (faulty !== -1) {
        throw new InputError(`\`${property}[${faulty}]\` is not a seam between the ${patchCount} patches given: each names a patch from 0 to ${patchCount - 1} twice, with a side of each, \`uStart\`, \`uEnd\`, \`vStart\` or \`vEnd\`.`, property);
    }
    return value as Base.NurbsSeam[];
}

export function patchArguments(patches: readonly Base.NurbsSurface[], seams: readonly Base.NurbsSeam[]): PatchArguments {
    const rational = patches.some(patch => patch.weights !== undefined);
    return [
        patches.flatMap(patch => [patch.degreeU, patch.degreeV, patch.poles.length, patch.poles[0]!.length, patch.knotsU.length, patch.knotsV.length]),
        patches.flatMap(patch => patch.poles.flat(2)),
        rational ? patches.flatMap(patch => patch.weights?.flat() ?? patch.poles.flat().map(() => 1)) : [],
        patches.flatMap(patch => [...patch.knotsU, ...patch.knotsV]),
        patches.flatMap(patch => [...patch.multiplicitiesU, ...patch.multiplicitiesV]),
        seams.flatMap(seam => [seam.patch, SIDES.indexOf(seam.side), seam.otherPatch, SIDES.indexOf(seam.otherSide)]),
    ];
}

export function inSideNames(message: string): string {
    return message.replace(/\bside ([0-3])\b/g, (_, side: string) => `side ${SIDES[Number(side)]!}`);
}

export function shellOfPatches(occ: BitbybitOcctModule, given: Pick<Base.SubdPatches, "patches" | "seams">, tolerance: number, path: string): TopoDS_Shape {
    const patches = checkedPatches(given.patches, "patches");
    const seams = checkedSeams(given.seams, patches.length, "seams");
    return shellOfCheckedPatches(occ, { patches, seams }, checkedWithin(tolerance, "tolerance", { above: 0 }), path);
}

export function shellOfCheckedPatches(occ: BitbybitOcctModule, network: Pick<Base.SubdPatches, "patches" | "seams">, tolerance: number, path: string): TopoDS_Shape {
    return withKernelRefusals(occ, () => occ.ShellFromPatches(...patchArguments(network.patches, network.seams), tolerance), refusalNaming(bindingNamed("ShellFromPatches"), path, inSideNames));
}

export function closesOnItself(network: Pick<Base.SubdPatches, "patches" | "seams">): boolean {
    return network.seams.length * 2 === network.patches.length * SIDES.length;
}
