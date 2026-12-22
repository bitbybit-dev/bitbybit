import type { LookGroup } from "./draw-appearance";
import type { ImageDecal } from "./decal-text-types";

export interface GltfTextureInfo {
    index: number;
    texCoord?: number;
    scale?: number;
    strength?: number;
}

export interface GltfPbr {
    baseColorFactor: number[];
    metallicFactor: number;
    roughnessFactor: number;
    baseColorTexture?: GltfTextureInfo;
    metallicRoughnessTexture?: GltfTextureInfo;
}

export interface GltfMaterial {
    name: string;
    pbrMetallicRoughness: GltfPbr;
    normalTexture?: GltfTextureInfo;
    occlusionTexture?: GltfTextureInfo;
    emissiveTexture?: GltfTextureInfo;
    emissiveFactor?: number[];
    alphaMode?: "BLEND" | "MASK";
    extensions?: Record<string, object>;
}

export interface GltfVariantMapping {
    material: number;
    variants: number[];
}

export interface GltfVariantMappings {
    mappings: GltfVariantMapping[];
}

export interface GltfPrimitive {
    attributes: Record<string, number>;
    indices: number;
    material: number;
    extensions?: Record<string, GltfVariantMappings>;
}

export interface DressedGroup {
    group: LookGroup;
    dressings: LookGroup[];
}

export interface NamedDressing {
    group: LookGroup;
    name: string;
}

export interface PlacedDecal {
    place: string;
    first: ImageDecal;
    worn: (ImageDecal | undefined)[];
}

export interface GltfNodeOut {
    name: string;
    mesh?: number;
    matrix?: number[];
    rotation?: number[];
    scale?: number[];
    children?: number[];
}

export interface GltfAccessor {
    bufferView: number;
    componentType: number;
    count: number;
    type: "SCALAR" | "VEC2" | "VEC3" | "VEC4";
    min?: number[];
    max?: number[];
}

export interface GltfBufferView {
    buffer: number;
    byteOffset: number;
    byteLength: number;
    target?: number;
}

export interface GltfImageOut {
    bufferView: number;
    mimeType: string;
    name?: string;
}

export interface GltfTextureSource {
    source: number;
}

export interface GltfSamplerOut {
    magFilter: number;
    minFilter: number;
    wrapS: number;
    wrapT: number;
}

export interface GltfImageSource {
    source: number;
    extension: string | undefined;
}

export interface GltfTextureOut {
    sampler: number;
    source?: number;
    extensions?: Record<string, GltfTextureSource>;
}

export interface GltfBounds {
    min: number[];
    max: number[];
}

export interface GltfMeshOut {
    name: string;
    primitives: GltfPrimitive[];
}

export interface ImageKind {
    mimeType: string;
    signature: readonly (readonly [number, readonly number[]])[];
    extension?: string;
}
