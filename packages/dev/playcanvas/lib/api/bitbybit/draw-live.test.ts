import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { LiveItems, Tag, Time } from "@bitbybit-dev/core";
import type { JSCADText } from "@bitbybit-dev/jscad-worker";
import { SimulationService } from "@bitbybit-dev/simulation";
import * as pc from "playcanvas";
import type { Mock } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockWorkerManagers, testLook } from "../__mocks__/test-helpers";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import { Draw } from "./draw";

const FRAME_MS = 20;
const FRAMES = 50;
const { mechanisms, motion } = new SimulationService();
const time = (context: Context): Time => new Time(context);

const frameAt = (origin: Inputs.Base.Point3): Inputs.Base.Frame => ({ origin, normal: [0, 0, 1], direction: [1, 0, 0] });

const HINGE = mechanisms.create({
    joints: [mechanisms.joint({ name: "hinge", child: "arm", frame: frameAt([0, 0, 0]) })],
    connectors: [mechanisms.connector({ name: "tip", link: "arm", frame: frameAt([10, 0, 0]) })],
});

const lineTo = (x: number): Inputs.Base.Polyline3 => ({ points: [[0, 0, 0], [x, 0, 0]] });

const shape = (hash: number): Inputs.OCCT.TopoDSShapePointer => ({ hash, type: "occ-shape" });

const settled = async (): Promise<void> => {
    await new Promise(resolve => { setTimeout(resolve); });
};

const bodyIn = (root: pc.Entity): pc.Entity => {
    const body = new pc.Entity("body");
    body.setLocalPosition(5, 0, 0);
    root.addChild(body);
    return body;
};

const placeOf = (body: pc.Entity): number[] => {
    const { x, y, z } = body.getLocalPosition();
    return [x, y, z].map(value => Number(value.toFixed(5)) + 0);
};

