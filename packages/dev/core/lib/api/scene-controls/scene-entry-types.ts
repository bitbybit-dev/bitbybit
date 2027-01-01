import type { LoopScale } from "./scene-numbers-types";

export interface TypedNumber {
    readonly name: string;
    readonly value: number;
    scale(): LoopScale;
    apply(value: number): void;
}

export interface EntryField extends TypedNumber {
    readonly owner: object;
    refuse(note: string): void;
}
