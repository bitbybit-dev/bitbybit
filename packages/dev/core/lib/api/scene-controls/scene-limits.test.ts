import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking } from "./__test__/fake-host";
import type { SceneControlLook } from "./scene-controls-types";
import type { SceneControlOptions } from "./scene-kinds-types";
import type { SceneValueInfo } from "./scene-values-types";

const RAIL: SceneControlOptions = { kind: "rail", value: "width", place: { from: [-1, 0, 0], direction: [1, 0, 0], scale: 0.01 } };
const MIDDLE = [400, 300] as const;

const number = (limits: Partial<SceneValueInfo> = {}): SceneValueInfo => ({ value: 100, min: 0, max: 200, ...limits });

const READS_LIMITS: SceneControlOptions[] = [
    RAIL,
    { kind: "dial", value: "width", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 1 } },
    { kind: "repeat", value: "width", place: { from: [0, 0, 0], direction: [1, 0, 0], size: 1 } },
    { kind: "divider", value: "width", place: { from: [0, 0, 0], direction: [0, 1, 0], across: [1, 0, 0], length: 1, width: 1 } },
    { kind: "pad", values: ["depth", "width"], place: { from: [0, 0, 0], directions: [[1, 0, 0], [0, 1, 0]] } },
    { kind: "arrow", values: ["depth", "height", "width"], place: { from: [0, 0, 0] } },
    { kind: "shape", values: ["xs", "ys"], place: { from: [0, 0, 0], directions: [[1, 0, 0], [0, 1, 0]] } },
    { kind: "mover", id: "mover", values: { along: "width" }, place: { from: [0, 0, 0], along: [1, 0, 0], across: [0, 0, 1], up: [0, 1, 0], radius: 1 } },
    { kind: "plane", id: "plane", values: { offset: "width" }, place: { frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, size: 1 } },
    { kind: "choice", value: "width", place: [0, 1, 0] },
];

const READS_NONE: [kind: string, options: SceneControlOptions][] = [
    ["a gizmo", { kind: "gizmo", id: "it", values: { position: "spot" } }],
    ["a choice of names", { kind: "choice", id: "it", value: "wheel", place: [0, 1, 0] }],
    ["picture cards", { kind: "cards", id: "it", value: "wheel" }],
    ["a switch", { kind: "choice", id: "it", value: "lit", place: [0, 1, 0] }],
];

