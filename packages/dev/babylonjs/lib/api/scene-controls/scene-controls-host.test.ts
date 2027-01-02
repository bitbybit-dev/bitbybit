import * as BABYLON from "@babylonjs/core";
import { SceneControls, type SceneStrokeBuffers } from "@bitbybit-dev/core";
import { SceneView } from "@bitbybit-dev/core/lib/api/scene-controls/scene-view";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeadlessScene } from "../__test__/headless";
import { createHeadlessScene } from "../__test__/headless";
import { BitByBitBase } from "../bitbybit-base";
import type { BabylonSceneControlsOptions } from "../inputs";
import { BabylonSceneControlsHost } from "./scene-controls-host";

type Vec3 = [number, number, number];

const WIDTH = 800;
const HEIGHT = 600;
const near = fc.double({ min: -2, max: 2, noNaN: true });
const values = { describe: () => undefined, preview: () => undefined, commit: () => undefined, cancel: () => undefined, subscribe: () => () => undefined };

const fakePen = (): CanvasRenderingContext2D => new Proxy(Object.create(null) as CanvasRenderingContext2D, {
    get: (_, name) => (name === "measureText" ? (text: string) => ({ width: text.length * 8 }) : () => undefined),
    set: () => true,
});

const buffers = (vertexCount: number, indexCount: number, room: number = 100): SceneStrokeBuffers => ({
    positions: new Float32Array(room * 3), colors: new Float32Array(room * 4), indices: new Uint32Array(room * 3), vertexCount, indexCount,
});

