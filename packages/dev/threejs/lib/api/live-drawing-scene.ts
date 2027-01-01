import * as THREEJS from "three";
import type { LiveDrawingScene, WatchObject } from "@bitbybit-dev/core";
import type * as Inputs from "./inputs";

const withAllThatHolds = (object: THREEJS.Object3D): THREEJS.Object3D[] => object.parent === null ? [object] : [object, ...withAllThatHolds(object.parent)];

export const watchObject: WatchObject<THREEJS.Object3D> = (object, fate) => {
    let watched: THREEJS.Object3D[] = [];
    const taken = (): void => { watch(); fate.taken(); };
    const back = (): void => { watch(); fate.back(); };
    const watch = (): void => {
        watched.forEach(each => { each.removeEventListener("removed", taken); each.removeEventListener("added", back); });
        watched = withAllThatHolds(object);
        watched.forEach(each => { each.addEventListener("removed", taken); each.addEventListener("added", back); });
    };
    watch();
};

const isSeenIn = (scene: THREEJS.Scene, object: THREEJS.Object3D | null): boolean =>
    object !== null && object.visible && (object === scene || isSeenIn(scene, object.parent));

export const liveDrawingSceneOf = (sceneOf: () => THREEJS.Scene, newRoot: () => THREEJS.Group, remove: (drawn: THREEJS.Object3D) => void): LiveDrawingScene<THREEJS.Group> => ({
    newRoot,
    optionsOf: drawn => (drawn as Inputs.Draw.DrawnTag).userData?.options,
    attach: (drawn, root) => {
        if (drawn instanceof THREEJS.Object3D) {
            root.add(drawn);
        }
    },
    remove: drawn => {
        if (drawn instanceof THREEJS.Object3D) {
            remove(drawn);
        }
    },
    watch: watchObject,
    isShown: root => isSeenIn(sceneOf(), root),
});
