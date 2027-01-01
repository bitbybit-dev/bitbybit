import type { Bay, Board, BoardKind, CutListRow, Front, FrontId, Point, ShelfParams, SizeKey, SizeLimit, Wood, WoodId } from "./shelf-types";

export const BOARD = 2.4;
export const LEFT = -92;
export const SMALLEST_OPENING = 16;
export const MOST_SHELVES = 7;
const SHELF_RECESS = 1.5;

const PLINTH = 6;
const PLINTH_RECESS = 5;
const CABINET = 36;
const BACK = 0.8;
const DOOR = 1.9;
const DOOR_GAP = 0.3;
const WIDEST_DOOR = 52;
const PRICE_PER_BOARD = 9;
const PRICE_PER_LAMP = 24;
const SQUARE_CENTIMETRES = 10000;

export const LIMITS: Record<SizeKey, SizeLimit> = {
    columnWidth: { label: "Column width", min: 40, max: 90, step: 1, unit: "cm" },
    height: { label: "Height", min: 120, max: 250, step: 1, unit: "cm" },
    depth: { label: "Depth", min: 26, max: 50, step: 1, unit: "cm" },
    columns: { label: "Columns", min: 1, max: 4, step: 1 },
};

export const WOODS: Record<WoodId, Wood> = {
    oak: { label: "Natural oak", texture: "oak", tint: [2.5, 2.75, 2.75], colour: "#c5a987", roughness: 0.62, pricePerSquareMetre: 148 },
    walnut: { label: "Walnut", texture: "walnut", tint: [2.9, 2.5, 1.9], colour: "#6d5040", roughness: 0.5, pricePerSquareMetre: 196 },
    smoked: { label: "Smoked oak", texture: "oak", tint: [0.5, 0.52, 0.55], colour: "#5b4a3d", roughness: 0.56, pricePerSquareMetre: 168 },
    black: { label: "Black oak", texture: "oak", tint: [0.095, 0.14, 0.21], colour: "#292827", roughness: 0.5, pricePerSquareMetre: 158 },
};

export const FRONTS: Record<FrontId, Front> = {
    fluted: { label: "Fluted", note: "Round ribs", pricePerDoor: 120 },
    plain: { label: "Plain", note: "One board", pricePerDoor: 64 },
    open: { label: "Open", note: "No doors", pricePerDoor: 0 },
};

export const defaultShelf: ShelfParams = {
    columnWidth: 58,
    height: 212,
    depth: 36,
    columns: 3,
    shelves: [[38, 76, 120], [56, 88, 124], [32, 78, 110], [44, 90, 126]],
    wood: "walnut",
    front: "fluted",
    hour: "day",
    filling: "styled",
};

export const FLOOR_OF_COLUMN = PLINTH + 2 * BOARD + CABINET;

export function openHeight(height: number): number {
    return height - FLOOR_OF_COLUMN - BOARD;
}

export function columnLeft(index: number, columnWidth: number): number {
    return LEFT + BOARD + index * (columnWidth + BOARD);
}

export function rightSide({ columns, columnWidth }: Pick<ShelfParams, "columns" | "columnWidth">): number {
    return columnLeft(columns, columnWidth);
}

export function shelvesThatFit(shelves: readonly number[], height: number): number[] {
    return shelves.filter((shelf) => shelf <= openHeight(height) - SMALLEST_OPENING);
}

function between(name: string, kind: BoardKind, slot: string, low: Point, high: Point): Board {
    const size: Point = [high[0] - low[0], high[1] - low[1], high[2] - low[2]];
    return { name, kind, slot, size, center: [low[0] + size[0] / 2, low[1] + size[1] / 2, low[2] + size[2] / 2] };
}

function doorsOf(column: number, { columnWidth, depth }: ShelfParams): Board[] {
    const count = columnWidth > WIDEST_DOOR ? 2 : 1;
    const width = (columnWidth - DOOR_GAP * (count + 1)) / count;
    return Array.from({ length: count }, (_, index) => {
        const left = columnLeft(column, columnWidth) + DOOR_GAP + index * (width + DOOR_GAP);
        return between("Door", "door", `door${column}.${index}`, [left, PLINTH + BOARD + DOOR_GAP, -depth], [left + width, PLINTH + BOARD + CABINET - DOOR_GAP, DOOR - depth]);
    });
}

