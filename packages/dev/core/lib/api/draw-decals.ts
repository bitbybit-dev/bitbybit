import type { Base as BaseTypes } from "@bitbybit-dev/base";
import { squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { FrameAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { DecalBox, UvFace } from "@bitbybit-dev/base/lib/api/services/helpers/helper-types";
import { decalMeshOf } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-decals";
import { rightHandedTwin, rightHandedTwinFrame } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-uvs";
import type * as Models from "./models";
import { mergedMeshBuffers } from "./mesh-buffers";
import type { FaceRange, LookMeshSource } from "./draw-appearance";
import type { DecalMesh } from "./draw-decals-types";
import type { ImageDecal } from "./decal-text-types";

const LIFT_SHARE = 0.001;

function axesOf(frame: BaseTypes.Frame, leftHanded: boolean): FrameAxes | undefined {
    const placed = leftHanded ? rightHandedTwinFrame(frame) : frame;
    const axes = squareFrame(placed.origin, placed.normal, placed.direction);
    return typeof axes === "string" ? undefined : axes;
}

function pieceOf(face: LookMeshSource["faceList"][number], axes: FrameAxes, box: DecalBox, leftHanded: boolean): UvFace {
    const uvFace: UvFace = {
        positions: face.vertexCoord,
        indices: face.triIndexes,
        normals: face.normalCoord.length === face.vertexCoord.length ? face.normalCoord : undefined,
    };
    if (!leftHanded) {
        return decalMeshOf(uvFace, axes, box);
    }
    const piece = decalMeshOf(rightHandedTwin(uvFace), axes, box);
    return { ...rightHandedTwin(piece), uvs: piece.uvs };
}

function laysImage(decal: Models.OCCT.DesignBuiltDecal): decal is ImageDecal {
    return decal.image !== undefined;
}

function decalMeshOfShape(mesh: LookMeshSource, decal: ImageDecal, leftHanded: boolean): DecalMesh | undefined {
    const axes = axesOf(decal.frame, leftHanded);
    if (axes === undefined) {
        return undefined;
    }
    const [width, height] = decal.size;
    const reach = Math.max(width, height);
    const box: DecalBox = { size: [width, height], depth: reach, rotation: decal.rotation ?? 0, lift: reach * LIFT_SHARE };
    const faces = new Set(decal.faces);
    const covered = mesh.faceList.filter(face => faces.has(face.faceIndex));
    const pieces = covered.map(face => pieceOf(face, axes, box, leftHanded));
    let start = 0;
    const faceRanges = covered.flatMap((face, at): FaceRange[] => {
        const count = pieces[at]!.indices.length;
        const range = { face: face.faceIndex, start, count };
        start += count;
        return count === 0 ? [] : [range];
    });
    if (start === 0) {
        return undefined;
    }
    const { positions, normals, indices, uvs } = mergedMeshBuffers(pieces);
    return { decal, positions, normals, indices, uvs: uvs!, faceRanges };
}

/**
 * The decals of a shape as flat arrays a renderer uploads, in the order they are given: for each,
 * the triangles of the faces it lists that face its frame's normal and lie in the box round its
 * frame (its size across, as deep as its larger side), cut at the box's walls, wound as the faces
 * are, lifted off them by a thousandth of its larger side, with its image laid across the box once,
 * the first texture coordinate across and the second down the image, turned by its rotation. A
 * decal that covers no triangle, whose frame has no direction across its normal, or whose text has
 * not been drawn into an image yet (`DecalTextImages` draws it), is left out.
 * For a scene that shows the numbers left-handed the image is laid as on the faces mirrored across
 * the YZ plane, as `lookUvsOf` lays a look's images, so it reads the right way round there.
 * Experimental: what it takes and returns may still change.
 * @param mesh - The mesh of the shape, as `shapeToMesh` returns it
 * @param decals - The decals of the shape's appearance
 * @param leftHanded - Whether the scene shows the numbers in a left-handed system
 * @returns One mesh per decal that covers something
 * @beta
 */
export function decalMeshesOf(mesh: LookMeshSource, decals: readonly Models.OCCT.DesignBuiltDecal[] | undefined, leftHanded: boolean): DecalMesh[] {
    return (decals ?? []).flatMap(decal => {
        const drawn = laysImage(decal) ? decalMeshOfShape(mesh, decal, leftHanded) : undefined;
        return drawn === undefined ? [] : [drawn];
    });
}
