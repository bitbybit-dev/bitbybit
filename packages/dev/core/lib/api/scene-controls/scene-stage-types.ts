import type { Base } from "@bitbybit-dev/base";
import type { SceneControlEvent, SceneControlRest, SceneControlWords } from "./scene-controls-types";
import type { PageBand } from "./scene-element-types";
import type { SceneEntry } from "./scene-entry";
import type { SceneImage } from "./scene-host-types";
import type { SceneLabel } from "./scene-label";
import type { SceneLabelRoom } from "./scene-label-room";
import type { LabelKind } from "./scene-label-types";
import type { SceneLimits } from "./scene-limits";
import type { SceneNumbers } from "./scene-numbers";
import type { SceneOpenRoom } from "./scene-open-room";
import type { SceneSound } from "./scene-sound";
import type { SceneStrokes } from "./scene-strokes";
import type { SceneRgb, SceneTheme } from "./scene-style-types";
import type { SceneValueInfo, SceneValuesPort } from "./scene-values-types";
import type { SceneView } from "./scene-view";

export type SceneCursor = "" | "grab" | "pointer" | "text" | "copy" | "not-allowed";

/** What the controls on one element make of its pointer, the last to ask at the end, and how the application had it. */
export interface ShownCursors {
    readonly before: string;
    readonly cursors: Map<object, string>;
}

export interface StageControl {
    readonly id: string;
    readonly group: string;
    readonly keys: readonly string[];
    readonly typable: boolean;
    present: boolean;
    wanted: boolean;
    readonly usable: boolean;
    readonly roomBelow: number;
    readonly closeSpot: Base.Vector2 | undefined;
    live(): boolean;
    refresh(): void;
    near(x: number, y: number): number;
    hover(x: number, y: number): SceneCursor;
    leave(): void;
    press(x: number, y: number): boolean;
    drag(x: number, y: number): void;
    release(): void;
    cancel(): void;
    tap(x: number, y: number): boolean;
    type(first?: string): boolean;
    enter(backwards: boolean): boolean;
    typeNext(backwards: boolean): boolean;
    portChanged(): void;
    draw(seconds: number, order: number): void;
    hide(): void;
    dispose(): void;
}

export interface StageTools {
    readonly port: SceneValuesPort;
    readonly view: SceneView;
    readonly surface: SceneStrokes;
    readonly front: SceneStrokes;
    readonly overlay: SceneStrokes;
    readonly sound: SceneSound;
    readonly entry: SceneEntry;
    readonly labelRoom: SceneLabelRoom;
    readonly openRoom: SceneOpenRoom;
    readonly numbers: SceneNumbers;
    readonly limits: SceneLimits;
    readonly words: SceneControlWords;
    readonly theme: SceneTheme;
    readonly print: string;
    readonly resting: SceneControlRest;
    readonly time: number;
    readonly calm: boolean;
    readonly lively: boolean;
    /** Whether the controls had asked for no picture when this one came, so that something of the page may have changed. */
    readonly unasked: boolean;
    readonly coarse: boolean;
    readonly held: StageControl | undefined;
    readonly busy: number;
    numberNow(key: string): number | undefined;
    showNumber(key: string, value: number): void;
    opened(group: string): boolean;
    roomBelow(): number;
    liftOverPage(band: PageBand): number;
    pageSpot(): Base.Vector2;
    closeSpot(): Base.Vector2 | undefined;
    matches(set: string, key: string): boolean;
    touched(group: string): Base.Point3 | undefined;
    describe(key: string): SceneValueInfo | undefined;
    /** What a function of the application answers, and nothing while it throws. Its owner's mistake is reported once. */
    ask<T>(call: () => T, owner?: unknown): T | undefined;
    label(kind: LabelKind): SceneLabel;
    image(): SceneImage;
    color(hex: string): SceneRgb;
    stir(): void;
    buzz(milliseconds: number): void;
    tell(event: SceneControlEvent): void;
}
