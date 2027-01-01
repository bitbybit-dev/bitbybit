import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as pc from "playcanvas";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { glbFileOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb";
import { GLTF_FLOAT } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb.constants";
import { stlOfTriangles } from "@bitbybit-dev/base/lib/api/services/helpers/files/stl";
import { Tag } from "@bitbybit-dev/core";
import type { JSCADText } from "@bitbybit-dev/jscad-worker";
import { SimulationService } from "@bitbybit-dev/simulation";
import { createMockWorkerManagers, testLook } from "../__mocks__/test-helpers";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import { Draw } from "./draw";

const REDRAWS = 50;
const { mechanisms } = new SimulationService();

const frameAt = (origin: Inputs.Base.Point3): Inputs.Base.Frame => ({ origin, normal: [0, 0, 1], direction: [1, 0, 0] });

const HINGE = mechanisms.create({
    joints: [mechanisms.joint({ name: "hinge", child: "arm", frame: frameAt([0, 0, 0]) })],
    connectors: [mechanisms.connector({ name: "tip", link: "arm", frame: frameAt([10, 0, 0]) })],
});

const poseAt = (angle: number): Inputs.Simulation.MechanismPose => mechanisms.pose({ mechanism: HINGE, values: [angle] });

const SLIDER = mechanisms.create({
    joints: [mechanisms.joint({ name: "slide", type: Inputs.Simulation.jointTypeEnum.slider, child: "arm", frame: frameAt([0, 0, 0]) })],
    connectors: [mechanisms.connector({ name: "tip", link: "arm", frame: frameAt([10, 0, 0]) })],
});

const slidTo = (value: number): Inputs.Simulation.MechanismPose => mechanisms.pose({ mechanism: SLIDER, values: [value] });

const SHAPED = mechanisms.withShapes({ mechanism: HINGE, link: "arm", file: "arm.stl", frame: frameAt([10, 0, 0]), scale: 2 });

const GLASS = glbFileOf({
    bufferViews: [{}], accessors: [{ bufferView: 0, componentType: GLTF_FLOAT, count: 3, type: "VEC3" }],
    materials: [{ doubleSided: true, alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.25] } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }], nodes: [{ mesh: 0 }],
}, [new Uint8Array(Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer)]);

const shapedAt = (angle: number): Inputs.Simulation.MechanismPose => mechanisms.pose({ mechanism: SHAPED, values: [angle] });

