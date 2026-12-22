import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { unitOf } from "../geometry/frame-axes";
import { checkedFlag, checkedPoint, checkedPoints, checkedWhole, checkedWithin } from "../geometry/input-checks";
import { newellNormal } from "../geometry/triangulation";
import { uniqueVectors } from "../geometry/vector-grid";
import { add3, dot3, polar2, scale3, subtract3 } from "../geometry/vectors";
import { counted } from "../text/wording";
import { cageOfParts, checkedCage, copiedCage } from "./cage";
import { boxNetUvs, cylinderUvs, planeGridUvs, sphereUvs, torusUvs } from "./shape-uvs";
import { COORDINATES_3D, HALF, LEAST_AROUND_SPANS, LEAST_FACE_CORNERS, MAX_AROUND_SPANS, MAX_CAGE_POINTS, MAX_SPANS } from "./subd.constants";
import type { BoxSizes, BoxSpans, RowsShape, SubdCage, SubdUvs } from "./subd-types";

type Point3 = Inputs.Base.Point3;

const FULL_TURN = 2 * Math.PI;
const AXES: readonly (keyof BoxSizes)[] = ["width", "height", "length"];
const SPANS: readonly (keyof BoxSpans)[] = ["widthSpans", "heightSpans", "lengthSpans"];

const checkedSize = (value: unknown, property: string): number => checkedWithin(value, property, { above: 0 });

const OPEN_GRID: readonly [boolean, boolean] = [false, false];
const CLOSED_AROUND: readonly [boolean, boolean] = [false, true];
const CLOSED_GRID: readonly [boolean, boolean] = [true, true];

export const subdCage = (cage: unknown): SubdCage => copiedCage(cage as SubdCage, checkedCage(cage, ""));

const gridFaces = (rows: number, columns: number, closed: readonly [boolean, boolean], flipped: boolean): number[][] => {
    const faces: number[][] = [];
    const faceRows = closed[0] ? rows : rows - 1;
    const faceColumns = closed[1] ? columns : columns - 1;
    for (let row = 0; row < faceRows; row++) {
        const nextRow = (row + 1) % rows;
        for (let column = 0; column < faceColumns; column++) {
            const nextColumn = (column + 1) % columns;
            const [a, b, c, d] = [row * columns + column, nextRow * columns + column, nextRow * columns + nextColumn, row * columns + nextColumn];
            faces.push(flipped ? [a, d, c, b] : [a, b, c, d]);
        }
    }
    return faces;
};

const boxLattice = (spans: readonly number[]): [Point3[], Map<string, number>] => {
    const points: Point3[] = [];
    const index = new Map<string, number>();
    for (let i = 0; i <= spans[0]!; i++) {
        for (let j = 0; j <= spans[1]!; j++) {
            for (let k = 0; k <= spans[2]!; k++) {
                const onSide = i === 0 || i === spans[0] || j === 0 || j === spans[1] || k === 0 || k === spans[2];
                if (onSide) {
                    index.set(`${i},${j},${k}`, points.length);
                    points.push([i, j, k]);
                }
            }
        }
    }
    return [points, index];
};

const boxSideFaces = (spans: readonly number[], index: ReadonlyMap<string, number>, axis: number, far: boolean): number[][] => {
    const across = (axis + 1) % COORDINATES_3D;
    const along = (axis + 2) % COORDINATES_3D;
    const at = (b: number, c: number): number => {
        const cell = [0, 0, 0];
        cell[axis] = far ? spans[axis]! : 0;
        cell[across] = b;
        cell[along] = c;
        return index.get(cell.join(","))!;
    };
    const faces: number[][] = [];
    for (let b = 0; b < spans[across]!; b++) {
        for (let c = 0; c < spans[along]!; c++) {
            const loop = [at(b, c), at(b + 1, c), at(b + 1, c + 1), at(b, c + 1)];
            faces.push(far ? loop : loop.reverse());
        }
    }
    return faces;
};

