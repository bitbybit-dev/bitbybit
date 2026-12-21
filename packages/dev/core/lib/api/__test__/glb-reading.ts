import type { ReadGlb, ReadGltf } from "./glb-reading-types";

const GLB_HEADER_SIZE = 12;
const CHUNK_HEADER_SIZE = 8;
const COMPONENT_SIZES: Readonly<Record<number, number>> = { 5123: 2, 5125: 4, 5126: 4 };
const TYPE_SIZES: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function readGlb(bytes: Uint8Array): ReadGlb {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const jsonLength = view.getUint32(GLB_HEADER_SIZE, true);
    const jsonStart = GLB_HEADER_SIZE + CHUNK_HEADER_SIZE;
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(jsonStart, jsonStart + jsonLength))) as ReadGltf;
    const binaryAt = jsonStart + jsonLength;
    const binary = binaryAt < bytes.length ? bytes.subarray(binaryAt + CHUNK_HEADER_SIZE, binaryAt + CHUNK_HEADER_SIZE + view.getUint32(binaryAt, true)) : new Uint8Array(0);
    return { json, binary, header: { magic: view.getUint32(0, true), version: view.getUint32(4, true), length: view.getUint32(8, true) }, binaryChunkType: binaryAt < bytes.length ? view.getUint32(binaryAt + 4, true) : undefined };
}

export function viewBytes(glb: ReadGlb, bufferView: number): Uint8Array {
    const view = glb.json.bufferViews![bufferView]!;
    return glb.binary.subarray(view.byteOffset, view.byteOffset + view.byteLength);
}

export function accessorValues(glb: ReadGlb, accessor: number): number[] {
    const { bufferView, componentType, count, type } = glb.json.accessors![accessor]!;
    const bytes = viewBytes(glb, bufferView);
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = COMPONENT_SIZES[componentType]!;
    return Array.from({ length: count * TYPE_SIZES[type]! }, (_, index) => componentType === 5126
        ? data.getFloat32(index * size, true)
        : componentType === 5123 ? data.getUint16(index * size, true) : data.getUint32(index * size, true));
}
