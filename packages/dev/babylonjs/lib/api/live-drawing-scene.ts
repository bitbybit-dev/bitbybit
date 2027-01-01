import * as BABYLON from "@babylonjs/core";
import { isRecord } from "@bitbybit-dev/base";
import type { LiveDrawingScene, WatchObject } from "@bitbybit-dev/core";
import type * as Inputs from "./inputs";

const isOverlay = (drawn: unknown): drawn is Inputs.Draw.DrawnOverlay => isRecord(drawn) && typeof drawn["dispose"] === "function";

const isGone = (drawn: Inputs.Draw.DrawnOverlay): boolean => drawn instanceof BABYLON.Node && drawn.isDisposed();

export const watchNode: WatchObject<BABYLON.TransformNode> = (node, fate) => {
    node.onDisposeObservable.addOnce(() => { fate.gone(); });
};

export const liveDrawingSceneOf = (newRoot: () => BABYLON.Mesh): LiveDrawingScene<BABYLON.Mesh> => ({
    newRoot,
    optionsOf: drawn => (drawn as Inputs.Draw.DrawnTag).metadata?.options,
    attach: (drawn, root) => {
        if (drawn instanceof BABYLON.Node) {
            drawn.parent = root;
        }
    },
    remove: drawn => {
        if (isOverlay(drawn) && !isGone(drawn)) {
            drawn.dispose();
        }
    },
    watch: watchNode,
    isShown: root => root.isEnabled(),
});
