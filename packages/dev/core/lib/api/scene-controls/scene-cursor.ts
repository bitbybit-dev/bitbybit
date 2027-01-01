import type { ShownCursors } from "./scene-stage-types";

const ENGINE_CURSORS = ["", "default", "pointer"];
const SHOWN_ON = new WeakMap<HTMLElement, ShownCursors>();

export class SceneCursor {
    private shown = "";

    constructor(private readonly element: HTMLElement) {}

    get isOverControl(): boolean {
        return this.shown !== "";
    }

    show(cursor: string): void {
        const isNew = cursor !== this.shown;
        const { style } = this.element;
        const { before, cursors } = SHOWN_ON.get(this.element) ?? { before: style.cursor, cursors: new Map<object, string>() };
        this.shown = cursor;
        if (isNew) {
            cursors.delete(this);
        }
        if (cursor !== "") {
            cursors.set(this, cursor);
        }
        if (cursors.size === 0) {
            SHOWN_ON.delete(this.element);
        } else {
            SHOWN_ON.set(this.element, { before, cursors });
        }
        const wanted = [...cursors.values()].at(-1) ?? before;
        if (style.cursor !== wanted && (isNew || ENGINE_CURSORS.includes(style.cursor))) {
            style.cursor = wanted;
        }
    }
}
