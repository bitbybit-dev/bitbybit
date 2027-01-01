import { HELD_EVENTS, LIFTING_EVENTS } from "./scene-input.constants";

export function keepFromScene(event: Event): void {
    event.stopImmediatePropagation();
    if (event.cancelable) {
        event.preventDefault();
    }
}

export function keepFromSceneUntilLifted(element: HTMLElement, id: number): void {
    const lifted = new AbortController();
    const listen = <K extends keyof HTMLElementEventMap>(names: readonly K[], heard: (event: HTMLElementEventMap[K]) => void): void => {
        names.forEach((name) => { element.addEventListener(name, heard, { capture: true, passive: false, signal: lifted.signal }); });
    };
    const follow = (event: PointerEvent): void => {
        const { pointerId, pointerType, buttons, type } = event;
        if (pointerId !== id) {
            return;
        }
        if (type === "pointerdown" || (pointerType === "mouse" && type === "pointermove" && buttons === 0)) {
            lifted.abort();
            return;
        }
        keepFromScene(event);
        if (type !== "pointermove") {
            lifted.abort();
        }
    };
    listen(HELD_EVENTS, keepFromScene);
    listen(LIFTING_EVENTS, follow);
}
