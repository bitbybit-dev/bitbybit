import type { Base } from "@bitbybit-dev/base";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking } from "./__test__/fake-host";
import type { SceneControlOptions } from "./scene-kinds-types";
import { LABEL_MARGIN } from "./scene-label.constants";
import type { SceneValueInfo, SceneValueInfos } from "./scene-values-types";

type Pixels = [x: number, y: number];

interface NumberedControl {
    name: string;
    options: SceneControlOptions;
    touchedAt?: Base.Point3;
}

const WIDTH = 160;
const from: Base.Point3 = [-1.5, 1, 0];
const directions: [Base.Vector3, Base.Vector3] = [[1, 0, 0], [0, 1, 0]];
const part: SceneValueInfo = { value: 0, min: -1000, max: 1000, step: 1 };
const infos: SceneValueInfos = {
    width: { value: WIDTH, min: 0, max: 300, step: 1 }, depth: { value: 45, min: 0, max: 90, step: 1 },
    x: { ...part, value: WIDTH }, y: part, z: part,
    along: { value: [0, WIDTH], min: 0, max: 300, step: 1 }, out: { value: [20, 45], min: 0, max: 90, step: 1 },
    shelves: { value: [WIDTH], min: 0, max: 220, step: 1, gap: 10 },
    place: { value: [0, 0, 0], min: -10, max: 10 },
};
const controls: NumberedControl[] = [
    { name: "a rail", options: { kind: "rail", value: "width", place: { from, direction: [1, 0, 0], scale: 0.01 }, resting: "dimension" } },
    { name: "a pad", options: { kind: "pad", values: ["width", "depth"], place: { from, directions, scale: 0.01 }, resting: "dimension" } },
    { name: "an arrow", options: { kind: "arrow", values: ["x", "y", "z"], place: { from, scale: 0.01 }, resting: "dimension" } },
    { name: "a shape", options: { kind: "shape", values: ["along", "out"], place: { from, directions, scale: 0.01 } }, touchedAt: [0.1, 1.45, 0] },
    { name: "a divider", options: { kind: "divider", value: "shelves", place: { from: [-1, -1, 0], direction: [0, 1, 0], across: [1, 0, 0], length: 2.2, width: 2 } }, touchedAt: [0, 0, 0] },
];

describe.each(controls)("a finger beside the number of $name", ({ options, touchedAt }) => {
    let bench: Bench;

    beforeEach(() => {
        readyPage();
        bench = new Bench(infos, {}, "touch");
        bench.host.pose = poseLooking([0, 0, 8], [0, 0, 0]);
        bench.controls.add(options);
        bench.host.run(1);
        if (touchedAt) {
            bench.hand.tap(bench.host.screen(touchedAt));
            bench.host.run(0.5);
        }
    });

    afterEach(() => { leavePage(bench); });

    const underNumber = (pixels: number): Pixels => {
        const { center, up } = bench.host.images.find(({ canvas, shown }) => shown && canvas.texts.includes(String(WIDTH)))!.shown!;
        const [x, edge] = bench.host.screen(center.map((part, axis) => part - up[axis]! / 2) as Base.Point3);
        return [x, edge - LABEL_MARGIN + pixels];
    };
    const typesAt = (place: Pixels): boolean => {
        bench.hand.tap(place);
        bench.host.run(0.05);
        return document.activeElement?.tagName === "INPUT";
    };
    const addGrip = (place: Pixels): void => {
        const [[left, top], [right, down]] = [bench.host.screen([0, 0, 0]), bench.host.screen([1, -1, 0])];
        bench.values.set("place", [(place[0] - left) / (right - left), -(place[1] - top) / (down - top), 0]);
        bench.controls.add({ kind: "gizmo", id: "tool", values: { position: "place" }, update: "live" });
        bench.host.run(0.5);
    };

    it("types into the number when nothing else is there", () => {
        // Act
        const types = typesAt(underNumber(5));

        // Assert
        expect(types).toBe(true);
    });

    it("takes the grip it lies on, not the number next to it", () => {
        // Arrange
        const place = underNumber(5);
        addGrip(place);
        const before = bench.finals.length;

        // Act
        bench.hand.down(place);
        bench.sweep(place, [place[0] + 40, place[1] + 30]);
        bench.hand.up([place[0] + 40, place[1] + 30]);

        // Assert
        expect(bench.finals.slice(before).map(changes => Object.keys(changes))).toEqual([["place"]]);
        expect(document.activeElement?.tagName).not.toBe("INPUT");
    });

    it("types into the number it lies on, even with a grip behind it", () => {
        // Arrange
        const place = underNumber(-3);
        addGrip(place);

        // Act
        const types = typesAt(place);

        // Assert
        expect(types).toBe(true);
    });
});
