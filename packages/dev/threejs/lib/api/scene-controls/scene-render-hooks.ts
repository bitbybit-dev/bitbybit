import type * as THREEJS from "three";
import type { HookLink, RenderHook, RenderMoment } from "./scene-controls-types";

const links = new WeakMap<RenderHook, HookLink>();

const hookOf = (scene: Record<RenderMoment, RenderHook>, moment: RenderMoment): RenderHook => scene[moment];

function put(scene: THREEJS.Scene, moment: RenderMoment, { before, own }: HookLink): void {
    Reflect.deleteProperty(scene, moment);
    if (own) {
        Object.defineProperty(scene, moment, { ...own, value: before });
    }
}

export function hookIntoRender(scene: THREEJS.Scene, moment: RenderMoment, called: RenderHook): () => void {
    const link: HookLink = { before: hookOf(scene, moment), own: Object.getOwnPropertyDescriptor(scene, moment) };
    let listener: RenderHook | undefined = called;
    const hook: RenderHook = (...given) => {
        link.before.apply(scene, given);
        listener?.(...given);
    };
    links.set(hook, link);
    scene[moment] = hook;
    return () => {
        listener = undefined;
        const top = hookOf(scene, moment);
        if (top === hook) {
            put(scene, moment, link);
            return;
        }
        let above = links.get(top);
        while (above && above.before !== hook) {
            above = links.get(above.before);
        }
        if (above) {
            above.before = link.before;
            above.own = link.own;
        }
    };
}
