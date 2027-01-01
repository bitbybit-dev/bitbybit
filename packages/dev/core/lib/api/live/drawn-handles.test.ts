import type { LiveValue} from "@bitbybit-dev/base";
import { LiveResult, LiveVariable } from "@bitbybit-dev/base";
import type { Simulation } from "@bitbybit-dev/simulation";
import { SimulationService } from "@bitbybit-dev/simulation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Tag } from "../bitbybit/tag";
import { ContextBase } from "../context";
import type { SceneControlOptions } from "../scene-controls/scene-kinds-types";
import type { ControlsMaker, LiveDrawer, LiveRootFate } from "./live-drawings-types";
import { LiveDrawings } from "./live-drawings";
import { LiveItems } from "./live-items";

interface Root { readonly fate: Partial<LiveRootFate>; isHidden: boolean }
interface MadeControls { readonly values: unknown; readonly shownWhile: () => boolean; readonly requestRender: () => void; readonly added: SceneControlOptions[]; isGone: boolean }

const { motion, robots } = new SimulationService();
const settled = async (): Promise<void> => {
    await new Promise(resolve => { setTimeout(resolve); });
};

describe("the handles of drawn live mechanisms", () => {
    let context: ContextBase;
    let made: MadeControls[];
    let drawings: LiveDrawings<Root>;
    let kind: string | undefined;
    let drawn: () => unknown;

    const frame = (): void => { [...context.renderLoopBag].forEach(turn => { turn(16); }); };
    const there = (): MadeControls[] => made.filter(({ isGone }) => !isGone);
    const drawnWith = (controlsFor?: ControlsMaker): LiveDrawings<Root> => {
        const drawer: LiveDrawer<Root> = {
            scene: {
                newRoot: () => ({ fate: {}, isHidden: false }), optionsOf: () => undefined, attach: () => undefined, remove: () => undefined,
                watch: (root, fate) => { Object.assign(root.fate, fate); },
                isShown: root => !root.isHidden,
            },
            tag: new Tag(context), live: context.live, kindOf: () => kind, draw: () => drawn(),
            ...(controlsFor === undefined ? {} : { controlsFor }),
        };
        return new LiveDrawings(drawer);
    };

    beforeEach(() => {
        context = new ContextBase();
        made = [];
        kind = "mechanism";
        drawn = () => ({});
        drawings = drawnWith(options => {
            const controls: MadeControls = { ...options, added: [], isGone: false };
            made.push(controls);
            return {
                add(control) {
                    controls.added.push(control);
                    return this as never;
                },
                dispose: () => { controls.isGone = true; },
            };
        });
    });

    it("should be a gizmo for the tool of an arm and a dial for each joint, on the mechanism itself", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });

        // Act
        drawings.draw({ entity: arm, options: undefined, earlier: undefined });

        // Assert
        const [controls] = made;
        const { joints } = arm.pose;
        expect(controls!.values).toBe(arm);
        expect(controls!.added).toEqual([
            { kind: "gizmo", values: { position: "tool.position", turn: "tool.turn" }, update: "live", size: 46, place: { offset: [0, 0, 0] } },
            ...joints.map(({ name }) => ({ kind: "dial", value: `${name}.angle`, update: "live", resting: "dimension", plain: true, place: expect.any(Function) as unknown })),
        ]);
        const dials = controls!.added.slice(1) as { place: () => Simulation.JointDial }[];
        expect(dials.map(({ place }) => place())).toEqual(joints.map(({ name }) => arm.dialOf(name)));
    });

    it("should stand beside the tool where the mechanism asks for that", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}), handleOffset: [0, 0.25, 0] });

        // Act
        drawings.draw({ entity: arm, options: undefined, earlier: undefined });

        // Assert
        expect(made[0]!.added[0]).toMatchObject({ kind: "gizmo", place: { offset: [0, 0.25, 0] } });
    });

    it("should be a rail where a joint slides, and only arrows where a connector cannot be turned freely", () => {
        // Arrange
        const rail = motion.live({ mechanism: robots.rail({}) });

        // Act
        drawings.draw({ entity: rail, options: undefined, earlier: undefined });

        // Assert
        const { added } = made[0]!;
        expect(added.map(control => control.kind)).toEqual(["gizmo", "rail"]);
        expect(added[0]).toMatchObject({ values: { position: "carriage.position", turn: undefined } });
        const slides = added[1] as { place: () => Simulation.JointRail };
        expect(slides.place()).toEqual(rail.railOf(rail.pose.joints[0]!.name));
    });

    it("should stay the same while the mechanism moves", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        drawings.draw({ entity: arm, options: undefined, earlier: undefined });

        // Act
        arm.standAt([10, 20, 30, 0, 10, 0]);
        frame();

        // Assert
        expect(made).toHaveLength(1);
        expect(there()).toHaveLength(1);
    });

    it("should be those of the mechanism that a recipe gives now", () => {
        // Arrange
        const reach = new LiveVariable(1);
        const recipe = new LiveResult(() => motion.live({ mechanism: robots.sixAxisArm({ upperArm: reach.value }) }));
        drawings.draw({ entity: recipe, options: undefined, earlier: undefined });

        // Act
        reach.value = 2;
        frame();

        // Assert
        expect(made.map(({ isGone }) => isGone)).toEqual([true, false]);
        expect(there()[0]!.values).toBe(recipe.value);
    });

    it("should be those of every mechanism in a list that changes, and go with those that leave it", () => {
        // Arrange
        const [first, second] = [robots.scara({}), robots.delta({})].map(mechanism => motion.live({ mechanism }));
        const how = new LiveVariable(2);
        const list = new LiveItems(() => [first, second].slice(0, how.value));
        drawings.draw({ entity: list, options: undefined, earlier: undefined });
        const before = there().map(({ values }) => values);

        // Act
        how.value = 1;
        frame();

        // Assert
        expect(before).toEqual([first, second]);
        expect(there().map(({ values }) => values)).toEqual([first]);
    });

    it("should be there once for a mechanism that a list holds twice, and go with the drawing", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        const { fate } = drawings.draw({ entity: new LiveItems(() => [arm, arm]), options: undefined, earlier: undefined });

        // Act
        fate.gone!();

        // Assert
        expect(made.map(({ isGone }) => isGone)).toEqual([true]);
    });

    it("should be there once for a mechanism that is drawn twice, until its last drawing goes", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        const [first, second] = [1, 2].map(() => drawings.draw({ entity: arm, options: undefined, earlier: undefined }));
        const counted: number[] = [];

        // Act
        [first, second].forEach(root => {
            root!.fate.gone!();
            counted.push(there().length);
        });

        // Assert
        expect(made).toHaveLength(1);
        expect(counted).toEqual([1, 0]);
    });

    it("should stay when the mechanism is drawn in another look, and go when something else is drawn instead", () => {
        // Arrange
        const [arm, other] = [robots.sixAxisArm({}), robots.scara({})].map(mechanism => motion.live({ mechanism }));
        const root = drawings.draw({ entity: arm, options: undefined, earlier: undefined });

        // Act
        const again = drawings.draw({ entity: arm, options: { size: 2 }, earlier: root });
        const afterALook = made.map(({ isGone }) => isGone);
        drawings.draw({ entity: other, options: undefined, earlier: again });

        // Assert
        expect(afterALook).toEqual([false]);
        expect(made.map(({ values, isGone }) => [values === arm, isGone])).toEqual([[true, true], [false, false]]);
    });

    it("should go when drawing the mechanism in another look fails", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        const root = drawings.draw({ entity: arm, options: undefined, earlier: undefined });
        drawn = () => { throw new Error("no such look"); };

        // Act
        const redraw = (): Root => drawings.draw({ entity: arm, options: { size: 2 }, earlier: root });

        // Assert
        expect(redraw).toThrow("no such look");
        expect(there()).toEqual([]);
    });

    it("should show while one of the drawings does", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        const [first, second] = [1, 2].map(() => drawings.draw({ entity: arm, options: undefined, earlier: undefined }));
        const { shownWhile } = made[0]!;
        const shown = [shownWhile()];

        // Act
        [first, second].forEach(root => {
            root!.isHidden = true;
            shown.push(shownWhile());
        });
        first!.isHidden = false;
        shown.push(shownWhile());

        // Assert
        expect(shown).toEqual([true, true, false, true]);
    });

    it("should go in the next frame once the mechanism is disposed of, though its drawing stays", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        drawings.draw({ entity: arm, options: undefined, earlier: undefined });

        // Act
        arm.dispose();
        frame();

        // Assert
        expect(made.map(({ isGone }) => isGone)).toEqual([true]);
    });

    it("should have the scene go on for a frame when something in them still moves", async () => {
        // Arrange
        drawings.draw({ entity: motion.live({ mechanism: robots.sixAxisArm({}) }), options: undefined, earlier: undefined });
        frame();
        const before = context.renderLoopBag.length;

        // Act
        made[0]!.requestRender();
        const asked = context.renderLoopBag.length;
        await settled();
        frame();
        await settled();

        // Assert
        expect([before, asked, context.renderLoopBag.length]).toEqual([0, 1, 0]);
    });

    it("should stay on a robot that a recipe draws anew in the same place", () => {
        // Arrange
        const reach = new LiveVariable(1);
        let root: Root | undefined;
        const drawing = context.live.value(() => {
            const arm = motion.live({ mechanism: robots.sixAxisArm({ upperArm: reach.value }) });
            root = drawings.draw({ entity: arm, options: undefined, earlier: root });
            return arm;
        });
        context.live.follow(() => { void drawing.value; });

        // Act
        [2, 3].forEach(length => {
            reach.value = length;
            frame();
            frame();
        });

        // Assert
        expect([made.length, there().map(({ values }) => values)]).toEqual([3, [drawing.value]]);
    });

    it("should come with the next change once somebody can take hold of them", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        let canMake = false;
        const add = vi.fn();
        const late = drawnWith(() => (canMake ? { add, dispose: () => undefined } : undefined));
        late.draw({ entity: arm, options: undefined, earlier: undefined });

        // Act
        canMake = true;
        arm.standAt([10, 20, 30, 0, 10, 0]);
        frame();

        // Assert
        expect(add).toHaveBeenCalledTimes(arm.handles.length);
    });

    it("should be none, and make no controls, for a mechanism that asks for none", () => {
        // Arrange
        const still = motion.live({ mechanism: robots.sixAxisArm({}), handleNames: [] });

        // Act
        drawings.draw({ entity: still, options: undefined, earlier: undefined });

        // Assert
        expect(made).toEqual([]);
    });

    it.each([
        ["no renderer makes controls", undefined],
        ["nobody can take hold of anything", (): undefined => undefined],
    ])("should not be missed where %s", (_, controlsFor) => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        const elsewhere = drawnWith(controlsFor);

        // Act
        const draw = (): Root => elsewhere.draw({ entity: arm, options: undefined, earlier: undefined });

        // Assert
        expect(draw).not.toThrow();
    });

    it("should rest while the drawing is out of the scene and come back with it", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        const { fate } = drawings.draw({ entity: arm, options: undefined, earlier: undefined });
        const counted: number[] = [];

        // Act
        [fate.taken, fate.back, fate.gone].forEach(happens => {
            happens!();
            counted.push(there().length);
        });

        // Assert
        expect(counted).toEqual([0, 1, 0]);
    });

    it("should go when the scene stops everything that runs in it", () => {
        // Arrange
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        drawings.draw({ entity: arm, options: undefined, earlier: undefined });

        // Act
        context.clearRenderLoop();

        // Assert
        expect(there()).toEqual([]);
    });

    it("should not come after a drawing that was taken away before it was there", async () => {
        // Arrange
        drawn = () => settled();
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        const { fate } = drawings.draw({ entity: arm, options: undefined, earlier: undefined });
        fate.gone!();

        // Act
        await settled();
        await settled();

        // Assert
        expect(made).toEqual([]);
    });

    it("should not have the drawing follow what the controls read when they are made", () => {
        // Arrange
        const other = new LiveVariable(0);
        const read = vi.fn();
        const arm = motion.live({ mechanism: robots.sixAxisArm({}) });
        drawings = drawnWith(() => {
            read(other.value);
            return undefined;
        });
        const draw = vi.fn(() => ({}));
        drawn = draw;
        drawings.draw({ entity: arm, options: undefined, earlier: undefined });

        // Act
        other.value = 1;
        frame();

        // Assert
        expect(read).toHaveBeenCalledOnce();
        expect(draw).toHaveBeenCalledOnce();
    });

    it("should leave a live value alone that nobody takes hold of", () => {
        // Arrange
        const plain: LiveValue<unknown> = new LiveVariable([0, 0, 0]);
        kind = "point";

        // Act
        drawings.draw({ entity: plain, options: undefined, earlier: undefined });

        // Assert
        expect(made).toEqual([]);
    });
});
