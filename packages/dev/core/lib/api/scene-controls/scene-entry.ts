import type { SceneControlWords } from "./scene-controls-types";
import type { EntryField } from "./scene-entry-types";
import { placeOnPage } from "./scene-element";
import { CARET_ON, CARET_TIME, ENTRY_INPUT_HEIGHT, ENTRY_INPUT_STYLE, ENTRY_INPUT_WIDTH, LARGE_STEP, LIMIT_SLACK } from "./scene-entry.constants";
import type { LabelEntry } from "./scene-label-types";
import { goneRound, onGrid, stepped, type SceneNumbers } from "./scene-numbers";
import type { LoopScale } from "./scene-numbers-types";
import { INCH_UNITS } from "./scene-numbers.constants";
import { typedValue } from "./scene-typed-value";

export function focusedElement(root: DocumentOrShadowRoot): Element | null {
    const focused = root.activeElement;
    return focused?.shadowRoot ? focusedElement(focused.shadowRoot) ?? focused : focused;
}

const typingScale = (scale: LoopScale): LoopScale => ({ ...scale, step: scale.typedStep ?? scale.step });

export class SceneEntry {
    onNext: (backwards: boolean) => void = () => undefined;
    onChange: () => void = () => undefined;
    private field: EntryField | undefined;
    private value = 0;
    private untouched: string | undefined;
    private before: Element | null = null;
    private readonly input: HTMLInputElement;

    constructor(private readonly element: HTMLElement, private readonly numbers: SceneNumbers, private readonly words: SceneControlWords) {
        const input = element.ownerDocument.createElement("input");
        input.type = "text";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.tabIndex = -1;
        input.enterKeyHint = "done";
        input.style.cssText = ENTRY_INPUT_STYLE;
        input.setAttribute("aria-hidden", "true");
        input.addEventListener("keydown", (event) => { this.key(event); });
        input.addEventListener("blur", () => { this.blurred(); });
        input.addEventListener("input", () => { this.sayWhetherRefused(); });
        for (const name of ["input", "keyup", "select"]) {
            input.addEventListener(name, () => { this.onChange(); });
        }
        this.input = input;
    }

    get open(): boolean { return this.field !== undefined; }

    get text(): string { return this.input.value; }

    get from(): number { return this.input.selectionStart ?? 0; }

    get to(): number { return this.input.selectionEnd ?? 0; }

    get typed(): number | undefined {
        const scale = this.field?.scale();
        const typed = scale && typedValue(this.input.value, this.value, scale, this.numbers.decimalMark);
        return typed === undefined ? undefined : goneRound(typed, typingScale(scale!));
    }

    get range(): string {
        const scale = this.field?.scale();
        return scale ? `${this.numbers.written(scale.min, scale)} – ${this.numbers.written(scale.max, scale)}` : "";
    }

    get refused(): boolean {
        const { typed, field } = this;
        const scale = field?.scale();
        return typed === undefined || !scale ? this.text !== "" : typed > scale.max || typed < scale.min;
    }

    picture(time: number): LabelEntry {
        const { text, from, to, range, refused } = this;
        return { text, from, to, range, refused, unit: this.field?.scale().unit ?? "", caret: time % CARET_TIME < CARET_ON };
    }

    belongsTo(owner: object): boolean { return this.field?.owner === owner; }

    start(field: EntryField, first?: string): void {
        this.finish(true);
        const { input } = this;
        const scale = field.scale();
        if (!input.isConnected) {
            (this.element.parentNode ?? this.element.ownerDocument.body).appendChild(input);
        }
        this.before = focusedElement(this.element.ownerDocument);
        this.field = field;
        this.value = field.value;
        input.inputMode = scale.min < 0 || INCH_UNITS.includes(scale.unit) ? "text" : "decimal";
        input.setAttribute("aria-label", `${field.name}, ${this.range} ${scale.unit}`.trim());
        input.setAttribute("aria-hidden", "false");
        const text = this.numbers.written(field.value, scale);
        this.untouched = first === undefined ? text : undefined;
        input.value = first ?? text;
        this.sayWhetherRefused();
        input.focus({ preventScroll: true });
        input.setSelectionRange(first?.length ?? 0, input.value.length);
        this.onChange();
    }

    place(x: number, y: number): void {
        const [left, top] = placeOnPage(this.element, [x, y]);
        this.input.style.transform = `translate(${String(Math.round(left - ENTRY_INPUT_WIDTH / 2))}px, ${String(Math.round(top - ENTRY_INPUT_HEIGHT / 2))}px)`;
    }

    finish(keep: boolean): void {
        const { field, typed } = this;
        if (!field) {
            return;
        }
        const untouched = this.input.value === this.untouched;
        const scale = field.scale();
        this.field = undefined;
        this.leave();
        this.onChange();
        if (!keep || typed === undefined || untouched) {
            return;
        }
        const { min, max, unit } = scale;
        const value = onGrid(typed, typingScale(scale));
        if (value !== this.value) {
            field.apply(value);
        }
        if (typed > max + LIMIT_SLACK) {
            field.refuse(`${this.words.max} ${this.numbers.written(max, scale)} ${unit}`.trim());
        } else if (typed < min - LIMIT_SLACK) {
            field.refuse(`${this.words.min} ${this.numbers.written(min, scale)} ${unit}`.trim());
        }
    }

    dispose(): void {
        this.field = undefined;
        this.input.remove();
    }

    private leave(): void {
        this.input.blur();
        this.input.setAttribute("aria-hidden", "true");
        if (this.before instanceof HTMLElement) {
            this.before.focus({ preventScroll: true });
        }
        this.before = null;
    }

    private sayWhetherRefused(): void {
        this.input.setAttribute("aria-invalid", String(this.refused));
    }

    private blurred(): void {
        if (this.field && this.element.ownerDocument.hasFocus()) {
            this.before = null;
            this.finish(true);
        }
    }

    private key(event: KeyboardEvent): void {
        if (!this.field || event.isComposing) {
            return;
        }
        event.stopPropagation();
        const direction = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
        if (event.key === "Enter") {
            event.preventDefault();
            this.finish(true);
        } else if (event.key === "Escape") {
            event.preventDefault();
            this.takeBack(this.field);
        } else if (event.key === "Tab") {
            event.preventDefault();
            this.finish(true);
            this.onNext(event.shiftKey);
        } else if (direction !== 0) {
            event.preventDefault();
            this.nudge(this.field, direction * (event.shiftKey ? LARGE_STEP : 1));
        }
    }

    private takeBack(field: EntryField): void {
        const nudged = this.value !== field.value;
        this.finish(false);
        if (nudged) {
            field.apply(field.value);
        }
    }

    private nudge(field: EntryField, steps: number): void {
        const scale = field.scale();
        this.value = stepped(this.typed ?? this.value, steps, scale);
        field.apply(this.value);
        this.untouched = this.numbers.written(this.value, scale);
        this.input.value = this.untouched;
        this.sayWhetherRefused();
        this.input.select();
        this.onChange();
    }
}
