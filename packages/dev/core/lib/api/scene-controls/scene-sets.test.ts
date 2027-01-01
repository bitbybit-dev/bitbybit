import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { cube } from "./__test__/fake-host";
import type { SceneControlEvent } from "./scene-controls-types";
import type { SceneValueInfos } from "./scene-values-types";

const infos: SceneValueInfos = {
    wheel: { value: "blade", options: [{ value: "blade", title: "Blade" }, { value: "onyx", title: "Onyx", set: "night" }, { value: "snow", title: "Snow", set: "ice" }] },
    seat: { value: "cloth", options: [{ value: "cloth", title: "Cloth" }, { value: "coal", title: "Coal", set: "night" }] },
    trim: { value: "steel", options: [{ value: "steel", title: "Steel" }, { value: "black", title: "Black", set: "night" }] },
};

describe("matching sets and progress", () => {
    let bench: Bench;

    const start = (first: SceneValueInfos = infos): void => {
        bench = new Bench(first, { reducedMotion: true });
        bench.host.scene = [cube("wheel_front", [-1, 0, 0], 0.4), cube("seat", [1, 0, 0], 0.4)];
        bench.controls.add({ kind: "cards", value: "wheel" }).add({ kind: "cards", value: "seat" }).add({ kind: "choice", value: "trim", place: [0, 1, 0] });
        bench.controls.addPart({ id: "wheels", meshes: ["wheel_*"], opens: ["wheel"] }).addPart({ id: "seats", meshes: ["seat"], opens: ["seat"] });
        bench.host.run(0.2);
    };
    const sets = (): SceneControlEvent[] => bench.events.filter(({ type }) => type === "set");

    const drawn = (): number => bench.host.strokes.find(({ layer }) => layer === "surface")!.vertices;

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("tell how far each set has come", () => {
        // Arrange
        start();

        // Act
        bench.values.set("wheel", "onyx");
        bench.host.run(0.1);

        // Assert
        expect(bench.controls.progress.sets).toEqual([{ name: "night", have: 1, of: 3 }, { name: "ice", have: 0, of: 1 }]);
    });

    it("light up the scene once when the last piece is chosen", () => {
        // Arrange
        start();
        bench.values.set("wheel", "onyx");
        bench.values.set("seat", "coal");
        bench.host.run(0.5);
        const before = [...sets()];
        const quiet = drawn();

        // Act
        bench.values.set("trim", "black");
        bench.host.run(0.4);
        const lit = drawn();
        bench.host.run(5);

        // Assert
        expect(before).toEqual([]);
        expect(sets()).toEqual([{ type: "set", name: "night" }]);
        expect(lit).toBeGreaterThan(quiet);
        expect(drawn()).toBeLessThan(lit);
    });

    it("light up again after a set was broken and completed anew", () => {
        // Arrange
        start();
        const choose = (wheel: string): void => {
            bench.values.set("wheel", wheel);
            bench.host.run(0.2);
        };
        bench.values.set("seat", "coal");
        bench.values.set("trim", "black");

        // Act
        ["onyx", "blade", "onyx"].forEach(choose);

        // Assert
        expect(sets()).toHaveLength(2);
    });

    it("stay quiet about a set that was complete from the start", () => {
        // Arrange
        start({ wheel: { ...infos["wheel"]!, value: "onyx" }, seat: { ...infos["seat"]!, value: "coal" }, trim: { ...infos["trim"]!, value: "black" } });

        // Act
        bench.host.run(1);

        // Assert
        expect(sets()).toEqual([]);
        expect(bench.controls.progress.sets[0]).toEqual({ name: "night", have: 3, of: 3 });
    });

    it("stay quiet when pieces that match already join one after the other, or were unknown for a while", () => {
        // Arrange
        bench = new Bench({ wheel: { ...infos["wheel"]!, value: "onyx" }, seat: { ...infos["seat"]!, value: "coal" }, trim: { ...infos["trim"]!, value: "black" } }, { reducedMotion: true });
        const describeNow = vi.spyOn(bench.values, "describe");

        // Act
        for (const value of ["wheel", "seat", "trim"]) {
            bench.controls.add({ kind: "choice", value, place: [0, 1, 0] });
            bench.host.run(0.2);
        }
        describeNow.mockImplementation((key) => (key === "seat" ? undefined : { ...infos[key]!, value: key === "wheel" ? "onyx" : "black" }));
        bench.values.limit("wheel", {});
        bench.host.run(0.2);
        describeNow.mockRestore();
        bench.values.limit("wheel", {});
        bench.host.run(0.2);

        // Assert
        expect(sets()).toEqual([]);
        expect(bench.controls.progress.sets[0]).toEqual({ name: "night", have: 3, of: 3 });
    });

    it("remember which parts were opened", () => {
        // Arrange
        start();

        // Act
        bench.controls.open("seats");
        bench.host.run(0.2);
        bench.controls.close();

        // Assert
        expect(bench.controls.progress).toMatchObject({ parts: ["wheels", "seats"], found: ["seats"] });
    });

    it("celebrate when the page asks for it, and not while hidden", () => {
        // Arrange
        start();
        const calm = drawn();
        bench.controls.setVisible(false);
        bench.controls.celebrate();
        bench.controls.setVisible(true);
        bench.host.run(0.3);
        const hidden = drawn();

        // Act
        bench.controls.celebrate();
        bench.host.run(0.3);

        // Assert
        expect(hidden).toBeLessThan(calm + 50);
        expect(drawn()).toBeGreaterThan(calm + 50);
        expect(bench.host.strokes.every(({ finite }) => finite)).toBe(true);
    });

    it("run the light round the parts, and round everything where there are no parts", () => {
        // Arrange
        const width = (): number => bench.host.strokes.find(({ layer }) => layer === "surface")!.points.reduce((widest, value) => Math.max(widest, Math.abs(value)), 0);
        start();
        bench.host.scene.push(cube("floor", [0, -9.4, 0], 9));

        // Act
        bench.controls.celebrate();
        bench.host.run(0.3);
        const withParts = width();
        bench.host.run(5);
        bench.controls.removePart("wheels");
        bench.controls.removePart("seats");
        bench.controls.celebrate();
        bench.host.run(0.3);

        // Assert
        expect(withParts).toBeGreaterThan(0.4);
        expect(withParts).toBeLessThan(2);
        expect(width()).toBeGreaterThan(9);
    });
});