export function boardsOf(params: ShelfParams): Board[] {
    const { columnWidth, height, depth, columns, shelves, front } = params;
    const right = rightSide(params);
    const base = PLINTH + BOARD;
    const frame = [
        between("Plinth", "plinth", "plinth", [LEFT + PLINTH_RECESS, 0, PLINTH_RECESS - depth], [right - PLINTH_RECESS, PLINTH, -1]),
        between("Bottom", "slab", "bottom", [LEFT, PLINTH, -depth], [right, base, 0]),
        between("Top", "slab", "top", [LEFT, height - BOARD, -depth], [right, height, 0]),
        ...Array.from({ length: columns + 1 }, (_, index) => {
            const edge = columnLeft(index, columnWidth);
            return between("Upright", "upright", `upright${index}`, [edge - BOARD, base, -depth], [edge, height - BOARD, 0]);
        }),
    ];
    const inColumns = shelves.slice(0, columns).flatMap((places, column) => {
        const left = columnLeft(column, columnWidth);
        const lying = (name: string, slot: string, bottom: number, recess: number): Board => (
            between(name, "shelf", slot, [left, bottom, recess - depth], [left + columnWidth, bottom + BOARD, -BACK])
        );
        return [
            between("Back", "back", `back${column}`, [left, base, -BACK], [left + columnWidth, height - BOARD, 0]),
            lying("Cabinet top", `cabinet${column}`, base + CABINET, 0),
            ...(front === "open" ? [] : doorsOf(column, params)),
            ...shelvesThatFit(places, height).map((place, index) => lying("Shelf", `shelf${column}.${index}`, FLOOR_OF_COLUMN + place - BOARD, SHELF_RECESS)),
        ];
    });
    return [...frame, ...inColumns];
}

export function baysOf({ columnWidth, height, depth, columns, shelves, front }: ShelfParams): Bay[] {
    return shelves.slice(0, columns).flatMap((places, column) => {
        const left = columnLeft(column, columnWidth);
        const floors = [0, ...shelvesThatFit(places, height)];
        const ceilings = [...floors.slice(1).map((place) => place - BOARD), openHeight(height)];
        const bay = (index: number, bottom: number, top: number): Bay => ({
            column, index,
            size: [columnWidth, top - bottom, depth - BACK - SHELF_RECESS],
            center: [left + columnWidth / 2, (bottom + top) / 2, (SHELF_RECESS - depth - BACK) / 2],
        });
        const cabinet = front === "open" ? [bay(floors.length, PLINTH + BOARD, PLINTH + BOARD + CABINET)] : [];
        return [...floors.map((floor, index) => bay(index, FLOOR_OF_COLUMN + floor, FLOOR_OF_COLUMN + (ceilings[index] ?? 0))), ...cabinet];
    });
}

export function cutListOf(boards: Board[]): CutListRow[] {
    const rows = new Map<string, CutListRow>();
    for (const { name, size } of boards) {
        const sorted = [...size].sort((a, b) => b - a).map((length) => Math.round(length * 10) / 10) as Point;
        const key = `${name} ${sorted.join(" ")}`;
        const row = rows.get(key) ?? { name, size: sorted, count: 0 };
        rows.set(key, { ...row, count: row.count + 1 });
    }
    return [...rows.values()];
}

function largestFace(size: Point): number {
    const [first = 0, second = 0] = [...size].sort((a, b) => b - a);
    return first * second;
}

export function priceOf(boards: Board[], { wood, front }: ShelfParams): number {
    const squareMetres = boards.reduce((sum, { size }) => sum + largestFace(size), 0) / SQUARE_CENTIMETRES;
    const count = (kind: BoardKind): number => boards.filter((board) => board.kind === kind).length;
    return Math.round(squareMetres * WOODS[wood].pricePerSquareMetre + boards.length * PRICE_PER_BOARD
        + count("door") * FRONTS[front].pricePerDoor + count("shelf") * PRICE_PER_LAMP);
}

export function withShelfMoved(shelves: readonly number[], index: number, to: number, height: number): number[] {
    const lowest = (shelves[index - 1] ?? 0) + SMALLEST_OPENING;
    const highest = Math.floor((shelves[index + 1] ?? openHeight(height)) - SMALLEST_OPENING);
    return shelves.map((shelf, at) => (at === index ? Math.min(Math.max(Math.round(to), lowest), highest) : shelf));
}

export function withShelfAdded(shelves: readonly number[], height: number): number[] {
    const edges = [0, ...shelves, openHeight(height)];
    const openings = shelves.concat(openHeight(height)).map((top, index) => ({ bottom: edges[index] ?? 0, size: top - (edges[index] ?? 0) }));
    const largest = openings.reduce((best, opening) => (opening.size > best.size ? opening : best));
    const fits = shelves.length < MOST_SHELVES && largest.size >= 2 * SMALLEST_OPENING;
    return fits ? [...shelves, Math.round(largest.bottom + largest.size / 2)].sort((a, b) => a - b) : [...shelves];
}
