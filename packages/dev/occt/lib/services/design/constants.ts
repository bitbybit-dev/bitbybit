export const RIGHT_ANGLE = 90;

export const HALF_TURN = 180;

export const FULL_TURN = 360;

export const HALF = 0.5;

export const DIMENSIONS = 3;

export const FREEFORM_DEGREE = 3;

export const FREEFORM_CONTINUITY = "tangent";

export const FREEFORM_CONTINUITIES = ["position", "tangent", "curvature"] as const;

export const FREEFORM_SIDES = ["uStart", "uEnd", "vStart", "vEnd"] as const;

export const SUBD_CONTINUITIES = ["position", "tangent"] as const;

export const SUBD_SURFACE_ROLE = "surface";

export const SUBD_BORDER_REFUSAL = "the cage has a border, so its surface bounds no volume to join to a body: close the cage, or leave body out to start a surface body";

export const CAGE_FEATURE_TYPES: ReadonlySet<string> = new Set(["subd", "subdThicken"]);

export const THICKEN_SIDES = ["inside", "outside", "both"] as const;

export const THICKENED_ROLES = { outer: "outer", inner: "inner", rim: "rim" } as const;

export const THICKEN_RIM_SHARPNESS = 10;
export const MOST_THICKENED_FACES = 100000;

export const EVEN_SKIN_HOST_LEVELS = 3;

export const EVEN_SKIN_FIT_LEVEL = 2;

export const EVEN_SKIN_ROUNDS = 50;

export const EVEN_SKIN_TOLERANCE = 1e-3;

export const EVEN_SKIN_LEAST_TOLERANCE = 1e-7;

export const SKIP_REASONS = ["failed", "pending", "skipped", "suppressed"] as const;

export const SKIP_TEXTS = { failed: "failed earlier", pending: "waits for its outcome", skipped: "was not built, as a feature that changes it was skipped", suppressed: "was suppressed" } as const;

export const CONSTRUCTION_JOIN_REFUSAL = "a construction makes a cage and no body, so it joins none: leave body out, or set construction false";

export const SUBD_CAGE_ID_KEYS: ReadonlySet<string> = new Set(["pointIds", "faceIds", "a", "b", "corners", "tags"]);

export const SHELL_CORNERS = ["round", "sharp"] as const;

export const IDLE_HOLES_NOTE = "its holes removed nothing from the body: none of them reaches it, so move them or turn them round with flip";

export const SHARP_CORNERS_NOTE = "its corners came out sharp: round ones could not be built here";

export const NOTHING_TO_REPEAT = "every feature it repeats is suppressed, so the body stays as it is";

export const FACE_RENAMING_FEATURES: ReadonlySet<string> = new Set(["operation", "script"]);

export const RESHAPING_OPERATIONS: ReadonlySet<string> = new Set(["shapes.face.replaceSurface", "shapes.face.replaceSurfaceWithHistory"]);

export const QUARTER_SINES: ReadonlyMap<number, number> = new Map<number, number>([[0, 0], [30, 0.5], [45, Math.SQRT1_2], [60, Math.sqrt(3) / 2], [RIGHT_ANGLE, 1]]);


export const MOST_BOXES = 4096;

/** How many answers about the bodies it made a build cache keeps. */
export const KEPT_ANSWERS = 4096;

export const KEPT_MESH_BYTES = 128 * 1024 * 1024;

export const KEPT_SOLIDS = 4096;

export const KEPT_PAIRS = 4096;

export const TAPPED_WALL_SHARE = 1e-4;

export const TOUCH_SHARE = 1e-3;

export const LEAST_TOUCH = 1e-6;

export const LOOP_SAMPLES = 24;
export const GEAR_NUMBERS = ["module", "teeth", "pressureAngle", "profileShift", "backlash", "addendum", "dedendum", "rootFillet", "rotation"] as const;
export const RACK_NUMBERS = ["module", "teeth", "pressureAngle", "backlash", "addendum", "dedendum", "rootFillet", "height"] as const;

/**
 * The three base planes a sketch may be drawn on: for each, the normal it faces along and the direction
 * its x axis takes.
 */
export const DESIGN_SKETCH_PLANES = {
    XY: { normal: [0, 0, 1], direction: [1, 0, 0] },
    XZ: { normal: [0, 1, 0], direction: [1, 0, 0] },
    YZ: { normal: [1, 0, 0], direction: [0, 1, 0] },
} as const;

export const FILTER_POINT_KINDS: ReadonlySet<string> = new Set(["point", "point2", "point3", "vector2", "vector3"]);

export const SAME_DIRECTION = 1e-6;

export const FACING_ALIKE = 1 - SAME_DIRECTION;

export const SAMPLES_ALONG_AN_EDGE = [0.08, 0.3, 0.5, 0.7, 0.92] as const;

export const NEAR_SHARE_OF_SIZE = 1e-5;

export const MOST_MILLIMETRES_APART = 0.005;

export const NAME_ID = /^[A-Za-z_][A-Za-z0-9_-]*$/;

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
export const FONT_MEDIA_TYPES: readonly string[] = ["font/ttf"];
export const IMAGE_MEDIA_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp", "image/ktx2"];
export const ASSET_URI_SCHEMES: readonly string[] = ["https", "http", "data"];
export const GLTF_DEFAULT_BASE_COLOR = "#ffffff";
export const MAP_STRENGTHS = {
    normal: { most: Infinity, range: "a strength is from 0" },
    orm: { most: 1, range: "an occlusion strength is from 0 to 1" },
} as const;
export const DECAL_TEXT_KEYS = ["text", "font", "color", "background", "backgroundOpacity", "align", "lineSpacing", "letterSpacing", "padding", "strokeWidth", "resolution"] as const;
export const DECAL_TEXT_MOST_STROKE = 1;

/** The values a decal's text record takes where it leaves one out. */
export const DECAL_TEXT_DEFAULTS = {
    color: "#000000",
    background: "#ffffff",
    backgroundOpacity: 0,
    align: "center",
    lineSpacing: 1.4,
    letterSpacing: 0,
    padding: 0.1,
    strokeWidth: 0.12,
    resolution: 1024,
} as const;

export const ALONG_THE_SKETCH = "the direction runs along the sketch, so the extrude would never leave its plane";
export const NO_SHAPE_BEFORE = "the shape it changes was not given or could not be read";
