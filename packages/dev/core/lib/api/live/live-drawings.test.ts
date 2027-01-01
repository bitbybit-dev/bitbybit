import { LiveResult, LiveVariable } from "@bitbybit-dev/base";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Tag } from "../bitbybit/tag";
import { ContextBase } from "../context";
import type { DrawOptionsBase } from "../draw-core";
import type * as Inputs from "../inputs";
import { LiveDrawings } from "./live-drawings";
import { LiveItems } from "./live-items";
import type { LiveDraw, LiveDrawer, LiveDrawingScene, LiveRootFate } from "./live-drawings-types";

interface Root { readonly fate: Partial<LiveRootFate>; readonly parts: Drawn[]; isGone: boolean }
interface Drawn { readonly at: number; entity: unknown; readonly options: DrawOptionsBase; isGone: boolean }
type Entity = readonly number[] | { readonly shape: string } | { readonly node: string } | readonly Inputs.Tag.TagDto[];

const settled = async (): Promise<void> => {
    await new Promise(resolve => { setTimeout(resolve); });
};

class FakeScene implements LiveDrawingScene<Root>, LiveDrawer<Root> {
    readonly scene = this;
    readonly context = new ContextBase();
    readonly tag = new Tag(this.context);
    readonly live = this.context.live;
    readonly made: Drawn[] = [];
    readonly inPlace: number[] = [];

    newRoot(): Root {
        return { fate: {}, parts: [], isGone: false };
    }

    draw({ entity, kind, options, earlier }: LiveDraw): unknown {
        if (Array.isArray(entity) && entity.length === 0) {
            return undefined;
        }
        if (kind === "tags") {
            return Object.assign(this.tag.drawTags({ ...options, tags: entity as Inputs.Tag.TagDto[], tagsVariable: earlier as Inputs.Tag.TagDto[] | undefined }), { options });
        }
        if (kind === "node") {
            return entity;
        }
        if (earlier !== undefined) {
            const drawn = earlier as Drawn;
            this.inPlace.push(drawn.at);
            drawn.entity = entity;
            return drawn;
        }
        const drawn = { at: this.made.length, entity, options: options ?? { size: 3 }, isGone: false };
        this.made.push(drawn);
        return Array.isArray(entity) ? drawn : settled().then(() => drawn);
    }

    kindOf(entity: unknown): string {
        if (Array.isArray(entity)) {
            return typeof entity[0] === "object" ? "tags" : "points";
        }
        return "node" in (entity as object) ? "node" : "shape";
    }

    optionsOf(drawn: unknown): DrawOptionsBase {
        return (drawn as Drawn).options;
    }

    attach(drawn: unknown, root: Root): void {
        if (drawn !== undefined && !Array.isArray(drawn)) {
            root.parts.push(drawn as Drawn);
        }
    }

    remove(drawn: unknown): void {
        (drawn as Drawn | Root).isGone = true;
    }

    isShown(): boolean { return true; }

    watch(root: Root, fate: LiveRootFate): void {
        Object.assign(root.fate, fate);
    }
}

