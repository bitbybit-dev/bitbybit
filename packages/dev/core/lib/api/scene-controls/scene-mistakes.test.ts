import type { Base } from "@bitbybit-dev/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { cube, press } from "./__test__/fake-host";
import type { SceneControlsOptions, ScenePartOptions } from "./scene-controls-types";
import type { SceneControlOptions, SceneRailOptions, SceneRailPlace } from "./scene-kinds-types";
import type { SceneValueInfos } from "./scene-values-types";

const infos: SceneValueInfos = {
    width: { value: 160, min: 100, max: 220, step: 1, unit: "cm", name: "Width" },
    height: { value: 74, min: 60, max: 120, step: 1, unit: "cm", name: "Height" },
    lights: { value: false, name: "Lights" },
    shelves: { value: [30, 60], min: 0, max: 90, name: "Shelves" },
    across: { value: 0.5, min: 0, max: 1, step: 0 },
    along: { value: 0.5, min: 0, max: 1, step: 0 },
    xs: { value: [0, 1], min: 0, max: 2, step: 0.1 },
    ys: { value: [0, 1], min: 0, max: 2, step: 0.1 },
};
const good: SceneRailPlace = { from: [-1, 0, 0], direction: [1, 0, 0], scale: 0.01 };
const width: SceneRailOptions = { kind: "rail", value: "width", place: good, update: "live" };
const height: SceneRailOptions = { kind: "rail", value: "height", place: { from: [1.4, -1, 0], direction: [0, 1, 0], scale: 0.01 } };

