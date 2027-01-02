import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { cube, press, type FakeImage } from "./__test__/fake-host";
import { choiceLayoutOf } from "./choice-layout";
import type { SceneChoiceOptions } from "./scene-kinds-types";
import type { SceneValueInfo, SceneValueInfos } from "./scene-values-types";

const infos: SceneValueInfos = {
    paint: { value: "red", options: [
        { value: "red", title: "Rosso", color: "#c01818" }, { value: "blue", title: "Azzurro", color: "#1840c0", note: "+300" },
        { value: "gold", title: "Oro", color: "#c8a018", disabled: true, hint: "From spring" }, { value: "white", title: "Bianco", color: "#ffffff" },
    ] },
    trim: { value: "city", options: [{ value: "city", title: "City" }, { value: "sport", title: "Sport", note: "+900" }] },
    lights: { value: false, name: "Lights" },
    seats: { value: 4, min: 2, max: 7, step: 1, name: "Seats" },
};

describe("a choice", () => {
    let bench: Bench;

    const start = (value: string, options: Partial<SceneChoiceOptions> = {}, more: Partial<SceneValueInfo> = {}, type: "mouse" | "touch" = "mouse"): void => {
        bench = new Bench({ ...infos, [value]: { ...infos[value]!, ...more } }, { reducedMotion: true }, type);
        bench.controls.add({ kind: "choice", value, place: [0, 0, 0], ...options });
        bench.host.run(0.2);
        if (type === "mouse") {
            bench.hand.move([400, 300]);
        } else {
            bench.hand.tap([400, 300]);
        }
        bench.host.run(1);
    };
    const spot = (index: number): [number, number] => {
        const { value, options } = bench.values.describe("paint")!;
        const [x, y] = choiceLayoutOf("swatches", { value, options }, "ring", bench.host.pose!, true).spots[index]!;
        return [400 + x, 300 - y];
    };
    const written = (text: string): FakeImage => bench.host.images.find(({ canvas, shown }) => shown && canvas.texts.includes(text))!;
    const place = (text: string): [number, number] => bench.host.screen(written(text).shown!.center);

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    describe("of colors", () => {
        it("unfolds into a ring under the pointer and names what is chosen", () => {
            // Arrange
            start("paint");

            // Act
            const chosen = bench.host.texts();
            bench.hand.move(spot(1));
            bench.host.run(0.3);

            // Assert
            expect(chosen).toEqual(["Rosso"]);
            expect(bench.host.texts()).toEqual(["Azzurro", "+300"]);
        });

        it("changes the value with one click on a color", () => {
            // Arrange
            start("paint");

            // Act
            bench.click(spot(1));
            bench.click(spot(1));

            // Assert
            expect(bench.finals).toEqual([{ paint: "blue" }]);
        });

        it("says why a locked color cannot be chosen", () => {
            // Arrange
            start("paint");

            // Act
            bench.click(spot(2));
            bench.host.run(0.2);

            // Assert
            expect(bench.finals).toEqual([]);
            expect(bench.host.texts()).toEqual(["From spring"]);
        });

        it("keeps the old color when the hand slips off before it lets go", () => {
            // Arrange
            start("paint");
            bench.hand.move(spot(1));
            bench.host.run(0.3);

            // Act
            bench.hand.down(spot(1));
            bench.sweep(spot(1), [700, 500]);
            bench.hand.up([700, 500]);

            // Assert
            expect(bench.finals).toEqual([]);
        });

        it("stays inside the picture when it stands at its edge", () => {
            // Arrange
            start("paint", { place: () => [-2.7, 2, 0] });
            const [left, top] = bench.host.screen([-2.7, 2, 0]);

            // Act
            bench.hand.move([Math.max(1, left), Math.max(1, top)]);
            bench.host.run(1);
            const [x, y] = place("Rosso");
            const { reach } = choiceLayoutOf("swatches", infos["paint"]!, "ring", bench.host.pose!, true);

            // Assert
            expect(x).toBeGreaterThan(reach[0]);
            expect(y).toBeGreaterThan(0);
        });

        it("keeps clear of the other choices of its part, and goes back to its place without them", () => {
            // Arrange
            const colors = infos["paint"]!.options!;
            const roof = colors.map((color) => ({ ...color, title: `Roof ${color.title}` }));
            bench = new Bench({ ...infos, roof: { value: "red", options: roof } }, { reducedMotion: true });
            bench.host.scene = [cube("door", [0, 0, 0], 0.5)];
            const { reach } = choiceLayoutOf("swatches", infos["paint"]!, "ring", bench.host.pose!, true);

            // Act
            bench.controls.add({ kind: "choice", value: "paint", place: [0, 0, 0] }).add({ kind: "choice", value: "roof", place: [0, 0.2, 0] }).addPart({ id: "door", meshes: ["door"], opens: ["paint", "roof"] });
            bench.controls.open("door");
            bench.host.run(1);
            const [first, second] = [place("Rosso"), place("Roof Rosso")];
            bench.controls.remove("paint");
            bench.host.run(2);
            const alone = place("Roof Rosso");

            // Assert
            expect(first[0]).toBeCloseTo(400, 0);
            expect(Math.abs(second[0] - first[0])).toBeCloseTo(2 * reach[0], 0);
            expect(alone[0]).toBeCloseTo(400, 0);
        });

        it("opens where its part was clicked", () => {
            // Arrange
            bench = new Bench(infos, { reducedMotion: true });
            bench.host.scene = [cube("door", [1, 0, 0], 0.5)];
            bench.controls.add({ kind: "choice", value: "paint" }).addPart({ id: "door", meshes: ["door"], opens: ["paint"] });
            bench.host.run(0.2);
            const before = bench.host.texts();
            const [x, y] = bench.host.screen([1.2, 0.2, 0.5]);

            // Act
            bench.click([x, y]);
            bench.host.run(1);

            // Assert
            expect(before).not.toContain("Rosso");
            expect(place("Rosso")[0]).toBeCloseTo(x, 0);
            expect(place("Rosso")[1]).toBeLessThan(y);
        });
    });

    describe("of names", () => {
        it("chooses the name that is clicked", () => {
            // Arrange
            start("trim");

            // Act
            bench.click(place("Sport"));

            // Assert
            expect(bench.finals).toEqual([{ trim: "sport" }]);
        });

        it.each(["before the click", "under the finger", "after the finger went on to it"])("forgets a name whose option is gone %s", (when) => {
            // Arrange
            start("trim");
            const [city, sport] = [place("City"), place("Sport")];
            const lose = (): void => {
                bench.values.limit("trim", { options: infos["trim"]!.options!.slice(0, 1) });
                bench.host.run(0.2);
            };
            bench.hand.move(sport);
            bench.host.run(0.3);

            // Act
            if (when === "before the click") {
                lose();
                bench.hand.tap(sport);
            } else {
                bench.hand.down(when === "under the finger" ? sport : city);
                bench.hand.drag(sport);
                lose();
                bench.hand.up(sport);
            }
            bench.host.run(0.3);

            // Assert
            expect(bench.finals).toEqual([]);
            expect(bench.host.texts()).toEqual(["City"]);
            expect(bench.host.images.filter(({ canvas, disposed }) => canvas.texts.includes("Sport") && !disposed)).toEqual([]);
        });

        it("says why a locked name cannot be chosen", () => {
            // Arrange
            const [city, sport] = infos["trim"]!.options!;
            start("trim", {}, { options: [city!, { ...sport!, disabled: true, hint: "Not in this country" }] });

            // Act
            bench.click(place("Sport"));
            bench.host.run(0.2);

            // Assert
            expect(bench.finals).toEqual([]);
            expect(bench.host.element.style.cursor).toBe("not-allowed");
            expect(bench.host.texts()).toContain("Not in this country");
        });

        it("puts its names away when the options get colors", () => {
            // Arrange
            start("trim");

            // Act
            bench.values.limit("trim", { options: infos["trim"]!.options!.map((option) => ({ ...option, color: "#405060" })) });
            bench.host.run(0.3);

            // Assert
            expect(bench.host.texts()).toEqual(["City"]);
        });

        it("keeps its part open when the click falls between two names", () => {
            // Arrange
            bench = new Bench(infos, { reducedMotion: true });
            bench.host.scene = [cube("door", [0, 0, 0], 0.1)];
            bench.controls.add({ kind: "choice", value: "trim", place: [0, 0, 0] }).addPart({ id: "door", meshes: ["door"], opens: ["trim"] });
            bench.controls.open("door");
            bench.host.run(1);
            const [city, sport] = [place("City"), place("Sport")];

            // Act
            bench.click([city[0] - 80, (city[1] + sport[1]) / 2]);

            // Assert
            expect(bench.finals).toEqual([]);
            expect(bench.controls.openPart).toBe("door");
        });
    });

    describe("of on and off", () => {
        it("turns over with every click", () => {
            // Arrange
            start("lights");

            // Act
            bench.click([400, 300]);
            bench.click([400, 300]);

            // Assert
            expect(bench.finals).toEqual([{ lights: true }, { lights: false }]);
        });

        it.each(["lights", "seats"])("does nothing but say why while it is locked: %s", (value) => {
            // Arrange
            start(value, {}, { disabled: true, hint: "Needs the light pack" });

            // Act
            bench.click([400, 300]);
            bench.host.run(0.2);

            // Assert
            expect(bench.made).toEqual([]);
            expect(bench.host.texts().map((text) => text.toLowerCase())).toContain("needs the light pack");
        });
    });

    describe("of a number", () => {
        const more: [number, number] = [478, 300];
        const less: [number, number] = [322, 300];

        it("counts up and down by the step, and stops at its limits", () => {
            // Arrange
            start("seats", {}, { value: 6 });

            // Act
            bench.click(more);
            bench.click(more);
            bench.click(less);

            // Assert
            expect(bench.finals).toEqual([{ seats: 7 }, { seats: 6 }]);
        });

        it("runs on while it is held, and ends in one final value", () => {
            // Arrange
            start("seats", {}, { value: 2, max: 50 });
            bench.hand.move(more);
            bench.host.run(0.3);

            // Act
            bench.hand.down(more);
            bench.host.run(1);
            bench.hand.up(more);
            const passed = bench.made.filter(([, final]) => !final).map(([{ seats }]) => Number(seats));

            // Assert
            expect(passed).toEqual(passed.map((_, index) => index + 3));
            expect(Number(bench.values.get("seats"))).toBeGreaterThan(5);
            expect(bench.finals).toEqual([{ seats: bench.values.get("seats") }]);
        });

        it("stays inside limits that shrink while it runs on", () => {
            // Arrange
            start("seats", {}, { value: 2, max: 50 });
            bench.hand.move(more);
            bench.host.run(0.3);
            bench.hand.down(more);
            bench.host.run(1);

            // Act
            bench.values.limit("seats", { max: 4 });
            bench.host.run(0.3);
            const running = bench.values.get("seats");
            bench.hand.up(more);

            // Assert
            expect(running).toBe(4);
            expect(bench.finals).toEqual([{ seats: 4 }]);
        });

        it("keeps to its step when the limits shrink to a number beside it", () => {
            // Arrange
            start("seats", {}, { value: 2, step: 3, max: 50 });
            bench.hand.move(more);
            bench.host.run(0.3);
            bench.hand.down(more);
            bench.host.run(2);

            // Act
            bench.values.limit("seats", { max: 10 });
            bench.host.run(0.3);
            bench.hand.up(more);

            // Assert
            expect(bench.finals).toEqual([{ seats: 8 }]);
        });

        it("opens no number for a press that was given up", () => {
            // Arrange
            start("seats");

            // Act
            bench.hand.down([400, 300]);
            press("Escape");
            bench.hand.up([400, 300]);
            bench.click(more);

            // Assert
            expect(document.activeElement).toBe(document.body);
            expect(bench.finals).toEqual([{ seats: 5 }]);
        });

        it("leaves nothing behind when the application removes it and its neighbour while it runs on", () => {
            // Arrange
            start("seats", {}, { value: 2, max: 50 });
            bench.controls.add({ kind: "choice", value: "trim", place: [0, 1.4, 0] });
            bench.controls.listen(({ type }) => {
                if (type === "move") {
                    bench.controls.remove("seats");
                    bench.controls.remove("trim");
                }
            });

            // Act
            bench.hand.move(more);
            bench.host.run(0.3);
            bench.hand.down(more);
            bench.host.run(1);
            bench.hand.up(more);

            // Assert
            expect(bench.values.get("seats")).toBe(2);
            expect(bench.host.images.filter(({ disposed }) => !disposed)).toEqual([]);
        });

        it("gives back the first number when a held run is broken off", () => {
            // Arrange
            start("seats", {}, { value: 2, max: 50 });
            bench.hand.move(more);
            bench.host.run(0.3);

            // Act
            bench.hand.down(more);
            bench.host.run(1);
            press("Escape");
            bench.host.run(1);
            bench.hand.up(more);

            // Assert
            expect(bench.values.get("seats")).toBe(2);
        });

        it("takes a typed number within its limits", () => {
            // Arrange
            start("seats");

            // Act
            bench.hand.down([400, 300]);
            const pressed = document.activeElement;
            bench.hand.up([400, 300]);
            const field = document.querySelector("input")!;
            field.value = "9";
            field.dispatchEvent(new Event("input"));
            press("Enter", field);

            // Assert
            expect(pressed).toBe(document.body);
            expect(bench.finals).toEqual([{ seats: 7 }]);
        });
    });

    it("unfolds under a finger's first tap and chooses with the second", () => {
        // Arrange
        start("paint", {}, {}, "touch");
        const first = [...bench.finals];

        // Act
        bench.hand.tap(spot(3));
        bench.host.run(0.1);

        // Assert
        expect(first).toEqual([]);
        expect(bench.finals).toEqual([{ paint: "white" }]);
    });

    it("refuses a value that is none of these", () => {
        // Arrange
        start("paint");

        // Act
        const add = (): unknown => new Bench({ engraving: { value: "Ada" } }).controls.add({ kind: "choice", value: "engraving" });

        // Assert
        expect(add).toThrow("a switch, a number or a value with options");
    });

    const colors = (count: number): SceneValueInfo => ({ value: 0, options: Array.from({ length: count }, (_, index) => ({ value: index, title: String(index), color: "#123456" })) });

    it.each([[8, 390], [30, 390], [40, 390], [50, 800], [60, 800]])("keeps %i colors inside a picture that is %i wide", (count, width) => {
        // Arrange
        bench = new Bench(infos);
        const pose = { ...bench.host.pose!, width };

        // Act
        const { spots, reach } = choiceLayoutOf("swatches", colors(count), "ring", pose, true);

        // Assert
        expect(2 * reach[0]).toBeLessThan(width);
        expect(2 * reach[1]).toBeLessThan(pose.height);
        expect(spots.every(([x, y]) => Math.abs(x) <= reach[0] && Math.abs(y) <= reach[1])).toBe(true);
    });

    it.each([1, 2, 5, 12, 30])("keeps %i colors apart on their ring", (count) => {
        // Arrange
        const { options } = colors(count);
        bench = new Bench(infos);

        // Act
        const { spots } = choiceLayoutOf("swatches", { value: 0, options }, "ring", bench.host.pose!, true);
        const gaps = spots.flatMap((first, index) => spots.slice(index + 1).map((second) => Math.hypot(first[0] - second[0], first[1] - second[1])));

        // Assert
        expect(Math.min(Infinity, ...gaps)).toBeGreaterThan(34);
    });
});
