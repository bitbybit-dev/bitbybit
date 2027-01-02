import type { SceneControls, SceneStrokeBuffers } from "@bitbybit-dev/core";
import { SceneView } from "@bitbybit-dev/core/lib/api/scene-controls/scene-view";
import * as fc from "fast-check";
import * as pc from "playcanvas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BitByBitBase } from "../bitbybit-base";
import type { PlayCanvasSceneControlsOptions } from "../inputs";
import { PlayCanvasSceneControlsHost } from "./scene-controls-host";

type Vec3 = [number, number, number];

const WIDTH = 800;
const HEIGHT = 600;
const near = fc.double({ min: -2, max: 2, noNaN: true });
const values = { describe: () => undefined, preview: () => undefined, commit: () => undefined, cancel: () => undefined, subscribe: () => () => undefined };

const newCanvas = (): HTMLCanvasElement => {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    Object.defineProperties(canvas, { clientWidth: { value: WIDTH }, clientHeight: { value: HEIGHT } });
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, WIDTH, HEIGHT);
    canvas.setPointerCapture = () => undefined;
    document.body.append(canvas);
    return canvas;
};

const fakePen = (): CanvasRenderingContext2D => new Proxy(Object.create(null) as CanvasRenderingContext2D, {
    get: (_, name) => (name === "measureText" ? (text: string) => ({ width: text.length * 8 }) : () => undefined),
    set: () => true,
});

const buffers = (vertexCount: number, indexCount: number, room: number = 100): SceneStrokeBuffers => ({
    positions: new Float32Array(room * 3), colors: new Float32Array(room * 4), indices: new Uint32Array(room * 3), vertexCount, indexCount,
});

const moved = (x: number, y: number, z: number, scale = 1): pc.Mat4 => new pc.Mat4().setTRS(new pc.Vec3(x, y, z), new pc.Quat(), new pc.Vec3(scale, scale, scale));

const ray = { origin: [0, 0, 5] as Vec3, direction: [0, 0, -1] as Vec3 };

