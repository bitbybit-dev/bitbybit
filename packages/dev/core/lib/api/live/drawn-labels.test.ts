import { LiveVariable } from "@bitbybit-dev/base";
import { beforeEach, describe, expect, it } from "vitest";
import { Tag } from "../bitbybit/tag";
import { ContextBase } from "../context";
import * as Inputs from "../inputs";
import { LiveDrawings } from "./live-drawings";
import type { LiveDraw, LiveRootFate } from "./live-drawings-types";

type Report = Inputs.Simulation.CollisionReport;

const BROKEN = "broken";

interface Root { readonly fate: Partial<LiveRootFate>; isGone: boolean }

const reportOf = (...names: string[]): Report => ({
    within: 1, linkLength: 1, bodies: [], unchecked: [], message: "",
    pairs: names.map((first, at) => ({ first, second: "wall", distance: 0, touching: true, label: `${first} touches`, point1: [at, 0, 0], point2: [at, 0, 0], outline: [] })),
});

describe("the labels beside a drawn collision report", () => {
    let context: ContextBase;
    let drawings: LiveDrawings<Root>;
    let hasLabels: boolean;
    let looks: unknown[];

    const frame = (): void => { [...context.renderLoopBag].forEach(turn => { turn(16); }); };
    const shown = (): (string | null)[] => Array.from(document.querySelectorAll(".canvasZone span")).map(({ textContent }) => textContent);

    beforeEach(() => {
        document.body.innerHTML = "<div class=\"canvasZone\"></div>";
        hasLabels = true;
        looks = [];
        context = new ContextBase();
        const tag = new Tag(context);
        drawings = new LiveDrawings<Root>({
            tag, live: context.live,
            scene: {
                newRoot: () => ({ fate: {}, isGone: false }), optionsOf: drawn => (drawn as { options?: object }).options, attach: () => undefined, isShown: () => true,
                remove: drawn => { (drawn as Root).isGone = true; },
                watch: (root, fate) => { Object.assign(root.fate, fate); },
            },
            kindOf: entity => (Array.isArray(entity) ? "tags" : "collisionReport"),
            draw: ({ entity, options, earlier }: LiveDraw) => {
                if ((entity as Report).message === BROKEN) {
                    throw new Error(BROKEN);
                }
                return Array.isArray(entity)
                ? Object.assign(tag.drawTags({ ...options, tags: entity as Inputs.Tag.TagDto[], tagsVariable: earlier as Inputs.Tag.TagDto[] | undefined }), { options: options ?? {} })
                : (looks.push([options, earlier !== undefined]), earlier ?? { options: { ...options, updatable: true } });
            },
            labelsOf: entity => (hasLabels ? (entity as Report).pairs.map(({ label, point1 }) => new Inputs.Tag.TagDto(label, point1)) : []),
        });
    });

    it("should stand there with a report that does not change, start nothing that goes on, and go with its drawing", () => {
        // Act
        const root = drawings.draw({ entity: reportOf("cart"), options: undefined, earlier: undefined });
        const before = shown();
        const goesOn = context.live.isAtWork;
        root.fate.gone!();

        // Assert
        expect([before, shown()]).toEqual([["cart touches"], []]);
        expect(goesOn).toBe(false);
    });

    it("should go while the drawing is out of the scene and come back with it", () => {
        // Arrange
        const { fate } = drawings.draw({ entity: reportOf("cart"), options: undefined, earlier: undefined });

        // Act
        fate.taken!();
        const taken = shown();
        fate.back!();

        // Assert
        expect([taken, shown()]).toEqual([[], ["cart touches"]]);
    });

    it("should follow a live report, and go when nothing is near any more", () => {
        // Arrange
        const report = new LiveVariable(reportOf("cart"));
        drawings.draw({ entity: report, options: undefined, earlier: undefined });
        const steps = [shown()];

        // Act
        [reportOf("cart", "arm"), reportOf(), reportOf("arm")].forEach(next => {
            report.value = next;
            frame();
            steps.push(shown());
        });

        // Assert
        expect(steps).toEqual([["cart touches"], ["cart touches", "arm touches"], [], ["arm touches"]]);
    });

    it("should be replaced when another report is drawn in its place", () => {
        // Arrange
        const root = drawings.draw({ entity: reportOf("cart"), options: undefined, earlier: undefined });

        // Act
        const again = drawings.draw({ entity: reportOf("arm"), options: undefined, earlier: root });

        // Assert
        expect(again).toBe(root);
        expect(shown()).toEqual(["arm touches"]);
    });

    it("should be those of the next report, which keeps the look and the drawing of the one before", () => {
        // Arrange
        const LOOK = { colorNear: "#00ff88" };
        const root = drawings.draw({ entity: reportOf("cart"), options: LOOK, earlier: undefined });

        // Act
        const again = drawings.draw({ entity: reportOf("arm"), options: undefined, earlier: root });

        // Assert
        expect(again).toBe(root);
        expect(looks).toEqual([[LOOK, false], [{ ...LOOK, updatable: true }, true]]);
        expect(shown()).toEqual(["arm touches"]);
    });

    it("should stay those of the last report that could be drawn when the next one cannot", () => {
        // Arrange
        const root = drawings.draw({ entity: reportOf("cart"), options: undefined, earlier: undefined });
        const broken = { ...reportOf("arm"), message: BROKEN };

        // Act
        const drawBroken = (): Root => drawings.draw({ entity: broken, options: undefined, earlier: root });

        // Assert
        expect(drawBroken).toThrow();
        expect([shown(), root.isGone]).toEqual([["cart touches"], false]);
    });

    it("should be left out where the page has no place for them, and when they are switched off", () => {
        // Arrange
        const draw = (): Root => drawings.draw({ entity: reportOf("cart"), options: undefined, earlier: undefined });

        // Act
        hasLabels = false;
        draw();
        const switchedOff = shown();
        hasLabels = true;
        document.body.innerHTML = "";

        // Assert
        expect(switchedOff).toEqual([]);
        expect(draw).not.toThrow();
        expect(context.tagBag).toEqual([]);
    });
});
