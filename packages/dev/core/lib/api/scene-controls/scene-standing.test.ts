import type { Base } from "@bitbybit-dev/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import type { SceneArrowOptions, SceneControlOptions, ScenePlaneOptions } from "./scene-kinds-types";
import type { SceneValueInfos } from "./scene-values-types";

const infos: SceneValueInfos = {
    width: { value: 100, min: 0, max: 200 }, depth: { value: 50, min: 0, max: 200 }, height: { value: 1 }, lit: { value: true },
    spot: { value: [0, 0, 0] }, way: { value: [0, 0, 0, 1] },
    wheel: { value: "a", options: [{ value: "a", title: "A" }, { value: "b", title: "B" }] },
};

const TWO_NUMBERS: number[] = [0, 1];

const STANDING: SceneControlOptions[] = [
    { kind: "rail", value: "width", place: { from: [0, 0, 0], direction: [1, 0, 0] } },
    { kind: "rail", value: "width", place: { start: [0, 0, 0], end: [1, 0, 0] } },
    { kind: "rail", value: "width", place: { points: [[0, 0, 0], [1, 0, 0]] } },
    { kind: "dial", value: "width", place: { center: [0, 0, 0], axis: [0, 1, 0], zero: [1, 0, 0], radius: 1 } },
    { kind: "repeat", value: "width", place: { from: [0, 0, 0], direction: [1, 0, 0], size: 1 } },
    { kind: "divider", value: "width", place: { from: [0, 0, 0], direction: [0, 1, 0], across: [1, 0, 0], length: 1, width: 1 } },
    { kind: "pad", values: ["width", "depth"], place: { from: [0, 0, 0], directions: [[1, 0, 0], [0, 0, 1]] } },
    { kind: "pad", values: ["width", "depth"], place: { at: (x, y) => [x, y, 0] } },
    { kind: "arrow", values: ["width", "depth", "height"], place: { from: [0, 0, 0] } },
    { kind: "mover", id: "mover", values: { along: "width" }, place: { from: [0, 0, 0], along: [1, 0, 0], across: [0, 0, 1], up: [0, 1, 0], radius: 1 } },
    { kind: "plane", id: "plane", values: { offset: "width", flipped: "lit" }, place: { frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, size: 1 } },
    { kind: "gizmo", id: "gizmo", values: { position: "spot", turn: "way" } },
    { kind: "gizmo", id: "gizmo", values: { position: "spot" }, place: { from: [0, 1, 0], scale: 0.01 } },
    { kind: "choice", value: "lit", place: [0, 1, 0] },
    { kind: "choice", value: "lit" },
    { kind: "cards", value: "wheel" },
];

