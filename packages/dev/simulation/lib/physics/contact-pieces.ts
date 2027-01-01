import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { along, base, distanceOf, gapOf, summed } from "../kinematics/geometry";
import { bodyMeshes } from "../mechanisms/body-meshes";
import { OWN_FRAME, TRIPLE } from "../mechanisms/mechanisms.constants";
import type { BoxPiece, ContactPiece, RoundForm, ShapeFacts } from "./physics-types";
import { BOX_CORNERS, HALF_SECTION, MOST_CORNERS, SAME_SHARE, SHARP_SHARE } from "./physics.constants";

type Point = Base.Point3;
type Body = Simulation.ShapeBody;
type LinkShape = Simulation.LinkShape;

const { frame: frames, mesh, point: points, transforms } = base;

export const cornersOf = ({ positions }: Base.IndexedMesh): Point[] =>
    Array.from({ length: positions.length / TRIPLE }, (_, at) => [positions[at * TRIPLE]!, positions[at * TRIPLE + 1]!, positions[at * TRIPLE + 2]!]);

const boxOf = (corners: readonly Point[]): BoxPiece | undefined => {
    const [first, ...others] = corners;
    if (first === undefined || corners.length !== BOX_CORNERS) {
        return undefined;
    }
    const center = points.averagePoint({ points: [...corners] });
    const size = distanceOf(first, center);
    const ways = others.map(corner => gapOf(corner, first));
    const isSquare = (one: Base.Vector3, other: Base.Vector3): boolean => Math.abs(along(one, other)) <= SAME_SHARE * size * size;
    const isThere = (place: Point): boolean => corners.some(corner => distanceOf(corner, place) <= SAME_SHARE * size);
    for (const [at, a] of ways.entries()) {
        for (const b of ways.slice(at + 1).filter(way => isSquare(a, way))) {
            const c = ways.find(way => way !== a && way !== b && isSquare(a, way) && isSquare(b, way));
            if (c !== undefined && [summed(a, b), summed(a, c), summed(b, c), summed(summed(a, b), c)].every(way => isThere(summed(first, way)))) {
                return { kind: "box", center, sides: [a, b, c] };
            }
        }
    }
    return undefined;
};

const hullAround = (around: Point[]): Base.IndexedMesh => mesh.convexHull({ points: around, mostCorners: MOST_CORNERS });

const wrapped = (around: Point[]): ContactPiece | undefined => {
    const hull = hullAround(around);
    if (hull.indices.length === 0) {
        return undefined;
    }
    const corners = cornersOf(hull);
    return { form: boxOf(corners) ?? { kind: "hull", corners }, mesh: hull };
};

const isSharp = (rounding: number | undefined, size: number): boolean => (rounding ?? 0) <= SHARP_SHARE * size;

const sharpCorners = (body: Body): Point[] | undefined => {
    if (body.type !== "extruded" || (body.twist ?? 0) !== 0 || body.scales !== undefined) {
        return undefined;
    }
    const { outline, depth, rounding, cornerRadius } = body;
    const { min, max } = points.boundingBoxOfPoints({ points: outline.map(([x, y]): Point => [x, y, 0]) });
    const size = Math.min(max[0] - min[0], max[1] - min[1], depth);
    return isSharp(rounding, size) && isSharp(cornerRadius, size) ? [0, depth].flatMap(up => outline.map(([x, y]): Point => [x, y, up])) : undefined;
};

const roundForm = (body: Body): RoundForm | undefined => {
    if (body.type !== "revolved" || body.profile.length !== HALF_SECTION) {
        return undefined;
    }
    const { profile, rounding = 0 } = body;
    const radius = Math.max(...profile.map(([out]) => out));
    const [low, high] = [Math.min(...profile.map(([, up]) => up)), Math.max(...profile.map(([, up]) => up))];
    const isFull = [[0, low], [radius, low], [radius, high], [0, high]].every(([out, up]) => profile.some(([x, y]) => x === out && y === up));
    const height = high - low;
    if (!isFull || !(radius > 0) || !(height > 0)) {
        return undefined;
    }
    if (isSharp(rounding, Math.min(radius, height))) {
        return { kind: "cylinder", ends: [[0, 0, low], [0, 0, high]], radius };
    }
    if (rounding < radius * (1 - SAME_SHARE) || height < 2 * radius * (1 - SAME_SHARE)) {
        return undefined;
    }
    return height <= 2 * radius * (1 + SAME_SHARE) ? { kind: "ball", center: [0, 0, (low + high) / 2], radius } : { kind: "capsule", ends: [[0, 0, low + radius], [0, 0, high - radius]], radius };
};

const placedRound = (form: RoundForm, placed: (place: Point) => Point, scale: number): RoundForm => {
    const radius = form.radius * scale;
    return form.kind === "ball" ? { ...form, center: placed(form.center), radius } : { ...form, ends: [placed(form.ends[0]), placed(form.ends[1])], radius };
};

const weightOf = (own: Base.IndexedMesh): Base.MassProperties => {
    const weighed = mesh.isClosed({ mesh: own }) ? mesh.massProperties({ mesh: own }) : undefined;
    return weighed !== undefined && weighed.mass > 0 ? weighed : mesh.massProperties({ mesh: hullAround(cornersOf(own)) });
};

const inShape = ({ scale = 1, mirrored = false, frame }: LinkShape): Base.TransformMatrixes => [
    ...(scale === 1 && !mirrored ? [] : transforms.scaleXYZ({ scaleXyz: [scale, mirrored ? -scale : scale, scale] })), ...frames.toMatrix({ frame }),
];

const factsOfBody = (body: Body, place: Base.Frame, shape: LinkShape): ShapeFacts => {
    const transformation = [...frames.toMatrix({ frame: place }), ...inShape(shape)];
    const [own] = bodyMeshes([{ ...body, frames: [OWN_FRAME] }]);
    const shown = mesh.transformMesh({ mesh: own!, transformation });
    const placed = (point: Point): Point => points.transformPoint({ point, transformation });
    const round = roundForm(body);
    const piece = round === undefined ? wrapped(sharpCorners(body)?.map(placed) ?? cornersOf(shown)) : { form: placedRound(round, placed, shape.scale ?? 1), mesh: shown };
    return { pieces: piece === undefined ? [] : [piece], weighed: weightOf(shown) };
};

export const factsTogether = (facts: readonly ShapeFacts[]): ShapeFacts => ({ pieces: facts.flatMap(({ pieces }) => pieces), weighed: mesh.joinMassProperties({ properties: facts.map(({ weighed }) => weighed) }) });

export const factsOfBodies = (bodies: readonly Body[], shape: LinkShape): ShapeFacts => factsTogether(bodies.flatMap(body => (body.frames ?? [OWN_FRAME]).map(place => factsOfBody(body, place, shape))));

export const factsOfMeshes = (meshes: readonly Base.IndexedMesh[], shape: LinkShape): ShapeFacts => {
    const placed = meshes.map(({ positions, indices }) => mesh.transformMesh({ mesh: { positions, indices }, transformation: inShape(shape) }));
    const piece = wrapped(placed.flatMap(cornersOf));
    return { pieces: piece === undefined ? [] : [piece], weighed: mesh.joinMassProperties({ properties: placed.map(weightOf) }) };
};
