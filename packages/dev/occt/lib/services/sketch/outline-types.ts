/** A point or a direction in the sketch's plane. */
export type Vec2 = [number, number];

/** A straight piece of an outline. `owner` is the position of the command that drew it. */
export interface LinePiece { kind: "line"; from: Vec2; to: Vec2; owner: number }

/** A circular arc piece: `start` is the angle of `from` about `center`, `sweep` the signed angle it turns, in radians. */
export interface ArcPiece { kind: "arc"; from: Vec2; to: Vec2; center: Vec2; radius: number; start: number; sweep: number; owner: number }

/** A quadratic Bezier piece. */
export interface QuadraticPiece { kind: "quadratic"; from: Vec2; control: Vec2; to: Vec2; owner: number }

/** A cubic Bezier piece. */
export interface CubicPiece { kind: "cubic"; from: Vec2; control1: Vec2; control2: Vec2; to: Vec2; owner: number }

/** One piece of an outline; each becomes one edge. */
export type Piece = LinePiece | ArcPiece | QuadraticPiece | CubicPiece;

/** The pieces of one outline, in drawing order, and whether it closes. */
export interface Outline { pieces: Piece[]; closed: boolean }

/** An outline and the name of each command that drew it. */
export interface DrawnOutline { outline: Outline; names: string[] }

export interface Corner { kind: "fillet" | "chamfer"; size: number; owner: number; label: string }

/** A rounded or beveled corner: the two pieces it trimmed and the one it put between them. */
export interface CutCorner { before: Piece; corner: Piece; after: Piece }

export interface LineLocus { kind: "line"; through: Vec2; direction: Vec2 }

export interface CircleLocus { kind: "circle"; center: Vec2; radius: number }

export type Locus = LineLocus | CircleLocus;

export interface CurveLevel { point: Vec2; before: Vec2; after: Vec2 }