const LOST: [why: string, options: SceneControlOptions][] = [
    ["a rail without a direction", { kind: "rail", value: "width", place: () => ({ from: [0, 0, 0], direction: [0, 0, 0] }) }],
    ["a rail without a scale", { kind: "rail", value: "width", place: () => ({ from: [0, 0, 0], direction: [1, 0, 0], scale: 0 }) }],
    ["a rail that starts nowhere", { kind: "rail", value: "width", place: () => ({ from: [NaN, 0, 0], direction: [1, 0, 0] }) }],
    ["a rail that ends where it starts", { kind: "rail", value: "width", place: () => ({ start: [1, 0, 0], end: [1, 0, 0] }) }],
    ["a rail that faces nowhere", { kind: "rail", value: "width", place: () => ({ from: [0, 0, 0], direction: [1, 0, 0], facing: [0, 0, 0] }) }],
    ["a rail along one point", { kind: "rail", value: "width", place: () => ({ points: [[0, 0, 0]] }) }],
    ["a dial without a radius", { kind: "dial", value: "width", place: () => ({ center: [0, 0, 0], axis: [0, 1, 0], zero: [1, 0, 0], radius: 0 }) }],
    ["a dial around nowhere", { kind: "dial", value: "width", place: () => ({ center: [0, NaN, 0], axis: [0, 1, 0], zero: [1, 0, 0], radius: 1 }) }],
    ["a dial of an unknown radius", { kind: "dial", value: "width", place: () => ({ center: [0, 0, 0], axis: [0, 1, 0], zero: [1, 0, 0], radius: NaN }) }],
    ["a row of modules without a length", { kind: "repeat", value: "width", place: () => ({ from: [0, 0, 0], direction: [1, 0, 0], size: 0 }) }],
    ["a front without a width", { kind: "divider", value: "width", place: () => ({ from: [0, 0, 0], direction: [0, 1, 0], across: [1, 0, 0], length: 1, width: 0 }) }],
    ["a front of an unknown length", { kind: "divider", value: "width", place: () => ({ from: [0, 0, 0], direction: [0, 1, 0], across: [1, 0, 0], length: NaN, width: 1 }) }],
    ["a front whose sides are one line", { kind: "divider", value: "width", place: () => ({ from: [0, 0, 0], direction: [0, 1, 0], across: [0, 2, 0], length: 1, width: 1 }) }],
    ["a pad whose sides are one line", { kind: "pad", values: ["width", "depth"], place: () => ({ from: [0, 0, 0], directions: [[1, 0, 0], [-1, 0, 0]] }) }],
    ["a pad that starts nowhere", { kind: "pad", values: ["width", "depth"], place: () => ({ from: [0, 0, NaN], directions: [[1, 0, 0], [0, 1, 0]] }) }],
    ["an arrow without a scale", { kind: "arrow", values: ["width", "depth", "height"], place: () => ({ from: [0, 0, 0], scale: 0 }) }],
    ["an arrow whose directions lie in one plane", { kind: "arrow", values: ["width", "depth", "height"], place: () => ({ from: [0, 0, 0], directions: [[1, 0, 0], [0, 1, 0], [1, 1, 0]] }) }],
    ["a mover without a radius", { kind: "mover", id: "m", values: { turn: "width" }, place: () => ({ from: [0, 0, 0], along: [1, 0, 0], across: [0, 0, 1], up: [0, 1, 0], radius: 0 }) }],
    ["a mover that starts nowhere", { kind: "mover", id: "m", values: { along: "width" }, place: () => ({ from: [NaN, 0, 0], along: [1, 0, 0], across: [0, 0, 1], up: [0, 1, 0], radius: 1 }) }],
    ["a plane without a size", { kind: "plane", id: "p", values: { offset: "width" }, place: () => ({ frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, size: [1, 0] }) }],
    ["a plane without a normal", { kind: "plane", id: "p", values: { offset: "width" }, place: () => ({ frame: { origin: [0, 0, 0], normal: [0, 0, 0], direction: [1, 0, 0] }, size: 1 }) }],
    ["a rail along a curve that goes nowhere", { kind: "rail", value: "width", place: () => ({ at: (value) => [NaN, value, 0] }) }],
    ["a pad on a surface that is nowhere", { kind: "pad", values: ["width", "depth"], place: () => ({ at: (first, second) => [first, NaN, second] }) }],
    ["a gizmo counted from nowhere", { kind: "gizmo", id: "g", values: { position: "spot" }, place: () => ({ from: [0, NaN, 0] }) }],
    ["a gizmo without a scale", { kind: "gizmo", id: "g", values: { position: "spot" }, place: () => ({ scale: 0 }) }],
    ["a choice nowhere", { kind: "choice", value: "lit", place: () => [0, NaN, 0] }],
    ["a choice at two numbers", { kind: "choice", value: "lit", place: () => TWO_NUMBERS as Base.Point3 }],
];

const PAD: SceneControlOptions = { kind: "pad", id: "it", values: ["width", "depth"], place: { from: [0, 0, 0], directions: [[1, 0, 0], [0, 0, 1]] } };
const MOVER: SceneControlOptions = {
    kind: "mover", id: "it", values: { along: "width", across: "depth", up: "height", turn: "angle" },
    place: { from: [0, 0, 0], along: [1, 0, 0], across: [0, 0, 1], up: [0, 1, 0], radius: 1 },
};
const ARROW: SceneArrowOptions = { kind: "arrow", id: "it", values: ["width", "depth", "height"], place: { from: [0, 0, 0] } };
const PLANE: ScenePlaneOptions = {
    kind: "plane", id: "it", values: { offset: "width", turn: "angle", flipped: "lit" }, place: { frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, size: 1 },
};
const GIZMO: SceneControlOptions = { kind: "gizmo", id: "it", values: { position: "spot", turn: "way" } };
const RAIL: SceneControlOptions = { kind: "rail", id: "it", value: "width", place: { from: [0, 0, 0], direction: [1, 0, 0] } };

const nameOf = (options: SceneControlOptions): string => options.id ?? ("value" in options ? options.value : Object.values(options.values).join("."));

