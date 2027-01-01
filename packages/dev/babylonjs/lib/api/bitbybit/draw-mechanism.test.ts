import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as BABYLON from "@babylonjs/core";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { glbFileOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb";
import { GLTF_FLOAT } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb.constants";
import { stlOfTriangles } from "@bitbybit-dev/base/lib/api/services/helpers/files/stl";
import { Tag } from "@bitbybit-dev/core";
import { SimulationService } from "@bitbybit-dev/simulation";
import { createMockJSCADText, createMockWorkerManagers, testLook } from "../__mocks__/test-helpers";
import { Context } from "../context";
import { DrawHelper } from "../draw-helper";
import * as Inputs from "../inputs";
import { BabylonNode } from "./babylon/node";
import { Draw } from "./draw";

const REDRAWS = 50;
const TEXTURE_OF_ALL_LINES = "grlEmptyColorsTexture";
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

describe("drawing a mechanism's pose in Babylon.js", () => {
    let engine: BABYLON.NullEngine;
    let scene: BABYLON.Scene;
    let draw: Draw;
    let context: Context;
    let buffersMade: () => BABYLON.DataBuffer[];

    beforeEach(() => {
        engine = new BABYLON.NullEngine();
        const [vertices, moving, corners] = [vi.spyOn(engine, "createVertexBuffer"), vi.spyOn(engine, "createDynamicVertexBuffer"), vi.spyOn(engine, "createIndexBuffer")];
        buffersMade = () => [vertices, moving, corners].flatMap(({ mock }) => mock.results.map(({ value }) => value as BABYLON.DataBuffer));
        scene = new BABYLON.Scene(engine);
        scene.metadata = { shadowGenerators: [] };
        context = new Context();
        context.scene = scene;
        const workers = createMockWorkerManagers();
        const drawHelper = new DrawHelper(context, createMockJSCADText(), new Vector(new MathBitByBit(), new GeometryHelper()), workers.mockJscadWorkerManager, workers.mockManifoldWorkerManager, workers.mockOccWorkerManager);
        draw = new Draw(drawHelper, new BabylonNode(context, drawHelper), new Tag(context), context, testLook());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        scene.dispose();
        engine.dispose();
    });

    const linesOf = (drawn: BABYLON.Mesh | undefined): BABYLON.GreasedLineMesh[] => drawn!.getChildMeshes(true);
    const buffersAlive = (): number => buffersMade().filter(({ references }) => references > 0).length;
    const inScene = (): number[] => [scene.meshes.length, scene.materials.length, scene.geometries.length, scene.textures.filter(({ name }) => name !== TEXTURE_OF_ALL_LINES).length, buffersAlive()];
    const endOfLink = (drawn: BABYLON.Mesh | undefined): number[] => Array.from(linesOf(drawn)[0]!.getVerticesData(BABYLON.VertexBuffer.PositionKind)!.slice(-3), value => Number(value.toFixed(6)) + 0);
    const typeOf = (drawn: BABYLON.Mesh | undefined): unknown => drawn!.metadata.type;
    const widthsOf = (drawn: BABYLON.Mesh | undefined): number[] => linesOf(drawn).map(line => line.greasedLineMaterial!.width);
    const isInScene = (drawn: BABYLON.Mesh): boolean => scene.meshes.includes(drawn);
    const colorsOf = ({ greasedLineMaterial }: BABYLON.GreasedLineMesh): string[] => {
        const { colors, color } = greasedLineMaterial!;
        return [...new Set((colors ?? [color!]).map(one => one.toHexString().toLowerCase()))];
    };
    const pointOf = (body: BABYLON.TransformNode, point: Inputs.Base.Point3): number[] =>
        BABYLON.Vector3.TransformCoordinates(BABYLON.Vector3.FromArray(point), body.computeWorldMatrix(true)).asArray().map(value => Number(value.toFixed(4)) + 0);

    const bodyOf = (drawn: BABYLON.Mesh | undefined): BABYLON.Mesh => drawn!.getChildMeshes<BABYLON.Mesh>(true).find(({ name }) => name.includes("mechanism"))!;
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

    it("should size its lines by the length of the links, or as it is told", () => {
        // Act
        const [own, told] = [{}, { linkWidth: 3, markWidth: 2 }].map(options => widthsOf(draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism(options) })));

        // Assert
        expect(own).toEqual([expect.closeTo(0.24, 9), expect.closeTo(0.075, 9)]);
        expect(told).toEqual([0.03, 0.02]);
    });

    it("should move the drawing in place and leave nothing behind, however often it is redrawn", () => {
        // Arrange
        const first = draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism({ updatable: true }) });
        const once = inScene();
        const lines = linesOf(first);

        // Act
        let drawn = first;
        for (let redraw = 1; redraw <= REDRAWS; redraw++) {
            drawn = draw.drawAny({ entity: poseAt(redraw * 1.8), babylonMesh: drawn });
        }

        // Assert
        expect(drawn).toBe(first);
        expect(inScene()).toEqual(once);
        expect(linesOf(drawn).map((line, at) => line === lines[at])).toEqual([true, true]);
        expect(endOfLink(drawn)).toEqual([0, 10, 0]);
    });

    it("should leave nothing behind once it is disposed", () => {
        // Arrange
        const options = draw.optionsMechanism({ updatable: true });
        const [first, second] = [0, 90].map(angle => draw.drawAny({ entity: poseAt(angle), options }));
        const both = inScene();
        first!.dispose();
        const one = inScene();
        draw.drawAny({ entity: poseAt(20), babylonMesh: second });

        // Act
        second!.dispose();

        // Assert
        const none = inScene();
        expect(both.map((count, at) => count - one[at]!)).toEqual(one.map((count, at) => count - none[at]!));
        expect(buffersAlive()).toBe(0);
    });

    it("should send its colors to the graphics card again only when they changed", () => {
        // Arrange
        const updatable = true;
        const drawn = draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism({ updatable }) });
        const update = vi.spyOn(linesOf(drawn)[1]!.greasedLineMaterial!.colorsTexture!, "update");

        // Act
        draw.drawAny({ entity: poseAt(20), babylonMesh: drawn });
        const sentUnchanged = update.mock.calls.length;
        draw.drawAny({ entity: poseAt(20), options: draw.optionsMechanism({ updatable, colorZ: "#123456" }), babylonMesh: drawn });

        // Assert
        expect(sentUnchanged).toBe(0);
        expect(update).toHaveBeenCalledTimes(1);
        expect(colorsOf(linesOf(drawn)[1]!)).toContain("#123456");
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
        const camera = new BABYLON.TransformNode("camera", scene);
        camera.parent = first!;
        const once = inScene();

        // Act
        let drawn = first;
        for (const value of [0, 2, 0, 2]) {
            drawn = draw.drawAny({ entity: slidTo(value), babylonMesh: drawn });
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
        const bare = draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism({ updatable, drawJoints: false, drawConnectors: false }), babylonMesh: drawn });
        const linesLeft = linesOf(bare).length;
        const marked = draw.drawAny({ entity: poseAt(90), options: draw.optionsMechanism({ updatable }), babylonMesh: bare });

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
            expect(one.getChildMeshes(true).length).toBe(2);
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
            draw.drawAny({ entity: shapedAt(redraw * 1.8), babylonMesh: drawn });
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
        expect(bodyOf(drawn).getChildMeshes().map(({ material }) => material!.alpha)).toEqual([0.25, 0.25]);
    });

    it("should let a shape cast shadows once it is there, and draw none into a drawing that is disposed", async () => {
        // Arrange
        servesShapes();
        const casts = vi.fn();
        scene.metadata.shadowGenerators = [{ addShadowCaster: casts }];
        const shaped = (): BABYLON.Mesh => draw.drawAny({ entity: shapedAt(0), options: draw.optionsMechanism({}) });
        const [drawn, disposed] = [shaped(), shaped()];

        // Act
        disposed.dispose();
        await vi.waitFor(() => { expect(bodyOf(drawn)).toBeDefined(); });

        // Assert
        const own = bodyOf(drawn).getChildMeshes();
        expect(own.length).toBeGreaterThan(0);
        own.forEach(mesh => {
            expect(casts).toHaveBeenCalledWith(mesh);
            expect(mesh.receiveShadows).toBe(true);
        });
        expect(bodyOf(disposed)).toBeUndefined();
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
        const over = (drawn: BABYLON.Mesh | undefined): boolean[] => drawn!.getChildMeshes(true).map(({ material }) => material!.depthFunction === BABYLON.Constants.ALWAYS && material!.needAlphaBlending());

        // Act
        const drawn = draw.drawAny({ entity: stopped, options });
        const first = over(drawn);
        draw.drawAny({ entity: stopped, babylonMesh: drawn });
        const again = over(drawn);
        draw.drawAny({ entity: pose, babylonMesh: drawn });

        // Assert
        expect(first).toEqual([false, false, true]);
        expect(again).toEqual(first);
        expect(over(drawn)).toEqual([false, false]);
    });

    it("should remove an updatable drawing redrawn with something that is no pose, and leave one that is not updatable", () => {
        // Arrange
        const updatable = draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism({ updatable: true }) });
        const fixed = draw.drawAny({ entity: poseAt(0) });

        // Act
        const redrawn = [updatable, fixed].map(babylonMesh => draw.drawAny({ entity: [0, 0, 0], babylonMesh }));

        // Assert
        expect(redrawn).toEqual([undefined, undefined]);
        expect([updatable, fixed].map(isInScene)).toEqual([false, true]);
    });

    it("should move an object with its link from where it was drawn, whatever pose it was moved to before", () => {
        // Arrange
        const body = new BABYLON.TransformNode("body", scene);
        body.position.set(5, 0, 1);
        body.rotation.set(0, 0, Math.PI / 2);
        body.scaling.setAll(2);

        // Act
        draw.moveWithLink({ body, link: "arm", pose: poseAt(37) });
        const moved = draw.moveWithLink({ body, link: "arm", pose: poseAt(90) });

        // Assert
        expect(moved).toBe(body);
        const world = body.computeWorldMatrix(true);
        const at = (point: BABYLON.Vector3): number[] => BABYLON.Vector3.TransformCoordinates(point, world).asArray().map(value => Number(value.toFixed(6)) + 0);
        expect(at(BABYLON.Vector3.Zero())).toEqual([0, 5, 1]);
        expect(at(new BABYLON.Vector3(1, 0, 0))).toEqual([-2, 5, 1]);
    });

    it("should move a mirrored object with its link, and one with a parent in the space of its parent", () => {
        // Arrange
        const parent = new BABYLON.TransformNode("body", scene);
        parent.position.set(0, 0, 100);
        const mirrored = new BABYLON.TransformNode("body", scene);
        mirrored.parent = parent;
        mirrored.position.set(5, 0, 0);
        mirrored.scaling.set(-1, 2, 1);

        // Act
        const moved = draw.moveWithLink({ body: mirrored, link: "arm", pose: poseAt(90) });

        // Assert
        expect(pointOf(moved, [1, 1, 1])).toEqual([-2, 4, 101]);
    });

    it("should ask for a drawn object", () => {
        // Arrange
        const inputs = Object.assign(new Inputs.Simulation.MoveWithLinkDto<BABYLON.TransformNode>(), { link: "arm", pose: poseAt(0) });

        // Act
        const move = (): unknown => draw.moveWithLink(inputs);

        // Assert
        expect(move).toThrow(expect.objectContaining({ name: "InputError", property: "body" }));
    });

    it("should say which links there are when the object is fastened to none of them", () => {
        // Arrange
        const body = new BABYLON.TransformNode("body", scene);

        // Act
        const move = (): unknown => draw.moveWithLink({ body, link: "leg", pose: poseAt(0) });

        // Assert
        expect(move).toThrow(expect.objectContaining({ name: "InputError", property: "link" }));
    });
});
