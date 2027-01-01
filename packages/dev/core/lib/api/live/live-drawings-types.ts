import type { Tag } from "../bitbybit/tag";
import type { Simulation, Tag as TagInputs } from "../inputs";
import type { SceneControls } from "../scene-controls/scene-controls";
import type { SceneValuesPort } from "../scene-controls/scene-values-types";
import type { DrawnLiveValue } from "./drawn-live-value";
import type { LiveScene } from "./live-scene";

/**
 * What can become of the object that holds the drawing of a live value.
 * @beta Members may be added.
 */
export interface LiveRootFate {
    /** It was taken out of the scene and can be put back: its drawing rests. */
    taken(): void;
    /** It is in the scene again: its drawing goes on. */
    back(): void;
    /** It is gone for good, with everything under it. */
    gone(): void;
}

/**
 * The scene of one renderer, for the drawings of live values.
 * @beta Members may be added.
 */
export interface LiveDrawingScene<TRoot extends object> {
    /** Makes the object that stays while what is drawn under it changes. */
    newRoot(): TRoot;
    /** The options a drawing was made with. */
    optionsOf(drawn: unknown): object | undefined;
    /** Puts a drawing under the object that stays, when it is a part of the scene. */
    attach(drawn: unknown, root: TRoot): void;
    /** Takes a drawing out of the scene and frees it. One that is gone already is left alone. */
    remove(drawn: unknown): void;
    /** Tells what becomes of the object that stays. */
    watch(root: TRoot, fate: LiveRootFate): void;
    /** Whether the object that stays is in the scene and nothing hides it. */
    isShown(root: TRoot): boolean;
}

/**
 * One drawing of what a live value is now.
 * @beta Fields may be added.
 */
export interface LiveDraw {
    /** What is drawn. */
    readonly entity: unknown;
    /** The kind it is drawn as, or undefined when the renderer does not know it. */
    readonly kind: string | undefined;
    /** How it is drawn. */
    readonly options: object | undefined;
    /** An earlier drawing of its kind to change in place. */
    readonly earlier: unknown;
}

/**
 * Something live that people take hold of where it is drawn.
 * @beta Members may be added.
 */
export type HeldByHand = Pick<Simulation.LiveMechanism, "handles" | "dialOf" | "railOf"> & SceneValuesPort;

/**
 * Controls that stand in the scene for something people take hold of.
 * @beta Members may be added.
 */
export type HandleControls = Pick<SceneControls, "add" | "dispose">;

/**
 * What the controls for something people take hold of are made with, the same in every renderer.
 * @beta Fields may be added.
 */
export interface HandleControlsOptions {
    /** What they show and change. */
    readonly values: SceneValuesPort;
    /** Asked with every picture: they hide while it gives false. */
    readonly shownWhile: () => boolean;
    /** Called when something in them still moves. */
    readonly requestRender: () => void;
}

/**
 * Makes the controls for something people take hold of, or gives undefined where nobody can, such as
 * in a scene that no canvas shows.
 * @beta The signature may still change.
 */
export type ControlsMaker = (options: HandleControlsOptions) => HandleControls | undefined;

/**
 * The handles of one thing people take hold of, and the drawings that show it.
 */
export interface ShownHandles<TRoot extends object> {
    /** What stands in the scene */
    readonly controls: HandleControls;
    /** The objects its drawings are under */
    readonly roots: Set<TRoot>;
}

/**
 * What the drawings of live values need.
 * @beta Members may be added.
 */
export interface LiveDrawer<TRoot extends object> {
    /** The scene of the renderer. */
    readonly scene: LiveDrawingScene<TRoot>;
    /** The labels, which are not a part of the scene. */
    readonly tag: Tag;
    /** What follows the live values. */
    readonly live: LiveScene;
    /** Draws an entity in the scene, at once or in the end. */
    draw(inputs: LiveDraw): unknown;
    /** The kind an entity is drawn as, or undefined when the renderer does not know it. */
    kindOf(entity: unknown): string | undefined;
    /** The labels that stand beside a drawing of an entity and go with it. Without it, there are none. */
    readonly labelsOf?: (entity: unknown, options: object | undefined) => TagInputs.TagDto[];
    /** Makes the handles of something live that people take hold of. Without it, nothing drawn has any. */
    readonly controlsFor?: ControlsMaker;
}

/**
 * A live value that is drawn, and the object it is drawn under.
 */
export interface RootedDrawing<TRoot extends object> {
    /** The object that stays */
    readonly root: TRoot;
    /** What is drawn under it */
    readonly drawn: DrawnLiveValue<TRoot>;
}

/**
 * Something to draw that changes, in itself or in its look.
 * @beta Fields may be added.
 */
export interface LiveDrawing<TRoot> {
    /** What is drawn, live or not. */
    readonly entity: unknown;
    /** How it is drawn, as for the entity it stands for, live or not. */
    readonly options: object | undefined;
    /** What an earlier draw returned, to be replaced. */
    readonly earlier: TRoot | undefined;
}