describe("whether a control has a place to stand", () => {
    let bench: Bench;

    beforeEach(() => {
        readyPage();
        bench = new Bench(infos);
    });

    afterEach(() => { leavePage(bench); });

    it.each(STANDING.map((options) => [options.kind, options] as const))("is so for a %s that has all it needs", (_, options) => {
        // Act
        bench.controls.add(options);

        // Assert
        expect(bench.controls.stands(nameOf(options))).toBe(true);
    });

    it.each(LOST)("is not so for %s, which draws nothing either", (_, options) => {
        // Act
        bench.controls.add(options);
        bench.host.run(1);

        // Assert
        expect(bench.controls.stands(nameOf(options))).toBe(false);
        expect(bench.host.strokes.reduce((sum, { vertices }) => sum + vertices, 0)).toBe(0);
        expect(bench.host.images.some(({ shown }) => shown !== undefined)).toBe(false);
    });

    it("is so for cards that lost the point they belong to: they stand in the picture, without a line to it", () => {
        // Act
        bench.controls.add({ kind: "cards", value: "wheel", place: () => [NaN, 0, 0] });
        bench.host.run(1);

        // Assert
        expect(bench.controls.stands("wheel")).toBe(true);
        expect(bench.host.images.some(({ shown }) => shown !== undefined)).toBe(true);
        expect(bench.host.strokes.every(({ finite }) => finite)).toBe(true);
    });

    it.each<[string, SceneControlOptions, SceneValueInfos, string[], stands: boolean, draws: boolean]>([
        ["a rail whose value is hidden", RAIL, {}, ["width"], false, false],
        ["a rail whose value is no number now", RAIL, { width: { value: NaN } }, [], false, false],
        ["a pad with one of its values hidden", PAD, {}, ["depth"], false, false],
        ["a pad with both values", PAD, {}, [], true, true],
        ["an arrow with one of its three values hidden", ARROW, {}, ["height"], false, false],
        ["an arrow that is only read", { ...ARROW, readOnly: true }, {}, [], false, true],
        ["cards without options", { kind: "cards", id: "it", value: "wheel", place: [0, 0, 0] }, { wheel: { value: "a", options: [] } }, [], false, false],
        ["a choice without options", { kind: "choice", id: "it", value: "wheel", place: [0, 0, 0] }, { wheel: { value: "a", options: [] } }, [], false, false],
        ["cards with every option locked", { kind: "cards", id: "it", value: "wheel" }, { wheel: { value: "a", options: [{ value: "a", title: "A", disabled: true }] } }, [], true, true],
        ["a mover that lost one side of its floor and keeps its other handles", MOVER, {}, ["depth"], false, true],
        ["a mover that is only turned no more", MOVER, {}, ["angle"], true, true],
        ["a plane that is only turned no more", PLANE, {}, ["angle"], true, true],
        ["a gizmo that lost its turn", GIZMO, {}, ["way"], false, false],
        ["a gizmo whose turn is no turn", GIZMO, { way: { value: [0, 0, 0, 0] } }, [], false, false],
        ["a plane without any value", PLANE, {}, ["width", "angle", "lit"], false, false],
        ["a mover without any value", MOVER, {}, ["width", "depth", "height", "angle"], false, false],
    ])("asks for a grip for every value there is: %s", (_, options, changed, hidden, stands, draws) => {
        // Arrange
        bench.controls.add(options);
        const now: SceneValueInfos = { ...infos, height: { value: 1 }, angle: { value: 10 }, ...changed };
        vi.spyOn(bench.values, "describe").mockImplementation((key) => (hidden.includes(key) ? undefined : now[key]));

        // Act
        bench.values.limit("lit", {});
        bench.host.run(1);

        // Assert
        expect(bench.controls.stands("it")).toBe(stands);
        expect(bench.host.strokes.some(({ vertices }) => vertices > 0) || bench.host.images.some(({ shown }) => shown !== undefined)).toBe(draws);
    });

    it("follows the place as it changes, and ends with the control", () => {
        // Arrange
        let radius = 1;
        bench.controls.add({ kind: "dial", value: "width", place: () => ({ center: [0, 0, 0], axis: [0, 1, 0], zero: [1, 0, 0], radius }) });
        const before = bench.controls.stands("width");

        // Act
        radius = 0;
        const without = bench.controls.stands("width");
        radius = 2;
        const again = bench.controls.stands("width");
        bench.controls.remove("width");

        // Assert
        expect([before, without, again, bench.controls.stands("width"), bench.controls.stands("nobody")]).toEqual([true, false, true, false, false]);
    });

    it("ends when one handle of a mover is removed, which leaves its value without a control", () => {
        // Arrange
        bench.controls.add({ kind: "mover", id: "it", values: { along: "width", up: "depth" }, place: { from: [0, 0, 0], along: [1, 0, 0], across: [0, 0, 1], up: [0, 1, 0], radius: 1 } });
        const before = bench.controls.stands("it");

        // Act
        bench.controls.remove("it.up");

        // Assert
        expect([before, bench.controls.stands("it")]).toEqual([true, false]);
    });

    it("ends when the controls are disposed of", () => {
        // Arrange
        bench.controls.add(RAIL);

        // Act
        bench.controls.dispose();

        // Assert
        expect(bench.controls.stands("it")).toBe(false);
    });

    it("says why a fixed place is refused", () => {
        // Act
        const add = (): unknown => bench.controls.add({ kind: "rail", value: "width", place: { from: [NaN, 0, 0], direction: [1, 0, 0] } });

        // Assert
        expect(add).toThrow("The place of a rail needs three finite numbers.");
    });
});
