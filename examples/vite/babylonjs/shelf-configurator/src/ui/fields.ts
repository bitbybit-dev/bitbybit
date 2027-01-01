import { LIMITS, withShelfAdded, withShelfMoved } from "../shelf/shelf-plan";
import type { ShelfValues, SizeKey } from "../shelf/shelf-types";
import { paramsOf, shelvesKey } from "../shelf/shelf-values";
import { make } from "./elements";
import type { Choice, Field, PanelHandlers } from "./ui-types";

function reportFocus(element: HTMLElement, key: string, { onFocus }: PanelHandlers): void {
    element.addEventListener("focusin", () => { onFocus(key); });
    element.addEventListener("focusout", () => { onFocus(); });
}

export function sizeField(key: SizeKey, values: ShelfValues, handlers: PanelHandlers): Field {
    const { label, unit, min, max, step } = LIMITS[key];
    const input = make("input", { type: "range", id: key, min: String(min), max: String(max), step: String(step) });
    const output = make("output");
    input.addEventListener("input", () => { values.set(key, input.valueAsNumber, false); });
    input.addEventListener("change", () => { values.set(key, input.valueAsNumber); });
    reportFocus(input, key, handlers);
    return {
        element: make("div", { className: "size" }, make("label", { htmlFor: key }, label), output, input),
        sync: () => {
            const value = Number(values.get(key));
            input.value = String(value);
            input.style.setProperty("--done", String((value - min) / (max - min)));
            output.replaceChildren(make("strong", {}, String(value)), unit ? ` ${unit}` : "");
        },
    };
}

export function choiceField(key: string, legend: string, className: string, choices: readonly Choice[], values: ShelfValues, handlers: PanelHandlers): Field {
    const chosen = make("span", { className: "chosen" });
    const inputs = choices.map(({ value }) => {
        const input = make("input", { type: "radio", name: key, value });
        input.addEventListener("change", () => { values.set(key, value); });
        return input;
    });
    const element = make("fieldset", { className }, make("legend", {}, legend, chosen), make("div", { className: "choices" }, ...choices.map(({ title, picture }, index) => (
        make("label", { title }, inputs[index] ?? "", ...(picture ? [picture] : []), make("span", { className: "name" }, title))
    ))));
    reportFocus(element, key, handlers);
    return {
        element,
        sync: () => {
            const current = String(values.get(key));
            inputs.forEach((input) => { input.checked = input.value === current; });
            chosen.textContent = choices.find(({ value }) => value === current)?.title ?? "";
        },
    };
}

export function columnField(column: number, values: ShelfValues, handlers: PanelHandlers): Field {
    const key = shelvesKey(column);
    const heights = make("div", { className: "heights" });
    const shelves = (): number[] => paramsOf(values).shelves[column] ?? [];
    const height = (): number => paramsOf(values).height;

    const shelfRow = (index: number): HTMLElement => {
        const name = `Shelf ${index + 1} of column ${column + 1}`;
        const input = make("input", { type: "number", step: "1", min: "0", ariaLabel: `${name}, height in cm` });
        input.addEventListener("change", () => {
            if (!Number.isNaN(input.valueAsNumber)) {
                values.set(key, withShelfMoved(shelves(), index, input.valueAsNumber, height()));
            }
            input.value = String(shelves()[index]);
        });
        const remove = make("button", { type: "button", ariaLabel: `Remove ${name.toLowerCase()}` }, "×");
        remove.addEventListener("click", () => {
            values.set(key, shelves().filter((_, at) => at !== index));
            const nearest = heights.querySelectorAll("input")[Math.min(index, shelves().length - 1)];
            (add.disabled ? nearest : add)?.focus();
        });
        return make("span", { className: "shelf" }, input, remove);
    };
    const add = make("button", { type: "button", className: "add", ariaLabel: `Add a shelf to column ${column + 1}` }, "+");
    add.addEventListener("click", () => { values.set(key, withShelfAdded(shelves(), height())); });
    const element = make("div", { className: "column", role: "group", ariaLabel: `Shelves of column ${column + 1}` }, make("span", { className: "number" }, String(column + 1)), heights, add);
    reportFocus(element, key, handlers);

    return {
        element,
        sync: () => {
            const current = shelves();
            element.hidden = column >= paramsOf(values).columns;
            add.disabled = withShelfAdded(current, height()).length === current.length;
            if (heights.childElementCount !== current.length) {
                heights.replaceChildren(...current.map((_, index) => shelfRow(index)));
            }
            heights.querySelectorAll("input").forEach((input, index) => { input.value = String(current[index]); });
        },
    };
}
