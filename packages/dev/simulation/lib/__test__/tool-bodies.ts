import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { along, base, crossed, distanceOf, gapOf, summed, times } from "../kinematics/geometry";
import type { FlatTriangle, SeenBody } from "./tool-bodies-types";

export const FROM_THE_FLANGE: Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };

const meshesOf = (body: Simulation.ShapeBody, { frame: parent, scale = 1 }: Simulation.LinkShape): Base.IndexedMesh[] => (body.type === "mesh" ? [] : body.frames ?? [FROM_THE_FLANGE]).map(child => {
    const frame = base.frame.frameToWorld({ child, parent });
    const { positions, ...mesh } = body.type === "revolved" ? base.mesh.revolve({ ...body, frame }) : base.mesh.extrude({ ...body as Simulation.ExtrudedBody, frame });
    return { ...mesh, positions: positions.map((part, at) => parent.origin[at % 3]! + (part - parent.origin[at % 3]!) * scale) };
});

export const bodiesOf = ({ links = [] }: Simulation.Mechanism, link?: string): Simulation.ShapeBody[] =>
    links.filter(({ name }) => link === undefined || name === link).flatMap(({ shape }) => shape?.bodies ?? []);

export const meshesOfTool = ({ links = [] }: Simulation.Mechanism, link?: string): Base.IndexedMesh[] =>
    links.filter(({ name }) => link === undefined || name === link).flatMap(({ shape }) => (shape?.bodies ?? []).flatMap(body => meshesOf(body, shape!)));

export const boundsOf = (mechanism: Simulation.Mechanism, link?: string): Base.BoundingBox =>
    base.point.boundingBoxOfPoints({ points: meshesOfTool(mechanism, link).flatMap(({ positions }) => Array.from({ length: positions.length / 3 }, (_, at): Base.Point3 => [positions[at * 3]!, positions[at * 3 + 1]!, positions[at * 3 + 2]!])) });

const cornersOf = ({ positions, indices }: Base.IndexedMesh): string[] => indices.map(corner => positions.slice(corner * 3, corner * 3 + 3).map(length => length.toFixed(6)).join(" "));

export const openEdgesOf = (mesh: Base.IndexedMesh): string[] => {
    const corners = cornersOf(mesh);
    const edges = corners.map((corner, at) => [corner, corners[at % 3 === 2 ? at - 2 : at + 1]!] as const).filter(([from, to]) => from !== to);
    const known = new Set(edges.map(([from, to]) => `${from} > ${to}`));
    return edges.filter(([from, to]) => !known.has(`${to} > ${from}`)).map(edge => edge.join(" > "));
};

export const volumeOf = (mechanism: Simulation.Mechanism): number =>
    meshesOfTool(mechanism).reduce((sum, mesh) => sum + base.mesh.signedVolume({ mesh: base.mesh.fromIndexed({ mesh }) }), 0);

const PULLED_IN = 0.1;
const SAME_DIRECTION = 1e4;

const trianglesOf = ({ positions, indices }: Base.IndexedMesh): FlatTriangle[] => {
    const corner = (index: number): Base.Point3 => [positions[index * 3]!, positions[index * 3 + 1]!, positions[index * 3 + 2]!];
    return Array.from({ length: indices.length / 3 }, (_, at): FlatTriangle["corners"] => [corner(indices[at * 3]!), corner(indices[at * 3 + 1]!), corner(indices[at * 3 + 2]!)]).flatMap(corners => {
        const [first, second, third] = corners;
        const normal = base.vector.normalized({ vector: crossed(gapOf(second, first), gapOf(third, first)) }) as Base.Vector3 | undefined;
        return normal === undefined ? [] : [{ corners, normal, offset: along(normal, first) }];
    });
};

const byDirection = (triangles: readonly FlatTriangle[]): Map<string, FlatTriangle[]> => {
    const known = new Map<string, FlatTriangle[]>();
    triangles.forEach(triangle => {
        const direction = triangle.normal.map(part => Math.round(part * SAME_DIRECTION) + 0).join(" ");
        known.set(direction, [...known.get(direction) ?? [], triangle]);
    });
    return known;
};

const samplesOf = ({ corners }: FlatTriangle): Base.Point3[] => {
    const center = times(corners.reduce(summed), 1 / 3);
    return [center, ...corners.map(corner => summed(corner, times(gapOf(center, corner), PULLED_IN)))];
};

const isWithin = (point: Base.Point3, { corners, normal }: FlatTriangle): boolean =>
    corners.every((corner, at) => along(crossed(gapOf(corners[(at + 1) % 3]!, corner), gapOf(point, corner)), normal) > 0);

export const sharedPlanesOf = ({ links = [] }: Simulation.Mechanism): string[] => {
    const seen = links.flatMap(({ name, shape }) => (shape?.bodies ?? []).flatMap((body, at) => meshesOf(body, shape!).map((indexed): SeenBody => {
        const mesh = base.mesh.fromIndexed({ mesh: indexed });
        return { name: `${name} ${at}`, look: `${body.color} ${body.metallic} ${body.roughness}`, mesh, bounds: base.point.boundingBoxOfPoints({ points: mesh.flat() }), directions: byDirection(trianglesOf(indexed)) };
    })));
    const near = Math.max(...seen.map(({ bounds }) => distanceOf(bounds.min, bounds.max))) * 1e-5;
    const areTouching = (first: Base.BoundingBox, second: Base.BoundingBox): boolean => [0, 1, 2].every(axis => first.min[axis]! <= second.max[axis]! + near && second.min[axis]! <= first.max[axis]! + near);
    const isSeen = (point: Base.Point3, { normal }: FlatTriangle): boolean => {
        const before = summed(point, times(normal, 10 * near));
        return !seen.some(({ bounds, mesh }) => areTouching(bounds, { ...bounds, min: before, max: before }) && base.mesh.isPointInside({ mesh, point: before }));
    };
    const areOne = (first: FlatTriangle, second: FlatTriangle): boolean => Math.abs(first.offset - second.offset) < near
        && [...samplesOf(first).filter(point => isWithin(point, second)), ...samplesOf(second).filter(point => isWithin(point, first))].some(point => isSeen(point, first));
    return seen.flatMap((first, at) => seen.slice(at + 1)
        .filter(second => first.look !== second.look && areTouching(first.bounds, second.bounds) && [...first.directions].some(([direction, own]) => second.directions.get(direction)?.some(other => own.some(triangle => areOne(triangle, other))) === true))
        .map(second => `${first.name} and ${second.name}`));
};