describe("an application that makes a mistake in a callback", () => {
    let bench: Bench;
    let broken: boolean;

    const at = (value: number): [number, number] => bench.host.screen([-1 + value * 0.01, 0, 0]);
    const beside = (): [number, number] => bench.host.screen([1.4, -1 + 0.74, 0]);
    const reports = (): string[] => {
        const told: string[] = [];
        for (let left = vi.getTimerCount(); left > 0; left--) {
            try {
                vi.advanceTimersToNextTimer();
            } catch (mistake) {
                told.push((mistake as Error).message);
            }
        }
        return told;
    };
    const may = <T>(value: T, mistake: string = "No such part"): (() => T) => () => {
        if (broken) {
            throw new Error(mistake);
        }
        return value;
    };
    const start = (options: Partial<SceneControlsOptions> = {}): void => {
        bench = new Bench(infos, { reducedMotion: true, ...options });
        bench.host.scene = [cube("door", [-2, 1, 0], 0.2)];
        broken = false;
    };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it.each<[string, () => SceneControlOptions]>([
        ["place", () => ({ ...width, place: may(good) })],
        ["format", () => ({ ...width, format: may("160") })],
        ["marks", () => ({ ...width, marks: may([{ value: 120, title: "Small" }]) })],
    ])("in the %s of a control loses that control alone, hears of it once and has it back when it works again", (_, options) => {
        // Arrange
        start();
        bench.controls.add(options()).add(height);
        bench.controls.highlight("width");
        bench.host.run(0.5);
        const before = bench.host.seenNear(at(160), 12);

        // Act
        broken = true;
        bench.host.run(0.5);
        const during = [bench.host.seenNear(at(160), 12), bench.host.seenNear(beside(), 12)];
        const told = reports();
        const takes = bench.controls.type("width");
        broken = false;
        bench.host.run(0.5);

        // Assert
        expect(before).toBeGreaterThan(0);
        expect(during[0]).toBe(0);
        expect(during[1]).toBeGreaterThan(0);
        expect(told).toEqual(["No such part"]);
        expect(takes).toBe(false);
        expect(bench.host.seenNear(at(160), 12)).toBeGreaterThan(0);
    });

    it.each<[string, () => SceneControlOptions]>([
        ["surface of a pad", () => ({ kind: "pad", id: "tried", values: ["across", "along"], place: { at: (across, along) => may<Base.Point3>([across, along, 0])() } })],
        ["lines of a shape", () => ({
            kind: "shape", id: "tried", values: ["xs", "ys"], lines: (xs, ys) => may([xs.map((x, index): Base.Point3 => [x, ys[index]!, 0])])(),
            place: { from: [0, 0, 0], directions: [[1, 0, 0], [0, 1, 0]] },
        })],
    ])("in the %s leaves the other controls to a hand that is in the picture, and hears of it once", (_, options) => {
        // Arrange
        start();
        bench.controls.add(options()).add(height);
        bench.hand.move([700, 50]);
        bench.host.run(0.5);
        const standing = (value: number): [number, number] => bench.host.screen([1.4, -1 + value * 0.01, 0]);

        // Act
        broken = true;
        bench.host.run(0.3);
        bench.values.set("height", 110);
        bench.host.run(0.5);
        const followed = bench.host.seenNear(standing(110), 12);
        bench.hand.move(standing(110));
        bench.host.run(0.5);
        bench.hand.down(standing(110));
        bench.sweep(standing(110), standing(90));
        bench.hand.up(standing(90));

        // Assert
        expect(followed).toBeGreaterThan(0);
        expect(bench.finals).toEqual([{ height: 110 }, { height: 90 }]);
        expect(reports()).toEqual(["No such part"]);
    });

    it("in the place of a control whose number is typed closes the number and leaves the others alone", () => {
        // Arrange
        start();
        bench.controls.add({ ...width, place: may(good) }).add(height);
        bench.host.run(0.5);
        const opened = bench.controls.type("width");

        // Act
        broken = true;
        const key = (): unknown => press("ArrowUp", document.querySelector("input")!);
        key();
        bench.host.run(0.5);
        bench.values.set("height", 80);
        bench.host.run(0.5);

        // Assert
        expect([opened, bench.controls.takesEscape]).toEqual([true, false]);
        expect(bench.made).toEqual([[{ width: 161 }, true], [{ height: 80 }, true]]);
        expect(bench.host.seenNear(bench.host.screen([1.4, -0.2, 0]), 12)).toBeGreaterThan(0);
        expect(reports()).toEqual(["No such part"]);
    });

    it("in the place of a control can take it away all the same, and add it anew", () => {
        // Arrange
        start();
        bench.controls.add({ ...width, place: may(good) });
        bench.host.run(0.5);
        bench.controls.type("width");

        // Act
        broken = true;
        const replace = (): unknown => {
            bench.controls.remove("width");
            return bench.controls.add(width);
        };

        // Assert
        expect(replace).not.toThrow();
        expect(bench.host.images.filter(({ disposed }) => !disposed).length).toBeLessThanOrEqual(bench.host.images.length / 2);
    });

    it("leaves nothing half drawn of a control that fails on the way", () => {
        // Arrange
        start();
        bench.controls.add({ kind: "divider", value: "shelves", place: { from: [-0.5, -0.5, 0], direction: [1, 0, 0], across: [0, 1, 0], length: 1, width: 1 }, format: may("30") });
        bench.controls.highlight("shelves");
        bench.host.run(0.5);
        const vertices = (): number => bench.host.strokes.reduce((sum, strokes) => sum + strokes.vertices, 0);
        const before = vertices();

        // Act
        broken = true;
        bench.host.run(0.1);

        // Assert
        expect(before).toBeGreaterThan(0);
        expect(vertices()).toBe(0);
        expect(bench.host.texts()).toEqual([]);
        expect(reports()).toEqual(["No such part"]);
    });

    it("takes back a drag of a control whose place is lost under the hand", () => {
        // Arrange
        start();
        bench.controls.add({ ...width, place: may(good) });
        bench.host.run(0.2);
        bench.hand.down(at(160));
        bench.hand.drag(at(190));

        // Act
        broken = true;
        bench.host.run(0.1);
        bench.hand.up(at(190));

        // Assert
        expect(bench.made).toEqual([[{ width: 190 }, false], [{ width: 160 }, true]]);
        expect(reports()).toEqual(["No such part"]);
    });

    it.each<[string, (part: ScenePartOptions) => ScenePartOptions]>([
        ["title", (part) => ({ ...part, title: may("Door") })],
        ["note", (part) => ({ ...part, note: may("Oak") })],
        ["anchor", (part) => ({ ...part, anchor: may([-2, 1, 0]) })],
        ["meshes", (part) => ({ ...part, meshes: (node): boolean => may(node.name === "door")() })],
        ["view", (part) => ({ ...part, focus: true, view: may({ eye: [0, 0, 4], target: [0, 0, 0] }) })],
    ])("in the %s of a part goes on with everything else", (_, change) => {
        // Arrange
        start();
        bench.controls.add(width).addPart(change({ id: "door", meshes: ["door"], title: "Door" }));
        bench.controls.highlight("width");
        bench.host.run(0.5);
        bench.hand.move(bench.host.screen([-2, 1, 0]));
        bench.host.run(0.5);

        // Act
        broken = true;
        bench.values.set("width", 180);
        bench.host.run(2);
        const drawn = vi.spyOn(bench.host.strokes[0]!, "show");
        bench.host.run(0.1);
        const [pictures, beforeOpen] = [drawn.mock.calls.length, bench.host.texts()];
        bench.controls.open("door");
        bench.values.set("width", 190);
        bench.host.run(0.5);

        // Assert
        expect(pictures).toBeGreaterThan(3);
        expect(beforeOpen).toContain("180");
        expect(bench.host.texts()).toContain("190");
        expect(reports()).toEqual(["No such part"]);
    });

    it("in the values hides what belongs to that value, until it can be asked again", () => {
        // Arrange
        start();
        const known = bench.values.describe.bind(bench.values);
        vi.spyOn(bench.values, "describe").mockImplementation((key) => (key === "width" ? may(known(key))() : known(key)));
        bench.controls.add(width).add(height);
        bench.controls.highlight("width");
        bench.host.run(0.5);

        // Act
        broken = true;
        bench.values.set("height", 80);
        bench.host.run(0.5);
        const during = [bench.host.seenNear(at(160), 12), bench.host.seenNear(bench.host.screen([1.4, -0.2, 0]), 12)];
        const told = reports();
        broken = false;
        bench.host.run(0.5);

        // Assert
        expect(during[0]).toBe(0);
        expect(during[1]).toBeGreaterThan(0);
        expect(told).toEqual(["No such part"]);
        expect(bench.host.seenNear(at(160), 12)).toBeGreaterThan(0);
    });

    it.each<[string, () => Partial<SceneControlsOptions>]>([
        ["whether the controls are shown", () => ({ shownWhile: may(true) })],
        ["the next picture", () => ({ requestRender: may(undefined) })],
    ])("when it is asked for %s goes on with the controls", (_, options) => {
        // Arrange
        start(options());
        bench.controls.add(width);
        bench.controls.highlight("width");

        // Act
        broken = true;
        bench.values.set("width", 190);
        bench.host.run(0.5);

        // Assert
        expect(bench.host.texts()).toContain("190");
        expect(reports()).toEqual(["No such part"]);
    });

    it("is told that the control cannot be used meanwhile", () => {
        // Arrange
        start();
        bench.controls.add({ ...width, place: may(good) });
        const before = bench.controls.stands("width");

        // Act
        broken = true;

        // Assert
        expect([before, bench.controls.stands("width"), bench.controls.stands("width")]).toEqual([true, false, false]);
        expect(reports()).toEqual(["No such part"]);
    });

    it("keeps its own frames when the engine fails for a moment", () => {
        // Arrange
        start();
        bench.controls.add(width);
        bench.controls.highlight("width");
        bench.host.run(0.2);
        const camera = vi.spyOn(bench.host, "camera").mockImplementation(() => { throw new Error("The context is lost"); });

        // Act
        bench.host.run(0.2);
        camera.mockRestore();
        bench.host.run(0.2);

        // Assert
        expect(reports()).toEqual(["The context is lost"]);
        expect(bench.host.seenNear(at(160), 12)).toBeGreaterThan(0);
    });
});
