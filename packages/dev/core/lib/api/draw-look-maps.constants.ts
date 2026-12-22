import type { LookImageSlot } from "./draw-look-maps-types";

export const LOOK_IMAGE_SLOTS = ["baseColor", "normal", "orm", "emissive"] as const satisfies readonly LookImageSlot[];
export const SHORT_URL_LENGTH = 2048;
export const LONG_URLS_NUMBERED = 512;
export const NO_OFFSET: readonly [number, number] = [0, 0];
