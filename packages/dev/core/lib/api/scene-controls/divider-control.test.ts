import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { press } from "./__test__/fake-host";
import { bayLimits, canSplit, cutsOf, dividerScaleOf, edgesOf, movedCut, placeInBay, resizedBay, withCut } from "./divider-cuts";
import type { SceneDividerOptions } from "./scene-kinds-types";
import type { SceneValueInfo } from "./scene-values-types";

const shelf: SceneDividerOptions = { kind: "divider", value: "shelves", update: "live", place: { from: [-1, -1, 0], direction: [0, 1, 0], across: [1, 0, 0], length: 2, width: 2 } };
const places: SceneValueInfo = { value: [100], min: 0, max: 200, step: 5, gap: 20, unit: "cm", name: "Bay" };

describe("a divider", () => {
    let bench: Bench;

    const at = (place: number, across: number = 0.5): [number, number] => bench.host.screen([-1 + across * 2, -1 + place * 0.01, 0]);
    const start = (info: Partial<SceneValueInfo> = {}, options: Partial<SceneDividerOptions> = {}, type: "mouse" | "touch" = "mouse"): void => {
        bench = new Bench({ shelves: { ...places, ...info } }, {}, type);
        bench.controls.add({ ...shelf, ...options });
        bench.host.run(0.2);
        if (type === "mouse") {
            bench.hand.move(at(50));
        } else {
            bench.hand.tap(at(50));
        }
        bench.host.run();
    };
    const count: Partial<SceneValueInfo> = { value: 2, min: 2, max: 5, step: 1, unit: "", name: "Shelves" };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("puts a new divider where a bay is clicked, on the step", () => {
        // Arrange
        start();

        // Act
        bench.click(at(52));

        // Assert
        expect(bench.finals).toEqual([{ shelves: [50, 100] }]);
    });

    it("leaves a turn of the camera that starts on a bay to the camera", () => {
        // Arrange
        start();

        // Act
        bench.hand.down(at(50));
        bench.sweep(at(50), at(80, 0.9));
        bench.hand.up(at(80, 0.9));

        // Assert
        expect(bench.made).toEqual([]);
    });

    it("moves a divider and stops short of its neighbours", () => {
        // Arrange
        start({ value: [60, 100, 150] });

        // Act
        bench.hand.move(at(100));
        bench.host.run(0.3);
        bench.hand.down(at(100));
        bench.hand.drag(at(118));
        bench.hand.drag(at(135));
        bench.hand.up(at(135));

        // Assert
        expect(bench.made).toEqual([[{ shelves: [60, 120, 150] }, false], [{ shelves: [60, 130, 150] }, false], [{ shelves: [60, 130, 150] }, true]]);
    });

    it("keeps the height a field of the page takes over when the press leaves it", () => {
        // Arrange
        start({ value: [50, 100] });
        const field = document.createElement("input");
        field.addEventListener("blur", () => { bench.values.set("shelves", [70, 100]); });
        document.body.append(field);
        field.focus();

        // Act
        bench.hand.down(at(100));
        bench.sweep(at(100), at(130));
        bench.hand.up(at(130));

        // Assert
        expect(bench.finals).toEqual([{ shelves: [70, 100] }, { shelves: [70, 130] }]);
    });

    it("takes a divider away when it is dragged out of its bay, and says so first", () => {
        // Arrange
        start({ value: [60, 100, 150] });
        bench.hand.move(at(100));
        bench.host.run(0.3);

        // Act
        bench.hand.down(at(100));
        bench.hand.drag(at(180));
        bench.host.run(0.4);
        const said = bench.host.texts();
        bench.hand.up(at(180));

        // Assert
        expect(said).toContain("Remove");
        expect(bench.finals).toEqual([{ shelves: [60, 150] }]);
    });

    it("takes a divider away on two quick clicks, not on two slow ones", () => {
        // Arrange
        start();

        // Act
        bench.click(at(100));
        bench.click(at(100));
        const slow = [...bench.finals];
        bench.hand.tap(at(100));

        // Assert
        expect(slow).toEqual([]);
        expect(bench.finals).toEqual([{ shelves: [] }]);
    });

    it("gives the places back on Escape", () => {
        // Arrange
        start();
        bench.hand.move(at(100));
        bench.host.run(0.3);

        // Act
        bench.hand.down(at(100));
        bench.hand.drag(at(130));
        press("Escape");
        bench.hand.up(at(130));

        // Assert
        expect(bench.values.get("shelves")).toEqual([100]);
        expect(bench.made.at(-1)).toEqual([{ shelves: [100] }, true]);
    });

    it("keeps the bays alike when the value is their count", () => {
        // Arrange
        start({ value: 1, min: 0, max: 3, step: 1, unit: "" });

        // Act
        bench.click(at(50));
        bench.click(at(20));
        bench.click(at(20));

        // Assert
        expect(bench.finals).toEqual([{ shelves: 2 }, { shelves: 3 }]);
    });

    it("takes no divider away below the least count, however it is asked, and says so", () => {
        // Arrange
        start(count);
        const line = at(200 / 3);

        // Act
        bench.click(line);
        bench.hand.tap(line);
        bench.host.run(0.3);
        const said = bench.host.texts();
        bench.host.run(5);
        bench.hand.down(line);
        bench.sweep(line, at(170));
        bench.host.run(0.3);
        const warned = bench.host.texts();
        bench.hand.up(at(170));

        // Assert
        expect(said).toContain("Min 2");
        expect(warned).not.toContain("Remove");
        expect(bench.finals).toEqual([]);
    });

    it("counts by the step of the count", () => {
        // Arrange
        start({ ...count, value: 1, min: 1, max: 4, step: 2 });
        const drawn = (place: number): number => bench.host.seenNear(at(place, 0.1), 3);
        const [coming, elsewhere] = [drawn(50), drawn(200 / 3)];

        // Act
        bench.click(at(50));
        bench.click(at(75));
        bench.click(at(50));
        bench.hand.tap(at(50));

        // Assert
        expect(coming).toBeGreaterThan(0.2);
        expect(elsewhere).toBeLessThan(0.1);
        expect(bench.finals).toEqual([{ shelves: 3 }, { shelves: 1 }]);
    });

    it("shows on touch where a tap would put a divider, until the finger turns the camera or stays too long", () => {
        // Arrange
        start({}, {}, "touch");
        const marked = (): boolean => bench.host.texts().some((text) => text.includes("|"));
        const look = (): boolean => {
            bench.host.run(0.1);
            return marked();
        };

        // Act
        bench.hand.down(at(150));
        const under = look();
        bench.sweep(at(150), at(20, 0.9));
        const turned = look();
        bench.hand.up(at(20, 0.9));
        bench.hand.down(at(150));
        const again = look();
        bench.hand.now += 3000;
        bench.hand.up(at(150));

        // Assert
        expect([under, turned, again, look()]).toEqual([true, false, true, false]);
        expect(bench.made).toEqual([]);
    });

    it("can be split and moved by a finger", () => {
        // Arrange
        start({}, {}, "touch");

        // Act
        bench.hand.tap(at(50));
        bench.host.run(0.3);
        bench.hand.down(at(100));
        bench.sweep(at(100), at(140));
        bench.hand.up(at(140));

        // Assert
        expect(bench.finals).toEqual([{ shelves: [50, 100] }, { shelves: [50, 140] }]);
    });

    it.each([[[]], [[60]]])("closes the number of a bay that is gone when the dividers left are %j", (left) => {
        // Arrange
        start({ value: [60, 100] });
        bench.controls.type("shelves");
        const field = document.querySelector("input")!;
        press("Tab", field, { shiftKey: true });
        const open = document.activeElement === field;

        // Act
        bench.values.limit("shelves", { value: left });
        bench.host.run(0.2);

        // Assert
        expect(open).toBe(true);
        expect(document.activeElement).not.toBe(field);
        expect(bench.finals).toEqual([]);
    });

    it("starts with its last number when Shift and Tab come to it", () => {
        // Arrange
        start({ value: [60, 100] });

        // Act
        bench.controls.type("shelves");
        const field = document.querySelector("input")!;
        press("Tab", field, { shiftKey: true });
        field.value = "80";
        field.dispatchEvent(new Event("input"));
        press("Enter", field);

        // Assert
        expect(bench.finals).toEqual([{ shelves: [60, 120] }]);
    });

    it("types the size of a bay, and Tab goes on to the next", () => {
        // Arrange
        start();

        // Act
        press("6", bench.host.element);
        const field = document.querySelector("input")!;
        field.value = "60";
        field.dispatchEvent(new Event("input"));
        press("Tab", field);
        const next = document.querySelector("input")!;
        next.value = "50";
        next.dispatchEvent(new Event("input"));
        press("Enter", next);

        // Assert
        expect(bench.finals).toEqual([{ shelves: [60] }, { shelves: [150] }]);
    });

    it("splits nothing while it is locked, and says why", () => {
        // Arrange
        start({ disabled: true, hint: "Fixed in this model" });

        // Act
        bench.click(at(50));
        bench.host.run(0.3);

        // Assert
        expect(bench.made).toEqual([]);
        expect(bench.host.texts()).toContain("Fixed in this model");
    });

    it.each([
        { max: 0.6, gap: 0.2, step: 0.1, most: 2 }, { max: 0.3, gap: 0.1, step: 0.1, most: 2 }, { max: 0.7, gap: 0.1, step: 0.1, most: 6 },
        { max: 1.4, gap: 0.2, step: 0.1, most: 6 }, { max: 60, gap: 20, step: 10, most: 2 }, { max: 1, gap: 0.3, step: 0.1, most: 2 },
    ])("has room for $most dividers of $gap between 0 and $max", ({ most, ...info }) => {
        // Act
        const scale = dividerScaleOf({ ...info, min: 0, value: [] });

        // Assert
        expect(scale.most).toBe(most);
    });

    it("keeps to the step beside an end that is off it", () => {
        // Arrange
        const scale = dividerScaleOf({ value: [50], min: 0, max: 103, step: 5 });

        // Act
        const [moved, added] = [movedCut([50], 0, 200, scale), placeInBay([90], 1, 101, scale)];

        // Assert
        expect([moved, added]).toEqual([[95], 95]);
    });

    it("stays in a bay that has no place on the step", () => {
        // Arrange
        const scale = dividerScaleOf({ value: [1, 12], min: 0, max: 100, step: 5, gap: 5 });

        // Act
        const place = placeInBay([1, 12], 1, 8, scale);

        // Assert
        expect(place).toBeGreaterThanOrEqual(6);
        expect(place).toBeLessThanOrEqual(7);
    });

    it("shrinks no bay under its least size, however dividers are added, moved and sized", () => {
        // Arrange
        const action = fc.tuple(fc.constantFrom("add", "move", "size"), fc.double({ min: -50, max: 250, noNaN: true }), fc.nat(8));
        const scaleOf = (cuts: readonly number[]): ReturnType<typeof dividerScaleOf> => dividerScaleOf({ ...places, value: cuts, min: 3, max: 203, gap: 17 });

        // Act
        const holds = fc.property(fc.array(action, { maxLength: 30 }), (actions) => {
            let cuts = cutsOf({ value: [103] });
            for (const [what, place, which] of actions) {
                const scale = scaleOf(cuts);
                const bay = which % (cuts.length + 1);
                if (what === "add" && canSplit(cuts, bay, scale)) {
                    cuts = withCut(cuts, placeInBay(cuts, bay, place, scale));
                } else if (what === "move" && cuts.length > 0) {
                    cuts = movedCut(cuts, which % cuts.length, place, scale);
                } else if (what === "size" && cuts.length > 0) {
                    const { min, max } = bayLimits(cuts, bay, scale);
                    cuts = resizedBay(cuts, bay, Math.max(min, Math.min(max, place)), scale);
                }
                const edges = edgesOf(cuts, scale);
                const sizes = edges.slice(1).map((edge, index) => edge - edges[index]!);
                expect(sizes.every((size) => size >= 20 - 1e-6)).toBe(true);
                expect(cuts.every((cut) => Math.abs((cut - 3) / 5 - Math.round((cut - 3) / 5)) < 1e-6)).toBe(true);
            }
        });

        // Assert
        fc.assert(holds);
    });
});
