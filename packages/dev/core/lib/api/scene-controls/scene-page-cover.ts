import type { Base } from "@bitbybit-dev/base";
import { interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { placeOnPage } from "./scene-element";
import type { PageBand } from "./scene-element-types";
import { PAGE_COVER } from "./scene-page-cover.constants";

function seenAt(root: DocumentOrShadowRoot, [x, y]: Base.Vector2): Element | undefined {
    const found = root.elementFromPoint?.(x, y) ?? undefined;
    const inner = found?.shadowRoot;
    return inner && inner !== root ? seenAt(inner, [x, y]) ?? found : found;
}

function holds(outer: Element, inner: Element): boolean {
    let node: Node | null = inner;
    while (node && node !== outer) {
        node = node instanceof ShadowRoot ? node.host : node.parentNode;
    }
    return node !== null;
}

function isCovered(element: HTMLElement, place: Base.Vector2): boolean {
    const seen = seenAt(element.ownerDocument, place);
    return seen !== undefined && !holds(seen, element);
}

export function liftOverPage(element: HTMLElement, { left, right, top, bottom, most }: PageBand): number {
    const floor = bottom + PAGE_COVER.room;
    const rows = Math.ceil((floor - top + most) / PAGE_COVER.step);
    const step = (floor - top + most) / rows;
    const tall = Math.ceil((floor - top) / step);
    const [startX, startY] = placeOnPage(element, [left, floor]);
    const [endX, endY] = placeOnPage(element, [right, top - most]);
    const columns = Array.from({ length: PAGE_COVER.columns }, (_, column) => interpolated(startX, endX, column / (PAGE_COVER.columns - 1)));
    const covered = Array.from({ length: rows + 1 }, (_, row) => columns.some((x) => isCovered(element, [x, interpolated(startY, endY, row / rows)])));
    const free = covered.findIndex((_, row) => row + tall <= rows && !covered.slice(row, row + tall + 1).includes(true));
    return Math.max(0, free) * step;
}
