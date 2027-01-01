import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { Tag } from "@bitbybit-dev/core";
import type { JSCADText } from "@bitbybit-dev/jscad-worker";
import { SimulationService } from "@bitbybit-dev/simulation";
import * as pc from "playcanvas";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockWorkerManagers, testLook } from "../__mocks__/test-helpers";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import { Draw } from "./draw";

const FRAME_MS = 20;
const PASSES = 25;
const { collisions, mechanisms, motion } = new SimulationService();

const frameAt = (origin: Inputs.Base.Point3): Inputs.Base.Frame => ({ origin, normal: [0, 0, 1], direction: [1, 0, 0] });

const BLOCK: Inputs.Simulation.ExtrudedBody = { type: "extruded", outline: [[-1, -1], [1, -1], [1, 1], [-1, 1]], depth: 2, frames: [frameAt([0, 0, -1])] };

const cart = (name: string, at: number): Inputs.Simulation.Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: `slide of ${name}`, type: Inputs.Simulation.jointTypeEnum.slider, child: name, frame: { origin: [at, 0, 0], normal: [1, 0, 0], direction: [0, 1, 0] } })],
    links: [{ name, shape: { bodies: [BLOCK], frame: frameAt([at, 0, 0]) } }],
});

const CART = cart("cart", 0);
const WALL = mechanisms.pose({ mechanism: cart("wall", 5) });

const reportAt = (along: number): Promise<Inputs.Simulation.CollisionReport> => collisions.check({ poses: [mechanisms.pose({ mechanism: CART, values: [along] }), WALL], distance: 0.6 });

describe("drawing what a collision check found in PlayCanvas", () => {
    let app: pc.AppBase;
    let device: pc.NullGraphicsDevice;
    let context: Context;
    let draw: Draw;

    beforeEach(() => {
        document.body.innerHTML = "<div class=\"canvasZone\"></div>";
        const canvas = document.createElement("canvas");
        device = new pc.NullGraphicsDevice(canvas);
        app = new pc.AppBase(canvas);
        const appOptions = new pc.AppOptions();
        appOptions.graphicsDevice = device;
        appOptions.componentSystems = [pc.RenderComponentSystem];
        app.init(appOptions);
        context = new Context();
        context.app = app;
        context.scene = app.root;
        const workers = createMockWorkerManagers();
        const text: Partial<JSCADText> = {};
        const drawHelper = new DrawHelper(context, text as JSCADText, new Vector(new MathBitByBit(), new GeometryHelper()), workers.mockJscadWorkerManager, workers.mockManifoldWorkerManager, workers.mockOccWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
    });

    afterEach(() => {
        app.destroy();
    });

    const materialsIn = (drawn: pc.Entity): pc.StandardMaterial[] => drawn.findComponents("render").flatMap(({ meshInstances }) => meshInstances.map(({ material }) => material as pc.StandardMaterial));
    const tintsIn = (drawn: pc.Entity): unknown[] => materialsIn(drawn).filter(({ depthTest }) => depthTest).map(({ diffuse, opacity, depthBias }) => [diffuse.toString(false), opacity, depthBias]);
    const linesOverIn = (drawn: pc.Entity): number => materialsIn(drawn).filter(({ depthTest }) => !depthTest).length;
    const partsIn = (drawn: pc.Entity): number => drawn.children.length;
    const inScene = (): number[] => {
        let nodes = 0;
        app.root.forEach(() => { nodes++; });
        return [nodes, device.buffers.size];
    };

    const labels = (): (string | null)[] => Array.from(document.querySelectorAll(".canvasZone span")).map(({ textContent }) => textContent);
    const frame = async (): Promise<void> => {
        [...context.renderLoopBag].forEach(update => { update(FRAME_MS); });
        await new Promise(resolve => { setTimeout(resolve); });
    };

    it("should lay a see-through color over the two bodies, a line over everything, and a label between them", async () => {
        // Act
        const drawn = draw.drawAny({ entity: await reportAt(2.5) });

        // Assert
        expect(tintsIn(drawn)).toEqual([["#ffc400", 0.6, -1], ["#ffc400", 0.6, -1]]);
        expect(linesOverIn(drawn)).toBe(1);
        expect(labels()).toEqual(["0.5"]);
    });

    it("should draw what touches in another color, with its outline, as it is told", async () => {
        // Act
        const drawn = draw.drawAny({ entity: await reportAt(3.5), options: draw.optionsCollisions({ colorTouching: "#0044ff", opacity: 0.3, drawLabels: false }) });

        // Assert
        expect(tintsIn(drawn)).toEqual([["#0044ff", 0.3, -1], ["#0044ff", 0.3, -1]]);
        expect(linesOverIn(drawn)).toBe(1);
        expect(labels()).toEqual([]);
    });

    it("should show the line over the colors of the bodies, whichever is farther away", async () => {
        // Act
        const drawn = draw.drawAny({ entity: await reportAt(2.5) });

        // Assert
        const sortedAt = (isLine: boolean): (number | undefined)[] => drawn.findComponents("render").flatMap(({ meshInstances }) => meshInstances).filter(({ material }) => material?.depthTest !== isLine)
            .map(instance => instance.calculateSortDistance?.(instance, new pc.Vec3(), new pc.Vec3()));
        expect(sortedAt(true)).toEqual([-Number.MAX_VALUE]);
        expect(sortedAt(false)).toEqual([undefined, undefined]);
    });

    it("should change in place when another report is drawn into it, in the look it was drawn in, and in another one when that is given", async () => {
        // Arrange
        const drawn = draw.drawAny({ entity: await reportAt(2.5), options: draw.optionsCollisions({ colorNear: "#00ff88", opacity: 0.4, drawLabels: false }) });
        const before: unknown[] = drawn.findComponents("render");
        const [next, last] = [await reportAt(2.6), await reportAt(2.7)];

        // Act
        const again = draw.drawAny({ entity: next, group: drawn });
        const areKept = drawn.findComponents("render").map((part, at) => part === before[at]);
        const kept = [tintsIn(drawn), labels()];
        draw.drawAny({ entity: last, group: drawn, options: draw.optionsCollisions({ colorNear: "#0088ff" }) });

        // Assert
        expect(again).toBe(drawn);
        expect(areKept).toEqual(before.map(() => true));
        expect(kept).toEqual([[["#00ff88", 0.4, -1], ["#00ff88", 0.4, -1]], []]);
        expect([tintsIn(drawn), labels()]).toEqual([[["#0088ff", 0.6, -1], ["#0088ff", 0.6, -1]], ["0.3"]]);
    });

    it("should take its labels away with it", async () => {
        // Arrange
        const drawn = draw.drawAny({ entity: await reportAt(2.5) });

        // Act
        drawn.destroy();

        // Assert
        expect(labels()).toEqual([]);
    });

    it("should follow live mechanisms, and leave nothing behind however often they come near", async () => {
        // Arrange
        const live = motion.live({ mechanism: CART, values: [0] });
        const drawn = draw.drawAny({ entity: collisions.live({ poses: [live, WALL], distance: 0.6 }) });
        const comeNear = async (): Promise<unknown[]> => {
            live.standAt([2.5]);
            await frame();
            const near = [partsIn(drawn), labels()];
            live.standAt([0]);
            await frame();
            return [...near, partsIn(drawn), labels()];
        };
        const first = await comeNear();
        const before = inScene();

        // Act
        for (let pass = 0; pass < PASSES; pass++) {
            await comeNear();
        }

        // Assert
        expect(first).toEqual([1, ["0.5"], 0, []]);
        expect(inScene()).toEqual(before);
    });
});
