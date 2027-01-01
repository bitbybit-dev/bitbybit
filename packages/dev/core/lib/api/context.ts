import type { PrintSaveInterface } from "../models/print-save.model";
import type { JSONPath } from "jsonpath-plus";
import type { Tag } from "./inputs/tag-inputs";
import type { BitbybitSettings } from "@bitbybit-dev/base";
import type { KeyAction } from "./context-types";
import { LiveScene } from "./live/live-scene";
import { MeshFiles } from "./mesh-files";
import { physicsEngineFromCDN } from "./physics-engine";
import type { FrameFunction } from "./render-loop-types";

export interface PreviewDataInterface {
    data: unknown;
    viewMode?: "data" | "schema" | "metadata" | undefined;
    hidden?: boolean | undefined;
}

export interface PreviewCSVInterface {
    data: string | unknown[][];
    columnSeparator?: string | undefined;
    rowSeparator?: string | undefined;
    startRow?: number | undefined;
    maxRows?: number | undefined;
    hidden?: boolean | undefined;
}

export interface PreviewAssemblyHierarchyInterface {
    data: unknown;
    hidden?: boolean | undefined;
}

export class ContextBase {
    /** A Blockly workspace a caller may keep here. Nothing in these packages reads it. */
    blocklyWorkspace: unknown;
    /** @deprecated verbnurbs is unmaintained; this and the API over it come out in the next major. */
    verb: any;
    /** An OCCT instance a caller may keep here. Nothing in these packages reads it. */
    occ: unknown;
    /**
     * The jsonpath-plus query, put here by the renderer packages. It takes the library's own type:
     * its callable is a set of overloads, one of which requires an option the others reject, and a
     * local restatement of the shape this code calls cannot satisfy that set.
     */
    jsonpath!: typeof JSONPath;
    canvasZoneClass = "canvasZone";
    /**
     * The settings this instance works by, as `setSettings` on the root object left them; empty
     * until it is called. Read them here, change them there, so the kernel workers hear of it.
     */
    settings: BitbybitSettings = {};

    promptPrintSave!: (prompt: PrintSaveInterface) => void;
    promptPrint!: (prompt: PrintSaveInterface) => void;
    promptPreviewData!: (data: PreviewDataInterface) => void;
    promptPreviewCSV!: (data: PreviewCSVInterface) => void;
    promptPreviewAssemblyHierarchy!: (data: PreviewAssemblyHierarchyInterface) => void;

    rerenderScene!: () => void;
    tolerance = 0.00001;
    snapTolerance = 0.00001;
    tagBag: Tag.TagDto[] = [];
    timeoutBag: number[] = [];
    intervalBag: number[] = [];
    /** What runs on every frame. The app calls each with the milliseconds since the frame before. */
    renderLoopBag: FrameFunction[] = [];
    /** The clocks that run and the drawings that follow a live value. */
    readonly live = new LiveScene(() => this.renderLoopBag);
    /** The files that shapes are drawn from and checked for collisions by. */
    readonly meshFiles = new MeshFiles();
    /**
     * Loads the physics engine the first time `simulation.physics` runs. Give a function of your own to bring it with your app:
     * `async () => (await import("@mujoco/mujoco")).default()`.
     */
    loadPhysicsEngine: () => Promise<unknown> = physicsEngineFromCDN;
    keyDownBag: KeyAction[] = [];
    keyUpBag: KeyAction[] = [];
    keyPressBag: KeyAction[] = [];
    currentlyPressedKeys: string[] = [];

    /** Stops everything that runs on frames. Call it before a script runs again. */
    clearRenderLoop(): void {
        this.renderLoopBag.length = 0;
        this.live.clear();
    }

    getFile(file: File): Promise<string | ArrayBuffer> {
        return new Promise((resolve, reject) => {
            if (file) {
                const reader = new FileReader();
                reader.readAsText(file, "UTF-8");
                reader.onload = (evt) => {
                    const text = evt.target?.result;
                    if (text === null || text === undefined) { reject(new Error("The file could not be read.")); return; }
                    resolve(text);
                };
                reader.onerror = (_evt) => {
                    reject(new Error("The file could not be read.", { cause: reader.error }));
                };
            } else {
                reject(new Error("There is no file to read."));
            }
        });
    }

    remap(value: number, from1: number, to1: number, from2: number, to2: number): number {
        return (value - from1) / (to1 - from1) * (to2 - from2) + from2;
    }
}
