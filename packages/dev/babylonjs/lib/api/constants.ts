import * as BABYLON from "@babylonjs/core";
import type { MechanismLineWidths } from "@bitbybit-dev/core";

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

export const BACK_FACE_DEPTH_OFFSET = 0.1;

export const SAME_POINT_TOLERANCE = 1e-7;

export const LINE_SIZE_OF_ONE_UNIT = 100;

export const SEGMENTED_POLYLINE_LEAST_POINTS = 4;

export const INDEX_TEXT_RAISE = 0.05;

export const AXIS_HEAD_START = 0.95;
export const AXIS_HEAD_HALF_WIDTH = 0.05;

export const MANY_POINTS = 1000;
export const POINT_SPHERE_SEGMENTS = 6;

export const RAISED_DEPTH_OFFSET = -1;
export const MECHANISM_LINE_WIDTHS: MechanismLineWidths = { linkWidth: 2.4, markWidth: 0.75, followsLinkLength: true };

export const GREASED_LINE_BUFFER_KINDS = ["grl_previousAndSide", "grl_nextAndCounters", "grl_widths", "grl_colorPointers"] as const;
