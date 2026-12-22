import { InputError } from "@bitbybit-dev/base";

export function expectFirstNormalChannel(normalIdx: number | undefined): void {
    if (normalIdx !== undefined && normalIdx > 0) {
        throw new InputError(`Manifold keeps normals in the first three channels after the position, so normalIdx must be 0, got ${normalIdx}`, "normalIdx");
    }
}
