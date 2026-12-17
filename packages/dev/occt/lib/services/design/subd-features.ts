import { messageOf } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { closesOnItself } from "../base/nurbs-nets";
import { released } from "../base/release";
import type { DesignOutcome } from "./cache";
import { SUBD_BORDER_REFUSAL, SUBD_SURFACE_ROLE } from "./constants";
import type { FaceNames } from "./names";
import { nameOf } from "./names";
import { DesignProblem, pointer, problemsAt, unlessTrapped } from "./problems";
import { rolesByFace } from "./subd-check";
import type { DesignPlan, DesignRun } from "./state";
import { bodyKey } from "./state";
import { joined } from "./steps";
import { countOf, numberOf, pointOf } from "./values";

type Feature = Models.OCCT.DesignSubdFeature;
type Cage = Inputs.Base.SubdCage;
type Network = Inputs.Base.SubdPatches;

const CONTINUITY: Readonly<Record<NonNullable<Feature["continuity"]>, Inputs.Base.patchContinuityEnum>> = {
    position: Inputs.Base.patchContinuityEnum.position,
    tangent: Inputs.Base.patchContinuityEnum.tangent,
};

function cageOf(feature: Feature, path: string, run: DesignRun): Cage {
    const given = feature.cage;
    const at = pointer(path, "cage");
    const symmetry = given.symmetry;
    return {
        points: given.points.map((point, index) => pointOf(point, run.parameters, pointer(at, "points", index))),
        faces: given.faces.map(face => [...face]),
        ...(given.pointIds === undefined ? {} : { pointIds: [...given.pointIds] }),
        ...(given.faceIds === undefined ? {} : { faceIds: [...given.faceIds] }),
        ...(given.creases === undefined ? {} : {
            creases: given.creases.map((crease, index) => ({ a: crease.a, b: crease.b, sharpness: numberOf(crease.sharpness, run.parameters, pointer(at, "creases", index, "sharpness")) })),
        }),
        ...(given.corners === undefined ? {} : { corners: [...given.corners] }),
        ...(given.tags === undefined ? {} : { tags: Object.fromEntries(Object.entries(given.tags).map(([tag, faces]) => [tag, [...faces]])) }),
        ...(symmetry === undefined ? {} : {
            symmetry: { origin: pointOf(symmetry.origin, run.parameters, pointer(at, "symmetry", "origin")), normal: pointOf(symmetry.normal, run.parameters, pointer(at, "symmetry", "normal")) },
        }),
    };
}

/** Fills in the point and face ids of each listed cage, which the document check has proven sound. */
export function namedCages(listed: readonly Models.OCCT.DesignBuiltCage[], run: DesignRun): Models.OCCT.DesignBuiltCage[] {
    return listed.map(({ id, cage }) => {
        const { pointIds, faceIds } = run.base.subd.create.cage({ points: cage.points, faces: cage.faces, pointIds: cage.pointIds, faceIds: cage.faceIds });
        return { id, cage: { ...cage, pointIds, faceIds } };
    });
}

function patchesOf(feature: Feature, cage: Cage, path: string, run: DesignRun): Network {
    const levels = feature.levels === undefined ? undefined : countOf(feature.levels, run.parameters, pointer(path, "levels"), 1);
    const continuity = CONTINUITY[feature.continuity ?? "tangent"];
    return problemsAt(path, () => run.base.subd.limit.toNurbsPatches({ cage, continuity, ...(levels === undefined ? {} : { levels }) }));
}

function namesOf(feature: Feature, network: Network, cage: Cage): FaceNames {
    const roles = rolesByFace(cage.tags ?? {});
    return network.faceIds.map((faceId, index) => {
        const quadId = network.quadIds[index]!;
        const froms = quadId === faceId ? [faceId] : [faceId, quadId];
        const names = (roles.get(faceId) ?? [SUBD_SURFACE_ROLE]).flatMap(role => [nameOf(feature.id, role), ...froms.map(from => nameOf(feature.id, role, from))]);
        return [...new Set(names)].sort();
    });
}

function surfaceOf(network: Network, closed: boolean, path: string, run: DesignRun): TopoDS_Shape {
    return unlessTrapped(run.occ, () => {
        const shell = run.occt.shapes.shell.fromNurbsPatches({ patches: network.patches, seams: network.seams });
        return closed ? released([shell], () => run.occt.shapes.solid.fromClosedShell({ shape: shell })) : shell;
    }, error => {
        throw new DesignProblem(pointer(path, "cage"), `the cage's smooth surface could not be made into ${closed ? "a solid" : "a surface"}: ${messageOf(error)}`);
    });
}

function listedOf(feature: Feature, path: string, run: DesignRun): Models.OCCT.DesignBuiltCage {
    return { id: feature.id, cage: cageOf(feature, path, run) };
}

function shaped(feature: Feature, path: string, run: DesignRun): DesignOutcome {
    const listed = listedOf(feature, path, run);
    const cage = listed.cage;
    run.cages?.set(feature.id, listed);
    const network = patchesOf(feature, cage, path, run);
    const closed = closesOnItself(network);
    if (!closed && feature.body !== undefined) {
        throw new DesignProblem(pointer(path, "cage"), SUBD_BORDER_REFUSAL);
    }
    run.trace?.set(path, { closed });
    return joined(feature, surfaceOf(network, closed, path, run), namesOf(feature, network, cage), path, run, listed);
}

/** Makes a body of the smooth surface of a subdivision cage, or joins it to the body the feature names. */
export function subdPlan(feature: Feature, path: string, run: DesignRun): DesignPlan {
    return { reads: feature.body === undefined ? [] : [bodyKey(feature.body)], make: () => shaped(feature, path, run), listing: () => ({ cage: listedOf(feature, path, run) }) };
}
