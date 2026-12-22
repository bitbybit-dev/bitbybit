import type * as Inputs from "../../../inputs";
import type { UvFace, UvMapping, UvPlacement, UvScales } from "../helper-types";
import { compressedLists } from "../geometry/compressed-lists";
import { pointToLocal, squareFrame, vectorToLocal } from "../geometry/frame-axes";
import type { FrameAxes } from "../geometry/frame-axes";
import { radiansOf } from "../geometry/scalars";
import { add3, cross3, dot3, length3, scale3, subtract3, vectorAt } from "../geometry/vectors";
import { uvDirections } from "./mesh-tangents";

type Vec3 = Inputs.Base.Vector3;

const CORNERS = 3;
const UV_SIZE = 2;
const FULL_TURN = 2 * Math.PI;
const FLAT_DEGREES = 0.5;
const FLAT_COSINE = Math.cos(radiansOf(FLAT_DEGREES));
const NO_AREA = 1e-300;
const LEVEL_COSINE = 1e-9;
const ON_AXIS = 1e-9;

const pointCount = (face: UvFace): number => face.positions.length / CORNERS;

const localPoints = (face: UvFace, axes: FrameAxes): Vec3[] =>
    Array.from({ length: pointCount(face) }, (_, at) => pointToLocal(axes, vectorAt(face.positions, at)));

const triangleNormal = (face: UvFace, at: number): Vec3 => {
    const a = vectorAt(face.positions, face.indices[at]!);
    return cross3(subtract3(vectorAt(face.positions, face.indices[at + 1]!), a), subtract3(vectorAt(face.positions, face.indices[at + 2]!), a));
};

const unitOrUp = (vector: Vec3): Vec3 => {
    const size = length3(vector);
    return size > 0 ? scale3(vector, 1 / size) : [0, 0, 1];
};

const meanNormal = (face: UvFace): Vec3 => {
    let sum: Vec3 = [0, 0, 0];
    if (face.normals !== undefined) {
        for (let at = 0; at < pointCount(face); at++) {
            sum = add3(sum, vectorAt(face.normals, at));
        }
    } else {
        for (let at = 0; at + 2 < face.indices.length; at += CORNERS) {
            sum = add3(sum, triangleNormal(face, at));
        }
    }
    return unitOrUp(sum);
};

const isFlat = (face: UvFace): boolean => {
    const mean = meanNormal(face);
    const normals = face.normals;
    if (normals !== undefined) {
        return Array.from({ length: pointCount(face) }, (_, at) => vectorAt(normals, at)).every(normal => dot3(normal, mean) >= FLAT_COSINE * length3(normal));
    }
    const triangles = Array.from({ length: Math.floor(face.indices.length / CORNERS) }, (_, at) => triangleNormal(face, at * CORNERS));
    return triangles.every(normal => length3(normal) === 0 || dot3(normal, mean) >= FLAT_COSINE * length3(normal));
};

const flat = (pairs: readonly (readonly [number, number])[]): number[] => pairs.flatMap(([u, v]) => [u, v]);

/**
 * Model-unit texture coordinates of a planar projection along the frame's Z axis, as seen from its
 * positive side: u along X, v down the image, so along minus Y.
 */
export const planarUvs = (face: UvFace, axes: FrameAxes): number[] =>
    flat(localPoints(face, axes).map(([x, y]) => [x, -y]));

const boxSideOf = (axes: FrameAxes, facing: Vec3): [axis: number, side: number] => {
    const normal = vectorToLocal(axes, facing);
    const sizes = normal.map(Math.abs);
    const axis = sizes.indexOf(Math.max(...sizes));
    return [axis, normal[axis]! < 0 ? -1 : 1];
};

const boxUvOf = ([x, y, z]: Vec3, axis: number, side: number): [number, number] => {
    if (axis === 0) {
        return [side * y, -z];
    }
    return axis === 1 ? [-side * x, -z] : [side * x, -y];
};

/**
 * Model-unit texture coordinates of a box projection: the whole face takes the frame axis its mean
 * normal is closest to, and is projected along it as seen from outside, with up along the frame's
 * Z axis on the four sides and along its Y axis on top and bottom, so no image is mirrored.
 */
export const boxUvs = (face: UvFace, axes: FrameAxes): number[] => {
    const [axis, side] = boxSideOf(axes, meanNormal(face));
    return flat(localPoints(face, axes).map(point => boxUvOf(point, axis, side)));
};

const neighboursOf = (face: UvFace): [Int32Array, Int32Array] => {
    const sideEnds: number[] = [];
    for (let at = 0; at + 2 < face.indices.length; at += CORNERS) {
        for (let corner = 0; corner < CORNERS; corner++) {
            sideEnds.push(face.indices[at + corner]!, face.indices[at + (corner + 1) % CORNERS]!);
        }
    }
    return compressedLists(pointCount(face), sideEnds, at => sideEnds[at % 2 === 0 ? at + 1 : at - 1]!);
};

