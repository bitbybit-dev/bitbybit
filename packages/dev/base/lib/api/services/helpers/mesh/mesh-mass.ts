import type { Base } from "../../../inputs/base-inputs";
import { movedPoint, transposed } from "../geometry/matrices";
import { LINEAR_COLUMN_STARTS } from "../geometry/matrices.constants";
import { add3, average3, cross3, dot3, scale3, subtract3, vectorAt, weightedAverage3 } from "../geometry/vectors";
import type { Moments } from "./mesh-mass-types";

const CORNERS = 3;
const TETRAHEDRA_PER_PARALLELEPIPED = 6;
const CORNERS_OF_A_TETRAHEDRON = 4;
const SHARE_OF_SQUARES = 20;
const FLAT = 1e-12;

const NO_INERTIA: Base.InertiaTensor = { xx: 0, yy: 0, zz: 0, xy: 0, xz: 0, yz: 0 };

const momentsAbout = (origin: Base.Point3, positions: ArrayLike<number>, indices: ArrayLike<number>): Moments => {
    let [volume, size] = [0, 0];
    let first: Base.Vector3 = [0, 0, 0];
    const second = { ...NO_INERTIA };
    for (let at = 0; at + CORNERS <= indices.length; at += CORNERS) {
        const [a, b, c] = [subtract3(vectorAt(positions, indices[at]!), origin), subtract3(vectorAt(positions, indices[at + 1]!), origin), subtract3(vectorAt(positions, indices[at + 2]!), origin)];
        const own = dot3(a, cross3(b, c)) / TETRAHEDRA_PER_PARALLELEPIPED;
        const sum = add3(add3(a, b), c);
        const squares = (i: 0 | 1 | 2, j: 0 | 1 | 2): number => own / SHARE_OF_SQUARES * (a[i] * a[j] + b[i] * b[j] + c[i] * c[j] + sum[i] * sum[j]);
        volume += own;
        size += Math.abs(own);
        first = add3(first, scale3(sum, own / CORNERS_OF_A_TETRAHEDRON));
        second.xx += squares(0, 0);
        second.yy += squares(1, 1);
        second.zz += squares(2, 2);
        second.xy += squares(0, 1);
        second.xz += squares(0, 2);
        second.yz += squares(1, 2);
    }
    return { volume, size, first, second };
};

export const massPropertiesOf = (positions: ArrayLike<number>, indices: ArrayLike<number>, density: number): Base.MassProperties => {
    const middle = positions.length === 0 ? [0, 0, 0] as Base.Point3 : average3(Array.from({ length: positions.length / CORNERS }, (_, at) => vectorAt(positions, at)));
    const { volume: signed, size, first, second } = momentsAbout(middle, positions, indices);
    if (!(Math.abs(signed) > FLAT * size)) {
        return { volume: 0, mass: 0, center: middle, inertia: { ...NO_INERTIA } };
    }
    const offset = scale3(first, 1 / signed);
    const mass = Math.abs(signed) * density;
    const spread = (sum: number, i: 0 | 1 | 2, j: 0 | 1 | 2): number => mass * (sum / signed - offset[i] * offset[j]);
    const [x, y, z] = [spread(second.xx, 0, 0), spread(second.yy, 1, 1), spread(second.zz, 2, 2)];
    return {
        volume: Math.abs(signed), mass, center: add3(middle, offset),
        inertia: { xx: y + z, yy: x + z, zz: x + y, xy: -spread(second.xy, 0, 1), xz: -spread(second.xz, 0, 2), yz: -spread(second.yz, 1, 2) },
    };
};

const rowsOf = ({ xx, yy, zz, xy, xz, yz }: Base.InertiaTensor): [Base.Vector3, Base.Vector3, Base.Vector3] => [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];

const tensorOf = (entry: (row: 0 | 1 | 2, column: 0 | 1 | 2) => number): Base.InertiaTensor =>
    ({ xx: entry(0, 0), yy: entry(1, 1), zz: entry(2, 2), xy: entry(0, 1), xz: entry(0, 2), yz: entry(1, 2) });

export const movedMassProperties = ({ volume, mass, center, inertia }: Base.MassProperties, matrix: Base.TransformMatrix): Base.MassProperties => {
    const axes = transposed(LINEAR_COLUMN_STARTS.map(start => matrix.slice(start, start + CORNERS))) as [Base.Vector3, Base.Vector3, Base.Vector3];
    const rows = rowsOf(inertia);
    const pulled = axes.map(axis => rows.map(row => dot3(row, axis)) as Base.Vector3) as [Base.Vector3, Base.Vector3, Base.Vector3];
    return { volume, mass, center: movedPoint(matrix, center), inertia: tensorOf((row, column) => dot3(axes[row], pulled[column])) };
};

export const joinedMassProperties = (bodies: readonly Base.MassProperties[]): Base.MassProperties => {
    const mass = bodies.reduce((sum, body) => sum + body.mass, 0);
    const centers = bodies.map(body => body.center);
    const center = mass > 0 ? weightedAverage3(centers, bodies.map(body => body.mass)) : average3(centers);
    const entry = (row: 0 | 1 | 2, column: 0 | 1 | 2): number => bodies.reduce((sum, body) => {
        const away = subtract3(body.center, center);
        return sum + rowsOf(body.inertia)[row][column] + body.mass * ((row === column ? dot3(away, away) : 0) - away[row] * away[column]);
    }, 0);
    return { volume: bodies.reduce((sum, body) => sum + body.volume, 0), mass, center, inertia: tensorOf(entry) };
};
