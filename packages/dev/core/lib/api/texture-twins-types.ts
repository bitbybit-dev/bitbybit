import type { LoadedTwin } from "./draw-look-maps-types";

export interface TwinState<T, M> {
    twin?: LoadedTwin<T> | undefined;
    wearers: Set<M>;
    forgotten: boolean;
}
