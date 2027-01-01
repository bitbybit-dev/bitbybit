/**
 * ThreeJS-specific constants for DrawHelper implementation.
 * Re-exports shared constants from @bitbybit-dev/core and adds ThreeJS-specific defaults.
 */

export {
    MATERIAL_DEFAULTS,
    GEOMETRY_DEFAULTS,
    DEFAULT_COLORS,
    CACHE_CONFIG,
    LogLevel,
} from "@bitbybit-dev/core";

import type { MaterialDefaults, GeometryDefaults, DefaultColors, CacheConfig, MechanismLineWidths } from "@bitbybit-dev/core";

/**
 * ThreeJS-specific material property names (uses roughness instead of gloss)
 */
export const THREEJS_MATERIAL_DEFAULTS = {
    /** Use roughness instead of gloss for ThreeJS PBR materials */
    ROUGHNESS: {
        SURFACE: 0.7,
        JSCAD: 0.6,
        OCCT: 0.8,
        MANIFOLD: 0.7,
    },
} as const;

export const INDEX_TEXT_RAISE = 0.05;

export const LINE_WIDTH_PER_SIZE = 1 / 3;
export const LINE_WIDTH_MIN_PX = 1;
export const LINE_WIDTH_PRECISION = 3;

export const MANY_POINTS = 1000;
export const POINT_SPHERE_SEGMENTS = 6;

export const RAISED_DEPTH_OFFSET = -1;
export const MECHANISM_LINE_WIDTHS: MechanismLineWidths = { linkWidth: 9, markWidth: 3, followsLinkLength: false };

export type { MaterialDefaults, GeometryDefaults, DefaultColors, CacheConfig };
