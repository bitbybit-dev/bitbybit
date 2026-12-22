import type * as Manifold3D from "manifold-3d";
import { creasedVertices } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-normals";
import type * as Inputs from "../inputs";

const POSITION_SIZE = 3;
const WITH_NORMALS = 6;
const UV_SIZE = 2;
const WITH_UVS = WITH_NORMALS + UV_SIZE;

function copyNumbers(from: ArrayLike<number>, start: number, count: number, into: Float32Array, at: number): void {
    for (let i = 0; i < count; i++) {
        into[at + i] = from[start + i]!;
    }
}

export function positionsOf(mesh: Pick<Manifold3D.Mesh, "numProp" | "vertProperties">): Float32Array {
    if (mesh.numProp === POSITION_SIZE) {
        return mesh.vertProperties;
    }
    const count = mesh.vertProperties.length / mesh.numProp;
    const positions = new Float32Array(count * POSITION_SIZE);
    for (let vertex = 0; vertex < count; vertex++) {
        copyNumbers(mesh.vertProperties, vertex * mesh.numProp, POSITION_SIZE, positions, vertex * POSITION_SIZE);
    }
    return positions;
}

type CreasingMesh = Pick<Manifold3D.Mesh, "numProp" | "vertProperties" | "triVerts"> & Partial<Pick<Manifold3D.Mesh, "mergeFromVert" | "mergeToVert">>;

function weldedCorners(mesh: CreasingMesh): Uint32Array {
    if (mesh.mergeFromVert === undefined || mesh.mergeToVert === undefined || mesh.mergeFromVert.length === 0) {
        return mesh.triVerts;
    }
    const target = Uint32Array.from({ length: mesh.vertProperties.length / mesh.numProp }, (_, vertex) => vertex);
    mesh.mergeFromVert.forEach((from, at) => {
        target[from] = mesh.mergeToVert![at]!;
    });
    return mesh.triVerts.map((vertex) => target[vertex]!);
}

export function creasedMeshData(mesh: CreasingMesh, minSharpAngle: number): Pick<Inputs.Manifold.DecomposedManifoldMeshDto, "numProp" | "vertProperties" | "triVerts"> {
    const creased = creasedVertices(positionsOf(mesh), weldedCorners(mesh), minSharpAngle);
    const numProp = Math.max(mesh.numProp, WITH_NORMALS);
    const propertyOf: number[] = [];
    const normalOf: number[] = [];
    const madeFor: number[][] = Array.from({ length: creased.sources.length }, () => []);
    const triVerts = new Uint32Array(mesh.triVerts.length);
    for (let corner = 0; corner < mesh.triVerts.length; corner++) {
        const property = mesh.triVerts[corner]!;
        const vertex = creased.indices[corner]!;
        const reuse = madeFor[vertex]!.find((made) => propertyOf[made] === property);
        if (reuse !== undefined) {
            triVerts[corner] = reuse;
            continue;
        }
        triVerts[corner] = propertyOf.length;
        madeFor[vertex]!.push(propertyOf.length);
        propertyOf.push(property);
        normalOf.push(vertex);
    }
    const vertProperties = new Float32Array(propertyOf.length * numProp);
    propertyOf.forEach((property, made) => {
        const from = property * mesh.numProp;
        const to = made * numProp;
        copyNumbers(mesh.vertProperties, from, POSITION_SIZE, vertProperties, to);
        copyNumbers(creased.normals, normalOf[made]! * POSITION_SIZE, POSITION_SIZE, vertProperties, to + POSITION_SIZE);
        copyNumbers(mesh.vertProperties, from + WITH_NORMALS, mesh.numProp - WITH_NORMALS, vertProperties, to + WITH_NORMALS);
    });
    return { numProp, vertProperties, triVerts };
}

export function runsOf(mesh: Pick<Manifold3D.Mesh, "runIndex" | "runOriginalID" | "runTransform" | "faceID">): Pick<Manifold3D.Mesh, "runIndex" | "runOriginalID" | "runTransform" | "faceID"> {
    return { runIndex: mesh.runIndex, runOriginalID: mesh.runOriginalID, runTransform: mesh.runTransform, faceID: mesh.faceID };
}

export function uvsOf(mesh: Pick<Manifold3D.Mesh, "numProp" | "vertProperties">): number[] | undefined {
    if (mesh.numProp < WITH_UVS) {
        return undefined;
    }
    const count = mesh.vertProperties.length / mesh.numProp;
    const uvs = new Array<number>(count * UV_SIZE);
    for (let vertex = 0; vertex < count; vertex++) {
        uvs[vertex * UV_SIZE] = mesh.vertProperties[vertex * mesh.numProp + WITH_NORMALS]!;
        uvs[vertex * UV_SIZE + 1] = mesh.vertProperties[vertex * mesh.numProp + WITH_NORMALS + 1]!;
    }
    return uvs;
}

export function meshDataWithUvs(positions: ArrayLike<number>, normals: ArrayLike<number>, uvs: ArrayLike<number>, indices: ArrayLike<number>): Pick<Manifold3D.Mesh, "numProp" | "vertProperties" | "triVerts"> {
    const count = positions.length / POSITION_SIZE;
    const vertProperties = new Float32Array(count * WITH_UVS);
    for (let vertex = 0; vertex < count; vertex++) {
        for (let axis = 0; axis < POSITION_SIZE; axis++) {
            vertProperties[vertex * WITH_UVS + axis] = positions[vertex * POSITION_SIZE + axis]!;
            vertProperties[vertex * WITH_UVS + POSITION_SIZE + axis] = normals[vertex * POSITION_SIZE + axis]!;
        }
        vertProperties[vertex * WITH_UVS + WITH_NORMALS] = uvs[vertex * UV_SIZE]!;
        vertProperties[vertex * WITH_UVS + WITH_NORMALS + 1] = uvs[vertex * UV_SIZE + 1]!;
    }
    return { numProp: WITH_UVS, vertProperties, triVerts: Uint32Array.from(indices) };
}
