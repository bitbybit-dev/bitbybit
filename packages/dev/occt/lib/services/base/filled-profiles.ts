import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { OccHelper } from "../../occ-helper";
import { keepsTheMark } from "./booleans.service";
import type { FilledProfile, FilledSweep, Loop, LoopFaces, ProfilePairing, SweepOptions, Swept, SweptFaces, SweptLoops, SweptPiece } from "./filled-profiles-types";
import { firstUnpaired, pairedProfiles } from "./profile-pairs";
import { countOf, filledProfileOf } from "./profile-reading";
import { kernelObjects } from "./release";
import type { KernelObjects } from "./release-types";

function profilesOf(och: OccHelper, shapes: readonly TopoDS_Shape[], pairing: ProfilePairing, own: KernelObjects["own"]): readonly FilledProfile[] {
    return pairedProfiles(och, shapes.map((shape, position) => filledProfileOf(och, shape, position, own)), pairing, own);
}

export function unpairedProfile(och: OccHelper, shapes: readonly TopoDS_Shape[], pairing: ProfilePairing): number | undefined {
    const { own, releaseAll } = kernelObjects();
    try {
        return firstUnpaired(profilesOf(och, shapes, pairing, own));
    } finally {
        releaseAll();
    }
}

function checkedPairs(profiles: readonly FilledProfile[]): readonly FilledProfile[] {
    const odd = firstUnpaired(profiles);
    if (odd !== undefined) {
        throw new InputError(`\`shapes\` holds profiles that do not pair up: the one at position ${odd} has not as many holes or separate outlines as the first. Give each profile the same number of them.`, "shapes");
    }
    return profiles;
}

function renumbered({ facesFromEdges, firstFaces, lastFaces }: SweptFaces, facesOf: (face: number) => readonly number[]): SweptFaces {
    const moved = (faces: readonly number[]): number[] => faces.flatMap(facesOf);
    return { facesFromEdges: facesFromEdges.map(moved), firstFaces: moved(firstFaces), lastFaces: moved(lastFaces) };
}

function loopFacesOf(loops: readonly Loop[], { histories }: SweptLoops): LoopFaces[] {
    return loops.map(({ edges }, profile) => ({ edges, faces: histories[profile]! }));
}

export function untold(och: OccHelper, shape: TopoDS_Shape, loops: readonly TopoDS_Shape[]): SweptLoops {
    return { shape, histories: loops.map(loop => ({ facesFromEdges: Array.from({ length: countOf(och, loop, "EDGE") }, () => []), firstFaces: [], lastFaces: [] })) };
}

function piecesOf({ och, own, sweep, cutsHoles }: FilledSweep, region: readonly (readonly Loop[])[]): SweptPiece[] {
    const swept = region.map((loops): SweptPiece => {
        const made = sweep(loops.map(({ wire }) => wire));
        return { shape: own(made.shape), loops: [loopFacesOf(loops, made)] };
    });
    if (!cutsHoles || swept.length === 1) {
        return swept;
    }
    const [outer, ...holes] = swept.map(({ shape }) => shape);
    const { shape, histories } = och.booleansService.differenceWithHistory({ shape: outer!, shapes: holes, keepEdges: true, strategy: Inputs.OCCT.booleanStrategyEnum.inGroups });
    const loops = swept.map((piece, tool) => piece.loops[0]!.map(({ edges, faces }): LoopFaces => ({ edges, faces: renumbered(faces, face => histories[tool]!.faces[face]!) })));
    return [{ shape: own(shape), loops }];
}

function historiesOf(och: OccHelper, profiles: readonly FilledProfile[], pieces: readonly SweptPiece[]): Models.OCCT.ShapeHistory[] {
    const none = (count: number): number[][] => Array.from({ length: count }, () => []);
    const histories = profiles.map(({ shape }): Models.OCCT.ShapeHistory => {
        const [faces, edges, vertices] = (["FACE", "EDGE", "VERTEX"] as const).map(kind => countOf(och, shape, kind)) as [number, number, number];
        return { faces: none(faces), edges: none(edges), facesFromFaces: none(faces), edgesFromFaces: none(faces), facesFromEdges: none(edges), facesFromVertices: none(vertices), edgesFromVertices: none(vertices), firstFaces: [], lastFaces: [] };
    });
    let before = 0;
    pieces.forEach(({ shape, loops }) => {
        const first = before;
        before += countOf(och, shape, "FACE");
        loops.flatMap(each => each.map((loop, profile) => ({ ...loop, history: histories[profile]! }))).forEach(({ edges, faces, history }) => {
            const { facesFromEdges, firstFaces, lastFaces } = renumbered(faces, face => [face + first]);
            edges.forEach((edge, index) => history.facesFromEdges[edge]!.push(...facesFromEdges[index]!));
            history.firstFaces.push(...firstFaces);
            history.lastFaces.push(...lastFaces);
        });
    });
    return histories;
}

export function sweptFilled(och: OccHelper, shapes: readonly TopoDS_Shape[], { sweep, cutsHoles, pairing }: SweepOptions): Swept {
    const { own, releaseAll } = kernelObjects();
    try {
        const profiles = checkedPairs(profilesOf(och, shapes, pairing, own));
        const regions = profiles[0]!.regions.map((loops, region) => loops.map((_, loop) => profiles.map(profile => profile.regions[region]![loop]!)));
        const pieces = regions.flatMap(region => piecesOf({ och, own, sweep, cutsHoles, pairing }, region));
        const histories = historiesOf(och, profiles, pieces);
        const made = pieces.map(({ shape }) => shape);
        const shape = made.length === 1 ? made[0]!.clone() : och.converterService.makeCompound({ shapes: made });
        keepsTheMark(made, shape);
        return { shape, histories };
    } finally {
        releaseAll();
    }
}