const boxParts = (spans: readonly number[]): [Point3[], number[][], number[]] => {
    const [lattice, index] = boxLattice(spans);
    const sides = [0, 1, 2].flatMap((axis) => [false, true].map((far) => boxSideFaces(spans, index, axis, far)));
    return [lattice, sides.flat(), sides.flatMap((faces, side) => faces.map(() => side))];
};

const withUvsWhen = (cage: SubdCage, asked: boolean, uvsOf: () => SubdUvs): SubdCage => (asked ? { ...cage, uvs: uvsOf() } : cage);

export const subdBox = (center: Point3, sizes: BoxSizes, spans: BoxSpans, withUvs = false): SubdCage => {
    const origin = checkedPoint(center, "center");
    const size = AXES.map((axis) => checkedSize(sizes[axis], axis));
    const counts = SPANS.map((name) => checkedWhole(spans[name], name, 1, MAX_SPANS));
    const [lattice, faces, sides] = boxParts(counts);
    const points = lattice.map((cell) => add3(origin, [0, 1, 2].map((axis) => (cell[axis]! / counts[axis]! - HALF) * size[axis]!) as Point3));
    return withUvsWhen(cageOfParts(points, faces), withUvs, () => boxNetUvs(lattice, faces, sides, counts));
};

export const subdPlane = (center: Point3, width: number, length: number, widthSpans: number, lengthSpans: number, withUvs = false): SubdCage => {
    const origin = checkedPoint(center, "center");
    const sizes = [checkedSize(width, "width"), checkedSize(length, "length")];
    const counts = [checkedWhole(widthSpans, "widthSpans", 1, MAX_SPANS), checkedWhole(lengthSpans, "lengthSpans", 1, MAX_SPANS)];
    const points: Point3[] = [];
    for (let i = 0; i <= counts[0]!; i++) {
        for (let k = 0; k <= counts[1]!; k++) {
            points.push(add3(origin, [(i / counts[0]! - HALF) * sizes[0]!, 0, (k / counts[1]! - HALF) * sizes[1]!]));
        }
    }
    return withUvsWhen(cageOfParts(points, gridFaces(counts[0]! + 1, counts[1]! + 1, OPEN_GRID, true)), withUvs, () => planeGridUvs(counts[0]!, counts[1]!));
};

const checkedRows = (rows: unknown, shape: RowsShape): Point3[][] => {
    const { name, row, whole } = shape;
    if (!Array.isArray(rows) || rows.length < shape.leastRows) {
        const held = Array.isArray(rows) ? rows.length : 0;
        throw new InputError(`\`${name}\` holds ${counted(held, row)}; ${whole} needs at least ${shape.leastRows}${shape.rowsNote}.`, name);
    }
    const count = Array.isArray(rows[0]) ? rows[0].length : 0;
    if (count < shape.leastPoints || count * rows.length > MAX_CAGE_POINTS) {
        throw new InputError(`\`${name}[0]\` holds ${counted(count, "point")}; a ${row} holds at least ${shape.leastPoints}${shape.pointsNote}, and all ${row}s together at most ${MAX_CAGE_POINTS}.`, name);
    }
    rows.forEach((points: unknown, at) => {
        if (!Array.isArray(points) || points.length !== count) {
            throw new InputError(`\`${name}[${at}]\` holds ${counted(Array.isArray(points) ? points.length : 0, "point")}; every ${row} holds as many as the first, ${count}.`, name);
        }
        checkedPoints(points, name, `${name}[${at}]`);
    });
    return rows as Point3[][];
};

const RINGS: RowsShape = { name: "rings", row: "ring", whole: "a tube", leastRows: 2, leastPoints: LEAST_FACE_CORNERS, rowsNote: "", pointsNote: "" };

