import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { cube, press, type FakeImage } from "./__test__/fake-host";
import { cardEndOf, cardHomeOf, cardScrolls, cardTableOf } from "./cards-layout";
import type { CardHome } from "./cards-types";
import type { SceneControlsOptions } from "./scene-controls-types";
import type { SceneCardsOptions } from "./scene-kinds-types";
import { sceneStyleOf, sceneThemeOf } from "./scene-style";
import type { SceneValueInfos, SceneValueOption } from "./scene-values-types";

const wheels: SceneValueOption[] = [
    { value: "turbine", title: "Turbine", note: "+240", image: "turbine.webp", set: "night" },
    { value: "blade", title: "Blade", image: "blade.webp" },
    { value: "disc", title: "Disc", disabled: true, hint: "Not with this axle" },
    { value: "spoke", title: "Spoke", set: "night" },
];
const infos: SceneValueInfos = { wheel: { value: "blade", options: wheels, name: "Wheels" } };
const many: SceneValueInfos = { wheel: { value: 0, options: Array.from({ length: 24 }, (_, index) => ({ value: index, title: `Wheel ${String(index)}` })) } };

describe("picture cards", () => {
    let bench: Bench;

    const start = (options: Partial<SceneControlsOptions> = {}, cards: Partial<SceneCardsOptions> = {}, values: SceneValueInfos = infos, type: "mouse" | "touch" = "mouse"): void => {
        bench = new Bench(values, { reducedMotion: true, ...options }, type);
        bench.host.scene = [cube("wheel_front", [-1, 0, 0], 0.3), cube("body", [0.8, 0.4, 0], 0.5)];
        bench.controls.add({ kind: "cards", value: "wheel", ...cards }).addPart({ id: "wheels", meshes: ["wheel_*"], opens: ["wheel"] });
        bench.host.run(0.2);
    };
    const deal = (): void => {
        bench.controls.open("wheels");
        bench.host.run(2);
    };
    const faces = (): FakeImage[] => bench.host.images.filter(({ disposed, shown, width }) => !disposed && shown !== undefined && shown.alpha > 0.5 && width > 100);
    const card = (title: string): [number, number] => bench.host.screen(faces().find(({ canvas }) => canvas.texts.includes(title))!.shown!.center);
    const titles = (): string[] => faces().flatMap(({ canvas }) => canvas.texts).filter((text) => [...wheels].some(({ title }) => title === text));

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it("stay away until their part is opened, and go with it", () => {
        // Arrange
        start();
        const before = titles();

        // Act
        bench.click(bench.host.screen([-1, 0, 0]));
        bench.host.run(2);
        const open = titles();
        press("Escape");
        bench.host.run(2);

        // Assert
        expect(before).toEqual([]);
        expect(open).toEqual(["Turbine", "Blade", "Disc", "Spoke"]);
        expect(titles()).toEqual([]);
    });

    it("choose by a click, once, and tell what was chosen", () => {
        // Arrange
        start();
        deal();

        // Act
        bench.click(card("Turbine"));
        bench.click(card("Turbine"));

        // Assert
        expect(bench.finals).toEqual([{ wheel: "turbine" }]);
        expect(bench.events).toContainEqual({ type: "move", id: "wheel", changes: { wheel: "turbine" } });
        expect(bench.controls.openPart).toBe("wheels");
    });

    describe("on a page that lays something over the scene", () => {
        const bar = document.createElement("div");
        const inScene = bar.appendChild(document.createElement("span"));
        const covers = (covered: (x: number, y: number) => boolean, by: Element = inScene): void => {
            Object.assign(document, { elementFromPoint: (x: number, y: number) => (covered(x, y) ? by : bench.host.element) });
        };
        const lowest = (): number => Math.max(...wheels.map(({ title }) => card(title)[1]));

        afterEach(() => { Reflect.deleteProperty(document, "elementFromPoint"); });

        it("stand above a bar at its bottom", () => {
            // Arrange
            start();
            const { height } = bench.host.pose!;
            covers((_, y) => y > height + 20 - 90);

            // Act
            deal();

            // Assert
            const bottom = lowest() + 154 / 2;
            expect(bottom).toBeLessThan(height - 90);
            expect(bottom).toBeGreaterThan(height - 125);
        });

        it("rise over a bar that comes to lie on them as the page scrolls", () => {
            // Arrange
            start();
            const { width, height } = bench.host.pose!;
            let above = height;
            bench.host.element.getBoundingClientRect = () => new DOMRect(10, above, width, height);
            Object.assign(document, { elementFromPoint: (_: number, y: number) => (y > height ? null : y > height - 90 ? inScene : bench.host.element) });
            deal();
            const before = lowest() + 154 / 2;

            // Act
            above = 0;
            bench.host.run(1);

            // Assert
            expect(before).toBeCloseTo(height - 34, 0);
            expect(lowest() + 154 / 2).toBeLessThan(height - 90);
        });

        it.each([
            ["nothing lies there", (): boolean => false],
            ["a panel covers it from top to bottom", (x: number): boolean => x > 300],
        ])("stay low where %s", (_, covered) => {
            // Arrange
            start();
            const { height } = bench.host.pose!;
            covers(covered);

            // Act
            deal();

            // Assert
            expect(lowest() + 154 / 2).toBeCloseTo(height - 34, 0);
        });

        it("do not take what holds the scene for a cover", () => {
            // Arrange
            start();
            const { height } = bench.host.pose!;
            covers((_, y) => y > height + 20 - 90, document.body);

            // Act
            deal();

            // Assert
            expect(lowest() + 154 / 2).toBeCloseTo(height - 34, 0);
        });
    });

    it("fly to the part before the model changes, when movement is welcome", () => {
        // Arrange
        start({ reducedMotion: false });
        deal();

        // Act
        bench.hand.move(card("Turbine"));
        bench.host.run(0.5);
        bench.hand.tap(card("Turbine"));
        bench.host.run(0.1);
        const flying = [...bench.finals];
        bench.host.run(0.6);

        // Assert
        expect(flying).toEqual([]);
        expect(bench.finals).toEqual([{ wheel: "turbine" }]);
    });

    it("land at once when their part closes under a flight", () => {
        // Arrange
        start({ reducedMotion: false });
        deal();
        bench.hand.move(card("Turbine"));
        bench.host.run(0.5);
        bench.hand.tap(card("Turbine"));
        bench.host.run(0.1);

        // Act
        bench.controls.close();
        bench.host.run(0.1);

        // Assert
        expect(bench.finals).toEqual([{ wheel: "turbine" }]);
    });

    it("do not land on a card that was locked while it flew", () => {
        // Arrange
        start({ reducedMotion: false });
        deal();
        bench.hand.move(card("Turbine"));
        bench.host.run(0.5);
        bench.hand.tap(card("Turbine"));
        bench.host.run(0.1);

        // Act
        bench.values.limit("wheel", { options: wheels.map((option) => ({ ...option, disabled: option.value === "turbine" })) });
        bench.host.run(0.6);

        // Assert
        expect(bench.finals).toEqual([]);
        expect(bench.values.get("wheel")).toBe("blade");
    });

    it("say why a locked card cannot be chosen", () => {
        // Arrange
        start();
        deal();

        // Act
        bench.click(card("Disc"));
        bench.host.run(0.3);

        // Assert
        expect(bench.finals).toEqual([]);
        expect(bench.host.texts()).toContain("Not with this axle");
        expect(bench.host.element.style.cursor).toBe("not-allowed");
    });

    it("say why none can be chosen while the value is locked", () => {
        // Arrange
        start({}, {}, { wheel: { ...infos["wheel"]!, disabled: true, hint: "Sold out" } });
        deal();

        // Act
        bench.click(card("Turbine"));
        bench.host.run(0.3);

        // Assert
        expect(bench.finals).toEqual([]);
        expect(bench.host.texts()).toContain("Sold out");
    });

    it("land at once when another card is clicked, and leave neither click to the scene", () => {
        // Arrange
        start({ reducedMotion: false });
        deal();
        const [turbine, spoke] = [card("Turbine"), card("Spoke")];
        bench.click(turbine);

        // Act
        const event = bench.hand.down(spoke);
        bench.host.run(0.02);
        const landed = [...bench.finals];
        bench.hand.up(spoke);
        bench.host.run(1);

        // Assert
        expect(event.defaultPrevented).toBe(true);
        expect(landed).toEqual([{ wheel: "turbine" }]);
        expect(bench.finals).toEqual([{ wheel: "turbine" }, { wheel: "spoke" }]);
    });

    describe.each<[string, (controls: Bench["controls"]) => void]>([
        ["removed", (controls) => { controls.remove("wheel"); }],
        ["disposed", (controls) => { controls.dispose(); }],
    ])("when they are %s", (_, end) => {
        const left = (): FakeImage[] => bench.host.images.filter(({ disposed, canvas }) => !disposed && canvas.texts.length > 0);

        it("in the middle of a flight still give the chosen card to the application", () => {
            // Arrange
            start({ reducedMotion: false });
            deal();
            bench.click(card("Turbine"));
            const flying = [...bench.finals];

            // Act
            end(bench.controls);
            bench.host.run(1);

            // Assert
            expect(flying).toEqual([]);
            expect(bench.finals).toEqual([{ wheel: "turbine" }]);
            expect(left()).toEqual([]);
        });

        it("by the application as soon as a card lands leave no picture behind", () => {
            // Arrange
            start({ reducedMotion: false });
            bench.controls.listen(({ type }) => {
                if (type === "move") {
                    end(bench.controls);
                }
            });
            deal();

            // Act
            bench.click(card("Turbine"));
            bench.host.run(1);

            // Assert
            expect(bench.finals).toEqual([{ wheel: "turbine" }]);
            expect(left()).toEqual([]);
        });
    });

    it("can be thrown up at the model, and fall back from a short throw", () => {
        // Arrange
        start();
        deal();
        const from = card("Spoke");

        // Act
        bench.hand.move(from);
        bench.host.run(0.5);
        bench.hand.down(from);
        bench.sweep(from, [from[0], from[1] - 40]);
        bench.hand.up([from[0], from[1] - 40]);
        bench.host.run(0.5);
        const short = [...bench.finals];
        bench.hand.down(from);
        bench.sweep(from, [from[0], from[1] - 160]);
        bench.hand.up([from[0], from[1] - 160]);
        bench.host.run(0.5);

        // Assert
        expect(short).toEqual([]);
        expect(bench.finals).toEqual([{ wheel: "spoke" }]);
    });

    it("go back to their place when a throw is given up", () => {
        // Arrange
        start();
        deal();
        const from = card("Spoke");

        // Act
        bench.hand.move(from);
        bench.host.run(0.5);
        bench.hand.down(from);
        bench.sweep(from, [from[0], from[1] - 200]);
        press("Escape");
        bench.hand.up([from[0], from[1] - 200]);
        bench.hand.move([5, 5]);
        bench.host.run(1);

        // Assert
        expect(bench.finals).toEqual([]);
        expect(Math.hypot(card("Spoke")[0] - from[0], card("Spoke")[1] - from[1])).toBeLessThan(15);
    });

    it("leave a drag that starts beside them to the camera", () => {
        // Arrange
        start();
        deal();

        // Act
        const events = [bench.hand.down([400, 200]), bench.hand.drag([460, 200])];

        // Assert
        expect(events.map(({ defaultPrevented }) => defaultPrevented)).toEqual([false, false]);
    });

    it("load pictures only while they are out, and free pictures and images when they go", () => {
        // Arrange
        const asked: string[] = [];
        vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation((address) => { asked.push(address); });
        start();
        const before = [...asked];

        // Act
        deal();
        const painted = faces().length;
        bench.controls.close();
        bench.host.run(2);

        // Assert
        expect(before).toEqual([]);
        expect(asked).toEqual(["turbine.webp", "blade.webp"]);
        expect(painted).toBe(4);
        expect(bench.host.images.filter(({ disposed, width }) => !disposed && width > 100)).toEqual([]);
    });

    it("hold no more images after many openings than after one", () => {
        // Arrange
        start();
        const kept = (): number => bench.host.images.filter(({ disposed }) => !disposed).length;
        deal();
        bench.controls.close();
        bench.host.run(1);
        const once = kept();

        // Act
        for (let round = 0; round < 30; round++) {
            bench.controls.open("wheels");
            bench.host.run(0.5);
            bench.controls.close();
            bench.host.run(0.5);
        }

        // Assert
        expect(kept()).toBe(once);
    });

    it("show anew when the value changes elsewhere, or loses an option", () => {
        // Arrange
        start();
        deal();

        // Act
        bench.values.set("wheel", "spoke");
        bench.values.limit("wheel", { options: wheels.slice(1) });
        bench.host.run(1);
        bench.click(card("Spoke"));

        // Assert
        expect(titles()).toEqual(["Blade", "Disc", "Spoke"]);
        expect(bench.finals).toEqual([{ wheel: "spoke" }]);
    });

    it("turn a ring the short way round to the card that is chosen", () => {
        // Arrange
        const beside: SceneValueInfos = { wheel: { ...many["wheel"]!, options: many["wheel"]!.options!.slice(0, 9) } };
        start({}, { layout: "ring" }, beside);
        deal();
        const [before] = card("Wheel 8");

        // Act
        bench.click(card("Wheel 8"));
        const passing = Array.from({ length: 20 }, () => {
            bench.host.run(0.1);
            return faces().some(({ canvas }) => canvas.texts.includes("Wheel 4"));
        });

        // Assert
        expect(passing).not.toContain(true);
        expect(before).toBeLessThan(400);
        expect(bench.finals).toEqual([{ wheel: 8 }]);
        expect(card("Wheel 8")[0]).toBeCloseTo(400, 0);
        expect(card("Wheel 0")[0]).toBeGreaterThan(400);
        expect(card("Wheel 7")[0]).toBeLessThan(400);
    });

    it("scroll sideways under the finger when they do not fit", () => {
        // Arrange
        start({}, {}, many, "touch");
        deal();
        const seen = (): string[] => faces().flatMap(({ canvas }) => canvas.texts);
        const before = seen();
        const [x, y] = card("Wheel 2");

        // Act
        bench.hand.down([x, y]);
        bench.sweep([x, y], [x - 300, y]);
        bench.hand.up([x - 300, y]);
        bench.host.run(1);

        // Assert
        expect(before).toContain("Wheel 0");
        expect(seen()).not.toContain("Wheel 0");
        expect(bench.finals).toEqual([]);
    });

    it("can be chosen from a finger's tap", () => {
        // Arrange
        start({}, {}, infos, "touch");
        deal();

        // Act
        bench.hand.tap(card("Turbine"));
        bench.host.run(0.2);

        // Assert
        expect(bench.finals).toEqual([{ wheel: "turbine" }]);
    });

    it("ask the camera for room below when their part is moved in on", () => {
        // Arrange
        start();
        bench.controls.removePart("wheels");
        const eyes = (["with", "without"] as const).map((kind) => {
            bench.controls.addPart({ id: kind, meshes: ["body"], opens: kind === "with" ? ["wheel"] : [], focus: true });
            bench.controls.open(kind);
            bench.host.run(2);
            const middle = bench.host.screen([0.8, 0.4, 0])[1];
            bench.controls.close();
            bench.controls.removePart(kind);
            bench.host.run(2);
            return middle;
        });

        // Act
        const [withCards, without] = eyes as [number, number];

        // Assert
        expect(without).toBeCloseTo(300, 0);
        expect(withCards).toBeLessThan(without - 40);
    });

    it("refuse a value with nothing to choose from", () => {
        // Arrange
        start({}, {}, { ...infos, width: { value: 3 } });

        // Act
        const add = (): unknown => bench.controls.add({ kind: "cards", value: "width" });

        // Assert
        expect(add).toThrow("a value with options");
    });
});

