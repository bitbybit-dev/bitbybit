import type { Base } from "../../../inputs/base-inputs";
import { InputError, isFiniteNumber, isRecord } from "../../../kernel-calls";
import { isTriple } from "../geometry/frame-axes";
import type { MeshArrays, TriangleTree } from "../helper-types";

const POINT_SIZE = 3;
const TRIANGLE_CORNERS = 3;
const INERTIA_ENTRIES: readonly (keyof Base.InertiaTensor)[] = ["xx", "yy", "zz", "xy", "xz", "yz"];
const UV_SIZE = 2;

export function checkedIndexed(mesh: unknown, property: string, shown = property): MeshArrays {
    const { positions, indices } = (typeof mesh === "object" && mesh !== null ? mesh : {}) as Partial<Record<"positions" | "indices", unknown>>;
    if (!Array.isArray(positions) || positions.length % POINT_SIZE !== 0 || !positions.every(Number.isFinite)) {
        throw new InputError(`\`${shown}\` does not hold \`positions\` as finite numbers, three for each point.`, property);
    }
    const pointCount = positions.length / POINT_SIZE;
    if (!Array.isArray(indices) || indices.length % TRIANGLE_CORNERS !== 0 || !indices.every(index => Number.isInteger(index) && index >= 0 && index < pointCount)) {
        throw new InputError(`\`${shown}\` does not hold \`indices\` as point numbers from 0 to one less than its point count, three for each triangle.`, property);
    }
    return { positions: positions as number[], indices: indices as number[] };
}

export const indexedOf = (mesh: unknown): MeshArrays => checkedIndexed(mesh, "mesh");

export function checkedNormals(normals: unknown, positions: readonly number[]): number[] | undefined {
    if (normals !== undefined && (!Array.isArray(normals) || normals.length !== positions.length || !normals.every(Number.isFinite))) {
        throw new InputError("`mesh` holds `normals` that are not finite numbers, three for each point.", "mesh");
    }
    return normals as number[] | undefined;
}

export function checkedUvs(uvs: unknown, positions: readonly number[]): number[] | undefined {
    if (uvs !== undefined && (!Array.isArray(uvs) || uvs.length !== positions.length / POINT_SIZE * UV_SIZE || !uvs.every(Number.isFinite))) {
        throw new InputError("`mesh` holds `uvs` that are not finite numbers, two for each point.", "mesh");
    }
    return uvs as number[] | undefined;
}

export function checkedPrepared(mesh: unknown, property: string): TriangleTree {
    const tree = (typeof mesh === "object" && mesh !== null ? mesh : {}) as Partial<TriangleTree>;
    if (![tree.corners, tree.boxes, tree.starts, tree.counts, tree.lefts, tree.rights].every(part => ArrayBuffer.isView(part))) {
        throw new InputError(`\`${property}\` is not a prepared mesh; make it with \`mesh.prepare\` first.`, property);
    }
    return tree as TriangleTree;
}

export const checkedMass = (given: unknown, property: string): Base.MassProperties => {
    const numbers = isRecord(given) && isRecord(given["inertia"]) ? [given["volume"], given["mass"], ...INERTIA_ENTRIES.map(entry => (given["inertia"] as Record<string, unknown>)[entry])] : [undefined];
    if (!numbers.every(isFiniteNumber) || !isTriple((given as Base.MassProperties).center)) {
        throw new InputError(`\`${property}\` must be mass properties as \`mesh.massProperties\` gives them: volume, mass, center and inertia.`, property);
    }
    return given as Base.MassProperties;
};

export const checkedMasses = (given: unknown, property: string): Base.MassProperties[] => {
    if (!Array.isArray(given) || given.length === 0) {
        throw new InputError(`\`${property}\` must hold the mass properties of one body at least.`, property);
    }
    return given.map((body, at) => checkedMass(body, `${property}[${at}]`));
};

export const cornersOf = (mesh: unknown, property: string): Base.Point3[] => {
    if (!Array.isArray(mesh) || !mesh.every(triangle => Array.isArray(triangle) && triangle.length === TRIANGLE_CORNERS && triangle.every(isTriple))) {
        throw new InputError(`\`${property}\` is not a list of triangles of three points each, every point three finite numbers.`, property);
    }
    return (mesh as Base.Mesh3).flat();
};
