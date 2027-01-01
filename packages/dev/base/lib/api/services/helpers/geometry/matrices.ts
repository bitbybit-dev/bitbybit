import type * as Inputs from "../../../inputs";
import { isFiniteNumber } from "../../../kernel-calls/unknown-values";
import type { EigenPair } from "../helper-types";
import {
    EIGEN_RESIDUE_SHARE, IDENTITY_MATRIX, LINEAR_COLUMN_STARTS, MATRIX_COLUMN, MATRIX_SIZE, MOST_EIGEN_SWEEPS, POSITION_SIZE, RIGID_TOLERANCE, SINGULAR_RATIO, TRANSLATION_START, W_AXIS,
} from "./matrices.constants";
import { dot3, length3 } from "./vectors";

type Vec3 = Inputs.Base.Vector3;

export const isTransformMatrix = (value: unknown): value is Inputs.Base.TransformMatrix =>
    Array.isArray(value) && value.length === MATRIX_SIZE && value.every(isFiniteNumber);

export const movedCoordinate = (matrix: readonly number[], x: number, y: number, z: number, axis: number): number =>
    matrix[axis]! * x + matrix[MATRIX_COLUMN + axis]! * y + matrix[2 * MATRIX_COLUMN + axis]! * z + matrix[TRANSLATION_START + axis]!;

export const movedPoint = (matrix: readonly number[], point: readonly number[]): Inputs.Base.Point3 => {
    const [x, y, z] = [point[0]!, point[1]!, point[2]!];
    return [movedCoordinate(matrix, x, y, z, 0), movedCoordinate(matrix, x, y, z, 1), movedCoordinate(matrix, x, y, z, 2)];
};

export const turnedVector = (matrix: readonly number[], vector: readonly number[]): Inputs.Base.Vector3 => {
    const [x, y, z] = [vector[0]!, vector[1]!, vector[2]!];
    const turned = (axis: number): number => matrix[axis]! * x + matrix[MATRIX_COLUMN + axis]! * y + matrix[2 * MATRIX_COLUMN + axis]! * z;
    return [turned(0), turned(1), turned(2)];
};

export const movedPositions = (matrix: readonly number[], positions: ArrayLike<number>): Float64Array => {
    const moved = new Float64Array(positions.length);
    for (let at = 0; at + POSITION_SIZE <= positions.length; at += POSITION_SIZE) {
        const [x, y, z] = [positions[at]!, positions[at + 1]!, positions[at + 2]!];
        moved[at] = movedCoordinate(matrix, x, y, z, 0);
        moved[at + 1] = movedCoordinate(matrix, x, y, z, 1);
        moved[at + 2] = movedCoordinate(matrix, x, y, z, 2);
    }
    return moved;
};

export const followedBy = (first: readonly number[], second: readonly number[]): Inputs.Base.TransformMatrix => {
    const product = Array.from({ length: MATRIX_SIZE }, (_, index) => {
        const row = index % MATRIX_COLUMN;
        const column = index - row;
        return second[row]! * first[column]! + second[MATRIX_COLUMN + row]! * first[column + 1]!
            + second[2 * MATRIX_COLUMN + row]! * first[column + 2]! + second[TRANSLATION_START + row]! * first[column + W_AXIS]!;
    });
    return product as Inputs.Base.TransformMatrix;
};

export const rigidInverse = (matrix: readonly number[]): Inputs.Base.TransformMatrix => {
    const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = matrix as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
    return [a, d, g, 0, b, e, h, 0, c, f, i, 0, -(a * x + b * y + c * z), -(d * x + e * y + f * z), -(g * x + h * y + i * z), 1];
};

