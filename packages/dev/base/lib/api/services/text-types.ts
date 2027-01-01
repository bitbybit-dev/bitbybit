import type * as Models from "../models";

export interface TextLine {
    width: number;
    height: number;
    chars: Models.Text.VectorCharData[];
}

export interface Printable {
    toString(): string;
}