const unwrappedTurns = (face: UvFace, turns: readonly number[]): number[] => {
    const [start, neighbours] = neighboursOf(face);
    const unwrapped = turns.slice();
    const seen = new Array<boolean>(turns.length).fill(false);
    for (let first = 0; first < turns.length; first++) {
        if (seen[first]) {
            continue;
        }
        seen[first] = true;
        const queue = [first];
        for (let head = 0; head < queue.length; head++) {
            const from = queue[head]!;
            for (let slot = start[from]!; slot < start[from + 1]!; slot++) {
                const to = neighbours[slot]!;
                if (!seen[to]) {
                    seen[to] = true;
                    unwrapped[to] = turns[to]! + FULL_TURN * Math.round((unwrapped[from]! - turns[to]!) / FULL_TURN);
                    queue.push(to);
                }
            }
        }
    }
    return unwrapped;
};

const mean = (values: readonly number[]): number => values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Model-unit texture coordinates of a cylindrical projection about the frame's Z axis: u runs round
 * the axis as the arc length at the face's mean distance from it, so it is exact on a cylinder about
 * that axis, and v down the axis. The angle is unwrapped across the face's triangles, so a face that
 * crosses the half turn behind the X axis gets no seam inside it; a face closing all the way round
 * shares points across its seam only when the caller split them there.
 */
export const cylindricalUvs = (face: UvFace, axes: FrameAxes): number[] => {
    const points = localPoints(face, axes);
    const radius = mean(points.map(([x, y]) => Math.hypot(x, y)));
    const turns = unwrappedTurns(face, points.map(([x, y]) => Math.atan2(y, x)));
    return flat(points.map(([, , z], at) => [turns[at]! * radius, -z]));
};

/**
 * Model-unit texture coordinates of a spherical projection about the frame's origin, with its Z
 * axis as the poles: u is the longitude and v the latitude, both as arc lengths at the face's mean
 * distance from the origin, so the scale is exact along the equator of a sphere about it.
 */
export const sphericalUvs = (face: UvFace, axes: FrameAxes): number[] => {
    const points = localPoints(face, axes);
    const radius = mean(points.map(point => length3(point)));
    const turns = unwrappedTurns(face, points.map(([x, y]) => Math.atan2(y, x)));
    return flat(points.map(([x, y, z], at) => [turns[at]! * radius, -Math.atan2(z, Math.hypot(x, y)) * radius]));
};

const surfaceScales = (face: UvFace, up: Vec3): UvScales => {
    const uvs = face.uvs!;
    let area = 0;
    let u = 0;
    let v = 0;
    let facing = 0;
    let rise = 0;
    for (let at = 0; at + 2 < face.indices.length; at += CORNERS) {
        const [a, b, c] = [face.indices[at]!, face.indices[at + 1]!, face.indices[at + 2]!];
        const normal = triangleNormal(face, at);
        const triangle = length3(normal) / 2;
        const directions = uvDirections(face.positions, uvs, [a, b, c]);
        if (directions === undefined || !(triangle > NO_AREA)) {
            continue;
        }
        const [alongU, alongV] = directions;
        const spanV = length3(alongV);
        area += triangle;
        u += length3(alongU) * triangle;
        v += spanV * triangle;
        rise += spanV > 0 ? dot3(alongV, up) / spanV * triangle : 0;
        facing += dot3(cross3(alongU, alongV), face.normals === undefined ? normal : vectorAt(face.normals, a)) < 0 ? -triangle : triangle;
    }
    return area > 0 ? { u: u / area, v: v / area, mirrored: facing < 0, upsideDown: rise < -LEVEL_COSINE * area } : { u: 1, v: 1, mirrored: false, upsideDown: false };
};

/**
 * The face's own texture coordinates, its surface parameters as the kernel meshes them, scaled to
 * model units: each by the mean length a unit of it spans across the face, weighted by area, so
 * they are exact on a plane and round a cylinder and close where the parameters bunch up. v runs
 * down the image, u is turned round where the parameters would show the image mirrored from the
 * side the normals face, or the triangles where the face has none, and the image is turned a half turn where it would hang upside down
 * against the frame's Z axis, so it stands as a box projection stands it on the sides.
 */
export const worldScaledSurfaceUvs = (face: UvFace, axes: FrameAxes): number[] => {
    const uvs = face.uvs!;
    const scales = surfaceScales(face, axes.z);
    const turn = scales.upsideDown ? -1 : 1;
    const across = (scales.mirrored ? -scales.u : scales.u) * turn;
    const down = scales.v * turn;
    return Array.from({ length: pointCount(face) * UV_SIZE }, (_, at) => at % UV_SIZE === 0 ? uvs[at]! * across : -uvs[at]! * down);
};