describe("the drawings of live values", () => {
    let scene: FakeScene;
    let drawings: LiveDrawings<Root>;

    const frame = async (): Promise<void> => {
        [...scene.context.renderLoopBag].forEach(update => { update(20); });
        await settled();
    };

    const present = ({ parts }: Root): unknown[] => parts.filter(({ isGone }) => !isGone).map(({ entity }) => entity);

    const draw = (entity: LiveVariable<Entity> | LiveResult<Entity>, options?: DrawOptionsBase, earlier?: Root): Root =>
        drawings.draw({ entity, options, earlier });

    beforeEach(() => {
        document.body.innerHTML = "<div class=\"canvasZone\"></div>";
        scene = new FakeScene();
        drawings = new LiveDrawings(scene);
    });

    it("should draw what the value is now under an object that stays", async () => {
        // Arrange
        const points = new LiveVariable<Entity>([1]);

        // Act
        const root = draw(points);
        const first = present(root);
        points.value = [2];
        await frame();

        // Assert
        expect([first, present(root)]).toEqual([[[1]], [[2]]]);
    });

    it("should change the same drawing from the second change on, in the look it began with", async () => {
        // Arrange
        const points = new LiveVariable<Entity>([0]);
        const root = draw(points, { size: 7, updatable: false });

        // Act
        for (const x of [1, 2, 3]) {
            points.value = [x];
            await frame();
        }

        // Assert
        expect([scene.made.map(({ options }) => options), scene.inPlace, present(root)]).toEqual([
            [{ size: 7, updatable: false }, { size: 7, updatable: true }], [1, 1], [[3]],
        ]);
    });

    it("should change the first drawing already when it was made updatable", async () => {
        // Arrange
        const points = new LiveVariable<Entity>([0]);
        draw(points, { updatable: true });

        // Act
        points.value = [1];
        await frame();

        // Assert
        expect([scene.made.length, scene.inPlace]).toEqual([1, [0]]);
    });

    it("should leave the last shape in sight until the next is there", async () => {
        // Arrange
        const shape = new LiveVariable<Entity>({ shape: "box" });
        const root = await drawings.drawAsync({ entity: shape, options: undefined, earlier: undefined });
        shape.value = { shape: "ball" };

        // Act
        [...scene.context.renderLoopBag].forEach(update => { update(20); });
        const meanwhile = present(root);
        await settled();

        // Assert
        expect([meanwhile, present(root)]).toEqual([[{ shape: "box" }], [{ shape: "ball" }]]);
    });

    it("should not draw again what stayed the same", async () => {
        // Arrange
        const box = { shape: "box" };
        const time = new LiveVariable(0);
        await drawings.drawAsync({ entity: new LiveResult(() => time.value < 5 ? box : { shape: "ball" }), options: undefined, earlier: undefined });

        // Act
        time.value = 1;
        await frame();

        // Assert
        expect(scene.made).toHaveLength(1);
    });

    it("should draw a value that changes its kind, comes to nothing, and comes back", async () => {
        // Arrange
        const entity = new LiveVariable<Entity>([1]);
        const root = draw(entity, { size: 4 });
        const seen: unknown[] = [present(root)];

        // Act
        const values: readonly Entity[] = [{ shape: "box" }, [], [2]];
        for (const value of values) {
            entity.value = value;
            await frame();
            seen.push(present(root));
        }

        // Assert
        expect(seen).toEqual([[[1]], [{ shape: "box" }], [], [[2]]]);
        expect(scene.made.at(-1)!.options).toEqual({ size: 4 });
    });

    it("should change labels in place, add and take away those that came and went, and leave none behind", async () => {
        // Arrange
        const labels = new LiveVariable<Entity>([{ text: "one" }]);
        const onScreen = (): [string[], number] => [scene.context.tagBag.map(({ text }) => text), document.querySelectorAll("span").length];
        const root = draw(labels);
        const seen = [onScreen()];

        // Act
        const lists: readonly Entity[] = [[{ text: "two" }], [{ text: "three" }, { text: "four" }], [{ text: "five" }], [1], [{ text: "six" }]];
        for (const list of lists) {
            labels.value = list;
            await frame();
            seen.push(onScreen());
        }
        drawings.replace(root);

        // Assert
        expect(seen).toEqual([[["one"], 1], [["two"], 1], [["three", "four"], 2], [["five"], 1], [[], 0], [["six"], 1]]);
        expect(onScreen()).toEqual([[], 0]);
    });

    it("should leave an object of the caller's own where it stands, and never remove it", async () => {
        // Arrange
        const node = { node: "table", isGone: false };
        const entity = new LiveVariable<Entity>(node);
        const root = draw(entity);

        // Act
        entity.value = [1];
        await frame();

        // Assert
        expect([node.isGone, present(root)]).toEqual([false, [[1]]]);
    });

    it("should draw a live value inside a live value", async () => {
        // Arrange
        const inner = new LiveVariable<Entity>([1]);
        const root = drawings.draw({ entity: new LiveResult(() => inner), options: undefined, earlier: undefined });

        // Act
        inner.value = [2];
        await frame();

        // Assert
        expect(present(root)).toEqual([[2]]);
    });

    it("should wait for a value that is still worked out, and draw it then", async () => {
        // Arrange
        const shape = new LiveResult(async (): Promise<Entity> => {
            await settled();
            return { shape: "box" };
        });

        // Act
        const atOnce = draw(shape);
        const before = present(atOnce);
        const awaited = await drawings.drawAsync({ entity: shape, options: undefined, earlier: undefined });
        await frame();
        await frame();

        // Assert
        expect([before, present(awaited), present(atOnce)]).toEqual([[], [{ shape: "box" }], [{ shape: "box" }]]);
    });

    it.each([
        { how: "at once", failing: (): Entity => { throw new Error("no such box"); } },
        { how: "after a while", failing: async (): Promise<Entity> => { await settled(); throw new Error("no such box"); } },
    ])("should fail when the first answer does $how, and leave nothing in the scene", async ({ failing }) => {
        // Arrange
        const newRoot = vi.spyOn(scene, "newRoot");

        // Act
        const drawn = drawings.drawAsync({ entity: new LiveResult(failing), options: undefined, earlier: undefined });

        // Assert
        await expect(drawn).rejects.toThrow("no such box");
        expect((newRoot.mock.results[0]!.value as Root).isGone).toBe(true);
    });

    it("should rest while its object is out of the scene, and catch up when it is back", async () => {
        // Arrange
        const points = new LiveVariable<Entity>([1]);
        const root = draw(points);
        root.fate.taken!();
        points.value = [2];
        await frame();
        const meanwhile = present(root);

        // Act
        root.fate.back!();

        // Assert
        expect([meanwhile, present(root)]).toEqual([[[1]], [[2]]]);
    });

    it("should hide labels while its object is out of the scene, and show them when it is back", async () => {
        // Arrange
        const labels = new LiveVariable<Entity>([{ text: "one" }]);
        const root = draw(labels);
        const onScreen = (): string[] => scene.context.tagBag.map(({ text }) => text);

        // Act
        root.fate.taken!();
        const meanwhile = onScreen();
        root.fate.back!();
        await frame();

        // Assert
        expect([meanwhile, onScreen()]).toEqual([[], ["one"]]);
    });

    it("should end up with the last value when an earlier one takes longer to draw", async () => {
        // Arrange
        const shape = new LiveVariable<Entity>({ shape: "box" });
        const root = await drawings.drawAsync({ entity: shape, options: undefined, earlier: undefined });
        const draws = scene.draw.bind(scene);
        const waiting: (() => void)[] = [];
        vi.spyOn(scene, "draw").mockImplementation(async inputs => {
            await new Promise<void>(resolve => { waiting.push(resolve); });
            return await draws(inputs);
        });
        shape.value = { shape: "ball" };
        [...scene.context.renderLoopBag].forEach(update => { update(20); });
        root.fate.taken!();
        shape.value = { shape: "cone" };

        // Act
        root.fate.back!();
        while (waiting.length > 0) {
            waiting.pop()!();
            await settled();
            await settled();
        }

        // Assert
        expect(present(root)).toEqual([{ shape: "cone" }]);
    });

    it("should end with its object, also in the middle of drawing", async () => {
        // Arrange
        const shape = new LiveVariable<Entity>({ shape: "box" });
        const root = await drawings.drawAsync({ entity: shape, options: undefined, earlier: undefined });
        shape.value = { shape: "ball" };
        [...scene.context.renderLoopBag].forEach(update => { update(20); });

        // Act
        root.fate.gone!();
        await settled();
        shape.value = { shape: "cone" };
        await frame();

        // Assert
        expect(scene.made.map(({ entity, isGone }) => [entity, isGone])).toEqual([[{ shape: "box" }, true], [{ shape: "ball" }, true]]);
    });

    it("should go on with the same object when it is handed back", async () => {
        // Arrange
        const [first, second] = [new LiveVariable<Entity>([1]), new LiveVariable<Entity>([2])];
        const root = draw(first);

        // Act
        const same = draw(first, undefined, root);
        const drawnOnce = scene.made.length;
        const next = draw(second, undefined, root);
        first.value = [3];
        await frame();

        // Assert
        expect([same === root, drawnOnce, next === root, present(root)]).toEqual([true, 1, true, [[2]]]);
    });

    it("should be drawn anew when it is handed back after the scene was cleared", async () => {
        // Arrange
        const points = new LiveVariable<Entity>([1]);
        const root = draw(points);
        scene.context.clearRenderLoop();

        // Act
        const same = draw(points, undefined, root);
        points.value = [2];
        await frame();

        // Assert
        expect([same === root, present(root)]).toEqual([true, [[2]]]);
    });

    describe("a list that changes", () => {
        const shapesOf = (names: readonly string[]): Entity[] => names.map(shape => ({ shape }));

        const listOf = (entities: LiveVariable<unknown[]>): LiveItems => new LiveItems(() => entities.value);

        it("should draw each of its items by itself, again only where it changed, and take away those that are gone", async () => {
            // Arrange
            const [box, ball, cone] = shapesOf(["box", "ball", "cone"]);
            const entities = new LiveVariable<unknown[]>([box, ball]);
            const root = await drawings.drawAsync({ entity: listOf(entities), options: undefined, earlier: undefined });
            const seen = [present(root)];

            // Act
            for (const now of [[box, cone], [box], [], [undefined, ball, null]]) {
                entities.value = now;
                await frame();
                seen.push(present(root));
            }

            // Assert
            expect(seen).toEqual([[box, ball], [box, cone], [box], [], [ball]]);
            expect(scene.made.map(({ entity }) => entity)).toEqual([box, ball, cone, ball]);
        });

        it("should draw simple items of one kind as one, and change that in place", async () => {
            // Arrange
            const kinds: Record<number, string> = { 0: "points", 1: "point" };
            vi.spyOn(scene, "kindOf").mockImplementation(entity => (entity as readonly unknown[]).some(Array.isArray) ? kinds[0]! : kinds[1]!);
            const entities = new LiveVariable<unknown[]>([[1], [2]]);
            const root = drawings.draw({ entity: listOf(entities), options: { updatable: true }, earlier: undefined });

            // Act
            entities.value = [[3], [4], [5]];
            await frame();
            const several = present(root);
            entities.value = [[6]];
            await frame();

            // Assert
            expect([several, present(root), scene.made.length, scene.inPlace]).toEqual([[[[3], [4], [5]]], [[6]], 2, [0]]);
        });

        it("should report an item that cannot be drawn and go on with the next change", async () => {
            // Arrange
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const draws = scene.draw.bind(scene);
            vi.spyOn(scene, "draw").mockImplementation(inputs => {
                if ((inputs.entity as { shape?: string }).shape === "nothing") {
                    throw new Error("nothing to draw");
                }
                return draws(inputs);
            });
            const entities = new LiveVariable<unknown[]>(shapesOf(["nothing"]));

            // Act
            const root = await drawings.drawAsync({ entity: listOf(entities), options: undefined, earlier: undefined });
            entities.value = shapesOf(["box"]);
            await frame();

            // Assert
            expect([root.isGone, present(root), reported.mock.calls.length]).toEqual([false, shapesOf(["box"]), 1]);
            vi.unstubAllGlobals();
        });
    });

    describe("a look that changes", () => {
        it("should draw the same thing anew in the look it has now, live or not", async () => {
            // Arrange
            const size = new LiveVariable(3);
            const options = new LiveItems(() => [{ size: size.value, updatable: true }]);
            const entities: unknown[] = [[1], new LiveVariable<Entity>([1])];
            const roots = entities.map(entity => drawings.draw({ entity, options, earlier: undefined }));

            // Act
            size.value = 9;
            await frame();

            // Assert
            const looks = roots.map(({ parts }) => parts.map(({ options: { size: each }, isGone }) => [each, isGone]));
            expect(looks).toEqual([[[3, true], [9, false]], [[3, true], [9, false]]]);
        });

        it("should be told from one that does not change", () => {
            // Arrange
            const live = new LiveVariable({});

            // Act
            const answers = [drawings.isLive([1], undefined), drawings.isLive([1], {}), drawings.isLive(live, undefined), drawings.isLive([1], live)];

            // Assert
            expect(answers).toEqual([false, false, true, true]);
        });
    });

    it("should take the place of labels that are not live", () => {
        // Arrange
        const label: unknown = scene.tag.drawTag({ tag: { text: "one" } });

        // Act
        draw(new LiveVariable<Entity>([1]), undefined, label as Root);

        // Assert
        expect(scene.context.tagBag).toEqual([]);
    });

    it("should take the place of a drawing that is not live, and make place for one", () => {
        // Arrange
        const plain: Root = { fate: {}, parts: [], isGone: false };

        // Act
        const root = draw(new LiveVariable<Entity>([1]), undefined, plain);
        const answers = [drawings.replace(undefined), drawings.replace(plain), drawings.replace(root), drawings.replace(root)];

        // Assert
        expect([plain.isGone, root === plain, answers, root.isGone, present(root)]).toEqual([true, false, [false, false, true, false], true, []]);
    });
});