describe("the limits of a value", () => {
    let bench: Bench;
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        readyPage();
        warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    });

    afterEach(() => { leavePage(bench); });

    const drawn = (): number => bench.host.strokes.reduce((all, { vertices }) => all + vertices, 0);

    const newBench = (infos: Record<string, SceneValueInfo>): Bench => {
        bench = new Bench({ width: number(), depth: number(), height: number(), ...infos });
        return bench;
    };

    it.each(READS_LIMITS.map((options) => [options.kind, options] as const))("are refused for the kind %s when one of them has no end", (_, options) => {
        // Arrange
        const endless = { min: -10, max: Infinity };
        newBench({ width: number(endless), xs: { value: [0, 1, 2] }, ys: { value: [0, 1, 2], ...endless } });
        const name = options.kind === "shape" ? "ys" : "width";

        // Act & Assert
        expect(() => bench.controls.add(options)).toThrow(`The \`max\` of the value "${name}" is Infinity, and a control needs a finite number there.`);
    });

    it.each(["min", "step", "typedStep"] as const)("are refused when `%s` is no number", (limit) => {
        // Arrange
        newBench({ width: number({ [limit]: NaN }) });

        // Act & Assert
        expect(() => bench.controls.add(RAIL)).toThrow(`The \`${limit}\` of the value "width" is NaN, and a control needs a finite number there.`);
    });

    it.each(READS_NONE)("do not matter to %s", (_, options) => {
        // Arrange
        const endless = { min: -Infinity, max: Infinity };
        newBench({ spot: { value: [0, 0, 0], ...endless }, lit: { value: true, ...endless }, wheel: { value: "a", options: [{ value: "a", title: "A" }], ...endless } });

        // Act
        bench.controls.add(options);

        // Assert
        expect(bench.controls.stands("it")).toBe(true);
    });

    it("are refused for a gizmo when one of them is no number, and hide it when that happens later", () => {
        // Arrange
        newBench({ spot: { value: [0, 0, 0], min: NaN, max: 5 }, place: { value: [0, 0, 0], min: -5, max: 5 } });
        bench.controls.add({ kind: "gizmo", id: "it", values: { position: "place" } });
        bench.host.run(1);
        const before = drawn();

        // Act
        const add = (): unknown => bench.controls.add({ kind: "gizmo", id: "other", values: { position: "spot" } });
        bench.values.limit("place", { max: NaN });
        bench.host.run(1);

        // Assert
        expect(add).toThrow("The `min` of the value \"spot\" is NaN, and a control needs a number there.");
        expect([before > 0, drawn(), bench.controls.stands("it")]).toEqual([true, 0, false]);
    });

    describe("that lose their end while the control is in use", () => {
        let info: SceneValueInfo;
        let changed: () => void;
        const cancel = vi.fn();

        beforeEach(() => {
            info = number();
            cancel.mockClear();
            bench = new Bench({}, {
                values: {
                    describe: () => info,
                    preview: () => undefined,
                    commit: () => undefined,
                    cancel,
                    subscribe: (listener) => {
                        changed = listener;
                        return () => undefined;
                    },
                },
            });
            bench.controls.add(RAIL);
            bench.hand.move(MIDDLE);
            bench.host.run(1);
        });

        const change = (limits: Partial<SceneValueInfo>): void => {
            info = number(limits);
            changed();
            bench.host.run(1);
        };

        it("hide the control and say why once", () => {
            // Arrange
            const before = drawn();

            // Act
            change({ max: Infinity });
            change({ max: Infinity });

            // Assert
            expect(before).toBeGreaterThan(0);
            expect(drawn()).toBe(0);
            expect(bench.controls.stands("width")).toBe(false);
            expect(warn.mock.calls).toEqual([["The `max` of the value \"width\" is Infinity, and a control needs a finite number there."]]);
        });

        it("take back a drag", () => {
            // Arrange
            bench.hand.down(MIDDLE);
            bench.sweep(MIDDLE, [500, 300]);

            // Act
            change({ min: -Infinity });

            // Assert
            expect(cancel).toHaveBeenCalledWith({ width: 100 });
            expect(bench.controls.takesEscape).toBe(false);
        });

        it("bring the control back once they are numbers again", () => {
            // Arrange
            change({ max: Infinity });

            // Act
            change({});

            // Assert
            expect(drawn()).toBeGreaterThan(0);
            expect(bench.controls.stands("width")).toBe(true);
        });
    });

    describe("that lie far apart", () => {
        const MOST_POINTS = 10_000;

        it.each<SceneControlLook>(["hairline", "line", "beam", "beads"])("draw only the marks near the grip in the look %s", (look) => {
            // Arrange
            bench = new Bench({ width: { value: 5e8, min: 0, max: 1e9 } }, { style: look });
            bench.controls.add({ kind: "rail", value: "width", place: { from: [-5e5, 0, 0], direction: [1, 0, 0], scale: 0.001 } });
            bench.host.run(1);

            // Act
            bench.hand.move(MIDDLE);
            bench.host.run(1);

            // Assert
            expect(drawn()).toBeGreaterThan(0);
            expect(drawn()).toBeLessThan(MOST_POINTS);
        });

        it("keep the marks on both sides of the place where a closed rail meets itself", () => {
            // Arrange
            bench = new Bench({ width: { value: 0, min: 0, max: 60_000 } }, { style: "beads" });
            bench.host.pose = poseLooking([0, 0, 0.5], [0, 0, 0]);
            bench.controls.add({ kind: "rail", value: "width", place: { points: [[0, 0, 0], [10, 0, 0], [10, 10, 0], [-10, 10, 0], [-10, 0, 0]], closed: true, stretched: true } });
            bench.host.run(1);

            // Act
            bench.hand.move(MIDDLE);
            bench.host.run(2);

            // Assert
            const across = bench.host.strokes[0]!.points.filter((_, index) => index % 3 === 0);
            expect(across.filter((x) => x < -0.05).length).toBeGreaterThan(0);
            expect(across.filter((x) => x > 0.05).length).toBeGreaterThan(0);
        });
    });
});
