import type { FrameFunction } from "./render-loop-types";

export const addToLoop = (loop: FrameFunction[], update: FrameFunction): void => {
    loop.push(update);
};

export const takeFromLoop = (loop: FrameFunction[], update: FrameFunction): void => {
    const at = loop.indexOf(update);
    if (at === -1) {
        return;
    }
    const idle = (): void => undefined;
    loop[at] = idle;
    queueMicrotask(() => {
        const left = loop.indexOf(idle);
        if (left !== -1) {
            loop.splice(left, 1);
        }
    });
};