const hasUvs = (face: UvFace): boolean => face.uvs !== undefined && face.uvs.length === pointCount(face) * UV_SIZE;

const mirroredAcrossYz = (values: ArrayLike<number>): number[] => Array.from(values, (value, at) => at % CORNERS === 0 ? 0 - value : value);

/**
 * The face as its right-handed twin holds it, for a model whose numbers are in a left-handed system:
 * points and normals mirrored across the YZ plane, as a file written from the model holds them, and
 * each triangle wound the other way, so the twin still faces out. Coordinates laid on the twin read
 * the right way round where the model is shown left-handed.
 */
export const rightHandedTwin = (face: UvFace): UvFace => ({
    positions: mirroredAcrossYz(face.positions),
    indices: Array.from(face.indices, (_, at) => face.indices[at - at % CORNERS + (CORNERS - at % CORNERS) % CORNERS]!),
    normals: face.normals === undefined ? undefined : mirroredAcrossYz(face.normals),
    uvs: face.uvs,
});

/**
 * The frame as the right-handed twin of a left-handed model holds it: its origin, normal and
 * direction mirrored across the YZ plane, as `rightHandedTwin` mirrors the faces.
 */
export const rightHandedTwinFrame = (frame: Inputs.Base.Frame): Inputs.Base.Frame => {
    const [origin, normal, direction] = [frame.origin, frame.normal, frame.direction].map(mirroredAcrossYz) as [Vec3, Vec3, Vec3];
    return { origin, normal, direction };
};

/**
 * The axes a frame lays coordinates along: the frame squared, or its right-handed twin where the
 * model's numbers are in a left-handed system. Gives the name of the part that cannot be squared
 * instead, as `squareFrame` does.
 */
export const layingAxesOf = (frame: Inputs.Base.Frame, leftHanded: boolean): FrameAxes | "normal" | "direction" => {
    const { origin, normal, direction } = leftHanded ? rightHandedTwinFrame(frame) : frame;
    return squareFrame(origin, normal, direction);
};

const mappedOnFace = (face: UvFace, mapping: UvMapping, axes: FrameAxes): number[] => {
    switch (mapping) {
        case "planar":
            return planarUvs(face, axes);
        case "cylindrical":
            return cylindricalUvs(face, axes);
        case "spherical":
            return sphericalUvs(face, axes);
        case "surface":
            return hasUvs(face) ? worldScaledSurfaceUvs(face, axes) : boxUvs(face, axes);
        case "uv":
            return hasUvs(face) ? Array.from(face.uvs!) : boxUvs(face, axes);
        case "auto":
            return !hasUvs(face) || isFlat(face) ? boxUvs(face, axes) : worldScaledSurfaceUvs(face, axes);
        default:
            return boxUvs(face, axes);
    }
};

/**
 * Model-unit texture coordinates of one face by a mapping. `auto` projects a flat face as `box`
 * does, so grain agrees from face to face, and scales a curved face's own parameters as `surface`
 * does; `triplanar`, which a renderer blends without coordinates, and `unwrap`, which takes the
 * faces of a shape together, give the `box` ones; `uv` keeps the face's own. A face without its own
 * coordinates takes `box` where `surface` or `uv` would read them. With `leftHanded` they are laid
 * on the face's right-handed twin, along the axes `layingAxesOf` gives for it.
 */
export const mappedUvs = (face: UvFace, mapping: UvMapping, axes: FrameAxes, leftHanded = false): number[] =>
    mappedOnFace(leftHanded ? rightHandedTwin(face) : face, mapping, axes);

const spreadToCorners = (face: UvFace, uvs: ArrayLike<number>): Float64Array => {
    const corners = new Float64Array(face.indices.length * UV_SIZE);
    for (let corner = 0; corner < face.indices.length; corner++) {
        corners[corner * UV_SIZE] = uvs[face.indices[corner]! * UV_SIZE]!;
        corners[corner * UV_SIZE + 1] = uvs[face.indices[corner]! * UV_SIZE + 1]!;
    }
    return corners;
};

const boxCornerUvs = (face: UvFace, axes: FrameAxes): Float64Array => {
    const points = localPoints(face, axes);
    const corners = new Float64Array(face.indices.length * UV_SIZE);
    for (let at = 0; at + 2 < face.indices.length; at += CORNERS) {
        const [axis, side] = boxSideOf(axes, unitOrUp(triangleNormal(face, at)));
        for (let corner = at; corner < at + CORNERS; corner++) {
            corners.set(boxUvOf(points[face.indices[corner]!]!, axis, side), corner * UV_SIZE);
        }
    }
    return corners;
};

