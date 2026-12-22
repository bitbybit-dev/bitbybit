import type { ImageKind } from "./glb-gltf-types";

export const FLOAT = 5126;
export const UNSIGNED_SHORT = 5123;
export const UNSIGNED_INT = 5125;
export const ARRAY_BUFFER = 34962;
export const ELEMENT_ARRAY_BUFFER = 34963;
export const LINEAR = 9729;
export const LINEAR_MIPMAP_LINEAR = 9987;
export const REPEAT = 10497;
export const CLAMP_TO_EDGE = 33071;
export const MATRIX_SIZE = 16;
export const SHORT_INDEX_LIMIT = 65536;
export const ALIGNMENT = 4;
export const POSITION_SIZE = 3;
export const UV_SIZE = 2;
export const TANGENT_SIZE = 4;
export const CHANNEL_MAX = 255;
export const MILLIMETRES_PER_METRE = 1000;
export const Z_UP_TO_Y_UP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const GENERATOR = "Bitbybit";
export const ROOT_NAME = "design";
export const HIDDEN_DECAL = "hidden decal";
export const EMISSIVE_STRENGTH = "KHR_materials_emissive_strength";
export const MATERIALS_VARIANTS = "KHR_materials_variants";
export const TEXTURE_BASISU = "KHR_texture_basisu";
export const TEXTURE_WEBP = "EXT_texture_webp";
export const IMAGE_KINDS: readonly ImageKind[] = [
    { mimeType: "image/png", signature: [[0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]]] },
    { mimeType: "image/jpeg", signature: [[0, [0xff, 0xd8, 0xff]]] },
    { mimeType: "image/webp", signature: [[0, [0x52, 0x49, 0x46, 0x46]], [8, [0x57, 0x45, 0x42, 0x50]]], extension: TEXTURE_WEBP },
    { mimeType: "image/ktx2", signature: [[0, [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]]], extension: TEXTURE_BASISU },
];