describe("the PlayCanvas scene behind the controls", () => {
    let app: pc.AppBase;
    let entity: pc.Entity;
    let canvas: HTMLCanvasElement;
    let host: PlayCanvasSceneControlsHost;

    const newHost = (change: Partial<PlayCanvasSceneControlsOptions> = {}): PlayCanvasSceneControlsHost => new PlayCanvasSceneControlsHost(app, app.root, { values, camera: entity, ...change });
    const lens = (): pc.CameraComponent => entity.camera!;
    const paint = (change: Partial<pc.StandardMaterial> = {}): pc.StandardMaterial => Object.assign(new pc.StandardMaterial(), change);
    const cube = (): pc.Mesh => pc.Mesh.fromGeometry(app.graphicsDevice, new pc.BoxGeometry());
    const show = (name: string, at: Vec3, meshInstances: pc.MeshInstance[]): pc.Entity => {
        const shown = new pc.Entity(name, app);
        shown.addComponent("render", { meshInstances });
        shown.setPosition(...at);
        app.root.addChild(shown);
        return shown;
    };
    const box = (name: string, at: Vec3, material: pc.Material = paint(), mesh: pc.Mesh = cube()): pc.Entity => show(name, at, [new pc.MeshInstance(mesh, material)]);
    const copiesAt = (...places: pc.Mat4[]): pc.Entity => {
        const instance = new pc.MeshInstance(cube(), paint());
        const buffer = new pc.VertexBuffer(app.graphicsDevice, pc.VertexFormat.getDefaultInstancingFormat(app.graphicsDevice), places.length, {
            data: Float32Array.from(places.flatMap(({ data }) => [...data])),
        });
        const copies = show("copies", [0, 0, 0], [instance]);
        instance.setInstancing(buffer);
        return copies;
    };
    const ownLayers = (): pc.Layer[] => app.scene.layers.layerList.filter(({ name }) => name === "scene controls");
    const ownMeshes = (): pc.MeshInstance[] => ownLayers().flatMap(({ meshInstances }) => meshInstances);
    const paintOf = ({ material }: pc.MeshInstance): pc.StandardMaterial => material as pc.StandardMaterial;
    const cornersOf = ({ mesh }: pc.MeshInstance): number[] => {
        const found: number[] = [];
        mesh!.getPositions(found);
        return found;
    };
    const drawFrame = (): void => { app.fire("prerender"); };

    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(fakePen);
        canvas = newCanvas();
        const options = new pc.AppOptions();
        options.graphicsDevice = new pc.NullGraphicsDevice(canvas);
        options.componentSystems = [pc.CameraComponentSystem, pc.RenderComponentSystem, pc.ModelComponentSystem];
        app = new pc.AppBase(canvas);
        app.init(options);
        entity = new pc.Entity("camera", app);
        entity.addComponent("camera", { fov: 40, nearClip: 0.1, farClip: 100, aspectRatioMode: pc.ASPECT_MANUAL, aspectRatio: WIDTH / HEIGHT });
        entity.setPosition(0, 0, 5);
        app.root.addChild(entity);
        host = newHost();
    });

    afterEach(() => {
        if (app.graphicsDevice) {
            app.destroy();
        }
        vi.restoreAllMocks();
        document.body.innerHTML = "";
    });

    describe("the camera", () => {
        const cameras: [string, () => void][] = [
            ["with perspective", () => undefined],
            ["with a field of view across", () => { lens().horizontalFov = true; }],
            ["with its view shifted for a panel", () => { lens().projectionOffset = new pc.Vec2(0.2, -0.1); }],
            ["without perspective", () => {
                lens().projection = pc.PROJECTION_ORTHOGRAPHIC;
                lens().orthoHeight = 3;
            }],
        ];

        it.each(cameras)("%s puts every point where PlayCanvas draws it", (_, change) => {
            // Arrange
            change();
            const rig = new pc.Entity("rig", app);
            rig.setPosition(1, 0.5, 0);
            rig.setEulerAngles(0, 20, 0);
            rig.setLocalScale(1.5, 1.5, 1.5);
            app.root.addChild(rig);
            rig.addChild(entity);
            entity.setPosition(2, 3, 6);
            entity.lookAt(0, 0, 0);
            const view = new SceneView();
            view.pose = host.camera()!;
            const drawn = new pc.Mat4().setTRS(entity.getPosition(), entity.getRotation(), pc.Vec3.ONE).invert();
            drawn.mul2(lens().projectionMatrix, drawn);

            fc.assert(fc.property(near, near, near, (x, y, z) => {
                // Act
                const seen = view.project([x, y, z]);
                const clip = drawn.transformVec4(new pc.Vec4(x, y, z, 1));
                const { origin, direction } = view.ray(seen.x, seen.y);
                const along = new pc.Vec3(x, y, z).sub(new pc.Vec3(...origin)).normalize();

                // Assert
                expect(seen.x).toBeCloseTo((clip.x / clip.w + 1) / 2 * WIDTH, 2);
                expect(seen.y).toBeCloseTo((1 - clip.y / clip.w) / 2 * HEIGHT, 2);
                expect(along.distance(new pc.Vec3(...direction))).toBeLessThan(1e-4);
            }));
        });

        it("takes the shape of the canvas before it is drawn for the first time", () => {
            // Arrange
            lens().aspectRatioMode = pc.ASPECT_AUTO;
            lens().aspectRatio = 5;
            const seen: number[] = [];
            host.onFrame(() => { seen.push(lens().aspectRatio); });

            // Act
            drawFrame();

            // Assert
            expect(seen).toEqual([WIDTH / HEIGHT]);
        });

        it("flies with the orbit camera of this library, with a script that turns it, and with none at all", () => {
            // Arrange
            const bitbybit = new BitByBitBase();
            bitbybit.context.app = app;
            bitbybit.context.scene = app.root;
            const orbit = bitbybit.playcanvas.camera.orbitCamera.create({ pivotPoint: [0, 0, 0], distance: 5 });
            const script = { focusPoint: new pc.Vec3() };
            const flights: [Partial<PlayCanvasSceneControlsOptions>, Vec3][] = [[{ camera: orbit.cameraEntity, orbit }, [1, 0, 0]], [{ orbit: script }, [1, 0, 0]], [{}, [-1 / 9, 2 / 9, 4 / 9]]];

            for (const [change, middle] of flights) {
                const flying = newHost(change);

                // Act
                flying.moveCamera({ eye: [3, 1, 2], target: [1, 0, 0] });
                orbit.update(1 / 60);
                const { eye, target, forward } = flying.camera()!;

                // Assert
                eye.forEach((value, axis) => { expect(value).toBeCloseTo([3, 1, 2][axis]!); });
                target.forEach((value, axis) => { expect(value).toBeCloseTo(change.orbit ? middle[axis]! : target[axis]!); });
                expect(forward[0]).toBeCloseTo(-2 / 3);
            }
            expect(script.focusPoint.x).toBe(1);
            orbit.destroy();
        });

        it("comes back from a flight with its picture turned as before, when it looked straight down", () => {
            // Arrange
            const orbits = [undefined, { focusPoint: new pc.Vec3(1, 0, 1) }];
            const ups = orbits.flatMap((orbit) => [0, 30, 135, -100].map((turn) => {
                entity.setPosition(1, 8, 1);
                entity.setEulerAngles(-90, turn, 0);
                const before = entity.up.clone();
                const { eye, target } = newHost({ orbit }).camera()!;

                // Act
                newHost().moveCamera({ eye: [4, 3, 4], target: [1, 0, 1] });
                newHost().moveCamera({ eye, target });
                return entity.up.distance(before);
            }));

            // Assert
            expect(Math.max(...ups)).toBeLessThan(0.01);
        });

        it("is not there without a camera on its entity", () => {
            // Act
            entity.removeComponent("camera");

            // Assert
            expect(host.camera()).toBeUndefined();
            expect(host.meshes()).toEqual([]);
            expect(host.mixesLight()).toBe(false);
            expect(() => { host.dispose(); }).not.toThrow();
        });
    });

    describe("the meshes", () => {
        it("are the visible ones the camera sees, without lines and without our own", () => {
            // Arrange
            const seen = box("seen", [0, 0, 0]);
            box("hidden", [0, 0, 0]).render!.meshInstances[0]!.visible = false;
            box("off", [0, 0, 0]).enabled = false;
            box("elsewhere", [0, 0, 0]).render!.layers = [pc.LAYERID_UI + 40];
            const line = new pc.Mesh(app.graphicsDevice);
            line.setPositions([0, 0, 0, 1, 0, 0]);
            line.update(pc.PRIMITIVE_LINES);
            box("edges", [0, 0, 0], paint(), line);
            host.createStrokes("front").show(buffers(3, 3));

            // Act & Assert
            expect(host.meshes()).toEqual([seen]);
        });

        it("are the nodes inside a model, each on its own", () => {
            // Arrange
            const model = new pc.Model();
            model.graph = new pc.GraphNode("car");
            const wheels = [2, -2].map((x) => {
                const wheel = new pc.GraphNode(`wheel ${x}`);
                wheel.setLocalPosition(x, 0, 0);
                model.graph!.addChild(wheel);
                model.meshInstances.push(new pc.MeshInstance(cube(), paint(), wheel));
                return wheel;
            });
            const car = new pc.Entity("car", app);
            app.root.addChild(car);
            car.addComponent("model", { type: "asset" });
            car.model!.model = model;

            // Act & Assert
            expect(host.meshes()).toEqual(wheels);
            expect(host.bounds([wheels[1]!])).toEqual({ min: [-2.5, -0.5, -0.5], max: [-1.5, 0.5, 0.5] });
        });

        it("are met where they stand, in their own place and size", () => {
            // Arrange
            box("far", [0, 0, -3]);
            const front = box("front", [0, 0, 1]);
            front.setLocalScale(2, 2, 2);
            front.setEulerAngles(0, 0, 45);

            // Act
            const hit = host.pick(ray, () => false);

            // Assert
            expect(hit?.mesh).toBe(front);
            hit!.point.forEach((value, axis) => { expect(value).toBeCloseTo([0, 0, 2][axis]!, 5); });
            expect(host.pick({ origin: [0, 0, 5], direction: [0, 1, 0] }, () => true)).toBeUndefined();
        });

        it("are met however small their triangles are", () => {
            // Arrange
            const tiny = box("pin", [0, 0, 0]);
            tiny.setLocalScale(0.0004, 0.0004, 0.0004);

            // Act & Assert
            expect(host.pick(ray, () => false)?.mesh).toBe(tiny);
        });

        it.each([
            ["glass", { refraction: 1 }],
            ["a faint cover", { blendType: pc.BLEND_NORMAL, opacity: 0.2 }],
            ["a floor that shows only shadows", { shadowCatcher: true }],
            ["a mesh that writes no color", { redWrite: false, greenWrite: false, blueWrite: false }],
        ])("behind %s are met through it, unless it is wanted itself", (_, look) => {
            // Arrange
            const cover = box("cover", [0, 0, 2], paint(look));
            const inside = box("inside", [0, 0, 0]);

            // Act & Assert
            expect(host.pick(ray, () => false)?.mesh).toBe(inside);
            expect(host.pick(ray, (mesh) => mesh === cover)?.mesh).toBe(cover);
        });

        it.each([
            ["the sides that are drawn", pc.CULLFACE_BACK, 0.5],
            ["the far sides when only those are drawn", pc.CULLFACE_FRONT, -0.5],
            ["either side when both are drawn", pc.CULLFACE_NONE, 0.5],
        ])("are met on %s, mirrored or not", (_, cull, depth) => {
            // Arrange
            const shown = box("shown", [0, 0, 0], paint({ cull }));

            for (const scale of [1, -1]) {
                // Act
                shown.setLocalScale(scale, 1, 1);

                // Assert
                expect(host.pick(ray, () => false)?.point[2]).toBeCloseTo(depth, 5);
            }
        });

        it.each([
            ["whole numbers", (mesh: pc.Mesh) => {
                mesh.setVertexStream(pc.SEMANTIC_POSITION, new Int16Array([-32767, -32767, 0, 32767, -32767, 0, 0, 32767, 0]), 3, 3, pc.TYPE_INT16, true);
                mesh.setIndices([0, 1, 2]);
            }],
            ["no indices", (mesh: pc.Mesh) => { mesh.setPositions([-1, -1, 0, 1, -1, 0, 0, 1, 0]); }],
        ])("are met when their file keeps them as %s", (_, fill) => {
            // Arrange
            const mesh = new pc.Mesh(app.graphicsDevice);
            fill(mesh);
            mesh.update();
            mesh.aabb = new pc.BoundingBox(new pc.Vec3(), new pc.Vec3(1, 1, 0));
            const flat = box("flat", [0, 0, 1], paint(), mesh);

            // Act
            const [middle, corner] = [[0, 0, 5], [0.9, 0.9, 5]].map((origin) => host.pick({ ...ray, origin: origin as Vec3 }, () => false));

            // Assert
            expect(middle?.mesh).toBe(flat);
            expect(middle?.point[2]).toBeCloseTo(1, 5);
            expect(corner).toBeUndefined();
        });

        it("are left out with their layer when it is switched off", () => {
            // Arrange
            const shown = box("shown", [0, 0, 0]);
            const hidden = box("hidden", [0, 0, 2]);
            const layer = new pc.Layer({ name: "extras" });
            app.scene.layers.push(layer);
            hidden.render!.layers = [layer.id];
            lens().layers = [...lens().layers, layer.id];
            const before = host.meshes().length;

            // Act
            layer.enabled = false;

            // Assert
            expect(before).toBe(2);
            expect(host.meshes()).toEqual([shown.render!.meshInstances[0]!.node]);
            expect(host.pick(ray, () => true)?.mesh).toBe(shown.render!.meshInstances[0]!.node);
        });

        it("are met where a morph has moved them", () => {
            // Arrange
            const mesh = cube();
            const deltaPositions = new Float32Array(mesh.vertexBuffer.numVertices * 3).map((_, index) => (index % 3 === 0 ? 2 : 0));
            mesh.morph = new pc.Morph([new pc.MorphTarget({ deltaPositions })], app.graphicsDevice);
            const [drawer] = box("drawer", [0, 0, 0], paint(), mesh).render!.meshInstances as [pc.MeshInstance];
            drawer.morphInstance = new pc.MorphInstance(mesh.morph);
            const reaches = (): (number | undefined)[] => [0, 1, 2].map((x) => host.pick({ ...ray, origin: [x, 0, 5] }, () => true)?.point[2]);

            // Act
            const closed = reaches();
            drawer.morphInstance.setWeight(0, 0.5);
            const half = reaches();
            drawer.morphInstance.setWeight(0, 1);

            // Assert
            expect([closed, half, reaches()]).toEqual([[0.5, undefined, undefined], [undefined, 0.5, undefined], [undefined, undefined, 0.5]]);
        });

        it("are met from the side that their material shows, whichever way it counts as the front", () => {
            // Arrange
            const paints = [pc.FRONTFACE_CCW, pc.FRONTFACE_CW].map((frontFace) => paint({ frontFace, cull: pc.CULLFACE_BACK }));

            // Act
            const reaches = paints.map((material) => {
                const shown = box("box", [0, 0, 0], material);
                const hit = host.pick(ray, () => true);
                shown.destroy();
                return hit?.point[2];
            });

            // Assert
            expect(reaches).toEqual([0.5, -0.5]);
        });

        it("are met at the box around each copy when their triangles cannot be read", () => {
            // Arrange
            const copies = copiesAt(moved(0, 0, 0), moved(3, 0, 1));
            copies.render!.meshInstances[0]!.mesh!.primitive[0]!.type = pc.PRIMITIVE_TRISTRIP;

            // Act
            const reaches = [0, 1.5, 3].map((x) => host.pick({ ...ray, origin: [x, 0, 5] }, () => true)?.point[2]);

            // Assert
            expect(reaches).toEqual([0.5, undefined, 1.5]);
        });

        it("are met and measured in every copy of an instanced mesh, without the copies that are put away", () => {
            // Arrange
            const single = box("single", [2, 0, 0]);
            const copies = copiesAt(moved(0, 4, 0), moved(0, 0, 0, 0), moved(0, -4, 0));
            copies.setPosition(1, 0, 0);

            // Act
            const hit = host.pick({ origin: [1, -4, 5], direction: [0, 0, -1] }, () => false);

            // Assert
            expect(hit).toEqual({ mesh: copies, point: [1, -4, 0.5] });
            expect(host.bounds([single])).toEqual({ min: [1.5, -0.5, -0.5], max: [2.5, 0.5, 0.5] });
            expect(host.bounds([single, copies])).toEqual({ min: [0.5, -4.5, -0.5], max: [2.5, 4.5, 0.5] });
            expect(host.bounds([])).toBeUndefined();
        });
    });

    describe("the strokes", () => {
        it("are drawn last in the scene, before what lies over it, by the given camera alone", () => {
            // Arrange
            const { layers } = app.scene;
            const [own] = ownLayers();
            const places = [layers.getTransparentIndex(layers.getLayerById(pc.LAYERID_WORLD)!), layers.getTransparentIndex(own!), layers.getTransparentIndex(layers.getLayerById(pc.LAYERID_IMMEDIATE)!)];

            // Act
            const other = new pc.Entity("other", app);
            other.addComponent("camera");

            // Assert
            expect(places).toEqual([...places].sort((a, b) => a - b));
            expect(places[2]! - places[1]!).toBe(1);
            expect([lens().layers.includes(own!.id), other.camera!.layers.includes(own!.id)]).toEqual([true, false]);
        });

        it("on a surface show faintly behind objects, and other layers never hide", () => {
            // Act
            host.createStrokes("surface").show(buffers(3, 3));
            host.createStrokes("overlay").show(buffers(3, 3));
            const paints = ownMeshes().map(paintOf);

            // Assert
            expect(paints.map(({ depthTest, depthFunc, opacity }) => [depthTest, depthFunc === pc.FUNC_GREATER, opacity])).toEqual([[true, false, 1], [true, true, 0.2], [false, false, 1]]);
            expect(paints.every(({ useTonemap, useLighting, useFog, depthWrite }) => !useTonemap && !useLighting && !useFog && !depthWrite)).toBe(true);
            expect(ownMeshes().map(({ drawOrder }) => drawOrder)).toEqual([900, 900, 1500]);
        });

        it("are drawn in the colors and the alpha of their points", () => {
            // Arrange
            host.createStrokes("front").show(buffers(3, 3));
            const [instance] = ownMeshes() as [pc.MeshInstance];
            const asked: pc.StandardMaterialOptions[] = [];
            paintOf(instance).onUpdateShader = (options: pc.StandardMaterialOptions): pc.StandardMaterialOptions => {
                asked.push(options);
                return options;
            };

            // Act
            app.render();

            // Assert
            expect(asked).toContainEqual(expect.objectContaining({ emissiveVertexColor: true, opacityVertexColor: true, opacityVertexColorChannel: "a" }));
        });

        it("keep their buffers while there is room, and take longer ones when they grow", () => {
            // Arrange
            const strokes = host.createStrokes("front");
            const [{ mesh }] = ownMeshes() as [pc.MeshInstance];
            const short = buffers(4, 6);
            strokes.show(short);
            const first = mesh!.vertexBuffer;

            // Act
            strokes.show({ ...short, vertexCount: 8, indexCount: 12 });
            const kept = [mesh!.vertexBuffer === first, mesh!.primitive[0]!.count, mesh!.vertexBuffer.numVertices];
            strokes.show(buffers(150, 300, 200));

            // Assert
            expect(kept).toEqual([true, 12, 100]);
            expect([mesh!.vertexBuffer === first, mesh!.primitive[0]!.count, mesh!.vertexBuffer.numVertices]).toEqual([false, 300, 200]);
        });

        it("are not drawn while there are none, and leave nothing behind", () => {
            // Arrange
            const strokes = host.createStrokes("surface");
            const seen = (): boolean[] => ownMeshes().map(({ visible }) => visible);
            const before = seen();

            // Act
            strokes.show(buffers(3, 3));
            const filled = seen();
            strokes.show(buffers(0, 0));
            const emptied = seen();
            strokes.dispose();

            // Assert
            expect([before, filled, emptied, seen()]).toEqual([[false, false], [true, true], [false, false], []]);
        });
    });

    describe("a picture", () => {
        it("stands where it is put, sharp for the screen, and hides", () => {
            // Arrange
            const image = host.createImage();
            const draw = vi.fn();
            const place = { center: [1, 2, 3] as Vec3, across: [0, 0, -2] as Vec3, up: [0, 1, 0] as Vec3, alpha: 0.5, order: 14 };
            image.place(place);
            const [instance] = ownMeshes() as [pc.MeshInstance];
            const unpainted = instance.visible;

            // Act
            image.paint(60, 20, draw);
            image.place(place);
            const { emissiveMap, opacityMap, opacity } = paintOf(instance);
            const corner = instance.node.getWorldTransform().transformPoint(new pc.Vec3(0.5, 0.5, 0));
            const shown = instance.visible;
            image.hide();

            // Assert
            expect(draw).toHaveBeenCalledTimes(1);
            expect([emissiveMap!.width, emissiveMap!.srgb, opacityMap, opacity, instance.drawOrder]).toEqual([120, true, emissiveMap, 0.5, 1014]);
            [1, 2.5, 2].forEach((wanted, axis) => { expect(corner.toArray()[axis]).toBeCloseTo(wanted, 5); });
            expect([unpainted, shown, instance.visible]).toEqual([false, true, false]);
        });

        it("is upright without the engine turning it, which WebGPU does not do", () => {
            // Arrange
            const image = host.createImage();
            const uvs: number[] = [];

            // Act
            image.paint(60, 20, () => undefined);
            const [instance] = ownMeshes() as [pc.MeshInstance];
            instance.mesh!.getUvs(0, uvs);
            const corners = cornersOf(instance);
            const topOfTheImage = uvs.flatMap((share, index) => (index % 2 === 1 && share === 0 ? [corners[(index - 1) / 2 * 3 + 1]] : []));

            // Assert
            expect(paintOf(instance).emissiveMap!.flipY).toBe(false);
            expect(topOfTheImage).toEqual([0.5, 0.5]);
        });

        it("keeps its texture until its size changes, and frees it in the end", () => {
            // Arrange
            const freed = vi.spyOn(pc.Texture.prototype, "destroy");
            const image = host.createImage();
            image.paint(60, 20, () => undefined);
            const [instance] = ownMeshes() as [pc.MeshInstance];
            const first = paintOf(instance).emissiveMap;

            // Act
            image.paint(60, 20, () => undefined);
            const same = paintOf(instance).emissiveMap === first;
            image.paint(80, 20, () => undefined);
            const freedOnce = freed.mock.calls.length;
            image.dispose();

            // Assert
            expect([same, freedOnce, freed.mock.calls.length]).toEqual([true, 1, 2]);
            expect(ownMeshes()).toHaveLength(0);
        });

        it("goes away without the square the others stand on", () => {
            // Arrange
            const [first, second] = [host.createImage(), host.createImage()];

            // Act
            first.dispose();
            second.paint(10, 10, () => undefined);

            // Assert
            expect(ownMeshes()[0]!.mesh!.vertexBuffer.numVertices).toBe(4);
        });
    });

    describe("a highlight", () => {
        const light = { rim: true, color: "#9be7ff", strength: 0.9, width: 0.01 };

        it("is a rim around the part, as wide as asked at any scale", () => {
            // Arrange
            const wheel = box("wheel", [1, 0, 0]);
            wheel.setLocalScale(4, 4, 4);

            // Act
            host.highlight("wheels", [wheel], light);
            const [copy] = ownMeshes() as [pc.MeshInstance];

            // Assert
            expect(copy.aabb.halfExtents.x).toBeCloseTo(2.01, 5);
            expect(paintOf(copy).cull).toBe(pc.CULLFACE_FRONT);
            expect(paintOf(copy).emissive.toString(false)).toBe("#9be7ff");
        });

        it("is as wide as asked around copies of another size too", () => {
            // Arrange
            const copies = copiesAt(moved(0, 0, 0, 0.5), moved(0, 0, 0, 10));

            // Act
            host.highlight("bolts", [copies], light);
            const [copy] = ownMeshes() as [pc.MeshInstance];

            // Assert
            expect(Math.max(...cornersOf(copy)) * 10).toBeCloseTo(5.01, 5);
        });

        it("follows its part, is rebuilt only when needed, and goes away with a strength of 0", () => {
            // Arrange
            const wheel = box("wheel", [1, 0, 0]);
            host.highlight("wheels", [wheel], light);
            const [copy] = ownMeshes() as [pc.MeshInstance];

            // Act
            wheel.setPosition(2, 0, 0);
            host.highlight("wheels", [wheel], { ...light, width: 0.011, strength: 0.4 });
            const kept = ownMeshes()[0] === copy;
            const at = copy.node.getPosition().x;
            host.highlight("wheels", [wheel], { ...light, width: 0.02 });
            const rebuilt = ownMeshes()[0] !== copy;
            host.highlight("wheels", [], { ...light, strength: 0 });

            // Assert
            expect([kept, at, rebuilt]).toEqual([true, 2, true]);
            expect(ownMeshes()).toHaveLength(0);
        });

        it("covers a part that was drawn anew with other meshes", () => {
            // Arrange
            const wheel = box("wheel", [0, 0, 0]);
            const filled = { ...light, rim: false };
            host.highlight("wheels", [wheel], filled);
            const mesh = cube();

            // Act
            wheel.render!.meshInstances = [new pc.MeshInstance(mesh, paint())];
            host.highlight("wheels", [wheel], filled);

            // Assert
            expect(ownMeshes().map((copy) => copy.mesh === mesh)).toEqual([true]);
        });

        it("shares the copies of a part and leaves its mesh and its buffer alone in the end", () => {
            // Arrange
            const copies = copiesAt(moved(0, 0, 0), moved(3, 0, 0), moved(6, 0, 0));
            const [source] = copies.render!.meshInstances as [pc.MeshInstance];
            source.instancingCount = 2;

            // Act
            host.highlight("all", [copies], { ...light, rim: false });
            const [copy] = ownMeshes() as [pc.MeshInstance];
            const made = [copy.instancingCount, copy.instancingData!.vertexBuffer === source.instancingData!.vertexBuffer, copy.mesh === source.mesh];
            host.dispose();

            // Assert
            expect(made).toEqual([2, true, true]);
            expect(source.mesh!.vertexBuffer.numVertices).toBe(24);
            expect(source.instancingData!.vertexBuffer!.storage.byteLength).toBe(3 * 64);
        });

        it("bends with the bones of its part, and leaves them to it", () => {
            // Arrange
            const shape = new pc.BoxGeometry();
            shape.blendIndices = new Array<number>(24 * 4).fill(1);
            shape.blendWeights = new Array<number>(24 * 4).fill(0.25);
            const mesh = pc.Mesh.fromGeometry(app.graphicsDevice, shape);
            const bone = new pc.GraphNode("bone");
            const skin = new pc.SkinInstance(new pc.Skin(app.graphicsDevice, [new pc.Mat4(), new pc.Mat4()], ["bone", "bone"]));
            skin.bones = [bone, bone];
            const bent = box("bent", [0, 0, 0], paint(), mesh);
            const [source] = bent.render!.meshInstances as [pc.MeshInstance];
            source.skinInstance = skin;
            const freed = vi.spyOn(skin, "destroy");

            // Act
            host.highlight("bent", [bent], light);
            const [copy] = ownMeshes() as [pc.MeshInstance];
            const joints: number[] = [];
            copy.mesh!.getVertexStream(pc.SEMANTIC_BLENDINDICES, joints);
            const shared = copy.skinInstance === skin;
            host.dispose();

            // Assert
            expect([shared, joints.length, new Set(joints)]).toEqual([true, 24 * 4, new Set([1])]);
            expect(freed).not.toHaveBeenCalled();
        });

        it("leaves the skin of a part with a box of its own as it was", () => {
            // Arrange
            const mesh = cube();
            mesh.skin = new pc.Skin(app.graphicsDevice, [new pc.Mat4()], ["bone"]);
            const source = new pc.MeshInstance(mesh, paint());
            const figure = show("figure", [0, 0, 0], [source]);
            source.skinInstance = new pc.SkinInstance(mesh.skin);
            source.setCustomAabb(new pc.BoundingBox());
            const { skinInstance } = source;

            // Act
            host.highlight("figure", [source.node], light);

            // Assert
            expect(figure.render!.meshInstances[0]!.skinInstance).toBe(skinInstance);
            expect(Reflect.get(skinInstance, "_updateBeforeCull")).toBe(false);
        });

        it("has a rim that shows its far side, whichever way its material counts as the front", () => {
            // Arrange
            const around = paint({ frontFace: pc.FRONTFACE_CW });
            const sources = [box("plain", [0, 0, 0]), box("turned", [2, 0, 0], around)].map((shown) => shown.render!.meshInstances[0]!.node);

            // Act
            host.highlight("both", sources, { ...light, rim: true, width: 0.1 });
            const [plain, turned] = ownMeshes().map(({ mesh }) => {
                const found: number[] = [];
                mesh!.getIndices(found);
                return found;
            }) as [number[], number[]];

            // Assert
            expect(turned.slice(0, 3)).toEqual(plain.slice(0, 3).reverse());
            expect(turned).toHaveLength(plain.length);
        });

        it("takes the shape a morph gives the part, with weights of its own", () => {
            // Arrange
            const mesh = cube();
            const deltaPositions = new Float32Array(24 * 3).fill(0.1);
            mesh.morph = new pc.Morph([new pc.MorphTarget({ name: "wide", deltaPositions })], app.graphicsDevice);
            const cushion = box("cushion", [0, 0, 0], paint(), mesh);
            const [source] = cushion.render!.meshInstances as [pc.MeshInstance];
            source.morphInstance = new pc.MorphInstance(mesh.morph);

            // Act
            const weights = [0.25, 0.75].map((weight) => {
                source.morphInstance!.setWeight(0, weight);
                host.highlight("cushion", [cushion], light);
                return ownMeshes()[0]!.morphInstance!.getWeight(0);
            });
            const own = ownMeshes()[0]!.morphInstance !== source.morphInstance;
            host.dispose();

            // Assert
            expect([weights, own]).toEqual([[0.25, 0.75], true]);
            expect(source.morphInstance.morph.targets).toHaveLength(1);
        });
    });

    describe("the frames", () => {
        it("tell the color behind the scene", () => {
            // Arrange
            lens().clearColor = new pc.Color().fromString("#e3e7ebff");

            // Act
            const plain = host.backdrop();
            lens().clearColor = new pc.Color(1, 1, 1, 0);
            const clear = host.backdrop();
            app.scene.envAtlas = new pc.Texture(app.graphicsDevice, { width: 4, height: 4 });
            const sky = host.backdrop();
            lens().layers = lens().layers.filter((id) => id !== pc.LAYERID_SKYBOX);

            // Assert
            expect([plain, clear, sky, host.backdrop()]).toEqual(["#e3e7eb", "transparent", undefined, "transparent"]);
        });

        it("tell the color behind the scene as it is seen when it is cleared as light", () => {
            // Arrange
            const scenePass = Object.assign(Object.create(pc.RenderPassForward.prototype) as pc.RenderPassForward, { beforePasses: [], gammaCorrection: pc.GAMMA_NONE });
            lens().clearColor = new pc.Color(0.4, 0.4, 0.4, 1);
            const plain = host.backdrop();

            // Act
            vi.spyOn(lens(), "framePasses", "get").mockReturnValue([scenePass]);

            // Assert
            expect([plain, host.backdrop()]).toEqual(["#666666", "#aaaaaa"]);
        });

        it("tell that colors are mixed as light on a target that keeps them as light", () => {
            // Arrange
            const target = (format: number): pc.RenderTarget => new pc.RenderTarget({ colorBuffer: new pc.Texture(app.graphicsDevice, { width: 4, height: 4, format }), depth: false });

            // Act
            const mixes = [pc.PIXELFORMAT_RGBA8, pc.PIXELFORMAT_SRGBA8].map((format) => {
                lens().renderTarget = target(format);
                return host.mixesLight();
            });

            // Assert
            expect(mixes).toEqual([false, true]);
        });

        it("keep ours as bright as they are under the exposure of a real camera and of an effect", () => {
            // Arrange
            host.createStrokes("front");
            host.onFrame(() => undefined);
            const compose = { toneMapping: pc.TONEMAP_LINEAR };
            const passes = Object.assign(Object.create(pc.FramePassCameraFrame.prototype) as pc.FramePassCameraFrame, { beforePasses: [], composePass: compose });
            vi.spyOn(lens(), "framePasses", "get").mockReturnValue([passes]);
            const seen = (): number => {
                drawFrame();
                return paintOf(ownMeshes()[0]!).emissiveIntensity;
            };
            app.scene.exposure = 2;

            // Act
            lens().camera.exposureScale = 4;
            const scaled = seen();
            app.scene.physicalUnits = true;
            lens().camera.exposureScale = 1;
            const physical = seen() * lens().camera.getExposure();

            // Assert
            expect(scaled).toBeCloseTo(1 / 8);
            expect(physical).toBeCloseTo(1);
        });

        it("tell when colors are mixed as light and toned afterwards, and keep ours as bright as they are", () => {
            // Arrange
            const wheel = box("wheel", [1, 0, 0]);
            host.createStrokes("front");
            host.createImage();
            host.highlight("wheels", [wheel], { rim: false, color: "#ffffff", strength: 0.9, width: 0.01 });
            host.onFrame(() => undefined);
            const compose = { toneMapping: pc.TONEMAP_ACES as number };
            const passes = Object.assign(Object.create(pc.FramePassCameraFrame.prototype) as pc.FramePassCameraFrame, { beforePasses: [], composePass: compose });
            const scenePass = Object.assign(Object.create(pc.RenderPassForward.prototype) as pc.RenderPassForward, { beforePasses: [], gammaCorrection: pc.GAMMA_NONE });
            passes.beforePasses.push(scenePass);
            const frame = (framePasses: pc.FramePass[]): [boolean, ...number[]] => {
                vi.spyOn(lens(), "framePasses", "get").mockReturnValue(framePasses);
                drawFrame();
                return [host.mixesLight(), ...ownMeshes().map((mesh) => paintOf(mesh).emissiveIntensity)];
            };
            app.scene.exposure = 2;

            // Act
            const seen = [frame([]), frame([passes]), frame([])];
            const brightness = [pc.TONEMAP_NONE, pc.TONEMAP_LINEAR, pc.TONEMAP_NEUTRAL].map((toneMapping) => {
                compose.toneMapping = toneMapping;
                return frame([passes])[1];
            });
            const late = host.createStrokes("overlay") && paintOf(ownMeshes().at(-1)!).emissiveIntensity;
            frame([]);
            lens().gammaCorrection = pc.GAMMA_NONE;

            // Assert
            expect(seen).toEqual([[false, 1, 1, 1], [true, 0.75, 0.75, 0.75], [false, 1, 1, 1]]);
            expect([brightness, late]).toEqual([[1, 0.5, 0.75], 0.75]);
            expect(host.mixesLight()).toBe(true);
        });

        it("come before each picture of the given camera, and stop when it is switched off or they are ended", () => {
            // Arrange
            const draw = vi.fn();
            const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
            const stop = host.onFrame(draw);

            // Act
            clock.mockReturnValue(1250);
            drawFrame();
            entity.enabled = false;
            drawFrame();
            entity.enabled = true;
            stop();
            drawFrame();

            // Assert
            expect(draw.mock.calls).toEqual([[0.25]]);
        });

        it("find their layer again when the application builds its layers anew", () => {
            // Arrange
            host.onFrame(() => undefined);
            const anew = new pc.LayerComposition("anew");
            const before = app.scene.layers;
            before.layerList.filter((layer, index, all) => layer.name !== "scene controls" && all.indexOf(layer) === index && layer.id !== pc.LAYERID_IMMEDIATE).forEach((layer) => { anew.push(layer); });

            // Act
            app.scene.layers = anew;
            lens().layers = [pc.LAYERID_WORLD];
            drawFrame();

            // Assert
            const [own] = ownLayers();
            expect(anew.getTransparentIndex(own!)).toBe(anew.layerList.length - 1);
            expect(lens().layers).toEqual([pc.LAYERID_WORLD, own!.id]);
            expect(before.layerList.includes(own!)).toBe(false);
        });

        it("leave the cameras of the application in their order", () => {
            // Arrange
            host.dispose();
            const map = new pc.Entity("map", app);
            map.addComponent("camera", {});
            app.root.addChild(map);
            const order = (): pc.CameraComponent[] => {
                app.scene.layers._update();
                return [...app.scene.layers.cameras];
            };
            const before = order();
            const told = vi.fn();
            lens().on("set:layers", told);

            // Act
            const added = newHost();
            const during = order();
            added.dispose();

            // Assert
            expect(before).toEqual([lens(), map.camera]);
            expect([during, order()]).toEqual([before, before]);
            expect(told).toHaveBeenCalledTimes(2);
        });

        it("take a camera that was switched off when they were made", () => {
            // Arrange
            host.dispose();
            entity.enabled = false;
            newHost();
            const off = [...ownLayers()[0]!.cameras];

            // Act
            entity.enabled = true;

            // Assert
            expect([off, ownLayers()[0]!.cameras]).toEqual([[], [lens()]]);
        });

        it("leave the layers of the application and of the camera as they were", () => {
            // Arrange
            const before = lens().layers.filter((id) => id !== ownLayers()[0]!.id);

            // Act
            host.dispose();

            // Assert
            expect(lens().layers).toEqual(before);
            expect(ownLayers()).toEqual([]);
        });
    });

    describe("bitbybit.sceneControls", () => {
        const pointer = (name: string, x: number, y: number, buttons: number): void => {
            const event = new MouseEvent(name, { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons, button: name === "pointermove" ? -1 : 0 });
            Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: "mouse" } });
            canvas.dispatchEvent(event);
        };

        it("asks for a scene first", () => {
            // Act & Assert
            expect(() => new BitByBitBase().sceneControls.create({ values, camera: entity })).toThrow("There is no scene yet.");
        });

        it("asks for the next picture itself when the application draws only when it has to", () => {
            // Arrange
            const bitbybit = new BitByBitBase();
            bitbybit.context.app = app;
            bitbybit.context.scene = app.root;
            app.autoRender = false;
            const store = bitbybit.sceneControls.createValues({ values: { width: { value: 100, min: 50, max: 200 } } });
            const asked = vi.fn();
            const made = [{}, { requestRender: asked }].map((change) => bitbybit.sceneControls.create({ values: store, camera: entity, ...change }));

            // Act
            const drawn = made.map((controls) => {
                app.renderNextFrame = false;
                asked.mockClear();
                controls.add({ kind: "rail", value: "width", place: { from: [0, 0, 0], direction: [1, 0, 0], scale: 0.01 } });
                pointer("pointermove", 400, 300, 0);
                controls.dispose();
                return [app.renderNextFrame, asked.mock.calls.length > 0];
            });

            // Assert
            expect(drawn[0]![0]).toBe(true);
            expect(drawn[1]).toEqual([true, true]);
        });

        const onBitbybit = (): BitByBitBase => {
            const bitbybit = new BitByBitBase();
            bitbybit.context.app = app;
            bitbybit.context.scene = app.root;
            return bitbybit;
        };

        it("leaves nothing in the scene when a mistake keeps the controls from being made", () => {
            // Arrange
            const bitbybit = onBitbybit();
            const left = (): number[] => [app.scene.layers.layerList.length, entity.camera!.layers.length, app.root.children.length];
            const before = left();

            // Act
            const make = (): unknown => bitbybit.sceneControls.create({ values, camera: entity, style: "neon" as "beam" });

            // Assert
            expect(make).toThrow("no look called \"neon\"");
            expect(left()).toEqual(before);
        });

        let now = 1000;
        const tick = (): boolean => {
            now += 50;
            const isDrawn = app.autoRender || app.renderNextFrame;
            if (isDrawn) {
                app.fire("prerender");
                app.renderNextFrame = false;
            }
            app.fire("frameend");
            return isDrawn;
        };

        it("flies all the way to a part when the application draws only when it has to, and then rests", () => {
            // Arrange
            vi.spyOn(performance, "now").mockImplementation(() => now);
            app.autoRender = false;
            box("wheel", [2, 0, 0]);
            const bitbybit = onBitbybit();
            const controls = bitbybit.sceneControls.create({ values: bitbybit.sceneControls.createValues({ values: {} }), camera: entity });
            controls.addPart({ id: "wheel", meshes: ["wheel"], focus: true });
            Array.from({ length: 200 }, tick);

            // Act
            controls.open("wheel");
            const drawn = Array.from({ length: 400 }, tick);

            // Assert
            expect(entity.getPosition().x).toBeCloseTo(2, 1);
            expect(drawn.filter((isDrawn) => isDrawn).length).toBeGreaterThan(15);
            expect(drawn.at(-1)).toBe(false);
            controls.dispose();
            expect(app.hasEvent("frameend")).toBe(false);
        });

        it("keeps its markers moving when the application draws all the time", () => {
            // Arrange
            vi.spyOn(performance, "now").mockImplementation(() => now);
            box("wheel", [0, 0, 0]);
            const bitbybit = onBitbybit();
            const shapesOver = (autoRender: boolean): number => {
                app.autoRender = autoRender;
                const controls = bitbybit.sceneControls.create({ values: bitbybit.sceneControls.createValues({ values: {} }), camera: entity });
                controls.addPart({ id: "wheel", meshes: ["wheel"], focus: true });
                const next = (): void => {
                    app.renderNextFrame = true;
                    tick();
                };
                Array.from({ length: 60 }, next);
                const shapes = new Set(Array.from({ length: 10 }, () => {
                    next();
                    return ownMeshes().filter(({ visible }) => visible).flatMap(cornersOf).join();
                }));
                controls.dispose();
                return shapes.size;
            };

            // Act & Assert
            expect([shapesOver(true), shapesOver(false)]).toEqual([10, 1]);
        });

        it("ends with the application, and lets go of it when it ends before", () => {
            // Arrange
            host.dispose();
            const bitbybit = onBitbybit();
            const make = (): SceneControls => bitbybit.sceneControls.create({ values: bitbybit.sceneControls.createValues({ values: {} }), camera: entity });
            make().dispose();
            const isFree = !app.hasEvent("destroy");
            const last = make();
            const seen: number[] = [];
            app.on("destroy", () => { seen.push(ownLayers().length); });

            // Act
            app.destroy();

            // Assert
            expect(isFree).toBe(true);
            expect(seen).toEqual([0]);
            expect(() => { last.dispose(); }).not.toThrow();
        });

        it("changes a value by dragging a rail in the scene, and cleans up after itself", () => {
            // Arrange
            const bitbybit = new BitByBitBase();
            bitbybit.context.app = app;
            bitbybit.context.scene = app.root;
            const changes = vi.fn();
            const store = bitbybit.sceneControls.createValues({ values: { width: { value: 100, min: 50, max: 200, unit: "cm" } }, onChange: changes });
            host.dispose();
            const controls = bitbybit.sceneControls.create({ values: store, camera: entity, reducedMotion: true });
            controls.add({ kind: "rail", value: "width", update: "live", place: { from: [0, 0, 0], direction: [1, 0, 0], scale: 0.01 } });
            const pixel = (value: number): [number, number] => {
                const { x, y } = lens().worldToScreen(new pc.Vec3(value * 0.01, 0, 0));
                return [x, y];
            };
            drawFrame();

            // Act
            pointer("pointermove", ...pixel(100), 0);
            drawFrame();
            pointer("pointerdown", ...pixel(100), 1);
            pointer("pointermove", ...pixel(150), 1);
            drawFrame();
            pointer("pointerup", ...pixel(150), 0);

            // Assert
            expect(store.get("width")).toBe(150);
            expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ changes: { width: 150 }, final: true }));
            controls.dispose();
            expect(ownLayers()).toEqual([]);
        });
    });
});
