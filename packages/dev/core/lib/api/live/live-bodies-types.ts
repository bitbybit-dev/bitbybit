import type { LiveRootFate } from "./live-drawings-types";
import type { Following } from "./live-scene-types";

/**
 * Tells what becomes of an object of the scene.
 * @beta
 */
export type WatchObject<T extends object> = (object: T, fate: LiveRootFate) => void;

/**
 * How a drawn object is moved.
 */
export interface LiveMotion {
    /** Places it, when a live value moves it */
    work: (() => void) | undefined;
    /** Does that again after every change, while the object is in the scene */
    following: Following | undefined;
}
