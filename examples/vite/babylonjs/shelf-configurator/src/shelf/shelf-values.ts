import { FRONTS, LIMITS, MOST_SHELVES, SMALLEST_OPENING, WOODS, defaultShelf, openHeight, shelvesThatFit } from "./shelf-plan";
import type { FillingId, FrontId, HourId, ShelfParams, ShelfValueInfos, ShelfValues, WoodId } from "./shelf-types";

export const COLUMN_INDEXES = defaultShelf.shelves.map((_, index) => index);

export function shelvesKey(column: number): string {
    return `shelves${column + 1}`;
}

export function valueInfos(params: ShelfParams): ShelfValueInfos {
    const sizes = Object.entries(LIMITS).map(([key, { label, ...limit }]): [string, ShelfValueInfos[string]] => [key, { name: label, value: params[key as keyof typeof LIMITS], ...limit }]);
    const columns = params.shelves.map((shelves, index): [string, ShelfValueInfos[string]] => [shelvesKey(index), {
        name: `Shelves of column ${index + 1}`, value: shelvesThatFit(shelves, params.height), min: 0, max: openHeight(params.height), step: 1, gap: SMALLEST_OPENING, most: MOST_SHELVES, unit: "cm",
    }]);
    const woods = Object.entries(WOODS).map(([value, { label, colour, pricePerSquareMetre }]) => ({ value, title: label, color: colour, note: `${pricePerSquareMetre} € per m²` }));
    const fronts = Object.entries(FRONTS).map(([value, { label, note }]) => ({ value, title: label, note }));
    return {
        ...Object.fromEntries(sizes), ...Object.fromEntries(columns),
        wood: { name: "Wood", value: params.wood, options: woods },
        front: { name: "Doors", value: params.front, options: fronts },
        hour: { name: "Light", value: params.hour, options: [{ value: "day", title: "Day" }, { value: "evening", title: "Evening" }] },
        filling: { name: "Things on it", value: params.filling, options: [{ value: "styled", title: "Styled" }, { value: "empty", title: "Empty" }] },
    };
}

function shelvesOf(values: ShelfValues, column: number): number[] {
    const shelves = values.get(shelvesKey(column));
    return Array.isArray(shelves) ? shelves.map(Number) : [];
}

export function paramsOf(values: ShelfValues): ShelfParams {
    const size = (key: keyof typeof LIMITS): number => Number(values.get(key));
    return {
        columnWidth: size("columnWidth"),
        height: size("height"),
        depth: size("depth"),
        columns: size("columns"),
        shelves: COLUMN_INDEXES.map((column) => shelvesOf(values, column)),
        wood: values.get("wood") as WoodId,
        front: values.get("front") as FrontId,
        hour: values.get("hour") as HourId,
        filling: values.get("filling") as FillingId,
    };
}

export function fitShelvesToHeight(values: ShelfValues): void {
    const { height } = paramsOf(values);
    for (const column of COLUMN_INDEXES) {
        values.limit(shelvesKey(column), { max: openHeight(height), value: shelvesThatFit(shelvesOf(values, column), height) });
    }
}