const wrappedCornerUvs = (face: UvFace, axes: FrameAxes, spherical: boolean): Float64Array => {
    const points = localPoints(face, axes);
    const radius = mean(points.map(point => spherical ? length3(point) : Math.hypot(point[0], point[1])));
    const corners = new Float64Array(face.indices.length * UV_SIZE);
    for (let at = 0; at + 2 < face.indices.length; at += CORNERS) {
        const triangle = [0, 1, 2].map(corner => points[face.indices[at + corner]!]!);
        const onAxis = triangle.map(([x, y]) => !(Math.hypot(x, y) > ON_AXIS * radius));
        const turns = triangle.map(([x, y]) => Math.atan2(y, x));
        const around = turns.filter((_, corner) => !onAxis[corner]);
        const crossesCut = around.length > 0 && Math.max(...around) - Math.min(...around) > Math.PI;
        const kept = turns.map(turn => crossesCut && turn < 0 ? turn + FULL_TURN : turn);
        const axisTurn = mean(kept.filter((_, corner) => !onAxis[corner]));
        triangle.forEach(([x, y, z], corner) => {
            corners[(at + corner) * UV_SIZE] = (onAxis[corner] ? axisTurn : kept[corner]!) * radius;
            corners[(at + corner) * UV_SIZE + 1] = spherical ? -Math.atan2(z, Math.hypot(x, y)) * radius : -z;
        });
    }
    return corners;
};

const cornersOnMesh = (face: UvFace, mapping: UvMapping, axes: FrameAxes): Float64Array => {
    switch (mapping) {
        case "planar":
        case "surface":
        case "uv":
            return spreadToCorners(face, mappedOnFace(face, mapping, axes));
        case "cylindrical":
            return wrappedCornerUvs(face, axes, false);
        case "spherical":
            return wrappedCornerUvs(face, axes, true);
        default:
            return boxCornerUvs(face, axes);
    }
};

/**
 * Corner coordinates laid on a left-handed model's right-handed twin, put back in the order of the
 * model's own corners: the twin winds each triangle the other way, so its second and third corners
 * are the model's third and second.
 */
export const twinCornersBack = (corners: ArrayLike<number>): Float64Array => {
    const back = new Float64Array(corners.length);
    for (let corner = 0; corner * UV_SIZE < corners.length; corner++) {
        const twin = corner - corner % CORNERS + (CORNERS - corner % CORNERS) % CORNERS;
        back[corner * UV_SIZE] = corners[twin * UV_SIZE]!;
        back[corner * UV_SIZE + 1] = corners[twin * UV_SIZE + 1]!;
    }
    return back;
};

/**
 * Model-unit texture coordinates of a whole mesh, such as a solid's, two for each corner of each
 * triangle in the mesh's order, so a point can take different ones in different triangles. `box`,
 * `auto`, `triplanar` and `unwrap` project each triangle along the frame axis its own normal is closest to.
 * `cylindrical` and `spherical` measure as `cylindricalUvs` and `sphericalUvs` do, at the mesh's
 * mean distance, and cut the image on the half-plane behind the frame's X axis: the corners of a
 * triangle across it that lie below the X axis are taken a turn on, and a corner on the frame's Z
 * axis takes the mean turn of its triangle's other corners. `planar`, `surface` and `uv` give each
 * corner its point's coordinates, the last two read from the mesh's own. With `leftHanded` they are
 * laid on the mesh's right-handed twin, along the axes `layingAxesOf` gives for it, and put back in
 * the order of the mesh's own corners.
 */
export const cornerUvs = (face: UvFace, mapping: UvMapping, axes: FrameAxes, leftHanded = false): Float64Array =>
    leftHanded ? twinCornersBack(cornersOnMesh(rightHandedTwin(face), mapping, axes)) : cornersOnMesh(face, mapping, axes);

/**
 * Texture coordinates placed for an image: model-unit coordinates turned by `rotation` degrees, so
 * the image turns counterclockwise seen from the side the face is looked at from, moved by `offset`
 * (right and up, in model units along the turned image), then divided by the image's `size`, so
 * one copy of the image covers `size` on the face.
 */
export const placedUvs = (uvs: ArrayLike<number>, placement: UvPlacement): number[] => {
    const turn = radiansOf(placement.rotation);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const [width, height] = placement.size;
    const [right, up] = placement.offset;
    return Array.from({ length: uvs.length }, (_, at) => {
        const pair = at - at % UV_SIZE;
        const u = uvs[pair]!;
        const v = uvs[pair + 1]!;
        return at % UV_SIZE === 0 ? (cos * u - sin * v - right) / width : (sin * u + cos * v + up) / height;
    });
};
