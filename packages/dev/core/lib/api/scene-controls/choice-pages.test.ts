import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { cube, type FakeImage, poseLooking } from "./__test__/fake-host";
import { choiceLayoutOf } from "./choice-layout";
import type { SceneValueOption } from "./scene-values-types";

const PAGE = /^(\d+)\/(\d+) ›$/;

const names = (count: number): SceneValueOption[] => Array.from({ length: count }, (_, index) => ({ value: `n${String(index)}`, title: `Name ${String(index)}` }));
const colors = (count: number): SceneValueOption[] => names(count).map((option) => ({ ...option, color: "#405060" }));

describe("a choice with more options than the picture has room for", () => {
    let bench: Bench;

    const shown = (): FakeImage[] => bench.host.images.filter(({ shown: at }) => (at?.alpha ?? 0) > 0.5);
    const placeOf = (image: FakeImage): [number, number] => bench.host.screen(image.shown!.center);
    const textOf = ({ canvas }: FakeImage): string => canvas.texts.join(" ");
    const offered = (): string[] => shown().map(textOf).filter((text) => text.startsWith("Name "));
    const more = (): FakeImage | undefined => shown().find((image) => PAGE.test(textOf(image)));
    const turn = (): void => {
        bench.click(placeOf(more()!));
        bench.host.run(0.5);
    };
    const start = (options: readonly SceneValueOption[], [width, height]: readonly [number, number], value: string = "n0"): void => {
        bench = new Bench({ trim: { value, options } }, { reducedMotion: true });
        bench.host.pose = poseLooking([0, 0, 5], [0, 0, 0], { width, height });
        bench.controls.add({ kind: "choice", value: "trim", place: [0, 0, 0] });
        bench.host.run(0.2);
        bench.hand.move([width / 2, height / 2]);
        bench.host.run(1);
    };

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    it.each<[number, [number, number]]>([[14, [375, 375]], [14, [320, 480]], [30, [800, 600]], [9, [640, 300]]])("shows all of %d names inside a picture of %j, none over another", (count, [width, height]) => {
        // Arrange
        start(names(count), [width, height]);

        // Act
        const boxes = shown().map((image) => ({ at: placeOf(image), image })).filter(({ image }) => textOf(image).startsWith("Name "));
        const isOutside = ({ at: [x, y], image }: typeof boxes[number]): boolean => x - image.width / 2 < 0 || x + image.width / 2 > width || y - image.height / 2 < 0 || y + image.height / 2 > height;
        const rows = new Set(boxes.map(({ at }) => at.map(Math.round).join()));

        // Assert
        expect(offered().sort()).toEqual(names(count).map(({ title }) => title).sort());
        expect(boxes.filter(isOutside)).toEqual([]);
        expect(rows.size).toBe(count);
        expect(more()).toBeUndefined();
    });

    it.each<[string, SceneValueOption[], [number, number]]>([
        ["names", names(40), [375, 375]],
        ["names on a picture as small as a stamp", names(5), [150, 120]],
    ])("offers every one of its %s, page after page, and begins again after the last", (_, options, picture) => {
        // Arrange
        start(options, picture);
        const first = offered();
        const pages = Number(PAGE.exec(textOf(more()!))![2]);
        const spot = placeOf(more()!).map(Math.round);

        // Act
        const seen = Array.from({ length: pages }, () => {
            const page = offered();
            turn();
            return page;
        });

        // Assert
        expect(pages).toBeGreaterThan(1);
        expect(seen.flat().length).toBe(options.length);
        expect(new Set(seen.flat()).size).toBe(options.length);
        expect(offered()).toEqual(first);
        expect(placeOf(more()!).map(Math.round)).toEqual(spot);
        expect(bench.made).toEqual([]);
    });

    it("chooses from the page it shows, and opens on the page of what is chosen", () => {
        // Arrange
        start(names(40), [375, 375]);
        turn();
        const picked = shown().find((image) => textOf(image).startsWith("Name "))!;
        const name = textOf(picked);

        // Act
        bench.click(placeOf(picked));
        bench.hand.move([2000, 2000]);
        bench.hand.send("pointerleave", [2000, 2000], 0);
        bench.host.run(2);
        const folded = offered();
        bench.hand.move([188, 188]);
        bench.host.run(1);

        // Assert
        expect(bench.finals).toEqual([{ trim: name.replace("Name ", "n") }]);
        expect(folded).toEqual([]);
        expect(offered()).toContain(name);
    });

    it("stays on a page there is when options go away", () => {
        // Arrange
        start(names(40), [375, 375], "n39");
        const before = offered();

        // Act
        bench.values.limit("trim", { options: names(15) });
        bench.host.run(0.5);

        // Assert
        expect(before).toContain("Name 39");
        expect(offered().length).toBeGreaterThan(0);
        expect(offered()).toContain("Name 14");
    });

    it("puts its button away once all options have room", () => {
        // Arrange
        start(names(40), [375, 375]);
        const button = more()!;

        // Act
        bench.values.limit("trim", { options: names(5) });
        bench.host.run(0.5);

        // Assert
        expect(offered().length).toBe(5);
        expect(more()).toBeUndefined();
        expect(button.disposed).toBe(true);
    });

    it("turns its colors into pages as well, and chooses from the last one", () => {
        // Arrange
        start(colors(70), [320, 320]);
        const pages = Number(PAGE.exec(textOf(more()!))![2]);
        const { spots } = choiceLayoutOf("swatches", { value: "n0", options: colors(70) }, "ring", bench.host.pose!, true);
        const [x, y] = placeOf(more()!);
        const [right, above] = spots.at(-1)!;
        const [blankRight, blankAbove] = spots.at(-2)!;
        const [firstRight, firstAbove] = spots[0]!;

        // Act
        for (let page = 1; page < pages; page++) {
            turn();
        }
        const [overBlank, overButton] = [[x - right + blankRight, y + above - blankAbove], [x, y]].map(([left, top]): [number, number] => [left!, top!]).map((place) => {
            bench.hand.move(place);
            bench.host.run(0.2);
            return bench.host.element.style.cursor;
        });
        bench.click([x - right + blankRight, y + above - blankAbove]);
        const afterBlank = [...bench.finals];
        bench.click([x - right + firstRight, y + above - firstAbove]);

        // Assert
        expect(Math.max(...spots.map(([, up]) => Math.abs(up)))).toBeLessThan(160 - 20);
        expect([overBlank, overButton]).toEqual(["", "pointer"]);
        expect(afterBlank).toEqual([]);
        expect(bench.finals).toEqual([{ trim: `n${String((pages - 1) * (spots.length - 1))}` }]);
    });

    it("keeps the cross that closes its part inside the picture", () => {
        // Arrange
        start(names(14), [375, 375]);
        bench.host.scene = [cube("door", [0, 0, 0], 0.1)];
        bench.controls.addPart({ id: "door", meshes: ["door"], opens: ["trim"] });
        bench.controls.open("door");
        bench.host.run(1);
        const { closeSpot } = choiceLayoutOf("names", { value: "n0", options: names(14) }, "ring", bench.host.pose!, true);
        const middle = shown().filter((image) => textOf(image).startsWith("Name ")).map(placeOf).reduce(([x, y], [right, down]) => [x + right / 14, y + down / 14], [0, 0]);

        // Act
        const cross: [number, number] = [middle[0] + closeSpot[0], middle[1] - closeSpot[1]];
        bench.click(cross);

        // Assert
        expect(cross[0]).toBeLessThan(375 - 12);
        expect(cross[1]).toBeGreaterThan(12);
        expect(bench.controls.openPart).toBeUndefined();
        expect(bench.finals).toEqual([]);
    });
});
