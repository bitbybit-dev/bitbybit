import * as pc from "playcanvas";
import type { LiveDrawingScene, WatchObject } from "@bitbybit-dev/core";
import type * as Inputs from "./inputs";

export const watchEntity: WatchObject<pc.Entity> = (entity, fate) => {
    ["remove", "removehierarchy"].forEach(name => { entity.on(name, () => { fate.taken(); }); });
    ["insert", "inserthierarchy"].forEach(name => { entity.on(name, () => { fate.back(); }); });
    entity.once("destroy", () => { fate.gone(); });
};

export const liveDrawingSceneOf = (newRoot: () => pc.Entity): LiveDrawingScene<pc.Entity> => ({
    newRoot,
    optionsOf: drawn => (drawn as Inputs.Draw.DrawnTag).bitbybitMeta?.options,
    attach: (drawn, root) => {
        if (drawn instanceof pc.GraphNode) {
            drawn.reparent(root);
        }
    },
    remove: drawn => {
        if (drawn instanceof pc.GraphNode) {
            drawn.destroy();
        }
    },
    watch: watchEntity,
    isShown: root => root.enabled,
});
