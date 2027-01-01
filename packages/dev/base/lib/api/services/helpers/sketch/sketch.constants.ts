import type { AskedKind, ConstraintForm } from "./sketch-types";

export const NONE = -1;
export const OWN = -1;
export const TAKEN_FIRST = Number.MAX_SAFE_INTEGER;
export const QUARTER = Math.PI / 2;
export const HALF = Math.PI;
export const FULL = 2 * Math.PI;
export const FULL_DEGREES = 360;
export const FIRST_TURN = Math.PI / 144;
export const LARGEST_TURN = Math.PI / 36;
export const HALF_WAY = 0.5;
export const EXACT = 1e-12;
export const TOUCHING = 1e-5;
export const FAR_AWAY = 8;
export const MUCH_LARGER = 8;
export const LEAST_LENGTH = 1e-9;
export const PULLED_WEIGHT = 1e10;
export const GIVING_WEIGHT = 1e-2;
export const FARTHEST = 1e100;
export const PLACE_NAME = /^constraints\[\d+\]$/;
export const FINER = 64;
export const MOST_FINER_ROUNDS = 3;
export const ROUNDING_STEPS = 8;
export const SHOWN_DIGITS = 4;
export const MOST_NAMED = 6;
export const MOST_LETTERS = 60;
export const CLEARLY_MORE = 1.001;
export const DIMENSIONS: readonly string[] = ["distance", "distanceX", "distanceY", "length", "angle", "radius", "diameter"];
export const ANGULAR: readonly string[] = ["parallel", "perpendicular", "angle"];
export const CORNER_POINTS = 3;
export const MOST_ISSUES = 50;
export const ISSUES_IN_MESSAGE = 5;
export const SKETCH_FIELDS: readonly string[] = ["points", "lines", "circles", "arcs", "constraints"];
export const POINT_FIELDS: readonly string[] = ["id", "at"];
export const LINE_FIELDS: readonly string[] = ["id", "start", "end"];
export const CIRCLE_FIELDS: readonly string[] = ["id", "center", "radius"];
export const ARC_FIELDS: readonly string[] = ["id", "center", "start", "end", "clockwise"];
export const PART_NAMES: Readonly<Record<AskedKind, string>> = { point: "a point", line: "a line", round: "a circle or arc", circle: "a circle", arc: "an arc" };

const TWO_ROUNDS: ConstraintForm = { of: [["round", "round"]] };
const TWO_LINES: ConstraintForm = { of: [["line", "line"]] };
const LEVEL: ConstraintForm = { of: [["line"], ["point", "point"]] };
const APART: ConstraintForm["of"] = [["point", "point"], ["point", "line"], ["line", "line"], ["point", "round"], ["line", "round"], ["round", "round"]];

export const CONSTRAINT_FORMS: ReadonlyMap<string, ConstraintForm> = new Map(Object.entries<ConstraintForm>({
    coincident: { of: [["point", "point"]] },
    horizontal: LEVEL,
    vertical: LEVEL,
    parallel: TWO_LINES,
    perpendicular: { of: [["line", "line"], ["line", "round"]], isEitherWay: true },
    collinear: TWO_LINES,
    equal: { of: [["line", "line"], ["round", "round"]] },
    on: { of: [["point", "line"], ["point", "round"]] },
    tangent: { of: [["line", "round"], ["round", "round"]], isEitherWay: true },
    concentric: TWO_ROUNDS,
    midpoint: { of: [["point", "line"]] },
    distance: { of: APART, value: "above 0", isEitherWay: true, said: "two points, lines, circles or arcs" },
    distanceX: { of: [["point", "point"]], value: "any" },
    distanceY: { of: [["point", "point"]], value: "any" },
    length: { of: [["line"], ["arc"]], value: "above 0" },
    angle: { of: [["line", "line"], ["point", "point", "point"], ["line"], ["arc"]], value: "any" },
    radius: { of: [["round"]], value: "above 0" },
    diameter: { of: [["round"], ["point", "line"], ["line", "line"]], value: "above 0", isEitherWay: true },
    fixed: { of: [["point"], ["line"], ["round"]] },
    symmetric: { of: [["point", "point"], ["line", "line"], ["round", "round"]] },
}));
