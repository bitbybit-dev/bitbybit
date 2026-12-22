import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { axesAlong, squareFrame, unitOf } from "../geometry/frame-axes";
import type { FrameAxes } from "../geometry/frame-axes";
import { checkedNumber, checkedWhole } from "../geometry/input-checks";
import { add3, between3, cross3, scale3, subtract3, vectorAt } from "../geometry/vectors";
import { counted } from "../text/wording";
import { checkedCage } from "./cage";
import { checkedIdList, cornerQuadId, cornerQuadOf } from "./ids";
import { checkedForLimit, limitMeshOf, limitPositionsOf, uvLimitOf } from "./limit";
import { HALF, LAST_QUAD_CORNER, MAX_ADDRESSES, MAX_GRID_COUNT, QUAD_CORNER_PLACES, QUAD_CORNERS } from "./subd.constants";
import { cornerCountOf, faceCountOf, slotOf } from "./topology";
import type { CheckedCage, FaceQuad, LimitMesh, LocatedQuad, SubdividedPoints, SurfaceAddress } from "./subd-types";

type Point2 = Inputs.Base.Point2;
type Point3 = Inputs.Base.Point3;
type Vector3 = Inputs.Base.Vector3;

const FALLBACK_NORMAL: Vector3 = [0, 0, 1];

const faceQuadOf = (checked: CheckedCage, address: unknown, name: string, property: string): FaceQuad => {
    if (address === null || typeof address !== "object" || Array.isArray(address)) {
        throw new InputError(`\`${name}\` is not a surface address: an object with \`face\`, \`u\` and \`v\`.`, property);
    }
    const fields = address as Record<string, unknown>;
    const id = fields["face"];
    const u = checkedNumber(fields["u"], property, 0, 1, `${name}.u`);
    const v = checkedNumber(fields["v"], property, 0, 1, `${name}.v`);
    const { topology } = checked.level;
    const face = typeof id === "string" ? checked.faceIndex.get(id) : undefined;
    if (face !== undefined) {
        const corners = cornerCountOf(topology, face);
        if (corners !== QUAD_CORNERS) {
            throw new InputError(`\`${name}.face\` is "${String(id)}", a face of ${counted(corners, "point")}; address one of its corner quads, "${cornerQuadId(String(id), 0)}" to "${cornerQuadId(String(id), corners - 1)}".`, property);
        }
        return { face, u, v, fromLevel: 0 };
    }
    const corner = typeof id === "string" ? cornerQuadOf(id, checked.faceIndex, (at) => cornerCountOf(topology, at)) : undefined;
    if (corner === undefined) {
        throw new InputError(`\`${name}.face\` is ${typeof id === "string" ? `"${id}"` : String(id)}, which names no face of the cage and no corner quad of one.`, property);
    }
    return { face: topology.faceStart[corner[0]]! + corner[1], u, v, fromLevel: 1 };
};

const cornerOf = (u: number, v: number): number => {
    if (u < HALF) {
        return v < HALF ? 0 : LAST_QUAD_CORNER;
    }
    return v < HALF ? 1 : 2;
};

const childParameters = (corner: number, u: number, v: number): [number, number] => {
    const parameters: readonly [number, number][] = [[u, v], [v, 1 - u], [1 - u, 1 - v], [1 - v, u]];
    const [s, t] = parameters[corner]!;
    return [2 * s, 2 * t];
};

const childDirection = (corner: number, along: readonly [number, number]): [number, number] => {
    const [a, b] = along;
    const turned: readonly [number, number][] = [[a, b], [b, -a], [-a, -b], [-b, a]];
    return turned[corner]!;
};

const locatedQuad = (quad: FaceQuad, cageFaceStart: Int32Array, levels: number): LocatedQuad => {
    let { face, u, v } = quad;
    let alongU: [number, number] = [1, 0];
    for (let level = quad.fromLevel; level < levels; level++) {
        const corner = cornerOf(u, v);
        face = (level === 0 ? cageFaceStart[face]! : face * QUAD_CORNERS) + corner;
        [u, v] = childParameters(corner, u, v);
        alongU = childDirection(corner, alongU);
    }
    return { face, u, v, alongU };
};

const quadCorners = (mesh: SubdividedPoints, face: number, values: Float64Array): [Point3, Point3, Point3, Point3] => {
    const corners = mesh.level.topology.faceCorners;
    const at = face * QUAD_CORNERS;
    return [vectorAt(values, corners[at]!), vectorAt(values, corners[at + 1]!), vectorAt(values, corners[at + 2]!), vectorAt(values, corners[at + LAST_QUAD_CORNER]!)];
};

const bilinear = (corners: readonly [Point3, Point3, Point3, Point3], u: number, v: number): Point3 => between3(between3(corners[0], corners[1], u), between3(corners[LAST_QUAD_CORNER], corners[2], u), v);

const pointOnQuad = (mesh: SubdividedPoints, located: LocatedQuad): Point3 => bilinear(quadCorners(mesh, located.face, mesh.positions), located.u, located.v);

const axesOnQuad = (mesh: LimitMesh, located: LocatedQuad): FrameAxes => {
    const [p0, p1, p2, p3] = quadCorners(mesh, located.face, mesh.positions);
    const { u, v, alongU } = located;
    const origin = bilinear([p0, p1, p2, p3], u, v);
    const alongS = between3(subtract3(p1, p0), subtract3(p2, p3), v);
    const alongT = between3(subtract3(p3, p0), subtract3(p2, p1), u);
    const normal = unitOf(bilinear(quadCorners(mesh, located.face, mesh.normals), u, v)) ?? unitOf(cross3(alongS, alongT)) ?? FALLBACK_NORMAL;
    const direction = add3(scale3(alongS, alongU[0]), scale3(alongT, alongU[1]));
    const axes = squareFrame(origin, normal, direction);
    return typeof axes === "string" ? axesAlong(origin, normal)! : axes;
};