describe("drawing a live value in PlayCanvas", () => {
    let app: pc.AppBase;
    let device: pc.NullGraphicsDevice;
    let context: Context;
    let draw: Draw;
    let occtWorkerCall: Mock;

    beforeEach(() => {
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
        ({ occtWorkerCall } = workers);
        const text: Partial<JSCADText> = {};
        const drawHelper = new DrawHelper(context, text as JSCADText, new Vector(new MathBitByBit(), new GeometryHelper()), workers.mockJscadWorkerManager, workers.mockManifoldWorkerManager, workers.mockOccWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
    });

    afterEach(() => {
        app.destroy();
    });

    const partsOf = (drawn: pc.GraphNode): pc.GraphNode[] => [...drawn.children];
    const linesOf = (drawn: pc.Entity): pc.Entity[] => drawn.children.map(({ children }) => children[0] as pc.Entity);
    const inScene = (): number[] => {
        let nodes = 0;
        app.root.forEach(() => { nodes++; });
        return [nodes, device.buffers.size];
    };
    const lastPointOf = (line: pc.Entity): number[] => {
        const positions: number[] = [];
        line.render!.meshInstances[0]!.mesh!.getPositions(positions);
        return positions.slice(3).map(value => Number(value.toFixed(6)) + 0);
    };
    const endOf = (line: pc.Entity | undefined): number => lastPointOf(line!)[0]!;
    const endOfLink = (robot: pc.GraphNode): number[] => lastPointOf(robot.children[0]!.children[0] as pc.Entity);
    const isInScene = (drawn: pc.GraphNode): boolean => app.root.find(node => node === drawn).length > 0;

    const frame = async (): Promise<void> => {
        [...context.renderLoopBag].forEach(update => { update(FRAME_MS); });
        await settled();
    };

    it("should keep one drawing up to date with a clock, making nothing new after the second frame", async () => {
        // Arrange
        const clock = time(context).clock({ seconds: 10 });
        const drawn = draw.drawAny({ entity: time(context).live(() => lineTo(1 + clock.time)) });
        await frame();
        await frame();
        const [before, line] = [inScene(), linesOf(drawn)[0]];

        // Act
        for (let at = 0; at < FRAMES; at++) {
            await frame();
        }

        // Assert
        expect(inScene()).toEqual(before);
        expect(linesOf(drawn)).toEqual([line]);
        expect(endOf(line)).toBeCloseTo(1 + clock.time, 5);
        expect(clock.time).toBeCloseTo((FRAMES + 1) * FRAME_MS / 1000, 5);
    });

    it("should draw a live mechanism as the pose it stands in", async () => {
        // Arrange
        const live = motion.live({ mechanism: HINGE, values: [0] });
        const drawn = draw.drawAny({ entity: live, options: { ...new Inputs.Draw.DrawMechanismOptions(), updatable: true } });
        const parts = partsOf(drawn);

        // Act
        live.standAt([90]);
        await frame();

        // Assert
        expect(partsOf(drawn)).toEqual(parts);
        expect(partsOf(drawn)).toHaveLength(1);
        expect(endOfLink(parts[0]!)).toEqual([0, 10, 0]);
    });

    it("should leave the last shape in sight until the next is drawn", async () => {
        // Arrange
        const width = time(context).variable({ value: 1 });
        const drawn = await draw.drawAnyAsync({ entity: time(context).live(() => shape(width.value)) });
        const first = partsOf(drawn);
        const answer = await (occtWorkerCall as (command: string) => Promise<unknown>)("shapeToMeshBuffers");
        let letGo = (): void => undefined;
        occtWorkerCall.mockImplementationOnce(async () => {
            await new Promise<void>(resolve => { letGo = resolve; });
            return answer;
        });

        // Act
        width.value = 2;
        await frame();
        const meanwhile = partsOf(drawn);
        letGo();
        await settled();

        // Assert
        expect(first).toHaveLength(1);
        expect(meanwhile).toEqual(first);
        expect(partsOf(drawn)).toHaveLength(1);
        expect(partsOf(drawn)[0]).not.toBe(first[0]);
        expect(isInScene(first[0]!)).toBe(false);
    });

    it("should draw a value that is still worked out once it is there, without waiting for it", async () => {
        // Arrange
        const slow = time(context).live(async () => {
            await settled();
            return lineTo(5);
        });

        // Act
        const drawn = draw.drawAny({ entity: slow });
        const atOnce = partsOf(drawn);
        await settled();
        await frame();

        // Assert
        expect(atOnce).toHaveLength(0);
        expect(partsOf(drawn)).toHaveLength(1);
    });

    it("should be replaced by a drawing that is not live, and replace one", async () => {
        // Arrange
        const x = time(context).variable({ value: 1 });
        const empty = inScene();
        const plain = draw.drawAny({ entity: lineTo(3) });
        const withOne = inScene();

        // Act
        const live = draw.drawAny({ entity: time(context).live(() => lineTo(x.value)), group: plain });
        const wasPlainKept = isInScene(plain);
        const again = draw.drawAny({ entity: lineTo(4), group: live });
        x.value = 2;
        await frame();

        // Assert
        expect(wasPlainKept).toBe(false);
        expect(isInScene(live)).toBe(false);
        expect(isInScene(again)).toBe(true);
        expect(inScene()).toEqual(withOne);
        again.destroy();
        expect(inScene()).toEqual(empty);
    });

    it("should end with the object it is drawn under", async () => {
        // Arrange
        const x = time(context).variable({ value: 1 });
        const recipe = vi.fn(() => lineTo(x.value));
        const empty = inScene();
        const drawn = draw.drawAny({ entity: time(context).live(recipe) });

        // Act
        drawn.destroy();
        x.value = 2;
        await frame();

        // Assert
        expect(recipe).toHaveBeenCalledTimes(1);
        expect(inScene()).toEqual(empty);
    });

    it("should keep labels up to date and take them away with their drawing", async () => {
        // Arrange
        document.body.innerHTML = "<div class=\"canvasZone\"></div>";
        const names = time(context).variable({ value: ["one", "two"] });
        const drawn = draw.drawAny({ entity: time(context).live(() => names.value.map(text => ({ text }))) });
        const seen = [context.tagBag.map(({ text }) => text)];

        // Act
        for (const value of [["three"], ["four", "five", "six"]]) {
            names.value = value;
            await frame();
            seen.push(context.tagBag.map(({ text }) => text));
        }
        draw.drawAny({ entity: lineTo(1), group: drawn });

        // Assert
        expect(seen).toEqual([["one", "two"], ["three"], ["four", "five", "six"]]);
        expect(context.tagBag).toEqual([]);
        expect(document.querySelectorAll("span")).toHaveLength(0);
    });

    it("should draw again only the item of a list that changed, and everything in a look that changes", async () => {
        // Arrange
        const [end, size] = [time(context).variable({ value: 1 }), time(context).variable({ value: 2 })];
        const pose = mechanisms.pose({ mechanism: HINGE, values: [0] });
        const list = new LiveItems(() => [lineTo(end.value), pose]);
        const options = time(context).live(() => ({ ...new Inputs.Draw.DrawBasicGeometryOptions(), size: size.value }));
        const drawn = draw.drawAny({ entity: list });
        const line = draw.drawAny({ entity: lineTo(1), options });
        const [parts, looks] = [partsOf(drawn), partsOf(line).map(each => (Reflect.get(each, "bitbybitMeta") as { options: { size: number } }).options.size)];

        // Act
        end.value = 3;
        size.value = 5;
        await frame();

        // Assert
        expect(partsOf(drawn).map(part => parts.includes(part))).toEqual([true, false]);
        expect(endOf(linesOf(drawn)[1])).toBe(3);
        expect([looks, partsOf(line).map(each => (Reflect.get(each, "bitbybitMeta") as { options: { size: number } }).options.size)]).toEqual([[2], [5]]);
    });

    it("should name what went wrong the first time and leave nothing in the scene", async () => {
        // Arrange
        const empty = inScene();
        const failing = time(context).live((): Inputs.Base.Point3 => { throw new Error("no such box"); });

        // Act
        const drawing = draw.drawAnyAsync({ entity: failing });

        // Assert
        await expect(drawing).rejects.toThrow("no such box");
        expect(() => draw.drawAny({ entity: failing })).toThrow("no such box");
        expect(inScene()).toEqual(empty);
    });

    it("should rest while its object is out of the scene and catch up when it is back", async () => {
        // Arrange
        const x = time(context).variable({ value: 1 });
        const drawn = draw.drawAny({ entity: time(context).live(() => lineTo(x.value)) });
        app.root.removeChild(drawn);
        x.value = 7;
        await frame();
        const meanwhile = endOf(linesOf(drawn)[0]);

        // Act
        app.root.addChild(drawn);

        // Assert
        expect([meanwhile, endOf(linesOf(drawn)[0])]).toEqual([1, 7]);
    });

    it("should move an object fastened to a link of a live mechanism along with it, until it is moved with another pose", async () => {
        // Arrange
        const live = motion.live({ mechanism: HINGE, values: [0] });
        const body = bodyIn(app.root);
        const places: number[][] = [];
        const stand = async (angle: number): Promise<void> => {
            live.standAt([angle]);
            await frame();
            places.push(placeOf(body));
        };

        // Act
        const moved = draw.moveWithLink({ body, link: "arm", pose: live });
        await stand(90);
        await stand(180);
        draw.moveWithLink({ body, link: "arm", pose: mechanisms.pose({ mechanism: HINGE, values: [0] }) });
        await stand(90);

        // Assert
        expect(moved).toBe(body);
        expect(places).toEqual([[0, 5, 0], [-5, 0, 0], [5, 0, 0]]);
    });

    it("should let an object fastened to a live mechanism rest while it is out of the scene", async () => {
        // Arrange
        const live = motion.live({ mechanism: HINGE, values: [0] });
        const body = bodyIn(app.root);
        draw.moveWithLink({ body, link: "arm", pose: live });

        // Act
        app.root.removeChild(body);
        live.standAt([90]);
        await frame();
        const whileOut = placeOf(body);
        app.root.addChild(body);
        await frame();

        // Assert
        expect([whileOut, placeOf(body)]).toEqual([[5, 0, 0], [0, 5, 0]]);
    });

    it("should let go of an object fastened to a live mechanism once it is gone", async () => {
        // Arrange
        const live = motion.live({ mechanism: HINGE, values: [0] });
        const body = bodyIn(app.root);
        draw.moveWithLink({ body, link: "arm", pose: live });

        // Act
        body.destroy();
        live.standAt([90]);
        await frame();

        // Assert
        expect(context.renderLoopBag).toEqual([]);
    });

    it("should rest while an entity it is in is out of the scene, whatever holds that, and catch up when it is back", async () => {
        // Arrange
        const live = motion.live({ mechanism: HINGE, values: [0] });
        const x = time(context).variable({ value: 1 });
        const drawn = draw.drawAny({ entity: time(context).live(() => lineTo(x.value)) });
        const [hall, cell] = [new pc.Entity(), new pc.Entity()];
        const body = bodyIn(app.root);
        drawn.reparent(cell);
        body.reparent(cell);
        hall.addChild(cell);
        app.root.addChild(hall);
        draw.moveWithLink({ body, link: "arm", pose: live });
        const now = (): unknown[] => [endOf(linesOf(drawn)[0]), placeOf(body)];

        // Act
        app.root.removeChild(hall);
        x.value = 7;
        live.standAt([90]);
        await frame();
        const whileOut = now();
        app.root.addChild(hall);
        await frame();

        // Assert
        expect([whileOut, now()]).toEqual([[1, [5, 0, 0]], [7, [0, 5, 0]]]);
    });
});
