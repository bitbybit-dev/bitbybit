import { messageOf } from "@bitbybit-dev/base";
import { checkedCage } from "@bitbybit-dev/base/lib/api/services/helpers/subd/cage";
import { copiedUvs } from "@bitbybit-dev/base/lib/api/services/helpers/subd/cage-uvs";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { closesOnItself } from "../base/nurbs-nets";
import { released } from "../base/release";
import type { DesignOutcome } from "./cache";
import { SUBD_BORDER_REFUSAL, SUBD_SURFACE_ROLE } from "./constants";
import type { FaceNames } from "./names";
import { nameOf } from "./names";
import { DesignProblem, pointer, problemsAt, problemsRenamedAt, unlessTrapped } from "./problems";
import { rolesByFace } from "./subd-roles";
import type { CageFeature } from "./subd-types";
import type { DesignPlan, DesignRun, UvPatches } from "./state";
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

/** The property of a feature that holds or names the cage it makes its faces from. */
export function cageField(feature: CageFeature): "cage" | "source" {
    return feature.type === "subd" ? "cage" : "source";
}

/** Runs `make`, reporting a problem with the cage it was given at the property that holds or names that cage. */
export function cageProblemsAt<T>(feature: CageFeature, path: string, make: () => T): T {
    return problemsRenamedAt(path, { cage: cageField(feature) }, make);
}

/** Whether a feature makes a subdivision cage that later features may take as their source. */
export function isCageFeature(feature: Models.OCCT.DesignFeature): feature is CageFeature {
    return feature.type === "subd" || feature.type === "subdThicken";
}

/** Whether a feature is a subd construction, which makes its cage and no body. */
export function isConstruction(feature: Models.OCCT.DesignFeature): boolean {
    return feature.type === "subd" && feature.construction === true;
}

/** The cage of a subd feature with every expression in it resolved through the parameters. */
export function cageOf(feature: Feature, path: string, run: DesignRun): Cage {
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
        ...(given.uvs === undefined ? {} : { uvs: copiedUvs(given.uvs) }),
    };
}

/** Fills in the point and face ids of each listed cage, which the document check has proven sound. */
export function namedCages(listed: readonly Models.OCCT.DesignBuiltCage[], run: DesignRun): Models.OCCT.DesignBuiltCage[] {
    return listed.map(({ id, cage }) => {
        const { pointIds, faceIds } = run.base.subd.create.cage({ points: cage.points, faces: cage.faces, pointIds: cage.pointIds, faceIds: cage.faceIds });
        return { id, cage: { ...cage, pointIds, faceIds } };
    });
}

/** The patches and seams of the smooth surface of `cage`, made with the continuity and levels `feature` asks for. */
export function surfaceNetwork(feature: CageFeature, cage: Cage, path: string, run: DesignRun): Network {
    const levels = feature.levels === undefined ? undefined : countOf(feature.levels, run.parameters, pointer(path, "levels"), 1);
    const continuity = CONTINUITY[feature.continuity ?? "tangent"];
    return cageProblemsAt(feature, path, () => run.base.subd.limit.toNurbsPatches({ cage, continuity, ...(levels === undefined ? {} : { levels }) }));
}

/** The texture coordinate patch of each quad of `network` by the quad's id, or undefined when its cage has no texture coordinates. */
export function quadUvPatches(network: Network): UvPatches | undefined {
    return network.uvPatches === undefined ? undefined : new Map(network.uvPatches.map((patch, index) => [network.quadIds[index]!, patch]));
}

function namesOf(id: string, network: Network, cage: Cage): FaceNames {
    const roles = rolesByFace(cage.tags ?? {});
    return network.faceIds.map((faceId, index) => {
        const quadId = network.quadIds[index]!;
        const froms = quadId === faceId ? [faceId] : [faceId, quadId];
        const names = (roles.get(faceId) ?? [SUBD_SURFACE_ROLE]).flatMap(role => [nameOf(id, role), ...froms.map(from => nameOf(id, role, from))]);
        return [...new Set(names)].sort();
    });
}

function surfaceOf(network: Network, closed: boolean, at: string, run: DesignRun): TopoDS_Shape {
    return unlessTrapped(run.occ, () => {
        const shell = run.occt.shapes.shell.fromNurbsPatches({ patches: network.patches, seams: network.seams });
        return closed ? released([shell], () => run.occt.shapes.solid.fromClosedShell({ shape: shell })) : shell;
    }, error => {
        throw new DesignProblem(at, `the cage's smooth surface could not be made into ${closed ? "a solid" : "a surface"}: ${messageOf(error)}`);
    });
}

/**
 * What a feature that makes a cage makes of `listed`, the cage as the build read it: the body of its
 * smooth surface, started or joined as its `body` and `join` say, or for a construction the cage
 * alone. The cage is listed either way.
 */
export function cageOutcome(feature: CageFeature, listed: Models.OCCT.DesignBuiltCage, path: string, run: DesignRun): DesignOutcome {
    run.cages?.set(feature.id, listed);
    if (isConstruction(feature)) {
        return { kind: "cage", cage: listed };
    }
    const at = pointer(path, cageField(feature));
    const network = surfaceNetwork(feature, listed.cage, path, run);
    const closed = closesOnItself(network);
    if (!closed && feature.body !== undefined) {
        throw new DesignProblem(at, SUBD_BORDER_REFUSAL);
    }
    run.trace?.set(path, { closed });
    const outcome = joined(feature, surfaceOf(network, closed, at, run), namesOf(feature.id, network, listed.cage), path, run, listed);
    const uvPatches = quadUvPatches(network);
    return outcome.kind !== "body" || uvPatches === undefined ? outcome : { ...outcome, uvPatches };
}

function listedOf(feature: Feature, path: string, run: DesignRun): Models.OCCT.DesignBuiltCage {
    return { id: feature.id, cage: cageOf(feature, path, run) };
}

function shaped(feature: Feature, path: string, run: DesignRun): DesignOutcome {
    const listed = listedOf(feature, path, run);
    if (feature.construction === true) {
        problemsAt(path, () => checkedCage(listed.cage, "cage."));
    }
    return cageOutcome(feature, listed, path, run);
}

/** Makes a body of the smooth surface of a subdivision cage, joins it to the body the feature names, or for a construction makes its cage alone. */
export function subdPlan(feature: Feature, path: string, run: DesignRun): DesignPlan {
    return { reads: feature.body === undefined ? [] : [bodyKey(feature.body)], make: () => shaped(feature, path, run), listing: () => ({ cage: listedOf(feature, path, run) }) };
}
