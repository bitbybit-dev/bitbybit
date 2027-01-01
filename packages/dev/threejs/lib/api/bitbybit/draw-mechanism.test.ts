import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREEJS from "three";
import type { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { GeometryHelper, MathBitByBit, Vector } from "@bitbybit-dev/base";
import { glbFileOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb";
import { GLTF_FLOAT } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb.constants";
import { stlOfTriangles } from "@bitbybit-dev/base/lib/api/services/helpers/files/stl";
import { Tag } from "@bitbybit-dev/core";
import type { JSCADText } from "@bitbybit-dev/jscad-worker";
import { SimulationService } from "@bitbybit-dev/simulation";
import { createMockWorkerManagers, partialMock, testLook } from "../__mocks__/test-helpers";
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

describe("drawing a mechanism's pose in three.js", () => {
    let scene: THREEJS.Scene;
    let draw: Draw;
    let context: Context;

    beforeEach(() => {
        scene = new THREEJS.Scene();
        context = new Context();
        context.scene = scene;
        const workers = createMockWorkerManagers();
        const drawHelper = new DrawHelper(context, partialMock<JSCADText>({}), new Vector(new MathBitByBit(), new GeometryHelper()), workers.mockJscadWorkerManager, workers.mockManifoldWorkerManager, workers.mockOccWorkerManager);
        draw = new Draw(drawHelper, context, new Tag(context), testLook());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const linesOf = (drawn: THREEJS.Group | undefined): LineSegments2[] => drawn!.children.map(group => group.children[0] as LineSegments2);
    const inScene = (): number[] => {
        let count = 0;
        scene.traverse(() => { count++; });
        return [count];
    };
    const endOfLink = (drawn: THREEJS.Group | undefined): number[] => {
        const end = linesOf(drawn)[0]!.geometry.getAttribute("instanceEnd");
        return [end.getX(0), end.getY(0), end.getZ(0)].map(value => Number(value.toFixed(6)) + 0);
    };
    const typeOf = (drawn: THREEJS.Group | undefined): unknown => drawn!.userData["type"];
    const widthsOf = (drawn: THREEJS.Group | undefined): number[] => linesOf(drawn).map(line => line.material.linewidth);
    const isInScene = (drawn: THREEJS.Group): boolean => scene.children.includes(drawn);
    const colorsOf = (line: LineSegments2): string[] => {
        const starts = line.geometry.getAttribute("instanceColorStart");
        const colors = Array.from({ length: starts.count }, (_, at) => `#${new THREEJS.Color(starts.getX(at), starts.getY(at), starts.getZ(at)).getHexString()}`);
        return [...new Set(colors)];
    };
    const pointOf = (body: THREEJS.Object3D, point: Inputs.Base.Point3): number[] => {
        body.updateWorldMatrix(true, false);
        return body.localToWorld(new THREEJS.Vector3(...point)).toArray().map(value => Number(value.toFixed(4)) + 0);
    };

    const bodyOf = (drawn: THREEJS.Group | undefined): THREEJS.Object3D => drawn!.children.find(({ name }) => name.includes("mechanism"))!;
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

    it("should draw links three pixels wide and marks one, or as it is told", () => {
        // Act
        const [own, told] = [{}, { linkWidth: 15, markWidth: 6 }].map(options => widthsOf(draw.drawAny({ entity: poseAt(0), options: draw.optionsMechanism(options) })));

        // Assert
        expect(own).toEqual([3, 1]);
        expect(told).toEqual([5, 2]);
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
        const camera = new THREEJS.Object3D();
        first.add(camera);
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
        const seen: [number, boolean][] = [];
        bodyOf(drawn).traverse(node => { if (node instanceof THREEJS.Mesh) { seen.push([node.material.opacity, node.material.transparent]); } });
        expect(seen).toEqual([[0.25, true], [0.25, true]]);
    });

    it("should draw a shape into a drawing that is out of the scene while its file loads", async () => {
        // Arrange
        servesShapes();
        const drawn = draw.drawAny({ entity: shapedAt(0), options: draw.optionsMechanism({}) });

        // Act
        scene.remove(drawn);
        await vi.waitFor(() => { expect(bodyOf(drawn)).toBeDefined(); });
        scene.add(drawn);

        // Assert
        expect(pointOf(bodyOf(drawn), [1, 0, 0])).toEqual([12, 0, 0]);
    });

    it("should let go of the lines it draws over the bodies when the helper is disposed", () => {
        // Arrange
        const pose = poseAt(0);
        const drawn = draw.drawAny({ entity: { ...pose, joints: pose.joints.map(joint => ({ ...joint, stopped: true })) }, options: draw.optionsMechanism({}) });
        const freed = vi.fn();
        linesOf(drawn)[2]!.material.addEventListener("dispose", freed);

        // Act
        draw.drawHelper.dispose();

        // Assert
        expect(freed).toHaveBeenCalledOnce();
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
        const depthTests = (drawn: THREEJS.Group | undefined): boolean[] => linesOf(drawn).map(({ material }) => material.depthTest);

        // Act
        const drawn = draw.drawAny({ entity: stopped, options });
        const first = depthTests(drawn);
        draw.drawAny({ entity: stopped, group: drawn });
        const again = depthTests(drawn);
        const twins = linesOf(drawn).map(({ material }) => material);
        draw.drawAny({ entity: pose, group: drawn });

        // Assert
        expect(first).toEqual([true, true, false]);
        expect(again).toEqual(first);
        expect(twins[2]!.transparent).toBe(true);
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
        const body = new THREEJS.Object3D();
        body.position.set(5, 0, 1);
        body.rotation.set(0, 0, Math.PI / 2);
        body.scale.setScalar(2);

        // Act
        draw.moveWithLink({ body, link: "arm", pose: poseAt(37) });
        const moved = draw.moveWithLink({ body, link: "arm", pose: poseAt(90) });

        // Assert
        expect(moved).toBe(body);
        body.updateMatrixWorld();
        const at = (point: THREEJS.Vector3): number[] => body.localToWorld(point).toArray().map(value => Number(value.toFixed(6)) + 0);
        expect(at(new THREEJS.Vector3())).toEqual([0, 5, 1]);
        expect(at(new THREEJS.Vector3(1, 0, 0))).toEqual([-2, 5, 1]);
    });

    it("should move a mirrored object with its link, and one with a parent in the space of its parent", () => {
        // Arrange
        const parent = new THREEJS.Object3D();
        parent.position.set(0, 0, 100);
        const mirrored = new THREEJS.Object3D();
        parent.add(mirrored);
        mirrored.position.set(5, 0, 0);
        mirrored.scale.set(-1, 2, 1);

        // Act
        const moved = draw.moveWithLink({ body: mirrored, link: "arm", pose: poseAt(90) });

        // Assert
        expect(pointOf(moved, [1, 1, 1])).toEqual([-2, 4, 101]);
    });

    it("should ask for a drawn object", () => {
        // Arrange
        const inputs = Object.assign(new Inputs.Simulation.MoveWithLinkDto<THREEJS.Object3D>(), { link: "arm", pose: poseAt(0) });

        // Act
        const move = (): unknown => draw.moveWithLink(inputs);

        // Assert
        expect(move).toThrow(expect.objectContaining({ name: "InputError", property: "body" }));
    });

    it("should say which links there are when the object is fastened to none of them", () => {
        // Arrange
        const body = new THREEJS.Object3D();

        // Act
        const move = (): unknown => draw.moveWithLink({ body, link: "leg", pose: poseAt(0) });

        // Assert
        expect(move).toThrow(expect.objectContaining({ name: "InputError", property: "link" }));
    });
});