describe("the layout of cards", () => {
    const theme = sceneThemeOf(sceneStyleOf("beam"), true, "srgb");
    const quiet = sceneThemeOf(sceneStyleOf("hairline"), true, "srgb");
    const sizes: [number, number, number][] = [[320, 640, 5], [375, 700, 12], [800, 600, 1], [1400, 900, 4], [1400, 900, 40]];

    it.each(sizes)("keeps every card of a row within reach at %i by %i with %i cards", (width, height, count) => {
        // Arrange
        const table = cardTableOf({ layout: "row", count, size: [width, height], theme: quiet });
        const [across, up] = table.card;

        // Act
        const first = cardHomeOf(table, 0, table.first, -1);
        const last = cardHomeOf(table, count - 1, table.last, -1);

        // Assert
        expect(first.x - across / 2).toBeGreaterThanOrEqual(0);
        expect(last.x + across / 2).toBeLessThanOrEqual(width);
        expect(first.y + up / 2).toBeLessThanOrEqual(height);
    });

    it("puts cards side by side without covering one another in a row", () => {
        // Arrange
        const table = cardTableOf({ layout: "row", count: 30, size: [900, 600], theme: quiet });

        // Act
        const [first, second] = [0, 1].map((index) => cardHomeOf(table, index, table.first, -1).x) as [number, number];

        // Assert
        expect(second - first).toBeGreaterThanOrEqual(table.card[0]);
        expect(cardScrolls(table)).toBe(true);
    });

    it("bends a fan down at its ends, and keeps the hovered card free", () => {
        // Arrange
        const table = cardTableOf({ layout: "fan", count: 9, size: [900, 700], theme });

        // Act
        const [left, middle, right] = [0, 4, 8].map((index) => cardHomeOf(table, index, 4, -1)) as [ReturnType<typeof cardHomeOf>, ReturnType<typeof cardHomeOf>, ReturnType<typeof cardHomeOf>];
        const beside = cardHomeOf(table, 5, 4, 4).x - cardHomeOf(table, 5, 4, -1).x;

        // Assert
        expect(left.y).toBeGreaterThan(middle.y);
        expect(left.turn).toBeCloseTo(-right.turn);
        expect(beside).toBeGreaterThan(0);
    });

    it("turns a ring so that the scrolled card stands in front", () => {
        // Arrange
        const table = cardTableOf({ layout: "ring", count: 9, size: [900, 700], theme });

        // Act
        const homes = Array.from({ length: 9 }, (_, index) => cardHomeOf(table, index, 3, -1));

        // Assert
        expect(homes[3]!.x).toBeCloseTo(450);
        expect(homes.every(({ size }) => size <= homes[3]!.size)).toBe(true);
        expect(homes[8]!.alpha).toBe(0);
    });

    it("stands the last cards of a ring beside its first, and goes round without an end", () => {
        // Arrange
        const table = cardTableOf({ layout: "ring", count: 9, size: [900, 700], theme });

        // Act
        const [before, first, after] = [8, 0, 1].map((index) => cardHomeOf(table, index, 0, -1)) as [CardHome, CardHome, CardHome];

        // Assert
        expect(first.x - before.x).toBeCloseTo(after.x - first.x);
        expect(before.alpha).toBeGreaterThan(0.9);
        expect(cardHomeOf(table, 4, 9 + 4, -1)).toEqual(cardHomeOf(table, 4, 4, -1));
    });

    it("shows every card of a small ring", () => {
        // Arrange
        const table = cardTableOf({ layout: "ring", count: 4, size: [900, 700], theme });

        // Act
        const homes = [0, 1, 2, 3].map((index) => cardHomeOf(table, index, 0, -1));

        // Assert
        expect(homes.every(({ alpha }) => alpha > 0.9)).toBe(true);
        expect(cardEndOf(table, 0).x).toBe(Math.max(...homes.map(({ x }) => x)));
    });
});
