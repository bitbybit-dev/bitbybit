import type { KeptPoints } from "./point-states-types";

export function isPointKept(kernelState: number, { keepIn, keepOut, keepOn, keepUnknown }: KeptPoints): boolean {
    return Boolean([keepIn, keepOut, keepOn, keepUnknown][kernelState]);
}
