export interface ReadTextureInfo {
    index: number;
    texCoord?: number;
    scale?: number;
    strength?: number;
}

export interface ReadGltf {
    asset: { version: string; generator?: string };
    extensionsUsed?: string[];
    extensionsRequired?: string[];
    scene?: number;
    scenes?: { nodes: number[] }[];
    nodes?: { name?: string; mesh?: number; matrix?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }[];
    meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices: number; material: number; extensions?: Record<string, { mappings: { material: number; variants: number[] }[] }> }[] }[];
    materials?: {
        name?: string;
        pbrMetallicRoughness: { baseColorFactor: number[]; metallicFactor: number; roughnessFactor: number; baseColorTexture?: ReadTextureInfo; metallicRoughnessTexture?: ReadTextureInfo };
        normalTexture?: ReadTextureInfo;
        occlusionTexture?: ReadTextureInfo;
        emissiveTexture?: ReadTextureInfo;
        emissiveFactor?: number[];
        alphaMode?: string;
        extensions?: Record<string, Record<string, number>>;
    }[];
    textures?: { sampler: number; source?: number; extensions?: Record<string, { source: number }> }[];
    images?: { bufferView: number; mimeType: string; name?: string }[];
    samplers?: { magFilter: number; minFilter: number; wrapS: number; wrapT: number }[];
    accessors?: { bufferView: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] }[];
    bufferViews?: { buffer: number; byteOffset: number; byteLength: number; target?: number }[];
    buffers?: { byteLength: number }[];
    extensions?: Record<string, unknown>;
}

export interface ReadGlb {
    json: ReadGltf;
    binary: Uint8Array;
    header: { magic: number; version: number; length: number };
    binaryChunkType: number | undefined;
}
