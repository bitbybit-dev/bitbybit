import type { BitByBitBase } from "@bitbybit-dev/babylonjs";
import { BOARD, FLOOR_OF_COLUMN, FRONTS, LEFT, WOODS, columnLeft, openHeight, rightSide } from "../shelf/shelf-plan";
import type { Point, ShelfParams, ShelfValues } from "../shelf/shelf-types";
import { paramsOf, shelvesKey } from "../shelf/shelf-values";
import type { SceneControls, ShelfControls } from "./scene-types";
import { DOORS_NAME, SHELF_NAME } from "./showroom";

const GAP = 9;
const ABOVE_FLOOR = 0.3;
const WOOD_MARKER_HEIGHT = 0.93;
const DOOR_MARKER_HEIGHT = 25;

export function mountControls(bitbybit: BitByBitBase, values: ShelfValues, drawn: () => ShelfParams): ShelfControls {
    const controls = bitbybit.sceneControls.create({ values, style: { look: "hairline", accent: { onDark: "#ffc16b", onLight: "#a8481f" } } });

    controls.add({
        kind: "rail", value: "columnWidth",
        place: () => ({ from: [LEFT + BOARD, ABOVE_FLOOR, -drawn().depth - GAP], direction: [1, 0, 0], ticks: [0, 0, -1], facing: [0, 1, -1] }),
    });
    controls.add({
        kind: "rail", value: "height",
        place: () => ({ from: [LEFT - GAP, 0, -drawn().depth], direction: [0, 1, 0], ticks: [-1, 0, 0] }),
    });
    controls.add({
        kind: "rail", value: "depth",
        place: () => ({ from: [rightSide(drawn()) + BOARD + GAP, ABOVE_FLOOR, 0], direction: [0, 0, -1], ticks: [1, 0, 0], facing: [0, 1, 0] }),
    });
    controls.add({
        kind: "repeat", value: "columns",
        format: (count) => (count === 1 ? "1 column" : `${count} columns`),
        module: (index) => [columnOutline(index, drawn())],
        place: () => ({ from: [LEFT + BOARD, drawn().height + GAP, -drawn().depth], direction: [1, 0, 0], size: drawn().columnWidth + BOARD, ticks: [0, 1, 0] }),
    });
    controls.add({ kind: "choice", value: "wood" });
    controls.add({ kind: "choice", value: "front" });
    controls.addPart({
        id: "wood", meshes: [SHELF_NAME], title: "Wood", note: () => WOODS[paramsOf(values).wood].label, opens: ["wood"],
        anchor: () => [rightSide(drawn()) + BOARD, drawn().height * WOOD_MARKER_HEIGHT, -drawn().depth],
    });
    controls.addPart({
        id: "doors", meshes: [DOORS_NAME], title: "Doors", note: () => FRONTS[paramsOf(values).front].label, opens: ["front"],
        anchor: () => [(LEFT + rightSide(drawn())) / 2, DOOR_MARKER_HEIGHT, -drawn().depth - 1],
    });

    let divided = 0;
    return {
        highlight: (key) => { controls.highlight(key); },
        followHour: (hour) => { controls.setBackdrop(hour === "evening" ? "dark" : "light"); },
        showDividersOf: (columns) => {
            for (; divided < columns; divided++) {
                controls.add(dividers(divided, values, drawn));
            }
            for (; divided > columns; divided--) {
                controls.remove(shelvesKey(divided - 1));
            }
        },
    };
}

function dividers(column: number, values: ShelfValues, drawn: () => ShelfParams): Parameters<SceneControls["add"]>[0] {
    const key = shelvesKey(column);
    return {
        kind: "divider", value: key,
        place: () => ({
            from: [columnLeft(column, drawn().columnWidth), FLOOR_OF_COLUMN, -drawn().depth],
            direction: [0, 1, 0], across: [1, 0, 0], facing: [0, 0, -1],
            length: values.describe(key)?.max ?? openHeight(drawn().height),
            width: drawn().columnWidth,
        }),
    };
}

function columnOutline(index: number, { columnWidth, depth, height }: ShelfParams): Point[] {
    const left = columnLeft(index, columnWidth);
    const right = left + columnWidth;
    return [[left, 0, -depth], [right, 0, -depth], [right, height, -depth], [left, height, -depth], [left, 0, -depth]];
}