describe("drawing a mechanism's pose in PlayCanvas", () => {
    let app: pc.AppBase;
    let device: pc.NullGraphicsDevice;
    let draw: Draw;
    let context: Context;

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
        const text: Partial<JSCADText> = {};
        const drawHelper = new DrawHelper(context, text as JSCADText, new Vector(new MathBitByBit(), new GeometryHelper()), workers.mockJscadWorkerManager, workers.mockManifoldWorkerManager, workers.mockOccWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        app.destroy();
    });

    const linesOf = (drawn: pc.Entity | undefined): pc.Entity[] => drawn!.children.map(group => group.children[0] as pc.Entity);
    const inScene = (): number[] => {
        let nodes = 0;
        app.root.forEach(() => { nodes++; });
        return [nodes, device.buffers.size];
    };
    const endOfLink = (drawn: pc.Entity | undefined): number[] => {
        const positions: number[] = [];
        linesOf(drawn)[0]!.render!.meshInstances[0]!.mesh!.getPositions(positions);
        return positions.slice(3).map(value => Number(value.toFixed(6)) + 0);
    };
    const typeOf = (drawn: pc.Entity | undefined): unknown => (drawn as Inputs.Draw.BitByBitEntity).bitbybitMeta!.type;
    const isInScene = (drawn: pc.Entity): boolean => app.root.children.includes(drawn);
    const colorsOf = (line: pc.Entity): string[] => {
        const colors: number[] = [];
        line.render!.meshInstances[0]!.mesh!.getColors(colors);
        const hexes = Array.from({ length: colors.length / 4 }, (_, at) => new pc.Color(colors.slice(at * 4, at * 4 + 3).map(value => value / 255)).toString(false));
        return [...new Set(hexes)];
    };
    const pointOf = (body: pc.Entity, point: Inputs.Base.Point3): number[] => {
        const { x, y, z } = body.getWorldTransform().transformPoint(new pc.Vec3(point));
        return [x, y, z].map(value => Number(value.toFixed(4)) + 0);
    };

    const bodyOf = (drawn: pc.Entity | undefined): pc.Entity => drawn!.children.find(({ name }) => name.includes("mechanism")) as pc.Entity;
    const servesShapes = (file: Uint8Array = stlOfTriangles([[0, 0, 0, 1, 0, 0, 0, 1, 0]])): void => {
        vi.stubGlobal("fetch", () => Promise.resolve(new Response(new Uint8Array(file))));
    };

    it("should draw it as one object holding the links and the thinner marks", () => {
        // Act
        const drawn = draw.drawAny({ entity: poseAt(90) });

        // Assert
        expect(linesOf(drawn)).toHaveLength(2);
        expect(endOfLink(drawn)).toEqual([0, 10, 0]);
        expect(typeOf(drawn)).toBe(Inputs.Draw.drawingTypes.mechanismPose);
    });

    it("should move the drawing in place and leave nothing behind, however often it is redrawn", () => {
        // Arrange
        const first = draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism({ updatable: true }) });
        const once = inScene();
        const lines = linesOf(first);

        // Act
        let drawn = first;
        for (let redraw = 1; redraw <= REDRAWS; redraw++) {
            drawn = draw.drawAny({ entity: poseAt(redraw * 1.8), group: drawn });
        }

        // Assert
        expect(drawn).toBe(first);
        expect(inScene()).toEqual(once);
        expect(linesOf(drawn).map((line, at) => line === lines[at])).toEqual([true, true]);
        expect(endOfLink(drawn)).toEqual([0, 10, 0]);
    });

    it("should draw links, joints and connectors in the colors it is told", () => {
        // Arrange
        const options = draw.optionsMechanism({ colorLinks: "#0000ff", colorJoints: "#00ff00", colorX: "#ff0000", colorY: "#ff0000", colorZ: "#ff0000" });

        // Act
        const drawn = draw.drawAny({ entity: poseAt(0), options });

        // Assert
        expect(linesOf(drawn).map(colorsOf)).toEqual([["#0000ff"], ["#00ff00", "#ff0000"]]);
    });

    it("should keep what is fastened to the drawing, and leave nothing behind when a slider passes the place it is modelled in", () => {
        // Arrange
        const first = draw.drawAny({ entity: slidTo(2), options: draw.optionsMechanism({ updatable: true }) });
        const camera = new pc.Entity("camera");
        first.addChild(camera);
        const once = inScene();

        // Act
        let drawn = first;
        for (const value of [0, 2, 0, 2]) {
            drawn = draw.drawAny({ entity: slidTo(value), group: drawn });
        }

        // Assert
        expect(drawn).toBe(first);
        expect(inScene()).toEqual(once);
        expect(camera.parent).toBe(first);
    });

    it("should keep to the look it is redrawn with, marks or none", () => {
        // Arrange
        const updatable = true;
        const drawn = draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism({ updatable }) });
        const once = inScene();

        // Act
        const bare = draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism({ updatable, drawJoints: false, drawConnectors: false }), group: drawn });
        const linesLeft = linesOf(bare).length;
        const marked = draw.drawAny({ entity: poseAt(90), options: draw.optionsMechanism({ updatable }), group: bare });

        // Assert
        expect(linesLeft).toBe(1);
        expect(marked).toBe(drawn);
        expect(linesOf(marked)).toHaveLength(2);
        expect(endOfLink(marked)).toEqual([0, 10, 0]);
        expect(inScene()).toEqual(once);
    });

    it("should draw a link's shape in place of its lines once the file is there, and wait for it when asked to", async () => {
        // Arrange
        servesShapes();
        const updatable = true;

        // Act
        const awaited = await draw.drawAnyAsync({ entity: shapedAt(90), options: draw.optionsMechanism({ updatable }) });
        const drawn = draw.drawAny({ entity: shapedAt(0), options: draw.optionsMechanism({ updatable }) });

        // Assert
        for (const [one, tip] of [[awaited, [0, 12, 0]], [drawn, [12, 0, 0]]] as const) {
            expect(one.children.length).toBe(2);
            expect(pointOf(bodyOf(one), [1, 0, 0])).toEqual(tip);
        }
        expect(typeOf(awaited)).toBe(Inputs.Draw.drawingTypes.mechanismPose);
    });

    it("should move a link's shape in place and leave nothing behind, however often it is redrawn", async () => {
        // Arrange
        servesShapes();
        const drawn = await draw.drawAnyAsync({ entity: shapedAt(0), options: draw.optionsMechanism({ updatable: true }) });
        const [body, once] = [bodyOf(drawn), inScene()];

        // Act
        for (let redraw = 1; redraw <= REDRAWS; redraw++) {
            draw.drawAny({ entity: shapedAt(redraw * 1.8), group: drawn });
        }

        // Assert
        expect(bodyOf(drawn)).toBe(body);
        expect(pointOf(body, [1, 0, 0])).toEqual([0, 12, 0]);
        expect(inScene()).toEqual(once);
    });

    it("should let both sides of a see-through part be seen through", async () => {
        // Arrange
        servesShapes(GLASS);

        // Act
        const drawn = await draw.drawAnyAsync({ entity: shapedAt(0), options: draw.optionsMechanism({}) });

        // Assert
        const seen = bodyOf(drawn).findComponents("render").flatMap(({ meshInstances }) => meshInstances.map(({ material }) => material as pc.StandardMaterial));
        expect(seen.map(({ opacity, blendType }) => [opacity, blendType])).toEqual([[0.25, pc.BLEND_NORMAL], [0.25, pc.BLEND_NORMAL]]);
    });

    it("should draw a shape into a drawing that is out of the scene while its file loads, and none into one that is destroyed", async () => {
        // Arrange
        servesShapes();
        const shaped = (): pc.Entity => draw.drawAny({ entity: shapedAt(0), options: draw.optionsMechanism({}) });
        const [drawn, destroyed] = [shaped(), shaped()];

        // Act
        app.root.removeChild(drawn);
        destroyed.destroy();
        await vi.waitFor(() => { expect(bodyOf(drawn)).toBeDefined(); });
        app.root.addChild(drawn);

        // Assert
        expect(pointOf(bodyOf(drawn), [1, 0, 0])).toEqual([12, 0, 0]);
        expect(destroyed.children).toEqual([]);
    });

    it("should ask for a frame once a shape is there", async () => {
        // Arrange
        servesShapes();
        const asked = vi.spyOn(context.live, "askForFrame");

        // Act
        const drawn = draw.drawAny({ entity: shapedAt(0), options: draw.optionsMechanism({ updatable: true }) });
        const before = asked.mock.calls.length;
        await vi.waitFor(() => { expect(bodyOf(drawn)).toBeDefined(); });

        // Assert
        expect([before, asked.mock.calls.length]).toEqual([0, 1]);
    });

    it("should show the mark of a joint a limit holds back over the bodies, and put it away again", () => {
        // Arrange
        const pose = poseAt(0);
        const stopped = { ...pose, joints: pose.joints.map(joint => ({ ...joint, stopped: true })) };
        const options = draw.optionsMechanism({ updatable: true });
        const depthTests = (drawn: pc.Entity | undefined): (boolean | undefined)[] => drawn!.children.map(lines => (lines.children[0] as pc.Entity).render?.meshInstances[0]?.material?.depthTest);

        // Act
        const drawn = draw.drawAny({ entity: stopped, options });
        const first = depthTests(drawn);
        draw.drawAny({ entity: stopped, group: drawn });
        const again = depthTests(drawn);
        draw.drawAny({ entity: pose, group: drawn });

        // Assert
        expect(first).toEqual([true, true, false]);
        expect(again).toEqual(first);
        expect(depthTests(drawn)).toEqual([true, true]);
    });

    it("should remove an updatable drawing redrawn with something that is no pose, and leave one that is not updatable", () => {
        // Arrange
        const updatable = draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism({ updatable: true }) });
        const fixed = draw.drawAny({ entity: poseAt(0) });

        // Act
        const redrawn = [updatable, fixed].map(group => draw.drawAny({ entity: [0, 0, 0], group }));

        // Assert
        expect(redrawn).toEqual([undefined, undefined]);
        expect([updatable, fixed].map(isInScene)).toEqual([false, true]);
    });

    it("should move an object with its link from where it was drawn, whatever pose it was moved to before", () => {
        // Arrange
        const body = new pc.Entity("body");
        app.root.addChild(body);
        body.setLocalPosition(5, 0, 1);
        body.setLocalEulerAngles(0, 0, 90);
        body.setLocalScale(2, 2, 2);

        // Act
        draw.moveWithLink({ body, link: "arm", pose: poseAt(37) });
        const moved = draw.moveWithLink({ body, link: "arm", pose: poseAt(90) });

        // Assert
        expect(moved).toBe(body);
        const at = (point: pc.Vec3): number[] => {
            const { x, y, z } = body.getWorldTransform().transformPoint(point);
            return [x, y, z].map(value => Number(value.toFixed(5)) + 0);
        };
        expect(at(new pc.Vec3())).toEqual([0, 5, 1]);
        expect(at(new pc.Vec3(1, 0, 0))).toEqual([-2, 5, 1]);
    });

    it("should move a mirrored object with its link, and one with a parent in the space of its parent", () => {
        // Arrange
        const parent = new pc.Entity("body");
        app.root.addChild(parent);
        parent.setLocalPosition(0, 0, 100);
        const mirrored = new pc.Entity("body");
        parent.addChild(mirrored);
        mirrored.setLocalPosition(5, 0, 0);
        mirrored.setLocalScale(-1, 2, 1);

        // Act
        const moved = draw.moveWithLink({ body: mirrored, link: "arm", pose: poseAt(90) });

        // Assert
        expect(pointOf(moved, [1, 1, 1])).toEqual([-2, 4, 101]);
    });

    it("should ask for a drawn object", () => {
        // Arrange
        const inputs = Object.assign(new Inputs.Simulation.MoveWithLinkDto<pc.Entity>(), { link: "arm", pose: poseAt(0) });

        // Act
        const move = (): unknown => draw.moveWithLink(inputs);

        // Assert
        expect(move).toThrow(expect.objectContaining({ name: "InputError", property: "body" }));
    });

    it("should say which links there are when the object is fastened to none of them", () => {
        // Arrange
        const body = new pc.Entity("body");

        // Act
        const move = (): unknown => draw.moveWithLink({ body, link: "leg", pose: poseAt(0) });

        // Assert
        expect(move).toThrow(expect.objectContaining({ name: "InputError", property: "link" }));
    });
});