const gridShape = (closed: readonly [boolean, boolean]): RowsShape => ({
    name: "grid",
    row: "row",
    whole: "a grid",
    leastRows: closed[0] ? LEAST_AROUND_SPANS : 2,
    leastPoints: closed[1] ? LEAST_AROUND_SPANS : 2,
    rowsNote: closed[0] ? " when `closedU` joins its last row to its first" : "",
    pointsNote: closed[1] ? " when `closedV` joins its last column to its first" : "",
});

const advanceOf = (first: readonly Point3[], second: readonly Point3[]): Point3 => first.reduce<Point3>((sum, point, at) => add3(sum, subtract3(second[at]!, point)), [0, 0, 0]);

const ringsParts = (rings: readonly (readonly Point3[])[], capStart: boolean, capEnd: boolean): [Point3[], number[][]] => {
    const count = rings[0]!.length;
    const points = rings.flatMap((ring) => ring.map((point) => [point[0], point[1], point[2]] as Point3));
    const faces = gridFaces(rings.length, count, CLOSED_AROUND, false);
    const firstLoop = Array.from({ length: count }, (_, slot) => slot);
    if (capStart) {
        faces.push(firstLoop);
    }
    if (capEnd) {
        faces.push(firstLoop.map((slot) => (rings.length - 1) * count + slot).reverse());
    }
    const flat = Float64Array.from(rings[0]!.flat());
    const turnsAlong = dot3(newellNormal(flat, firstLoop), advanceOf(rings[0]!, rings[1]!)) > 0;
    return [points, turnsAlong ? faces.map((face) => [...face].reverse()) : faces];
};

export const subdFromRings = (rings: unknown, capStart: boolean, capEnd: boolean): SubdCage => {
    const [points, faces] = ringsParts(checkedRows(rings, RINGS), capStart, capEnd);
    return subdCage(cageOfParts(points, faces));
};

export const subdFromGrid = (grid: unknown, closedU: unknown, closedV: unknown): SubdCage => {
    const closed: [boolean, boolean] = [checkedFlag(closedU, "closedU"), checkedFlag(closedV, "closedV")];
    const rows = checkedRows(grid, gridShape(closed));
    return cageOfParts(rows.flat(), gridFaces(rows.length, rows[0]!.length, closed, false));
};

export const subdCylinder = (center: Point3, radius: number, height: number, aroundSpans: number, heightSpans: number, capped: boolean, withUvs = false): SubdCage => {
    const origin = checkedPoint(center, "center");
    checkedSize(radius, "radius");
    checkedSize(height, "height");
    const around = checkedWhole(aroundSpans, "aroundSpans", LEAST_AROUND_SPANS, MAX_AROUND_SPANS);
    const levels = checkedWhole(heightSpans, "heightSpans", 1, MAX_SPANS);
    const rings = Array.from({ length: levels + 1 }, (_, level) => Array.from({ length: around }, (_, slot) => {
        const [x, z] = polar2(radius, (FULL_TURN * slot) / around);
        return add3(origin, [x, (height * level) / levels, z]);
    }));
    const [points, faces] = ringsParts(rings, capped, capped);
    return withUvsWhen(cageOfParts(points, faces), withUvs, () => cylinderUvs(faces, around, levels, capped));
};

export const subdSphere = (center: Point3, radius: number, spans: number, withUvs = false): SubdCage => {
    const origin = checkedPoint(center, "center");
    checkedSize(radius, "radius");
    const count = checkedWhole(spans, "spans", 1, MAX_SPANS);
    const [lattice, faces] = boxParts([count, count, count]);
    const points = lattice.map((cell) => add3(origin, scale3(unitOf(cell.map((value) => value / count - HALF) as Point3)!, radius)));
    return withUvsWhen(cageOfParts(points, faces), withUvs, () => sphereUvs(points, faces, origin));
};

