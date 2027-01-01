import type { Base } from "../../../inputs/base-inputs";
import { unitOf } from "../geometry/frame-axes";
import { linearDeterminant, movedPositions, normalMatrixOf, turnedVector } from "../geometry/matrices";
import { POSITION_SIZE } from "../geometry/matrices.constants";

const TRIANGLE = 3;

export function movedTriangles(matrix: Base.TransformMatrix, triangles: readonly number[]): number[] {
    return linearDeterminant(matrix) < 0 ? triangles.map((_, at) => triangles[at - at % TRIANGLE + (TRIANGLE - at % TRIANGLE) % TRIANGLE]!) : [...triangles];
}

export function movedNormals(matrix: Base.TransformMatrix, normals: ArrayLike<number>): number[] {
    const turn = normalMatrixOf(matrix);
    return Array.from({ length: normals.length / POSITION_SIZE }, (_, at) => {
        const normal: Base.Vector3 = [normals[at * POSITION_SIZE]!, normals[at * POSITION_SIZE + 1]!, normals[at * POSITION_SIZE + 2]!];
        return unitOf(turnedVector(turn, normal)) ?? normal;
    }).flat();
}

export function joinedMesh(meshes: readonly Base.IndexedMesh[]): Base.IndexedMesh {
    const joined: Base.IndexedMesh = { positions: [], indices: [] };
    const extras = (["normals", "uvs"] as const).filter(name => meshes.length > 0 && meshes.every(mesh => mesh[name] !== undefined));
    extras.forEach(name => { joined[name] = []; });
    meshes.forEach(mesh => {
        const first = joined.positions.length / POSITION_SIZE;
        mesh.positions.forEach(along => { joined.positions.push(along); });
        mesh.indices.forEach(index => { joined.indices.push(first + index); });
        extras.forEach(name => { mesh[name]!.forEach(value => { joined[name]!.push(value); }); });
    });
    return joined;
}

export function movedMesh(matrix: Base.TransformMatrix, { positions, indices, normals, ...rest }: Base.IndexedMesh): Base.IndexedMesh {
    return {
        ...rest, positions: Array.from(movedPositions(matrix, positions)), indices: movedTriangles(matrix, indices),
        ...(normals === undefined ? {} : { normals: movedNormals(matrix, normals) }),
    };
}
