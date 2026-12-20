import * as BABYLON from "@babylonjs/core";

/**
 * BabylonJS-specific constants for DrawHelper implementation.
 * Re-exports shared constants from core and adds BabylonJS-specific values.
 */

export {
    MATERIAL_DEFAULTS,
    GEOMETRY_DEFAULTS,
    DEFAULT_COLORS,
    CACHE_CONFIG,
    LogLevel,
} from "@bitbybit-dev/core";

/**
 * BabylonJS-specific material defaults
 * BabylonJS uses PBRMetallicRoughnessMaterial which has similar properties
 */
export const BABYLONJS_MATERIAL_DEFAULTS = {
    /** Default metallic value for BabylonJS materials */
    METALLIC: 1.0,
    /** Default roughness values for BabylonJS materials */
    ROUGHNESS: {
        SURFACE: 0.6,
        JSCAD: 0.6,
        OCCT: 0.6,
        MANIFOLD: 0.6,
    },
    /** How a see-through material blends: over what is behind it by its alpha, as the other renderers blend */
    ALPHA_MODE: BABYLON.Constants.ALPHA_COMBINE,
} as const;

export const EDGE_WIDTH_REFERENCE_SIZE = 10;

export const LINE_LEAST_WIDTH_PIXELS = 1;

export const COORDINATES_PER_POINT = 3;
