export const EVERY_LAYER = 0x0FFFFFFF;
export const OWN_GROUP = 4;
export const STROKE_ORDER = { surface: -100, front: 0, overlay: 500 } as const;
export const HIGHLIGHT_ORDER = -101;
export const BEHIND_OBJECTS = 0.2;
export const LEAST_ALPHA = 0.01;
export const FEWEST_IMAGE_PIXELS = 2;
export const MOST_IMAGE_PIXELS = 3;
export const TOWARDS_CAMERA = -2;
export const SOLID_FROM = 0.5;
export const RIM_CHANGE = 0.25;
export const MILLISECONDS = 1000;
export const NUMBERS_PER_POINT = 3;
export const NUMBERS_PER_COLOR = 4;
export const NUMBERS_PER_MATRIX = 16;
export const VIEW_COLUMNS = [0, 1, 2] as const;
export const VIEW_ROW = 4;
export const VIEW_MOVE = 12;
export const SPAN_IN_PROJECTION = 5;
export const DEPTH_IN_PROJECTION = 11;
export const SHIFT_IN_PROJECTION = { perspective: [8, 9], parallel: [12, 13] } as const;
export const SQUARE = {
    positions: [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
    uvs: [0, 0, 1, 0, 1, 1, 0, 1],
    indices: [0, 1, 2, 0, 2, 3],
} as const;
export const LEAST_EXPOSURE = 0.01;
export const LOST_IN_TONES = 1.5;
export const CLIP_PLANES = ["clipPlane", "clipPlane2", "clipPlane3", "clipPlane4", "clipPlane5", "clipPlane6"] as const;
export const SHIFT_ROUNDS = 12;
export const SAME_PLACE = 1e-6;
