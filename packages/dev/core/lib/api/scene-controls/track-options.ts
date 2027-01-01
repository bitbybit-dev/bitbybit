import type { Base } from "@bitbybit-dev/base";
import type { TrackOptions, TrackOutline } from "./track-types";

export function outlineOf(options: TrackOptions): TrackOutline | undefined {
    if (options.kind !== "repeat") {
        return options.outline;
    }
    const { module } = options;
    return module && ((count): (readonly Base.Point3[])[] => Array.from({ length: Math.max(0, Math.round(count)) }, (_, index) => module(index)).flat());
}
