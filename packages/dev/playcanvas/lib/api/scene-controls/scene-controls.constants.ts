import * as pc from "playcanvas";

export const OWN_NAME = "scene controls";
export const STRAIGHT_DOWN = 1 - 1e-6;
export const TURN_KEPT = 0.002;
export const BONES: readonly string[] = [pc.SEMANTIC_BLENDINDICES, pc.SEMANTIC_BLENDWEIGHT];
export const MOST_IN_VERTEX_KIND = { int8: 127, uint8: 255, int16: 32767, uint16: 65535, float32: 1 } as const;
export const STROKE_ORDER = { surface: 900, front: 1000, overlay: 1500 } as const;
export const IMAGE_ORDER = 1000;
export const HIGHLIGHT_ORDER = 899;
export const BEHIND_OBJECTS = 0.2;
export const LEAST_ALPHA = 0.01;
export const FEWEST_IMAGE_PIXELS = 2;
export const MOST_IMAGE_PIXELS = 3;
export const SHARPNESS_ASLANT = 4;
export const TOWARDS_CAMERA = -2;
export const SOLID_FROM = 0.5;
export const RIM_CHANGE = 0.25;
export const MILLISECONDS = 1000;
export const NUMBERS_PER_POINT = 3;
export const CORNERS = 3;
export const NUMBERS_PER_COLOR = 4;
export const NUMBERS_PER_MATRIX = 16;
export const SPAN_IN_PROJECTION = 5;
export const SHIFT_IN_PROJECTION = { perspective: [8, 9], parallel: [12, 13] } as const;
export const LEAST_EXPOSURE = 2.5e-5;
export const LOST_IN_TONES = 1.5;
export const WITH_FACES: readonly number[] = [pc.PRIMITIVE_TRIANGLES, pc.PRIMITIVE_TRISTRIP, pc.PRIMITIVE_TRIFAN];
export const PLAIN_TONES: readonly number[] = [pc.TONEMAP_LINEAR, pc.TONEMAP_NONE];
export const SQUARE = {
    positions: [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
    uvs: [0, 1, 1, 1, 1, 0, 0, 0],
    indices: [0, 1, 2, 0, 2, 3],
} as const;
