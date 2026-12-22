import type * as Inputs from "../../../inputs";
import type { DecalBox, DecalCorner, DecalMesh, UvFace } from "../helper-types";
import { pointToLocal, unitOf } from "../geometry/frame-axes";
import type { FrameAxes } from "../geometry/frame-axes";
import { radiansOf } from "../geometry/scalars";
import { add3, between3, cross3, dot3, scale3, subtract3, vectorAt } from "../geometry/vectors";
import { rightHandedTwin } from "./mesh-uvs";

type Vec3 = Inputs.Base.Vector3;

const CORNERS = 3;
const HALF = 0.5;
const SIDES = [1, -1] as const;

const turnedAxes = (axes: FrameAxes, degrees: number): FrameAxes => {
    const turn = radiansOf(degrees);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    return {
        origin: axes.origin,
        x: add3(scale3(axes.x, cos), scale3(axes.y, sin)),
        y: subtract3(scale3(axes.y, cos), scale3(axes.x, sin)),
        z: axes.z,
    };
};

const cornerOf = (face: UvFace, axes: FrameAxes, index: number, flat: Vec3): DecalCorner => {
    const position = vectorAt(face.positions, index);
    return { local: pointToLocal(axes, position), position, normal: face.normals === undefined ? flat : vectorAt(face.normals, index), source: index };
};

const between = (start: DecalCorner, end: DecalCorner, share: number): DecalCorner => ({
    local: between3(start.local, end.local, share),
    position: between3(start.position, end.position, share),
    normal: between3(start.normal, end.normal, share),
    source: undefined,
});

const clippedToWall = (polygon: readonly DecalCorner[], axis: number, side: number, limit: number): DecalCorner[] => {
    const room = (corner: DecalCorner): number => limit - side * corner.local[axis]!;
    return polygon.flatMap((corner, at) => {
        const next = polygon[(at + 1) % polygon.length]!;
        const here = room(corner);
        const there = room(next);
        const crossing = (here > 0 && there < 0) || (here < 0 && there > 0) ? [between(corner, next, here / (here - there))] : [];
        return here >= 0 ? [corner, ...crossing] : crossing;
    });
};

const cutDecalOf = (face: UvFace, frame: FrameAxes, box: DecalBox): DecalMesh => {
    const axes = turnedAxes(frame, box.rotation);
    const [width, height] = box.size;
    const walls: readonly (readonly [number, number])[] = [[0, width * HALF], [1, height * HALF], [2, box.depth * HALF]];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const placed = new Map<number, number>();
    const place = (corner: DecalCorner, flat: Vec3): number => {
        const known = corner.source === undefined ? undefined : placed.get(corner.source);
        if (known !== undefined) {
            return known;
        }
        const index = positions.length / CORNERS;
        const normal = unitOf(corner.normal) ?? flat;
        positions.push(...add3(corner.position, scale3(normal, box.lift)));
        normals.push(...normal);
        uvs.push(corner.local[0] / width + HALF, HALF - corner.local[1] / height);
        if (corner.source !== undefined && face.normals !== undefined) {
            placed.set(corner.source, index);
        }
        return index;
    };
    for (let at = 0; at + 2 < face.indices.length; at += CORNERS) {
        const triangle = [face.indices[at]!, face.indices[at + 1]!, face.indices[at + 2]!];
        const [a, b, c] = triangle.map(index => vectorAt(face.positions, index)) as [Vec3, Vec3, Vec3];
        const facing = cross3(subtract3(b, a), subtract3(c, a));
        const flat = dot3(facing, axes.z) > 0 ? unitOf(facing) : undefined;
        if (flat !== undefined) {
            const start = triangle.map(index => cornerOf(face, axes, index, flat));
            const piece = walls.reduce((polygon, [axis, limit]) => SIDES.reduce((kept, side) => clippedToWall(kept, axis, side, limit), polygon), start);
            const corners = piece.length < CORNERS ? [] : piece.map(corner => place(corner, flat));
            for (let fan = 1; fan + 1 < corners.length; fan++) {
                indices.push(corners[0]!, corners[fan]!, corners[fan + 1]!);
            }
        }
    }
    return { positions, indices, normals, uvs };
};

/**
 * A decal's mesh on a face: each triangle that faces the frame's positive Z side is clipped to the
 * box the decal spans round the frame (its width along X, its height along Y, its depth along Z),
 * and the pieces are fanned back into triangles wound as the face's are. Points carry the face's
 * normals where it has them, else their triangle's, and are lifted along them by `lift`; texture
 * coordinates run from 0 to 1 across the box, u along X and v down the image, along minus Y. Points
 * of the face that fall inside the box are shared between the triangles that use them when the face
 * has normals. With `leftHanded` the decal is cut from the face's right-handed twin, along the axes
 * `layingAxesOf` gives for it, and mirrored back.
 */
export const decalMeshOf = (face: UvFace, frame: FrameAxes, box: DecalBox, leftHanded = false): DecalMesh => {
    if (!leftHanded) {
        return cutDecalOf(face, frame, box);
    }
    const decal = cutDecalOf(rightHandedTwin(face), frame, box);
    const back = rightHandedTwin(decal);
    return { positions: Array.from(back.positions), indices: Array.from(back.indices), normals: Array.from(back.normals!), uvs: decal.uvs };
};
