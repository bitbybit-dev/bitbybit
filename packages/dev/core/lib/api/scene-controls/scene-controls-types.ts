import type { Base } from "@bitbybit-dev/base";
import type { SceneSoundName, SceneSoundSet } from "./scene-sound-types";
import type { SceneValueChanges, SceneValuesPort } from "./scene-values-types";

/**
 * When the model is asked to follow the hand: on every step, once the hand rests, once it lets go,
 * or whichever of these the measured time of a rebuild allows.
 * @beta More may be added.
 */
export type SceneControlUpdate = "live" | "pause" | "release" | "auto";

/**
 * How the controls are drawn: thin lines that stay out of the way, a glass grip on a rail, a beam of
 * light with the number in the grip, or a row of beads.
 * @beta More may be added.
 */
export type SceneControlLook = "hairline" | "line" | "beam" | "beads";

/**
 * What a control along a range of numbers shows while nobody uses it: a small mark where its grip is,
 * or its size, as a thin line with end marks and the number, like a dimension in a drawing.
 * @beta More may be added.
 */
export type SceneControlRest = "mark" | "dimension";

/**
 * The accent color for each kind of background, for an accent that is hard to see on one of them.
 * @beta Fields may be added.
 */
export interface SceneAccentPair {
    /** A hex color used in a dark scene. */
    onDark: string;
    /** A hex color used in a light scene. */
    onLight: string;
}

/**
 * How the controls look, move and sound. Every look reads the same settings, so one look can be
 * turned from restrained to playful without changing anything else.
 * @beta Fields may be added.
 */
export interface SceneControlStyle {
    /** The drawing style. */
    look: SceneControlLook;
    /** What a control along a range of numbers shows while nobody uses it. */
    resting: SceneControlRest;
    /** The one color that marks what is chosen or moving, as a hex text or as one for each background. */
    accent: string | SceneAccentPair;
    /** How thick lines are, 1 being the look's own thickness. */
    thickness: number;
    /** How much light the lines give off, from 0 for none. */
    glow: number;
    /** How springy and lively everything moves, from 0 to 1. */
    playfulness: number;
    /** How round labels are, from 0 for square to 1. */
    corners: number;
    /** The CSS font family of all text. */
    font: string;
    /** The set of sounds: the name of a built-in one, or one of your own. */
    sound: SceneSoundName | SceneSoundSet;
    /** How loud the sounds are, from 0 to 1. */
    volume: number;
}

/**
 * The few words the controls write themselves, to be given in the reader's language.
 * @beta Fields may be added.
 */
export interface SceneControlWords {
    /** Written before the highest allowed number, when a typed one was higher. */
    max: string;
    /** Written before the lowest allowed number, when a typed one was lower. */
    min: string;
    /** Shown while a grip moves in small steps because the hand is far from it. */
    fine: string;
    /** Shown while a divider is dragged so far that letting go takes it away. */
    remove: string;
}

/**
 * Anything in an engine's scene graph: what it is called and what it hangs under.
 * @beta Fields may be added.
 */
export interface SceneNode {
    /** Its name in the scene. */
    readonly name: string;
    /** What it hangs under, or null at the top. */
    readonly parent: SceneNode | null;
}

/**
 * How far a matching set has come, for a page that shows it.
 * @beta Fields may be added.
 */
export interface SceneSetProgress {
    /** The name of the set. */
    name: string;
    /** How many values have something of the set now. */
    have: number;
    /** How many values offer something of the set. */
    of: number;
}

/**
 * What the visitor has discovered and matched so far, as plain data for the page.
 * @beta Fields may be added.
 */
export interface SceneControlsProgress {
    /** Every part, by its `id`. */
    parts: readonly string[];
    /** The parts that were opened at least once. */
    found: readonly string[];
    /** The matching sets that the values of the controls offer. */
    sets: readonly SceneSetProgress[];
}

/**
 * Where a camera stands and what it looks at.
 * @beta Fields may be added.
 */