describe("the Babylon.js scene behind the controls", () => {
    let headless: HeadlessScene;
    let scene: BABYLON.Scene;
    let canvas: HTMLCanvasElement;
    let host: BabylonSceneControlsHost;

    const newHost = (change: Partial<BabylonSceneControlsOptions> = {}): BabylonSceneControlsHost => new BabylonSceneControlsHost(scene, { values, ...change });
    const box = (name: string, at: Vec3): BABYLON.Mesh => {
        const mesh = BABYLON.MeshBuilder.CreateBox(name, { size: 1 }, scene);
        mesh.position.fromArray(at);
        mesh.computeWorldMatrix(true);
        return mesh;
    };
    const ownMeshes = (): BABYLON.Mesh[] => scene.meshes.filter((mesh) => mesh.name.startsWith("scene controls")) as BABYLON.Mesh[];
    const materialOf = (mesh: BABYLON.Mesh | undefined): BABYLON.StandardMaterial => mesh!.material as BABYLON.StandardMaterial;

    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(fakePen);
        headless = createHeadlessScene();
        ({ scene, canvas } = headless);
        Object.defineProperties(canvas, { clientWidth: { value: WIDTH }, clientHeight: { value: HEIGHT } });
        canvas.getBoundingClientRect = () => new DOMRect(0, 0, WIDTH, HEIGHT);
        canvas.setPointerCapture = () => undefined;
        vi.spyOn(headless.engine, "getRenderWidth").mockReturnValue(WIDTH);
        vi.spyOn(headless.engine, "getRenderHeight").mockReturnValue(HEIGHT);
        host = newHost();
    });

    afterEach(() => {
        headless.dispose();
        vi.restoreAllMocks();
        document.body.innerHTML = "";
    });

    it("goes on drawing the scene when a function of the application fails in the middle of a picture", () => {
        // Arrange
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
        new BABYLON.ArcRotateCamera("camera", 0.7, 1.1, 8, BABYLON.Vector3.Zero(), scene);
        const controls = new SceneControls(newHost(), { values: { ...values, describe: () => ({ value: 1 }) } });
        controls.add({ kind: "rail", value: "width", place: () => { throw new Error("No such edge"); } });
        const drawn = vi.fn();
        headless.engine.runRenderLoop(() => {
            scene.render();
            drawn();
        });

        // Act
        const mistakes = Array.from({ length: 10 }, () => {
            try {
                vi.advanceTimersByTime(20);
                return "";
            } catch (mistake) {
                return (mistake as Error).message;
            }
        });
        controls.dispose();
        vi.useRealTimers();

        // Assert
        expect(mistakes.filter((mistake) => mistake !== "")).toEqual(["No such edge"]);
        expect(drawn.mock.calls.length).toBeGreaterThan(5);
    });

    describe.each([["left-handed", false], ["right-handed", true]] as const)("the camera of a %s scene", (_, rightHanded) => {
        const cameras: [string, () => BABYLON.Camera][] = [
            ["turning around a point", () => new BABYLON.ArcRotateCamera("camera", 0.7, 1.1, 8, new BABYLON.Vector3(0.5, 0, 0), scene)],
            ["with its view shifted for a panel", () => {
                const camera = new BABYLON.ArcRotateCamera("camera", 2.7, 1.1, 8, BABYLON.Vector3.Zero(), scene);
                camera.targetScreenOffset.set(0.6, -0.3);
                return camera;
            }],
            ["walking free on a moving platform", () => {
                const camera = new BABYLON.FreeCamera("camera", new BABYLON.Vector3(2, 3, -7), scene);
                camera.setTarget(BABYLON.Vector3.Zero());
                const platform = new BABYLON.TransformNode("platform", scene);
                platform.position.set(0.4, 0.2, 0);
                platform.computeWorldMatrix(true);
                camera.parent = platform;
                return camera;
            }],
            ["in a part of the canvas", () => {
                const camera = new BABYLON.ArcRotateCamera("camera", 0.7, 1.1, 8, BABYLON.Vector3.Zero(), scene);
                camera.viewport = new BABYLON.Viewport(0.3, 0.2, 0.7, 0.5);
                return camera;
            }],
            ["without perspective and off its middle", () => {
                const camera = new BABYLON.ArcRotateCamera("camera", 0.7, 1.1, 8, BABYLON.Vector3.Zero(), scene);
                camera.mode = BABYLON.Camera.ORTHOGRAPHIC_CAMERA;
                [camera.orthoLeft, camera.orthoRight, camera.orthoBottom, camera.orthoTop] = [-3, 5, -4, 2];
                return camera;
            }],
        ];

        it.each(cameras)("%s puts every point where Babylon.js draws it", (__, make) => {
            // Arrange
            scene.useRightHandedSystem = rightHanded;
            const camera = make();
            scene.activeCamera = camera;
            const view = new SceneView();
            view.pose = host.camera()!;
            const transform = camera.getViewMatrix().multiply(camera.getProjectionMatrix());
            const { x: left, y: bottom, width: wide, height: high } = camera.viewport;
            const window = new BABYLON.Viewport(left * WIDTH, (1 - bottom - high) * HEIGHT, wide * WIDTH, high * HEIGHT);

            fc.assert(fc.property(near, near, near, (x, y, z) => {
                // Act
                const seen = view.project([x, y, z]);
                const drawn = BABYLON.Vector3.Project(new BABYLON.Vector3(x, y, z), BABYLON.Matrix.Identity(), transform, window);
                const { direction } = view.ray(seen.x, seen.y);
                const ray = scene.createPickingRay(seen.x, seen.y, null, camera);

                // Assert
                expect(seen.x).toBeCloseTo(drawn.x, 2);
                expect(seen.y).toBeCloseTo(drawn.y, 2);
                expect(BABYLON.Vector3.Distance(ray.direction, BABYLON.Vector3.FromArray(direction))).toBeLessThan(1e-4);
            }));
        });

        it("stays where it is when it is moved to where it is, however its view is shifted or carried", () => {
            // Arrange
            scene.useRightHandedSystem = rightHanded;
            const platform = new BABYLON.TransformNode("platform", scene);
            platform.position.set(1, 0.2, 0);
            platform.rotation.y = 0.4;
            platform.computeWorldMatrix(true);
            const camera = new BABYLON.ArcRotateCamera("camera", 0.7, 1.1, 5, new BABYLON.Vector3(0.5, 0, 0), scene);
            const flying = newHost({ camera });
            const cases: [BABYLON.Node | null, number, number][] = [[null, 0, 0], [null, 0.6, -0.3], [platform, 0, 0], [platform, 0.6, -0.3]];

            for (const [parent, x, y] of cases) {
                [camera.alpha, camera.beta, camera.radius] = [0.7, 1.1, 5];
                camera.parent = parent;
                camera.targetScreenOffset.set(x, y);

                // Act
                for (let time = 0; time < 3; time++) {
                    flying.moveCamera(flying.camera()!);
                }

                // Assert
                expect(camera.alpha).toBeCloseTo(0.7, 4);
                expect(camera.beta).toBeCloseTo(1.1, 4);
                expect(camera.radius).toBeCloseTo(5, 4);
            }
        });

        it("goes to a place in the world from a moving platform, and tells its target in the world", () => {
            // Arrange
            scene.useRightHandedSystem = rightHanded;
            const platform = new BABYLON.TransformNode("platform", scene);
            platform.position.set(1, 0, 0);
            platform.computeWorldMatrix(true);
            for (const camera of [new BABYLON.ArcRotateCamera("camera", 0, 1, 8, BABYLON.Vector3.Zero(), scene), new BABYLON.FreeCamera("camera", BABYLON.Vector3.Zero(), scene)]) {
                camera.parent = platform;
                const flying = newHost({ camera });

                // Act
                flying.moveCamera({ eye: [3, 1, 2], target: [1, 0, 0] });
                const { eye, forward, target } = flying.camera()!;

                // Assert
                eye.forEach((value, axis) => { expect(value).toBeCloseTo([3, 1, 2][axis]!, 4); });
                expect(forward[0]).toBeCloseTo(-2 / 3, 4);
                if (camera instanceof BABYLON.ArcRotateCamera) {
                    target.forEach((value, axis) => { expect(value).toBeCloseTo([1, 0, 0][axis]!, 4); });
                }
            }
        });

        it("stops coasting, and follows its mesh again once it is home", () => {
            // Arrange
            scene.useRightHandedSystem = rightHanded;
            const camera = new BABYLON.ArcRotateCamera("camera", 0.7, 1.1, 5, BABYLON.Vector3.Zero(), scene);
            const mesh = box("car", [1, 0, 0]);
            camera.setTarget(mesh);
            camera.inertialAlphaOffset = 0.2;
            camera.inertialPanningX = 0.2;
            const flying = newHost({ camera });
            const { eye, target } = flying.camera()!;

            // Act
            flying.moveCamera({ eye: [3, 1, 2], target: [0, 0, 0] });
            const away = [camera.targetHost, camera.inertialAlphaOffset, camera.inertialPanningX];
            flying.moveCamera({ eye, target });

            // Assert
            expect(away).toEqual([null, 0, 0]);
            expect(camera.targetHost).toBe(mesh);
            flying.camera()!.eye.forEach((value, axis) => { expect(value).toBeCloseTo(eye[axis]!, 4); });
        });

        it("flies to a place and then turns around the new point", () => {
            // Arrange
            scene.useRightHandedSystem = rightHanded;
            for (const camera of [new BABYLON.ArcRotateCamera("camera", 0, 1, 8, BABYLON.Vector3.Zero(), scene), new BABYLON.FreeCamera("camera", new BABYLON.Vector3(0, 0, -5), scene)]) {
                const flying = newHost({ camera });

                // Act
                flying.moveCamera({ eye: [3, 1, 2], target: [1, 0, 0] });
                const { eye, forward, target } = flying.camera()!;

                // Assert
                eye.forEach((value, axis) => { expect(value).toBeCloseTo([3, 1, 2][axis]!, 4); });
                [-2 / 3, -1 / 3, -2 / 3].forEach((value, axis) => { expect(forward[axis]).toBeCloseTo(value, 4); });
                if (camera instanceof BABYLON.ArcRotateCamera) {
                    expect(target).toEqual([1, 0, 0]);
                }
            }
        });
    });

    describe("the meshes", () => {
        it("are the visible ones the camera sees, without lines and without our own", () => {
            // Arrange
            const seen = box("seen", [0, 0, 0]);
            box("hidden", [0, 0, 0]).isVisible = false;
            box("off", [0, 0, 0]).setEnabled(false);
            box("elsewhere", [0, 0, 0]).layerMask = 0x10000000;
            BABYLON.MeshBuilder.CreateLines("edge", { points: [BABYLON.Vector3.Zero(), BABYLON.Vector3.One()] }, scene);
            host.createStrokes("front").show(buffers(3, 3));

            // Act & Assert
            expect(host.meshes()).toEqual([seen]);
        });

        it("are met where they stand, even when they are marked as not pickable", () => {
            // Arrange
            box("far", [0, 0, 3]);
            const front = box("front", [0, 0, -1]);
            front.isPickable = false;

            // Act
            const hit = host.pick({ origin: [0, 0, -5], direction: [0, 0, 1] }, () => false);

            // Assert
            expect(hit?.mesh).toBe(front);
            expect(hit?.point[2]).toBeCloseTo(-1.5);
            expect(host.pick({ origin: [0, 0, -5], direction: [0, 1, 0] }, () => true)).toBeUndefined();
        });

        const covers: [string, (mesh: BABYLON.Mesh) => void][] = [
            ["glass", (mesh) => {
                const glass = new BABYLON.PBRMaterial("glass", scene);
                glass.subSurface.isRefractionEnabled = true;
                mesh.material = glass;
            }],
            ["a faint cover", (mesh) => { mesh.visibility = 0.2; }],
            ["a floor that shows only shadows", (mesh) => {
                const floor = new BABYLON.BackgroundMaterial("floor", scene);
                floor.shadowOnly = true;
                mesh.material = floor;
            }],
            ["faint faces of several materials", (mesh) => {
                const all = new BABYLON.MultiMaterial("all", scene);
                const faint = new BABYLON.StandardMaterial("faint", scene);
                faint.alpha = 0.1;
                all.subMaterials.push(faint, faint);
                mesh.material = all;
            }],
        ];

        it.each(covers)("behind %s are met through it, unless it is wanted itself", (_, change) => {
            // Arrange
            const cover = box("cover", [0, 0, -2]);
            change(cover);
            const inside = box("inside", [0, 0, 0]);
            const ray = { origin: [0, 0, -5] as Vec3, direction: [0, 0, 1] as Vec3 };

            // Act & Assert
            expect(host.pick(ray, () => false)?.mesh).toBe(inside);
            expect(host.pick(ray, (mesh) => mesh === cover)?.mesh).toBe(cover);
        });

        const sided: [string, number, (material: BABYLON.Material, mesh: BABYLON.Mesh) => void][] = [
            ["on the sides that are drawn", -0.5, () => undefined],
            ["on the far sides when the front ones are left out", 0.5, (material) => { material.cullBackFaces = false; }],
            ["on the far sides when the material turns them round", 0.5, (material, mesh) => {
                material.sideOrientation = mesh.sideOrientation === BABYLON.Material.ClockWiseSideOrientation ? BABYLON.Material.CounterClockWiseSideOrientation : BABYLON.Material.ClockWiseSideOrientation;
            }],
            ["on either side when both are drawn", -0.5, (material) => {
                material.backFaceCulling = false;
                material.cullBackFaces = false;
            }],
            ["on the far sides when several materials draw only those", 0.5, (material, mesh) => {
                const all = new BABYLON.MultiMaterial("all", scene);
                material.cullBackFaces = false;
                all.subMaterials.push(material, material);
                mesh.material = all;
            }],
            ["on the sides that one of several materials draws", -0.5, (material, mesh) => {
                const all = new BABYLON.MultiMaterial("all", scene);
                const inside = material.clone("inside")!;
                inside.cullBackFaces = false;
                all.subMaterials.push(inside, null, material);
                mesh.material = all;
            }],
        ];

        it.each(sided)("are met %s, mirrored or not, in a scene of either hand", (_, depth, change) => {
            for (const rightHanded of [false, true]) {
                // Arrange
                scene.useRightHandedSystem = rightHanded;
                const shown = box("shown", [0, 0, 0]);
                const material = new BABYLON.StandardMaterial("sides", scene);
                shown.material = material;
                change(material, shown);

                for (const scale of [1, -1]) {
                    // Act
                    shown.scaling.x = scale;
                    shown.computeWorldMatrix(true);
                    const hit = host.pick({ origin: [0.1, 0.2, -5], direction: [0, 0, 1] }, () => false);

                    // Assert
                    expect(hit?.point[2]).toBeCloseTo(depth, 5);
                }
                shown.dispose();
            }
        });

        it("are met from within a room through the walls that are not drawn from there", () => {
            // Arrange
            const room = box("room", [0, 0, 0]);
            room.scaling.setAll(20);
            room.computeWorldMatrix(true);
            const chair = box("chair", [0, 0, 15]).createInstance("another chair");
            chair.position.set(3, 0, 15);
            chair.computeWorldMatrix(true);

            // Act
            const hits = [0, 3].map((x) => host.pick({ origin: [x, 0, 0], direction: [0, 0, 1] }, () => false)?.mesh.name);

            // Assert
            expect(hits).toEqual(["chair", "another chair"]);
        });

        it("are met at every thin instance, and stay as pickable as they were", () => {
            // Arrange
            headless.engine.getCaps().instancedArrays = true;
            const many = box("many", [0, 0, 0]);
            many.thinInstanceAdd([BABYLON.Matrix.Translation(-3, 0, 0), BABYLON.Matrix.Translation(3, 0, 0)]);
            many.thinInstanceRefreshBoundingInfo(true);

            // Act
            const hits = [-3, 0, 3].map((x) => host.pick({ origin: [x, 0, -5], direction: [0, 0, 1] }, () => false)?.mesh);

            // Assert
            expect(hits).toEqual([many, undefined, many]);
            expect(many.thinInstanceEnablePicking).toBe(false);
        });

        it("are measured where they stand", () => {
            // Arrange
            const first = box("first", [2, 0, 0]);
            const second = first.createInstance("second");
            second.position.set(0, 4, 0);

            // Act & Assert
            expect(host.bounds([first])).toEqual({ min: [1.5, -0.5, -0.5], max: [2.5, 0.5, 0.5] });
            expect(host.bounds([first, second])).toEqual({ min: [-0.5, -0.5, -0.5], max: [2.5, 4.5, 0.5] });
            expect(host.bounds([])).toBeUndefined();
        });
    });

    describe("the strokes", () => {
        it("on a surface show faintly behind objects, and other layers never hide", () => {
            // Act
            host.createStrokes("surface").show(buffers(3, 3));
            host.createStrokes("overlay").show(buffers(3, 3));

            // Assert
            expect(ownMeshes().map((mesh) => [materialOf(mesh).depthFunction, materialOf(mesh).alpha, mesh.alphaIndex])).toEqual([
                [0, 1, -100], [BABYLON.Constants.GREATER, 0.2, -100], [BABYLON.Constants.ALWAYS, 1, 500],
            ]);
            expect(ownMeshes().every((mesh) => materialOf(mesh).disableDepthWrite && materialOf(mesh).needAlphaBlendingForMesh(mesh))).toBe(true);
        });

        it("on a surface show behind objects with a reversed depth buffer too", () => {
            // Arrange
            headless.engine.useReverseDepthBuffer = true;

            // Act
            host.createStrokes("surface");

            // Assert
            expect(materialOf(ownMeshes()[1]).depthFunction).toBe(BABYLON.Constants.LESS);
        });

        it("send only what is in use, and take longer arrays when they grow", () => {
            // Arrange
            const strokes = host.createStrokes("front");
            const [mesh] = ownMeshes();
            const short = buffers(4, 6);
            strokes.show(short);
            const first = mesh!.geometry;
            const sent = vi.spyOn(headless.engine, "updateDynamicVertexBuffer");

            // Act
            strokes.show({ ...short, vertexCount: 8, indexCount: 12 });
            const lengths = sent.mock.calls.map(([, , , bytes]) => bytes! / 4);
            const kept = [mesh!.geometry === first, mesh!.subMeshes[0]!.indexCount];
            strokes.show(buffers(150, 300, 200));

            // Assert
            expect(lengths).toEqual([24, 32]);
            expect(kept).toEqual([true, 12]);
            expect(scene.geometries).not.toContain(first);
            expect(mesh!.getVerticesData(BABYLON.VertexBuffer.PositionKind)).toHaveLength(600);
            expect(mesh!.subMeshes[0]!.indexCount).toBe(300);
        });

        it("draw in every frame while there are any, and never count as part of the scene's size", () => {
            // Arrange
            box("model", [0, 0, 0]);
            const strokes = host.createStrokes("front");
            const [mesh] = ownMeshes();
            const filled = buffers(3, 3);
            filled.positions.fill(1000);

            // Act
            strokes.show(filled);
            scene.render();
            const drawn = scene.getActiveMeshes().data.includes(mesh!);
            const { min, max } = scene.getWorldExtends();
            strokes.show(buffers(0, 0));

            // Assert
            expect([drawn, mesh!.isVisible]).toEqual([true, false]);
            expect([min.asArray(), max.asArray()]).toEqual([[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]]);
        });
    });

    describe("a picture", () => {
        it("stands where it is put, sharp for the screen, and hides", () => {
            // Arrange
            const image = host.createImage();

            // Act
            image.paint(60, 20, () => undefined);
            image.place({ center: [1, 2, 3], across: [2, 0, 0], up: [0, 1, 0], alpha: 0.5, order: 14 });
            const [mesh] = ownMeshes();
            const corner = BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(0.5, 0.5, 0), mesh!.computeWorldMatrix(true));
            const shown = mesh!.isVisible;
            const { width } = materialOf(mesh).diffuseTexture!.getSize();
            image.hide();

            // Assert
            expect([width, materialOf(mesh).alpha, mesh!.alphaIndex]).toEqual([120, 0.5, 14]);
            expect(corner.asArray()).toEqual([2, 2.5, 3]);
            expect([shown, mesh!.isVisible]).toEqual([true, false]);
        });

        it("is never drawn blank while the shader for what is painted on it is made", () => {
            // Arrange
            const image = host.createImage();

            // Act
            image.paint(60, 20, () => undefined);

            // Assert
            expect(materialOf(ownMeshes()[0]).allowShaderHotSwapping).toBe(false);
        });

        it("keeps its texture until its size changes, and leaves nothing behind", () => {
            // Arrange
            const before = [scene.textures.length, scene.materials.length, scene.meshes.length];
            const image = host.createImage();
            image.paint(60, 20, () => undefined);
            const first = materialOf(ownMeshes()[0]).diffuseTexture;

            // Act
            image.paint(60, 20, () => undefined);
            const same = materialOf(ownMeshes()[0]).diffuseTexture === first;
            image.paint(80, 20, () => undefined);
            const count = scene.textures.length;
            image.dispose();

            // Assert
            expect([same, count]).toEqual([true, before[0]! + 1]);
            expect([scene.textures.length, scene.materials.length, scene.meshes.length]).toEqual(before);
        });
    });

    describe("a highlight", () => {
        const light = { rim: true, color: "#9be7ff", strength: 0.9, width: 0.01 };

        it("is a rim around the part, as wide as asked at any scale, that shows its back faces", () => {
            // Arrange
            const mesh = box("wheel", [1, 0, 0]);
            mesh.scaling.setAll(4);
            mesh.material = new BABYLON.StandardMaterial("turned", scene);
            mesh.material.sideOrientation = BABYLON.Material.ClockWiseSideOrientation;

            // Act
            host.highlight("wheels", [mesh], light);
            const [copy] = ownMeshes();
            const { minimumWorld, maximumWorld } = copy!.getBoundingInfo().boundingBox;

            // Assert
            expect(maximumWorld.x - minimumWorld.x).toBeCloseTo(4.02, 5);
            expect([materialOf(copy).backFaceCulling, materialOf(copy).cullBackFaces, copy!.sideOrientation]).toEqual([true, false, BABYLON.Material.ClockWiseSideOrientation]);
        });

        it("follows its part, is rebuilt only when needed, and goes away with a strength of 0", () => {
            // Arrange
            const mesh = box("wheel", [1, 0, 0]);
            host.highlight("wheels", [mesh], light);
            const [copy] = ownMeshes();

            // Act
            mesh.position.x = 2;
            host.highlight("wheels", [mesh], { ...light, width: 0.011 });
            const kept = ownMeshes()[0] === copy;
            const at = copy!.getAbsolutePosition().x;
            host.highlight("wheels", [mesh], { ...light, width: 0.02 });
            const rebuilt = ownMeshes()[0] !== copy;
            host.highlight("wheels", [], { ...light, strength: 0 });

            // Assert
            expect([kept, at, rebuilt]).toEqual([true, 2, true]);
            expect(ownMeshes()).toHaveLength(0);
        });

        it("covers instances and thin instances, and leaves the part's own geometry alone", () => {
            // Arrange
            headless.engine.getCaps().instancedArrays = true;
            const source = box("source", [0, 0, 0]);
            const instance = source.createInstance("instance");
            const many = box("many", [0, 0, 0]);
            many.thinInstanceAdd([BABYLON.Matrix.Translation(1, 0, 0), BABYLON.Matrix.Translation(2, 0, 0)]);
            const places = many.getVertexBuffer("world0");

            // Act
            host.highlight("all", [instance, many], { ...light, rim: false });
            const copies = ownMeshes();
            const made = [copies[0]!.geometry === source.geometry, copies[1]!.thinInstanceCount, copies[1]!.getTotalVertices()];
            const during = many.getVertexBuffer("world0");
            host.dispose();

            // Assert
            expect(made).toEqual([true, 2, 24]);
            expect(places).toBeTruthy();
            expect([during === places, many.getVertexBuffer("world0") === places]).toEqual([true, true]);
            expect(source.geometry?.isDisposed()).toBe(false);
            expect(source.getTotalVertices()).toBe(24);
        });
    });

    describe("a highlight of an unusual part", () => {
        const light = { rim: true, color: "#9be7ff", strength: 0.9, width: 0.01 };
        const widthOf = (mesh: BABYLON.Mesh): number => {
            const { minimum, maximum } = mesh.getBoundingInfo();
            return maximum.x - minimum.x;
        };
        const morphed = (name: string): [mesh: BABYLON.Mesh, target: BABYLON.MorphTarget] => {
            const mesh = box(name, [0, 0, 0]);
            const wide = mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind)!.map((value, index) => (index % 3 === 0 ? value * 3 : value));
            const target = new BABYLON.MorphTarget("wide", 1, scene);
            target.setPositions(wide);
            mesh.morphTargetManager = new BABYLON.MorphTargetManager(scene);
            mesh.morphTargetManager.addTarget(target);
            return [mesh, target];
        };

        it("has a rim around the shape it is morphed to, and follows it", () => {
            // Arrange
            const [mesh, target] = morphed("balloon");

            // Act
            host.highlight("all", [mesh], light);
            const wide = widthOf(ownMeshes()[0]!);
            target.influence = 0.5;
            host.highlight("all", [mesh], light);

            // Assert
            expect(wide).toBeCloseTo(3.02);
            expect(widthOf(ownMeshes()[0]!)).toBeCloseTo(2.02);
        });

        it("moves with its bones and its morphs", () => {
            // Arrange
            const [mesh] = morphed("figure");
            mesh.skeleton = new BABYLON.Skeleton("bones", "bones", scene);
            mesh.setVerticesData(BABYLON.VertexBuffer.MatricesIndicesKind, new Float32Array(96));
            mesh.setVerticesData(BABYLON.VertexBuffer.MatricesWeightsKind, new Float32Array(96).fill(0.25));

            // Act
            host.highlight("rim", [mesh], light);
            host.highlight("fill", [mesh], { ...light, rim: false });
            const [rim, fill] = ownMeshes();

            // Assert
            expect([rim!.skeleton, fill!.skeleton]).toEqual([mesh.skeleton, mesh.skeleton]);
            expect(rim!.isVerticesDataPresent(BABYLON.VertexBuffer.MatricesWeightsKind)).toBe(true);
            expect(fill!.morphTargetManager).toBe(mesh.morphTargetManager);
        });

        it("has a rim as wide as asked around thin instances of any size", () => {
            // Arrange
            headless.engine.getCaps().instancedArrays = true;
            const many = box("many", [0, 0, 0]);
            many.thinInstanceAdd([BABYLON.Matrix.Scaling(0.01, 0.01, 0.01)]);

            // Act
            host.highlight("all", [many], light);

            // Assert
            const positions = ownMeshes()[0]!.getVerticesData(BABYLON.VertexBuffer.PositionKind)!;
            expect((Math.max(...positions) - 0.5) * 0.01).toBeCloseTo(0.01, 5);
        });

        it("is left out where there are no normals, and survives the part going away", () => {
            // Arrange
            const flat = new BABYLON.Mesh("flat", scene);
            flat.setVerticesData(BABYLON.VertexBuffer.PositionKind, [0, 0, 0, 1, 0, 0, 0, 1, 0]);
            flat.setIndices([0, 1, 2]);
            const gone = box("gone", [0, 0, 0]);
            host.highlight("all", [flat, gone], light);
            const visible = ownMeshes().map((mesh) => mesh.isVisible);

            // Act
            gone.dispose();
            host.highlight("all", [flat, gone], light);

            // Assert
            expect(visible).toEqual([false, true]);
            expect(ownMeshes()).toHaveLength(1);
        });
    });

    describe("the frames", () => {
        it("draw the controls over everything of the scene, see-through things included", () => {
            // Arrange
            const glass = box("glass", [0, 0, 0]);
            glass.material = new BABYLON.StandardMaterial("glass", scene);
            glass.material.alpha = 0.5;
            host.createStrokes("overlay").show(buffers(3, 3));
            host.createStrokes("front").show(buffers(3, 3));
            const image = host.createImage();
            image.paint(10, 10, () => undefined);
            image.place({ center: [0, 0, 0], across: [1, 0, 0], up: [0, 1, 0], alpha: 1, order: 14 });
            const order: string[] = [];
            for (const mesh of [glass, ...ownMeshes()]) {
                mesh.material!.isReadyForSubMesh = () => true;
                mesh.onBeforeRenderObservable.add(() => { order.push(mesh.name); });
            }

            // Act
            scene.render();

            // Assert
            expect(order).toEqual(["glass", "scene controls front", "scene controls picture", "scene controls overlay"]);
            expect(scene.getAutoClearDepthStencilSetup(4)).toMatchObject({ autoClear: false });
        });

        it("show the controls to the camera they were made for alone", () => {
            // Arrange
            const camera = scene.activeCamera!;
            const minimap = new BABYLON.FreeCamera("minimap", new BABYLON.Vector3(0, 10, 0), scene);
            const other = newHost({ camera });
            const stop = other.onFrame(() => undefined);
            other.createStrokes("front").show(buffers(3, 3));
            const [mesh] = ownMeshes();
            const seen: [string, boolean][] = [];
            scene.onAfterCameraRenderObservable.add(({ name }) => { seen.push([name, scene.getActiveMeshes().data.slice(0, scene.getActiveMeshes().length).includes(mesh!)]); });

            // Act
            scene.activeCameras = [camera, minimap];
            scene.render();
            stop();

            // Assert
            expect(seen).toEqual([[camera.name, true], ["minimap", false]]);
        });

        it("know nothing of the controls another set has drawn", () => {
            // Arrange
            scene.clearColor = new BABYLON.Color4(1, 1, 1, 1);
            const mesh = box("part", [0, 0, 0]);
            const other = newHost();
            const image = other.createImage();
            image.paint(10, 10, () => undefined);
            image.place({ center: [0, 0, -2], across: [4, 0, 0], up: [0, 4, 0], alpha: 1, order: 0 });

            // Act & Assert
            expect(host.meshes()).toEqual([mesh]);
            expect(host.backdrop()).toBe("#FFFFFF");
            expect(host.pick({ origin: [0, 0, -5], direction: [0, 0, 1] }, () => false)?.mesh).toBe(mesh);
        });

        it("tell the color behind the scene", () => {
            // Arrange
            scene.clearColor = new BABYLON.Color4(1, 1, 1, 1);
            const painted = host.backdrop();
            scene.clearColor = new BABYLON.Color4(0, 0, 0, 0);
            const clear = host.backdrop();

            // Act
            box("sky", [0, 0, 0]).infiniteDistance = true;

            // Assert
            expect([painted, clear, host.backdrop()]).toEqual(["#FFFFFF", "transparent", undefined]);
        });

        it("are drawn on until they are ended", () => {
            // Arrange
            const draw = vi.fn();
            const stop = host.onFrame(draw);

            // Act
            scene.render();
            stop();
            scene.render();

            // Assert
            expect(draw).toHaveBeenCalledTimes(1);
        });

        it("keep our colors as they are when the scene changes its own afterwards", () => {
            // Arrange
            host.createStrokes("front");
            const { imageProcessingConfiguration: ours } = materialOf(ownMeshes()[0]);
            host.onFrame(() => undefined);
            scene.imageProcessingConfiguration.toneMappingEnabled = true;
            scene.imageProcessingConfiguration.exposure = 2;
            const plain = [ours.isEnabled, ours.applyByPostProcess, host.mixesLight(), materialOf(ownMeshes()[0]).emissiveColor.r];

            // Act
            scene.imageProcessingConfiguration.applyByPostProcess = true;
            scene.render();

            // Assert
            expect(plain).toEqual([false, false, false, 1]);
            const { r } = materialOf(ownMeshes()[0]).emissiveColor;
            expect(host.mixesLight()).toBe(true);
            expect(r ** 2.2).toBeCloseTo(0.75);
            expect([ours.isEnabled, ours.applyByPostProcess, ours.toneMappingEnabled]).toEqual([true, true, false]);
        });

        it("keep the color of a highlight as it is too, when the picture is toned afterwards", () => {
            // Arrange
            const mesh = box("wheel", [1, 0, 0]);
            host.onFrame(() => { host.highlight("wheels", [mesh], { rim: false, color: "#ffffff", strength: 0.9, width: 0.01 }); });
            scene.imageProcessingConfiguration.toneMappingEnabled = true;
            scene.imageProcessingConfiguration.exposure = 2;

            // Act
            const seen = [false, true].map((later) => {
                scene.imageProcessingConfiguration.applyByPostProcess = later;
                scene.render();
                return materialOf(ownMeshes()[0]).emissiveColor.r ** 2.2;
            });

            // Assert
            expect(seen[0]).toBeCloseTo(1);
            expect(seen[1]).toBeCloseTo(0.75);
        });

        it("keep the controls whole where the scene is cut, and cut a highlight with its part", () => {
            // Arrange
            const mesh = box("wheel", [1, 0, 0]);
            host.createStrokes("surface");
            host.createImage();
            host.highlight("wheels", [mesh], { rim: true, color: "#ffffff", strength: 0.9, width: 0.01 });
            host.onFrame(() => undefined);
            const [front, behind, picture, shell] = ownMeshes().map(materialOf) as [BABYLON.StandardMaterial, BABYLON.StandardMaterial, BABYLON.StandardMaterial, BABYLON.StandardMaterial];
            const cutting = new BABYLON.Plane(1, 0, 0, 0);
            scene.clipPlane = cutting;
            scene.clipPlane4 = cutting;

            // Act
            scene.render();
            const planes = [front, behind, picture].map(({ clipPlane, clipPlane2, clipPlane4 }) => [clipPlane, clipPlane2, clipPlane4]);
            const highlightHasOwn = [shell.clipPlane, shell.clipPlane4].some(Boolean);
            scene.clipPlane = null;
            scene.render();

            // Assert
            for (const [first, second, fourth] of planes) {
                expect(first!.signedDistanceTo(new BABYLON.Vector3(500, 500, 500))).toBeLessThan(0);
                expect(fourth!.signedDistanceTo(new BABYLON.Vector3(-500, -500, -500))).toBeLessThan(0);
                expect(second).toBeNull();
            }
            expect(highlightHasOwn).toBe(false);
            expect([front.clipPlane, picture.clipPlane]).toEqual([null, null]);
        });

        it("keep our strokes out of a glow, whichever came first", () => {
            // Arrange
            const early = new BABYLON.GlowLayer("early", scene);
            host.createStrokes("front");
            host.onFrame(() => undefined);
            const late = new BABYLON.GlowLayer("late", scene);

            // Act
            scene.render();
            const [mesh] = ownMeshes();

            // Assert
            expect([early, late].map((layer) => layer.hasMesh(mesh!))).toEqual([false, false]);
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
            expect(() => new BitByBitBase().sceneControls.create({ values })).toThrow("There is no scene yet.");
        });

        it("ends its controls with the scene", () => {
            // Arrange
            const bitbybit = new BitByBitBase();
            const other = new BABYLON.Scene(scene.getEngine());
            other.activeCamera = new BABYLON.ArcRotateCamera("other", 0, 1, 5, BABYLON.Vector3.Zero(), other);
            bitbybit.context.scene = other;
            const store = bitbybit.sceneControls.createValues({ values: { width: { value: 100, min: 50, max: 200 } } });
            const controls = bitbybit.sceneControls.create({ values: store });
            const early = bitbybit.sceneControls.create({ values: store });
            early.dispose();
            const [ended, again] = [vi.spyOn(controls, "dispose"), vi.spyOn(early, "dispose")];

            // Act
            other.dispose();

            // Assert
            expect([ended.mock.calls.length, again.mock.calls.length]).toEqual([1, 0]);
        });

        it("ends its controls when the scene is cleared", () => {
            // Arrange
            const bitbybit = new BitByBitBase();
            bitbybit.context.scene = scene;
            const store = bitbybit.sceneControls.createValues({ values: { width: { value: 100, min: 50, max: 200 } } });
            const controls = bitbybit.sceneControls.create({ values: store });
            const early = bitbybit.sceneControls.create({ values: store });
            early.dispose();
            const ended = vi.spyOn(controls, "dispose");
            const again = vi.spyOn(early, "dispose");

            // Act
            bitbybit.babylon.scene.clearAllDrawn();
            bitbybit.babylon.scene.clearAllDrawn();

            // Assert
            expect([ended.mock.calls.length, again.mock.calls.length]).toEqual([1, 0]);
            expect(ownMeshes()).toHaveLength(0);
        });

        it("changes a value by dragging a rail in the scene, and cleans up after itself", () => {
            // Arrange
            const camera = scene.activeCamera as BABYLON.ArcRotateCamera;
            camera.setPosition(new BABYLON.Vector3(0, 0, -5));
            const before = [scene.meshes.length, scene.materials.length, scene.textures.length, scene.geometries.length];
            const bitbybit = new BitByBitBase();
            bitbybit.context.scene = scene;
            const changes = vi.fn();
            const store = bitbybit.sceneControls.createValues({ values: { width: { value: 100, min: 50, max: 200, unit: "cm" } }, onChange: changes });
            const controls = bitbybit.sceneControls.create({ values: store, reducedMotion: true });
            controls.add({ kind: "rail", value: "width", update: "live", place: { from: [0, 0, 0], direction: [1, 0, 0], scale: 0.01 } });
            const pixel = (value: number): [number, number] => {
                const { x, y } = BABYLON.Vector3.Project(new BABYLON.Vector3(value * 0.01, 0, 0), BABYLON.Matrix.Identity(), scene.getTransformMatrix(), new BABYLON.Viewport(0, 0, WIDTH, HEIGHT));
                return [x, y];
            };
            scene.render();

            // Act
            pointer("pointermove", ...pixel(100), 0);
            scene.render();
            pointer("pointerdown", ...pixel(100), 1);
            pointer("pointermove", ...pixel(150), 1);
            scene.render();
            pointer("pointerup", ...pixel(150), 0);

            // Assert
            expect(store.get("width")).toBe(150);
            expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ changes: { width: 150 }, final: true }));
            controls.dispose();
            expect([scene.meshes.length, scene.materials.length, scene.textures.length, scene.geometries.length]).toEqual(before);
        });
    });
});
