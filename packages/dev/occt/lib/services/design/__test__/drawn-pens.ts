import type * as Models from "../../../api/models";
import type { Piece } from "../../sketch/outline";
import { outlineOf } from "../../sketch/outline";
import { commandOf, startOf } from "../pen-values";
import type { DesignValues } from "../values";

export type Sketch = Models.OCCT.DesignSketchFeature;
export type Command = Models.OCCT.DesignPenCommand;
export type Constraint = Models.OCCT.DesignSketchConstraint;

export const valuesOf = (values: Record<string, number> = {}): DesignValues => new Map(Object.entries(values));

export const sketchOf = (pen: Command[], constraints: Constraint[], more: Partial<Sketch> = {}): Sketch => ({ id: "outline", type: "sketch", on: { plane: "XY" }, pen, constraints, ...more });

export const piecesOf = ({ start, pen = [] }: Pick<Sketch, "start" | "pen">, values = valuesOf(), corners = true): Piece[] =>
    outlineOf(pen.map(command => commandOf(command, "", values)), startOf(start === undefined ? {} : { start }, "", values) ?? [0, 0], corners).outline.pieces;