export interface SceneCameraPlace {
    /** Where the camera stands. */
    eye: Base.Point3;
    /** The point it looks at and turns around. */
    target: Base.Point3;
}

/**
 * Meshes that act as one part: clicking any of them opens the controls of the part. A part may sit
 * inside another one, such as a handle on a door; a click then opens the innermost.
 * @beta Fields may be added.
 */
export interface ScenePartOptions {
    /** The name of the part. */
    id: string;
    /** The meshes, by object or by name, where `*` stands for any text, or a function that picks them. Naming a node takes everything under it. The function is asked again as the scene changes, so it can follow models that load later. */
    meshes: readonly (string | SceneNode)[] | ((node: SceneNode) => boolean);
    /** What to call it beside its marker, or a function that gives the name anew for every frame. */
    title?: string | (() => string | undefined) | undefined;
    /** Writes a second line under the title, such as what is chosen now. */
    note?: (() => string) | undefined;
    /** The controls that show only while the part is open, by their `id`. */
    opens?: readonly string[] | undefined;
    /** Whether the camera moves in on the part when it opens, and back when it closes. A camera without perspective only brings it to the middle, at the same size. */
    focus?: boolean | undefined;
    /** Where the camera moves with `focus` on, or a function that is asked when the part opens; worked out from the size of the part when left out or undefined. */
    view?: SceneCameraPlace | (() => SceneCameraPlace | undefined) | undefined;
    /** Whether a marker shows that the part can be clicked; true when left out. Without one the part still lights up under the pointer. */
    marker?: boolean | undefined;
    /** Where its marker sits, or a function that gives it anew for every frame; the middle of the part when left out or undefined. A marker with a place of its own stays while the meshes are hidden, so a part that was switched off can be opened. */
    anchor?: Base.Point3 | (() => Base.Point3 | undefined) | undefined;
}

/**
 * What happened in the scene, for the rest of the page to follow.
 * @beta More may be added.
 */
export type SceneControlEvent =
    | {
        /** A control woke up under the hand, or none is awake any more. */
        type: "wake";
        /** The control, or undefined for none. The handles of a mover wake together, under its own name. */
        id: string | undefined;
    }
    | {
        /** A control was moved, typed into or chosen from; the model may not have followed yet. */
        type: "move";
        /** The control. For a mover it is the handle: its name followed by `.floor`, `.along`, `.across`, `.up` or `.turn`. */
        id: string;
        /** The new values by their names. */
        changes: SceneValueChanges;
    }
    | {
        /** A part was opened. */
        type: "open";
        /** The part. */
        part: string;
    }
    | {
        /** A part was closed. */
        type: "close";
        /** The part. */
        part: string;
    }
    | {
        /** Every value that offers something of a matching set now has it. */
        type: "set";
        /** The name of the set. */
        name: string;
    };

/**
 * What a set of scene controls is made with, the same for every engine.
 * @beta Fields may be added.
 */
export interface SceneControlsOptions {
    /** Where the controls read values and send changes. */
    values: SceneValuesPort;
    /** The name of a look with its own settings, or the settings that differ from the `hairline` look. */
    style?: SceneControlLook | Partial<SceneControlStyle> | undefined;
    /** Whether the scene behind the controls is dark or light; `auto`, when left out, asks the scene. */
    backdrop?: "auto" | "dark" | "light" | undefined;
    /** The language numbers are written and read in, such as `de`; the browser's own when left out. */
    language?: string | undefined;
    /** The words the controls write themselves; English when left out. */
    words?: Partial<SceneControlWords> | undefined;
    /** Whether sounds play from the start; they stay off when left out. */
    sound?: boolean | undefined;
    /** Whether movement is kept to what is needed; the visitor's own setting when left out. */
    reducedMotion?: boolean | undefined;
    /** Called when something in the controls still moves, for a page that draws only when it has to. */
    requestRender?: (() => void) | undefined;
    /** Asked with every picture: the controls hide while it gives false, such as with the object they belong to. */
    shownWhile?: (() => boolean) | undefined;
}
