import type * as Inputs from "../inputs";

/**
 * Where a point of the scene is seen on the page: in pixels from the left and the top of the canvas,
 * and how far it is from the camera, in the scene's own unit.
 * @beta
 */
export interface SeenPoint {
    readonly x: number;
    readonly y: number;
    readonly distance: number;
}

/**
 * Works out where a point of the scene is seen now, or gives nothing for one that is out of sight.
 * @beta
 */
export type PointSeer = (position: Inputs.Base.Point3) => SeenPoint | undefined;
