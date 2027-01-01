import { FRONTS, LIMITS, WOODS } from "../shelf/shelf-plan";
import type { ShelfValues, SizeKey } from "../shelf/shelf-types";
import { COLUMN_INDEXES } from "../shelf/shelf-values";
import { make } from "./elements";
import { choiceField, columnField, sizeField } from "./fields";
import type { Panel, PanelHandlers } from "./ui-types";
import { woodSwatch } from "./wood-swatch";

const SIZE_KEYS = Object.keys(LIMITS) as SizeKey[];

const CUT_LIST_COLUMNS = ["Board", "Size in cm", "Count"];

const PRICE = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export function mountPanel(root: HTMLElement, values: ShelfValues, handlers: PanelHandlers): Panel {
    const woods = Object.entries(WOODS).map(([value, wood]) => ({ value, title: wood.label, picture: woodSwatch(wood) }));
    const fronts = Object.entries(FRONTS).map(([value, { label }]) => ({ value, title: label, picture: make("i", { className: `door ${value}` }) }));
    const looks = [
        choiceField("wood", "Wood", "woods", woods, values, handlers),
        choiceField("front", "Doors", "fronts", fronts, values, handlers),
    ];
    const sizes = SIZE_KEYS.map((key) => sizeField(key, values, handlers));
    const columns = COLUMN_INDEXES.map((column) => columnField(column, values, handlers));
    const room = [
        choiceField("hour", "Light", "switch", [{ value: "day", title: "Day" }, { value: "evening", title: "Evening" }], values, handlers),
        choiceField("filling", "Things on it", "switch", [{ value: "styled", title: "Styled" }, { value: "empty", title: "Empty" }], values, handlers),
    ];
    const elements = (fields: typeof sizes): HTMLElement[] => fields.map(({ element }) => element);

    const price = make("strong", { className: "price" }, "-");
    const rows = make("tbody");
    const download = make("button", { type: "button", className: "download" }, "Download for CAD");
    const status = make("p", { className: "status", role: "status" });
    download.addEventListener("click", handlers.onDownload);
    root.replaceChildren(
        make("header", {}, make("div", {}, make("h1", {}, "Library wall"), make("p", {}, "Made to your size")), price),
        make("div", { className: "scroll" },
            ...elements(looks),
            make("section", { className: "sizes", ariaLabel: "Size" }, ...elements(sizes)),
            make("div", { className: "room" }, ...elements(room)),
            make("details", {}, make("summary", {}, "Shelf heights"), make("div", { className: "columns" }, ...elements(columns))),
            make("details", {}, make("summary", {}, "Cut list"), make("table", {}, make("thead", {}, make("tr", {}, ...CUT_LIST_COLUMNS.map((title) => make("th", { scope: "col" }, title)))), rows)),
        ),
        make("footer", {}, download, status),
    );

    const fields = [...looks, ...sizes, ...columns, ...room];
    const sync = (): void => {
        document.documentElement.dataset["hour"] = String(values.get("hour"));
        fields.forEach((field) => { field.sync(); });
    };
    values.subscribe(sync);
    sync();

    return {
        showQuote: (amount, cutList) => {
            price.textContent = PRICE.format(amount);
            rows.replaceChildren(...cutList.map(({ name, size, count }) => make("tr", {}, make("td", {}, name), make("td", {}, size.join(" × ")), make("td", {}, String(count)))));
        },
        showStatus: (text) => { status.textContent = text; },
    };
}
