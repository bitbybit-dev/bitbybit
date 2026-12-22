import { Base as BaseTypes } from "@bitbybit-dev/base";
import { GROUND_FRAME } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { FrameAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { UvFace, UvPlacement } from "@bitbybit-dev/base/lib/api/services/helpers/helper-types";
import { cornerUvs, layingAxesOf, mappedUvs, placedUvs } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-uvs";
import { laidMesh } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-laid";
import { surfacePointsInto } from "@bitbybit-dev/base/lib/api/services/helpers/nurbs/surface-operations";
import { lookMapsKeyOf } from "./draw-look-maps-keys";
import { NO_OFFSET } from "./draw-look-maps.constants";
import type * as Inputs from "./inputs";
import type * as Models from "./models";
import type { LooksOfFaces, MappedFace, MappedFaces, MappedLook, UnwrappedMeshFaces } from "./draw-look-maps-types";
import type { ManifoldMeshAttributes } from "./draw-helper-types";

const UV_SIZE = 2;
const POSITION_SIZE = 3;

function isUnwrapped(look: MappedLook): boolean {
    return look.maps !== undefined && look.mapping?.mode === BaseTypes.uvMappingEnum.unwrap;
}

/**
 * The sets of faces to lay flat together for the looks whose mapping is `unwrap`, by the key
 * (`lookMapsKeyOf`) of the images and placement a set's faces share, so an image runs on from face
 * to face within a set. A set is the faces that wear its looks, or every face but those of the other
 * looks for the look of the faces no entry names, cut along the mapping's `seams` when it gives some
 * and standing upright in its `frame` when it gives one. Its `id` is a text of just those faces, seams
 * and directions, so looks that ask for the same share one layout.
 * Experimental: what it takes and returns may still change.
 * @param looks - The looks by the faces that wear them
 * @returns The sets, as `shapeToMesh` takes them in `unwraps`
 * @beta
 */
export function unwrapsOfLooks(looks: LooksOfFaces): Map<string, Inputs.OCCT.UnwrapFacesDto> {
    const worn = new Set([looks.base, ...looks.ofFace.values()]);
    if (![...worn].some(isUnwrapped)) {
        return new Map();
    }
    const keys = new Map([...worn].map(look => [look, lookMapsKeyOf(look)]));
    const baseKey = keys.get(looks.base)!;
    const mappingOf = new Map(isUnwrapped(looks.base) ? [[baseKey, looks.base.mapping]] : []);
    const facesOf = new Map<string, number[]>();
    const elsewhere: number[] = [];
    for (const [face, look] of [...looks.ofFace].sort(([first], [second]) => first - second)) {
        const key = keys.get(look)!;
        if (key !== baseKey) {
            elsewhere.push(face);
        }
        if (isUnwrapped(look)) {
            mappingOf.set(key, look.mapping);
            const sharing = facesOf.get(key);
            if (sharing) {
                sharing.push(face);
            } else {
                facesOf.set(key, [face]);
            }
        }
    }
    return new Map([...mappingOf].map(([key, mapping]) => {
        const { seams, frame } = mapping ?? {};
        const faces = key === baseKey ? undefined : facesOf.get(key);
        const exceptFaces = key === baseKey && elsewhere.length > 0 ? elsewhere : undefined;
        return [key, {
            id: JSON.stringify([faces ?? null, exceptFaces ?? null, seams ?? null, ...(frame === undefined ? [] : [[frame.normal, frame.direction]])]),
            ...(faces === undefined ? {} : { faces }),
            ...(exceptFaces === undefined ? {} : { exceptFaces }),
            ...(seams === undefined ? {} : { seams }),
            ...(frame === undefined ? {} : { frame }),
        }];
    }));
}

function axesOf(frame: BaseTypes.Frame | undefined, leftHanded: boolean): FrameAxes {
    const axes = layingAxesOf(frame ?? GROUND_FRAME, leftHanded);
    return typeof axes === "string" ? axesOf(undefined, leftHanded) : axes;
}

function uvsOnPatch(patch: BaseTypes.NurbsSurface, parameters: ArrayLike<number>): Float64Array {
    const points = surfacePointsInto(patch, parameters, new Float64Array(parameters.length / UV_SIZE * POSITION_SIZE));
    return Float64Array.from({ length: parameters.length }, (_, at) => points[(at - at % UV_SIZE) / UV_SIZE * POSITION_SIZE + at % UV_SIZE]!);
}

function unwrappedUvsOf(uvs: ArrayLike<number>, width: number, leftHanded: boolean): ArrayLike<number> {
    return leftHanded ? Float64Array.from(uvs, (value, at) => at % UV_SIZE === 0 ? width - value : value) : uvs;
}

function laidByFace(unwrapped: UnwrappedMeshFaces | undefined): ReadonlyMap<number, ArrayLike<number>> {
    return new Map((unwrapped?.faces ?? []).map((face, at) => [face, unwrapped!.uvs[at]!]));
}

function placementOf(maps: Models.OCCT.DesignBuiltMaps): UvPlacement {
    return { size: maps.size, rotation: maps.rotation ?? 0, offset: maps.offset ?? NO_OFFSET };
}

function faceUvsOf(face: MappedFace, maps: Models.OCCT.DesignBuiltMaps, mapping: Models.OCCT.DesignBuiltMapping | undefined, leftHanded: boolean, patch: BaseTypes.NurbsSurface | undefined): number[] {
    const points = face.vertexCoord.length / POSITION_SIZE;
    const mode = mapping?.mode ?? BaseTypes.uvMappingEnum.auto;
    const own = face.uvs !== undefined && face.uvs.length === points * UV_SIZE ? face.uvs : undefined;
    const uvFace: UvFace = {
        positions: face.vertexCoord,
        indices: face.triIndexes,
        normals: face.normalCoord.length === face.vertexCoord.length ? face.normalCoord : undefined,
        uvs: own !== undefined && patch !== undefined && mode === BaseTypes.uvMappingEnum.uv ? uvsOnPatch(patch, own) : own,
    };
    const mapped = mappedUvs(uvFace, mode, axesOf(mapping?.frame, leftHanded), leftHanded);
    return placedUvs(mapped, placementOf(maps));
}

/**
 * The texture coordinates of the faces of each look, in the order the faces are merged: two numbers
 * per point, laid as the look's `mapping` says (`auto` when it gives none) and placed as its `maps`
 * say, each face on its own, and zeros on the faces of a look that draws no images. A face whose
 * normals or own parameters do not fit its points is laid without them. For a scene that shows the
 * numbers left-handed they are laid as on the faces mirrored across the YZ plane, the mapping's
 * frame with them (the ground when it gives none), as a file written from them holds them, so the
 * images read the right way round there. Under `uv` mapping a face whose index a look's `uvPatches`
 * holds reads its coordinates from that patch at the face's own surface parameters. Under `unwrap`
 * mapping a face takes the coordinates a look's `unwrapped` holds for it, their widths turned round
 * for a left-handed scene, and those of `box` when it holds none that fit.
 * Experimental: what it takes and returns may still change.
 * @param looks - The looks and their faces
 * @param leftHanded - Whether the scene shows the numbers in a left-handed system
 * @returns The coordinates, or undefined when no look draws images
 * @beta
 */
export function lookUvsOf(looks: readonly MappedFaces[], leftHanded: boolean): Float32Array | undefined {
    if (!looks.some(({ look }) => look.maps !== undefined)) {
        return undefined;
    }
    const points = looks.reduce((sum, { faces }) => faces.reduce((count, face) => count + face.vertexCoord.length / POSITION_SIZE, sum), 0);
    const uvs = new Float32Array(points * UV_SIZE);
    let at = 0;
    for (const { look, faces, uvPatches, unwrapped } of looks) {
        const laid = laidByFace(isUnwrapped(look) ? unwrapped : undefined);
        for (const face of faces) {
            const flat = face.faceIndex === undefined ? undefined : laid.get(face.faceIndex);
            if (look.maps !== undefined && flat !== undefined && flat.length === face.vertexCoord.length / POSITION_SIZE * UV_SIZE) {
                uvs.set(placedUvs(unwrappedUvsOf(flat, unwrapped!.width, leftHanded), placementOf(look.maps)), at);
            } else if (look.maps !== undefined) {
                uvs.set(faceUvsOf(face, look.maps, look.mapping, leftHanded, face.faceIndex === undefined ? undefined : uvPatches?.get(face.faceIndex)), at);
            }
            at += face.vertexCoord.length / POSITION_SIZE * UV_SIZE;
        }
    }
    return uvs;
}

/**
 * A solid's mesh with the texture coordinates a look's images need. Coordinates the mesh carries
 * are placed as the look's `maps` say. A mesh without them gets them laid as the look's `mapping`
 * says, then placed, and is split and creased at `minSharpAngle` as `mesh.mappedMesh` does, laid
 * on its twin in a left-handed scene as `lookUvsOf` lays them. A look without images keeps the mesh.
 * Experimental: what it takes and returns may still change.
 * @param mesh - The positions, normals, triangles and any coordinates of the solid
 * @param look - The images and how they are laid
 * @param leftHanded - Whether the scene shows the numbers in a left-handed system
 * @param minSharpAngle - The angle in degrees above which an edge stays sharp, for a mesh laid here
 * @returns The mesh to draw
 * @beta
 */
export function lookedSolidMeshOf(mesh: ManifoldMeshAttributes, look: MappedLook, leftHanded: boolean, minSharpAngle: number): ManifoldMeshAttributes {
    const { maps, mapping } = look;
    if (maps === undefined) {
        return mesh;
    }
    const placement = placementOf(maps);
    if (mesh.uvs !== undefined) {
        return { ...mesh, uvs: Float32Array.from(placedUvs(mesh.uvs, placement)) };
    }
    const face: UvFace = { positions: mesh.positions, indices: mesh.indices };
    const mode = mapping?.mode ?? BaseTypes.uvMappingEnum.auto;
    const corners = cornerUvs(face, mode, axesOf(mapping?.frame, leftHanded), leftHanded);
    const laid = laidMesh(mesh.positions, mesh.indices, placedUvs(corners, placement), minSharpAngle);
    return { positions: Float32Array.from(laid.positions), normals: Float32Array.from(laid.normals), indices: laid.indices, uvs: Float32Array.from(laid.uvs) };
}
