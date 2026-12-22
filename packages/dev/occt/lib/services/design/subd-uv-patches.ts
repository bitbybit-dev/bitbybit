import { copiedSurface } from "@bitbybit-dev/base/lib/api/services/helpers/nurbs/forms";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { FaceNames } from "./names";
import { nameParts } from "./names";
import type { DesignRun, UvPatches } from "./state";
import { quadUvPatches, surfaceNetwork } from "./subd-features";
import { resolvedCage } from "./subd-sources";

const FROM_IN_NAME = 2;

/** Whether a look of the appearance lays images by `uv` mapping, the one that reads the faces' own texture coordinates. */
export function laysImagesByUv(appearance: Models.OCCT.DesignBuiltAppearance): boolean {
    return [appearance.mapping, ...appearance.faces.map(face => face.mapping)].some(mapping => mapping?.mode === Inputs.Base.uvMappingEnum.uv);
}

function patchesOfCage(id: string, run: DesignRun): UvPatches | undefined {
    const known = run.uvPatches.get(id);
    const source = run.cageFeatures.get(id);
    if (known !== undefined || source === undefined) {
        return known;
    }
    const cage = resolvedCage(id, run);
    const patches: UvPatches = (cage.uvs === undefined ? undefined : quadUvPatches(surfaceNetwork(source.feature, cage, source.path, run))) ?? new Map();
    run.uvPatches.set(id, patches);
    return patches;
}

function patchNamed(name: string, run: DesignRun): Inputs.Base.NurbsSurface | undefined {
    const parts = nameParts(name).base.split(":");
    const from = parts[FROM_IN_NAME];
    return from === undefined ? undefined : patchesOfCage(parts[0]!, run)?.get(from);
}

/**
 * The texture coordinate patches of the faces `names` names after a quad of a cage with texture
 * coordinates, copies of a pattern or mirror included: each patch once, copied, with every face it
 * covers in ascending order.
 */
export function uvPatchesOf(names: FaceNames, run: DesignRun): Models.OCCT.DesignBuiltUvPatch[] {
    const faces = new Map<Inputs.Base.NurbsSurface, number[]>();
    names.forEach((faceNames, face) => {
        const patch = faceNames.map(name => patchNamed(name, run)).find(found => found !== undefined);
        if (patch !== undefined) {
            faces.set(patch, [...faces.get(patch) ?? [], face]);
        }
    });
    return [...faces].map(([patch, indexes]) => ({ indexes, patch: copiedSurface(patch) }));
}