export const subdTorus = (center: Point3, majorRadius: number, minorRadius: number, majorSpans: number, minorSpans: number, withUvs = false): SubdCage => {
    const origin = checkedPoint(center, "center");
    checkedSize(majorRadius, "majorRadius");
    checkedSize(minorRadius, "minorRadius");
    if (minorRadius >= majorRadius) {
        throw new InputError(`\`minorRadius\` is ${minorRadius}, not less than \`majorRadius\`, ${majorRadius}; the tube would pass through the middle.`, "minorRadius");
    }
    const around = checkedWhole(majorSpans, "majorSpans", LEAST_AROUND_SPANS, MAX_AROUND_SPANS);
    const across = checkedWhole(minorSpans, "minorSpans", LEAST_AROUND_SPANS, MAX_AROUND_SPANS);
    const points: Point3[] = [];
    for (let major = 0; major < around; major++) {
        for (let minor = 0; minor < across; minor++) {
            const [out, up] = polar2(minorRadius, (FULL_TURN * minor) / across);
            const [x, z] = polar2(majorRadius + out, (FULL_TURN * major) / around);
            points.push(add3(origin, [x, up, z]));
        }
    }
    const faces = gridFaces(around, across, CLOSED_GRID, true);
    return withUvsWhen(cageOfParts(points, faces), withUvs, () => torusUvs(faces, around, across));
};

const checkedIndexedMesh = (mesh: unknown): [Point3[], number[][]] => {
    if (mesh === null || typeof mesh !== "object" || Array.isArray(mesh)) {
        throw new InputError("`mesh` is not an indexed mesh: an object with `positions` and `indices`.", "mesh");
    }
    const { positions, indices } = mesh as Record<string, unknown>;
    if (!Array.isArray(positions) || positions.length % COORDINATES_3D !== 0 || !positions.every((value: unknown) => typeof value === "number" && Number.isFinite(value))) {
        throw new InputError("`mesh.positions` is not a list of finite numbers, three for each point.", "mesh");
    }
    if (!Array.isArray(indices) || indices.length === 0 || indices.length % LEAST_FACE_CORNERS !== 0) {
        throw new InputError("`mesh.indices` is not a list of point numbers, three for each triangle.", "mesh");
    }
    const points = Array.from({ length: positions.length / COORDINATES_3D }, (_, at) => positions.slice(at * COORDINATES_3D, (at + 1) * COORDINATES_3D) as Point3);
    const faces = Array.from({ length: indices.length / LEAST_FACE_CORNERS }, (_, at) => indices.slice(at * LEAST_FACE_CORNERS, (at + 1) * LEAST_FACE_CORNERS) as number[]);
    return [points, faces];
};

export const subdFromIndexedMesh = (mesh: unknown): SubdCage => {
    const [points, faces] = checkedIndexedMesh(mesh);
    const parts = { points, faces };
    checkedCage(parts, "mesh.");
    return cageOfParts(points, faces);
};

const checkedPolygons = (polygons: unknown): Point3[][] => {
    if (!Array.isArray(polygons) || polygons.length === 0) {
        throw new InputError("`polygons` holds no polygons; a cage needs at least one.", "polygons");
    }
    polygons.forEach((polygon: unknown, at) => {
        if (!Array.isArray(polygon) || polygon.length < LEAST_FACE_CORNERS) {
            throw new InputError(`\`polygons[${at}]\` holds ${counted(Array.isArray(polygon) ? polygon.length : 0, "point")}; a face needs at least ${LEAST_FACE_CORNERS}.`, "polygons");
        }
        checkedPoints(polygon, "polygons", `polygons[${at}]`);
    });
    return polygons as Point3[][];
};

export const subdFromPolygons = (polygons: unknown, tolerance: number): SubdCage => {
    const given = checkedPolygons(polygons);
    checkedSize(tolerance, "tolerance");
    const { kept, indexes } = uniqueVectors(given.flat(), tolerance);
    let next = 0;
    const faces = given.map((polygon) => polygon.map(() => indexes[next++]!));
    const points = kept.map((point) => [point[0]!, point[1]!, point[2]!] as Point3);
    checkedCage({ points, faces }, "polygons.");
    return cageOfParts(points, faces);
};
