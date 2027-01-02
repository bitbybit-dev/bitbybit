import type { Base } from "@bitbybit-dev/base";
import { distance2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { placeInElement } from "./scene-element";
import { focusedElement } from "./scene-entry";
import { keepFromScene, keepFromSceneUntilLifted } from "./scene-input-guard";
import type { PressedPointer, SceneInputTarget, ScenePointer } from "./scene-input-types";
import { HELD_EVENTS, NUMBER_KEY, OUTSIDE, TAP_MILLISECONDS, TAP_PIXELS } from "./scene-input.constants";

const HEARD_ON = new WeakMap<HTMLElement, Set<SceneInput>>();

const isSlider = (element: Element): boolean => element instanceof HTMLInputElement && element.type === "range";

export class SceneInput {
    pointer: ScenePointer;
    private holder: number | undefined;
    private pressed: PressedPointer | undefined;
    private swallowsClick = false;
    private readonly others = new Set<number>();
    private readonly ending = new AbortController();

    constructor(private readonly element: HTMLElement, private readonly target: SceneInputTarget) {
        const view = element.ownerDocument.defaultView;
        this.pointer = { x: OUTSIDE, y: OUTSIDE, inside: false, coarse: view?.matchMedia?.("(pointer: coarse)").matches ?? false };
        this.listen("pointerdown", (event) => { this.down(event); });
        this.listen("pointermove", (event) => { this.move(event); });
        this.listen("pointerup", (event) => { this.up(event, false); });
        this.listen("pointercancel", (event) => { this.up(event, true); });
        this.listen("lostpointercapture", (event) => { this.lost(event); });
        this.listen("pointerleave", (event) => { this.leave(event); });
        this.listen("click", (event) => { this.click(event); });
        this.listen("wheel", () => { this.target.turning(); });
        for (const name of HELD_EVENTS) {
            this.listen(name, (event) => {
                if (this.holding) {
                    keepFromScene(event);
                }
            });
        }
        HEARD_ON.set(element, (HEARD_ON.get(element) ?? new Set()).add(this));
        view?.addEventListener("keydown", (event) => { this.key(event); }, { signal: this.ending.signal });
    }

    get holding(): boolean { return this.holder !== undefined; }

    get turning(): boolean { return this.pressed !== undefined; }

    takes(event: KeyboardEvent): boolean {
        if (event.defaultPrevented || event.isComposing) {
            return false;
        }
        if (event.key === "Escape") {
            return this.target.takesEscape;
        }
        const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
        return plain && NUMBER_KEY.test(event.key) && this.keysAreFree() && this.target.takesNumbers;
    }

    letGo(): void {
        if (this.holder !== undefined) {
            this.swallowsClick = true;
            keepFromSceneUntilLifted(this.element, this.holder);
        }
        this.holder = undefined;
    }

    dispose(): void {
        this.letGo();
        this.ending.abort();
        HEARD_ON.get(this.element)?.delete(this);
    }

    private listen<K extends keyof HTMLElementEventMap>(name: K, heard: (event: HTMLElementEventMap[K]) => void): void {
        this.element.addEventListener(name, heard, { capture: true, passive: false, signal: this.ending.signal });
    }

    private placeOf(event: PointerEvent): Base.Vector2 {
        return placeInElement(this.element, [event.clientX, event.clientY]);
    }

    private down(event: PointerEvent): void {
        const [x, y] = this.placeOf(event);
        if (this.holding) {
            event.stopImmediatePropagation();
            keepFromSceneUntilLifted(this.element, event.pointerId);
            return;
        }
        this.pointer = { x, y, inside: true, coarse: event.pointerType !== "mouse" };
        this.swallowsClick = false;
        if (event.isPrimary) {
            this.others.clear();
        }
        this.others.delete(event.pointerId);
        const isAlone = this.others.size === 0;
        this.pressed = undefined;
        this.target.arrived();
        this.leavePage(event);
        if (event.button <= 0 && isAlone && this.target.pressed(x, y)) {
            this.holder = event.pointerId;
            this.capture(event.pointerId);
            keepFromScene(event);
            HEARD_ON.get(this.element)?.forEach((input) => { input.givenAway(event.pointerId); });
        } else {
            this.others.add(event.pointerId);
            this.pressed = { id: event.pointerId, at: [x, y], time: event.timeStamp, moved: !isAlone || event.button > 0 };
        }
        this.target.stirred();
    }

    private givenAway(id: number): void {
        if (this.pressed?.id === id) {
            this.pressed.moved = true;
        }
    }

    private leavePage(event: PointerEvent): void {
        const focused = focusedElement(this.element.ownerDocument);
        if (focused instanceof HTMLElement && !event.composedPath().includes(focused)) {
            focused.blur();
        }
    }

    private click(event: MouseEvent): void {
        if (this.swallowsClick) {
            this.swallowsClick = false;
            event.stopImmediatePropagation();
            event.preventDefault();
        }
    }

    private capture(id: number): void {
        try {
            this.element.setPointerCapture(id);
        } catch { }
    }

    private move(event: PointerEvent): void {
        const [x, y] = this.placeOf(event);
        const lifted = event.pointerType === "mouse" && event.buttons === 0;
        if (lifted && (this.holding || this.pressed)) {
            this.up(event, false);
        }
        if (this.holding) {
            event.stopImmediatePropagation();
            if (event.pointerId === this.holder) {
                this.pointer = { ...this.pointer, x, y };
                this.target.dragged(x, y);
                this.target.stirred();
            }
            return;
        }
        this.pointer = { x, y, inside: true, coarse: event.pointerType !== "mouse" };
        if (this.pressed && !this.pressed.moved && distance2([x, y], this.pressed.at) > TAP_PIXELS) {
            this.pressed.moved = true;
            this.target.strayed();
            this.target.turning();
        }
        this.target.stirred();
    }

    private up(event: PointerEvent, cancelled: boolean): void {
        this.others.delete(event.pointerId);
        if (event.pointerId === this.holder) {
            event.stopImmediatePropagation();
            this.holder = undefined;
            this.swallowsClick = true;
            if (cancelled) {
                this.target.cancelled();
            } else {
                this.target.released();
            }
        } else if (event.pointerId === this.pressed?.id) {
            const { moved, time, at } = this.pressed;
            this.pressed = undefined;
            if (!cancelled && !moved && event.timeStamp - time < TAP_MILLISECONDS) {
                this.target.tapped(at[0], at[1]);
            } else {
                this.target.strayed();
            }
        }
        if (event.pointerType !== "mouse") {
            this.away();
        }
        this.target.stirred();
    }

    private lost(event: PointerEvent): void {
        if (event.pointerId === this.holder) {
            this.up(event, true);
        }
    }

    private leave(event: PointerEvent): void {
        if (event.pointerType === "mouse" && !this.holding) {
            this.away();
            this.target.stirred();
        }
    }

    private away(): void {
        this.pointer = { ...this.pointer, x: OUTSIDE, y: OUTSIDE, inside: false };
    }

    private key(event: KeyboardEvent): void {
        if (this.takes(event) && (event.key === "Escape" ? this.target.escaped() : this.target.typed(event.key))) {
            event.preventDefault();
            event.stopPropagation();
            this.target.stirred();
        }
    }

    private keysAreFree(): boolean {
        const { ownerDocument } = this.element;
        const focused = focusedElement(ownerDocument);
        return !focused || focused === ownerDocument.body || focused === this.element || isSlider(focused);
    }
}