export const affineInverse = (matrix: readonly number[]): Inputs.Base.TransformMatrix | undefined => {
    const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = matrix as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
    const columns = [[a, b, c], [d, e, f], [g, h, i]].map((column) => length3(column as Vec3));
    const determinant = linearDeterminant(matrix);
    if (!(Math.abs(determinant) > SINGULAR_RATIO * columns[0]! * columns[1]! * columns[2]!)) {
        return undefined;
    }
    const cofactors = [e * i - h * f, h * c - b * i, b * f - e * c, g * f - d * i, a * i - g * c, d * c - a * f, d * h - g * e, g * b - a * h, a * e - d * b].map((cofactor) => cofactor / determinant);
    const [p, q, r, s, t, u, v, w, k] = cofactors as [number, number, number, number, number, number, number, number, number];
    return [p, q, r, 0, s, t, u, 0, v, w, k, 0, -(p * x + s * y + v * z), -(q * x + t * y + w * z), -(r * x + u * y + k * z), 1];
};

export const linearDeterminant = (matrix: readonly number[]): number => {
    const [a, b, c, , d, e, f, , g, h, i] = matrix as [number, number, number, number, number, number, number, number, number, number, number];
    return a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
};

export const normalMatrixOf = (matrix: readonly number[]): Inputs.Base.TransformMatrix => {
    const [a, b, c, , d, e, f, , g, h, i] = matrix as [number, number, number, number, number, number, number, number, number, number, number];
    const sign = Math.sign(linearDeterminant(matrix)) || 1;
    return [
        sign * (e * i - f * h), sign * (f * g - d * i), sign * (d * h - e * g), 0,
        sign * (c * h - b * i), sign * (a * i - c * g), sign * (b * g - a * h), 0,
        sign * (b * f - c * e), sign * (c * d - a * f), sign * (a * e - b * d), 0,
        0, 0, 0, 1,
    ];
};

export const isRigidMatrix = (matrix: readonly number[], tolerance = RIGID_TOLERANCE): boolean => {
    const [x, y, z] = LINEAR_COLUMN_STARTS.map((start): Vec3 => [matrix[start]!, matrix[start + 1]!, matrix[start + 2]!]) as [Vec3, Vec3, Vec3];
    return [x, y, z].every((column) => Math.abs(length3(column) - 1) <= tolerance)
        && Math.abs(dot3(x, y)) <= tolerance && Math.abs(dot3(x, z)) <= tolerance && Math.abs(dot3(y, z)) <= tolerance
        && linearDeterminant(matrix) > 0;
};

export const composed = (matrices: readonly (readonly number[])[]): Inputs.Base.TransformMatrix =>
    matrices.reduce<Inputs.Base.TransformMatrix>((total, matrix) => followedBy(total, matrix), [...IDENTITY_MATRIX]);

export const transposed = <T>(rows: readonly (readonly T[])[]): T[][] => rows.length === 0 ? [] : rows[0]!.map((_, column) => rows.map(row => row[column]!));

export const symmetricEigen = (matrix: readonly (readonly number[])[]): EigenPair[] => {
    let a = matrix.map(row => [...row]);
    let v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const multiply = (p: number[][], q: number[][]): number[][] =>
        p.map((row, i) => q[0]!.map((_, j) => row.reduce((total, _unused, k) => total + p[i]![k]! * q[k]![j]!, 0)));
    const size = a.flat().reduce((total, entry) => total + entry * entry, 0);
    for (let sweep = 0; sweep < MOST_EIGEN_SWEEPS; sweep++) {
        const off = a[0]![1]! ** 2 + a[0]![2]! ** 2 + a[1]![2]! ** 2;
        if (off <= EIGEN_RESIDUE_SHARE * size) {
            break;
        }
        for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) {
            const apq = a[p]![q]!;
            if (apq === 0) {
                continue;
            }
            const theta = (a[q]![q]! - a[p]![p]!) / (2 * apq);
            const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
            const c = 1 / Math.sqrt(t * t + 1);
            const s = t * c;
            const rotation = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
            rotation[p]![p] = c;
            rotation[q]![q] = c;
            rotation[p]![q] = s;
            rotation[q]![p] = -s;
            a = multiply(transposed(rotation), multiply(a, rotation));
            v = multiply(v, rotation);
        }
    }
    return [0, 1, 2]
        .map(k => ({ value: a[k]![k]!, vector: [v[0]![k]!, v[1]![k]!, v[2]![k]!] as Vec3 }))
        .sort((first, second) => second.value - first.value);
};
