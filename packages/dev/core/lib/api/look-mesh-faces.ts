import type { LookGroup, LookMeshSource } from "./draw-appearance";
import type { MappedFaces } from "./draw-look-maps-types";
import type { LookMeshFace } from "./look-mesh-faces-types";

/** The faces of a mesh each look wears, in the order of the look: a mesh with two faces of one index gives them out in turn. */
export function facesOfLooks(mesh: LookMeshSource, groups: readonly LookGroup[]): LookMeshFace[][] {
    const facesOf = new Map<number, LookMeshFace[]>();
    for (const face of mesh.faceList) {
        const sharing = facesOf.get(face.faceIndex);
        if (sharing) {
            sharing.push(face);
        } else {
            facesOf.set(face.faceIndex, [face]);
        }
    }
    const taken = new Map<number, number>();
    return groups.map(group => group.faces.flatMap(index => {
        const next = taken.get(index) ?? 0;
        const face = facesOf.get(index)?.[next];
        if (face === undefined) {
            return [];
        }
        taken.set(index, next + 1);
        return [face];
    }));
}

/** The faces of one look as texture coordinates are laid on them, with the patches and the layout the look reads. */
export function mappedFacesOf(mesh: LookMeshSource, group: LookGroup, faces: readonly LookMeshFace[]): MappedFaces {
    return { look: group.look, faces, uvPatches: group.uvPatches, unwrapped: group.unwrap === undefined ? undefined : mesh.unwraps?.find(({ id }) => id === group.unwrap) };
}