const frameOfAxes = (axes: FrameAxes): Inputs.Base.Frame => ({ origin: axes.origin, normal: axes.z, direction: axes.x });

const checkedAddresses = (addresses: unknown): unknown[] => {
    if (!Array.isArray(addresses) || addresses.length > MAX_ADDRESSES) {
        throw new InputError(`\`addresses\` is not a list of at most ${MAX_ADDRESSES} surface addresses.`, "addresses");
    }
    return addresses;
};

const locatedAt = (checked: CheckedCage, address: unknown, levels: number): LocatedQuad => locatedQuad(faceQuadOf(checked, address, "address", "address"), checked.level.topology.faceStart, levels);

const locatedAll = (checked: CheckedCage, addresses: unknown, levels: number): LocatedQuad[] => checkedAddresses(addresses).map((address, at) => locatedQuad(faceQuadOf(checked, address, `addresses[${at}]`, "addresses"), checked.level.topology.faceStart, levels));

export const subdPointAt = (cage: unknown, address: unknown, levels: number): Point3 => {
    const checked = checkedForLimit(cage, levels);
    const located = locatedAt(checked, address, levels);
    return pointOnQuad(limitPositionsOf(checked, levels), located);
};

export const subdFrameAt = (cage: unknown, address: unknown, levels: number): Inputs.Base.Frame => {
    const checked = checkedForLimit(cage, levels);
    const located = locatedAt(checked, address, levels);
    return frameOfAxes(axesOnQuad(limitMeshOf(checked, levels), located));
};

export const subdPointsAt = (cage: unknown, addresses: unknown, levels: number): Point3[] => {
    const checked = checkedForLimit(cage, levels);
    const located = locatedAll(checked, addresses, levels);
    const limit = limitPositionsOf(checked, levels);
    return located.map((quad) => pointOnQuad(limit, quad));
};

export const subdUvsAt = (cage: unknown, addresses: unknown, levels: number): Point2[] => {
    const checked = checkedForLimit(cage, levels);
    const uvLimit = uvLimitOf(checked, levels);
    if (uvLimit === undefined) {
        throw new InputError("`cage.uvs` is left out, so the cage has no texture coordinates to read.", "cage");
    }
    const located = locatedAll(checked, addresses, levels);
    return located.map((quad) => {
        const [u, v] = pointOnQuad(uvLimit, quad);
        return [u, v];
    });
};

export const subdFramesAt = (cage: unknown, addresses: unknown, levels: number): Inputs.Base.Frame[] => {
    const checked = checkedForLimit(cage, levels);
    const located = locatedAll(checked, addresses, levels);
    const mesh = limitMeshOf(checked, levels);
    return located.map((quad) => frameOfAxes(axesOnQuad(mesh, quad)));
};

const pointQuadOf = (checked: CheckedCage, point: number): FaceQuad => {
    const { topology } = checked.level;
    const face = topology.pointFaces[topology.pointFaceStart[point]!]!;
    const slot = slotOf(topology, face, point);
    if (cornerCountOf(topology, face) !== QUAD_CORNERS) {
        return { face: topology.faceStart[face]! + slot, u: 0, v: 0, fromLevel: 1 };
    }
    const [u, v] = QUAD_CORNER_PLACES[slot]!;
    return { face, u, v, fromLevel: 0 };
};

export const subdFramesAtPoints = (cage: unknown, ids: unknown, levels: number): Inputs.Base.Frame[] => {
    const checked = checkedForLimit(cage, levels);
    const points = checkedIdList(ids, checked.pointIndex, "point", "ids", "ids");
    const mesh = limitMeshOf(checked, levels);
    return points.map((point) => frameOfAxes(axesOnQuad(mesh, locatedQuad(pointQuadOf(checked, point), checked.level.topology.faceStart, levels))));
};

const gridOn = (face: string, count: number): SurfaceAddress[] => {
    const addresses: SurfaceAddress[] = [];
    for (let i = 0; i < count; i++) {
        for (let j = 0; j < count; j++) {
            addresses.push({ face, u: (i + HALF) / count, v: (j + HALF) / count });
        }
    }
    return addresses;
};

export const subdAddressesOnGrid = (cage: unknown, faces: unknown, count: number): SurfaceAddress[] => {
    const checked = checkedCage(cage, "cage.");
    checkedWhole(count, "count", 1, MAX_GRID_COUNT);
    const { topology } = checked.level;
    const chosen = faces === undefined ? Array.from({ length: faceCountOf(topology) }, (_, face) => face) : checkedIdList(faces, checked.faceIndex, "face", "faces", "faces");
    const quads = chosen.flatMap((face) => {
        const id = checked.faceIds[face]!;
        const corners = cornerCountOf(topology, face);
        return corners === QUAD_CORNERS ? [id] : Array.from({ length: corners }, (_, corner) => cornerQuadId(id, corner));
    });
    if (quads.length * count * count > MAX_ADDRESSES) {
        throw new InputError(`\`count\` is ${count}, which makes ${quads.length * count * count} addresses on these faces; at most ${MAX_ADDRESSES} are made, so choose a lower count or fewer faces.`, "count");
    }
    return quads.flatMap((quad) => gridOn(quad, count));
};
