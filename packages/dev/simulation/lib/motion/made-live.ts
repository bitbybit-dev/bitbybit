import type { LiveEnd, MadeLive } from "./motion-types";

export const madeLive = <Live>({ make, made }: MadeLive<Live>): Live => {
    const end: LiveEnd = { isOver: false, letGo: () => undefined };
    const live = make(() => {
        end.isOver = true;
        end.letGo();
    });
    const letGo = made?.(live);
    if (typeof letGo !== "function") {
        return live;
    }
    if (end.isOver) {
        letGo();
    } else {
        end.letGo = letGo;
    }
    return live;
};
