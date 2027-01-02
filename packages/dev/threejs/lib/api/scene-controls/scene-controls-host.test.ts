import type { SceneStrokeBuffers } from "@bitbybit-dev/core";
import { SceneView } from "@bitbybit-dev/core/lib/api/scene-controls/scene-view";
import * as fc from "fast-check";
import * as THREEJS from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BitByBitBase } from "../bitbybit-base";
import type { ThreeJSSceneControlsOptions } from "../inputs";
import { ThreeJSSceneControlsHost } from "./scene-controls-host";

type Vec3 = [number, number, number];

const WIDTH = 800;
const HEIGHT = 600;
const near = fc.double({ min: -2, max: 2, noNaN: true });
const values = { describe: () => undefined, preview: () => undefined, commit: () => undefined, cancel: () => undefined, subscribe: () => () => undefined };

const newCanvas = (): HTMLCanvasElement => {
    const canvas = document.createElement("canvas");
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

describe("the three.js scene behind the controls", () => {
    let scene: THREEJS.Scene;
    let camera: THREEJS.PerspectiveCamera;
    let canvas: HTMLCanvasElement;
    let host: ThreeJSSceneControlsHost;
    let root: THREEJS.Object3D;
    const renderer = { getClearAlpha: () => 0, getClearColor: (target: THREEJS.Color) => target.set("#ffffff"), toneMapping: THREEJS.ACESFilmicToneMapping as THREEJS.ToneMapping, toneMappingExposure: 2, xr: { isPresenting: false, getCamera: () => new THREEJS.ArrayCamera() } };

    const newHost = (change: Partial<ThreeJSSceneControlsOptions> = {}): ThreeJSSceneControlsHost => new ThreeJSSceneControlsHost(scene, { values, camera, canvas, ...change });
    const render = (through: THREEJS.Camera = camera, into: object | null = null): void => {
        scene.updateMatrixWorld();
        through.updateMatrixWorld();
        scene.onBeforeRender(renderer as never, scene, through, into as never, null as never, null as never);
    };
    const finish = (): void => { scene.onAfterRender(renderer as never, scene, camera, null as never, null as never, null as never); };
    const box = (name: string, at: Vec3, material: THREEJS.Material = new THREEJS.MeshBasicMaterial()): THREEJS.Mesh => {
        const mesh = new THREEJS.Mesh(new THREEJS.BoxGeometry(1, 1, 1), material);
        mesh.name = name;
        mesh.position.set(...at);
        scene.add(mesh);
        mesh.updateMatrixWorld();
        return mesh;
    };
    const rootDrawn = (): THREEJS.Object3D => {
        const stop = host.onFrame(() => undefined);
        render();
        const drawn = scene.getObjectByName("scene controls")!;
        finish();
        stop();
        return drawn;
    };
    const ownMeshes = (): THREEJS.Mesh[] => {
        const found: THREEJS.Mesh[] = [];
        root.traverse((object) => {
            if (object instanceof THREEJS.Mesh) {
                found.push(object);
            }
        });
        return found;
    };

    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(fakePen);
        scene = new THREEJS.Scene();
        camera = new THREEJS.PerspectiveCamera(40, WIDTH / HEIGHT, 0.1, 100);
        camera.position.set(0, 0, 5);
        camera.lookAt(0, 0, 0);
        canvas = newCanvas();
        host = newHost();
        root = rootDrawn();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = "";
    });

    describe("the camera", () => {
        const cameras: [string, () => THREEJS.PerspectiveCamera | THREEJS.OrthographicCamera][] = [
            ["with perspective", () => camera],
            ["zoomed in", () => {
                camera.zoom = 2.5;
                camera.updateProjectionMatrix();
                return camera;
            }],
            ["with its view shifted for a panel", () => {
                camera.setViewOffset(WIDTH, HEIGHT, 150, -40, WIDTH, HEIGHT);
                return camera;
            }],
            ["without perspective", () => new THREEJS.OrthographicCamera(-4, 4, 3, -3, 0.1, 100)],
            ["without perspective and off its middle", () => new THREEJS.OrthographicCamera(-2, 6, 5, -1, 0.1, 100)],
        ];

        it.each(cameras)("%s puts every point where three.js draws it", (_, make) => {
            // Arrange
            const through = make();
            const rig = new THREEJS.Group();
            rig.position.set(1, 0.5, 0);
            rig.rotation.y = 0.3;
            rig.scale.setScalar(1.5);
            rig.add(through);
            scene.add(rig);
            through.position.set(2, 3, 6);
            through.lookAt(0, 0, 0);
            const view = new SceneView();
            view.pose = newHost({ camera: through }).camera();
            const raycaster = new THREEJS.Raycaster();

            fc.assert(fc.property(near, near, near, (x, y, z) => {
                // Act
                const seen = view.project([x, y, z]);
                const drawn = new THREEJS.Vector3(x, y, z).project(through);
                raycaster.setFromCamera(new THREEJS.Vector2(drawn.x, drawn.y), through);
                const { direction } = view.ray(seen.x, seen.y);

                // Assert
                expect(seen.x).toBeCloseTo((drawn.x + 1) / 2 * WIDTH, 4);
                expect(seen.y).toBeCloseTo((1 - drawn.y) / 2 * HEIGHT, 4);
                expect(raycaster.ray.direction.distanceTo(new THREEJS.Vector3(...direction))).toBeLessThan(1e-6);
            }));
        });

        it("flies with OrbitControls, which then turn around the new point", () => {
            // Arrange
            const orbit = new OrbitControls(camera, canvas);
            const flying = newHost({ orbit });

            // Act
            flying.moveCamera({ eye: [3, 1, 2], target: [1, 0, 0] });
            orbit.update();
            const { eye, target, forward } = flying.camera();

            // Assert
            eye.forEach((value, axis) => { expect(value).toBeCloseTo([3, 1, 2][axis]!); });
            expect(target).toEqual([1, 0, 0]);
            expect(forward[0]).toBeCloseTo(-2 / 3);
        });

        it("flies with OrbitControls to where it was sent when it rides on something else", () => {
            // Arrange
            const rig = new THREEJS.Group();
            rig.position.set(0, 2, 0);
            rig.add(camera);
            const flying = newHost({ orbit: new OrbitControls(camera, canvas) });

            // Act
            flying.moveCamera({ eye: [3, 1, 2], target: [1, 0, 0] });

            // Assert
            flying.camera().eye.forEach((value, axis) => { expect(value).toBeCloseTo([3, 1, 2][axis]!); });
        });

        it("flies with the orbit camera of this library, and with none at all", () => {
            // Arrange
            const bitbybit = new BitByBitBase();
            bitbybit.context.scene = scene;
            const orbit = bitbybit.three.camera.orbitCamera.create({ pivotPoint: [0, 0, 0], distance: 5, domElement: canvas });
            const rig = new THREEJS.Group();
            rig.position.set(0, 2, 0);
            rig.add(camera);

            for (const flying of [newHost({ orbit, camera: orbit.camera }), newHost()]) {
                // Act
                flying.moveCamera({ eye: [3, 1, 2], target: [1, 0, 0] });
                orbit.update(1 / 60);
                const { eye, forward } = flying.camera();

                // Assert
                eye.forEach((value, axis) => { expect(value).toBeCloseTo([3, 1, 2][axis]!); });
                expect(forward[0]).toBeCloseTo(-2 / 3);
            }
            orbit.destroy();
        });
    });

    describe("the meshes", () => {
        it("are the visible ones the camera sees, without edges and without our own", () => {
            // Arrange
            const seen = box("seen", [0, 0, 0]);
            box("hidden", [0, 0, 0]).visible = false;
            box("elsewhere", [0, 0, 0]).layers.set(3);
            scene.add(new LineSegments2(new LineSegmentsGeometry().setPositions([0, 0, 0, 1, 0, 0])));
            host.createStrokes("front").show(buffers(3, 3));

            // Act & Assert
            expect(host.meshes()).toEqual([seen]);
        });

        it("never include the controls of another set", () => {
            // Arrange
            const seen = box("seen", [0, 0, 0]);
            const other = newHost();
            other.onFrame(() => undefined);
            other.createStrokes("front").show(buffers(3, 3));
            render();

            // Act & Assert
            expect(host.meshes()).toEqual([seen]);
        });

        it("are met where they stand, even when the application does not let them be picked", () => {
            // Arrange
            box("far", [0, 0, -3]);
            const front = box("front", [0, 0, 1]);

            // Act
            const hit = host.pick({ origin: [0, 0, 5], direction: [0, 0, -1] }, () => false);

            // Assert
            expect(hit?.mesh).toBe(front);
            expect(hit?.point).toEqual([0, 0, 1.5]);
            expect(host.pick({ origin: [0, 0, 5], direction: [0, 1, 0] }, () => true)).toBeUndefined();
        });

        it.each([
            ["glass", new THREEJS.MeshPhysicalMaterial({ transmission: 1 })],
            ["a faint cover", new THREEJS.MeshBasicMaterial({ transparent: true, opacity: 0.2 })],
            ["a floor that shows only shadows", new THREEJS.ShadowMaterial()],
            ["a mesh that writes no color", new THREEJS.MeshBasicMaterial({ colorWrite: false })],
        ])("behind %s are met through it, unless it is wanted itself", (_, material) => {
            // Arrange
            const cover = box("cover", [0, 0, 2], material);
            const inside = box("inside", [0, 0, 0]);
            const ray = { origin: [0, 0, 5] as Vec3, direction: [0, 0, -1] as Vec3 };

            // Act & Assert
            expect(host.pick(ray, () => false)?.mesh).toBe(inside);
            expect(host.pick(ray, (mesh) => mesh === cover)?.mesh).toBe(cover);
        });

        it("are measured where they stand, with every copy of an instanced mesh", () => {
            // Arrange
            const single = box("single", [2, 0, 0]);
            const copies = new THREEJS.InstancedMesh(new THREEJS.BoxGeometry(1, 1, 1), new THREEJS.MeshBasicMaterial(), 2);
            copies.setMatrixAt(0, new THREEJS.Matrix4().makeTranslation(0, 4, 0));
            copies.setMatrixAt(1, new THREEJS.Matrix4().makeTranslation(0, -4, 0));
            scene.add(copies);

            // Act & Assert
            expect(host.bounds([single])).toEqual({ min: [1.5, -0.5, -0.5], max: [2.5, 0.5, 0.5] });
            expect(host.bounds([single, copies])).toEqual({ min: [-0.5, -4.5, -0.5], max: [2.5, 4.5, 0.5] });
            expect(host.bounds([])).toBeUndefined();
        });
    });

    describe("the size of meshes that move by themselves", () => {
        const twoCopies = (reach: number): THREEJS.InstancedMesh => {
            const copies = new THREEJS.InstancedMesh(new THREEJS.BoxGeometry(1, 1, 1), new THREEJS.MeshBasicMaterial(), 2);
            copies.setMatrixAt(0, new THREEJS.Matrix4().makeTranslation(0, reach, 0));
            copies.setMatrixAt(1, new THREEJS.Matrix4().makeTranslation(0, -reach, 0));
            scene.add(copies);
            return copies;
        };

        it("follows copies that were moved, and leaves the box of the application as it was", () => {
            // Arrange
            const copies = twoCopies(4);
            copies.computeBoundingBox();
            const theirs = copies.boundingBox;
            const measure = vi.spyOn(copies, "computeBoundingBox");

            // Act
            const before = host.bounds([copies])?.max[1];
            host.bounds([copies]);
            const measured = measure.mock.calls.length;
            copies.setMatrixAt(0, new THREEJS.Matrix4().makeTranslation(0, 9, 0));
            copies.instanceMatrix.needsUpdate = true;
            const after = host.bounds([copies])?.max[1];

            // Assert
            expect([before, measured, after]).toEqual([4.5, 1, 9.5]);
            expect(copies.boundingBox).toBe(theirs);
            expect(theirs!.max.y).toBe(4.5);
        });

        it("follows a bent mesh and a batch, measured only now and then", () => {
            // Arrange
            const bone = new THREEJS.Bone();
            const bent = new THREEJS.SkinnedMesh(new THREEJS.BoxGeometry(1, 1, 1), new THREEJS.MeshBasicMaterial());
            const { count } = bent.geometry.getAttribute("position");
            bent.geometry.setAttribute("skinIndex", new THREEJS.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
            bent.geometry.setAttribute("skinWeight", new THREEJS.Float32BufferAttribute(Array.from({ length: count * 4 }, (_, index) => (index % 4 === 0 ? 1 : 0)), 4));
            bent.add(bone);
            bent.bind(new THREEJS.Skeleton([bone]));
            const batch = new THREEJS.BatchedMesh(1, 24, 36, new THREEJS.MeshBasicMaterial());
            const placed = batch.addInstance(batch.addGeometry(new THREEJS.BoxGeometry(1, 1, 1)));
            scene.add(bent, batch);
            const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
            const highest = (): (number | undefined)[] => [host.bounds([bent])?.max[1], host.bounds([batch])?.max[1]];
            const first = highest();

            // Act
            bone.position.y = 2;
            scene.updateMatrixWorld();
            batch.setMatrixAt(placed, new THREEJS.Matrix4().makeTranslation(0, 3, 0));
            clock.mockReturnValue(1100);
            const soon = highest();
            clock.mockReturnValue(1500);

            // Assert
            expect([first, soon, highest()]).toEqual([[0.5, 0.5], [0.5, 0.5], [2.5, 3.5]]);
            expect([bent.boundingBox, batch.boundingBox]).toEqual([null, null]);
        });
    });

    describe("the strokes", () => {
        it("on a surface show faintly behind objects, and other layers never hide", () => {
            // Act
            host.createStrokes("surface").show(buffers(3, 3));
            host.createStrokes("overlay").show(buffers(3, 3));
            const materials = ownMeshes().map(({ material }) => material as THREEJS.MeshBasicMaterial);

            // Assert
            expect(materials.map(({ depthTest, depthFunc, opacity }) => [depthTest, depthFunc === THREEJS.GreaterDepth, opacity])).toEqual([[true, false, 1], [true, true, 0.2], [false, false, 1]]);
            expect(materials.every(({ toneMapped, depthWrite }) => !toneMapped && !depthWrite)).toBe(true);
        });

        it("send only what is in use, take longer arrays when they grow, and free the ones before", () => {
            // Arrange
            const strokes = host.createStrokes("front");
            const [mesh] = ownMeshes();
            const short = buffers(4, 6);
            strokes.show(short);
            const first = mesh!.geometry;
            const freed = vi.fn();
            first.addEventListener("dispose", freed);

            // Act
            strokes.show({ ...short, vertexCount: 8, indexCount: 12 });
            const sent = first.getAttribute("position") as THREEJS.BufferAttribute;
            const kept = [mesh!.geometry === first, sent.updateRanges, first.drawRange.count];
            strokes.show(buffers(150, 300, 200));

            // Assert
            expect(kept).toEqual([true, [{ start: 0, count: 24 }], 12]);
            expect(freed).toHaveBeenCalledTimes(1);
            expect(mesh!.geometry.drawRange.count).toBe(300);
        });

        it("are not drawn while there are none, and never count as part of the scene's size", () => {
            // Arrange
            const strokes = host.createStrokes("front");
            const [mesh] = ownMeshes();

            // Act
            const filled = buffers(3, 3);
            filled.positions.fill(1000);
            strokes.show(filled);
            const shown = mesh!.visible;
            box("model", [0, 0, 0]);
            const size = new THREEJS.Box3().setFromObject(scene).getSize(new THREEJS.Vector3());
            strokes.show(buffers(0, 0));

            // Assert
            expect([shown, mesh!.visible]).toEqual([true, false]);
            expect(size.toArray()).toEqual([1, 1, 1]);
        });
    });

    describe("a picture", () => {
        it("stands where it is put, sharp for the screen, and hides", () => {
            // Arrange
            const image = host.createImage();
            const draw = vi.fn();

            // Act
            image.paint(60, 20, draw);
            image.place({ center: [1, 2, 3], across: [2, 0, 0], up: [0, 1, 0], alpha: 0.5, order: 14 });
            const [mesh] = ownMeshes();
            const { map, opacity } = mesh!.material as THREEJS.MeshBasicMaterial;
            const corner = new THREEJS.Vector3(0.5, 0.5, 0).applyMatrix4(mesh!.matrixWorld);
            const shown = mesh!.visible;
            image.hide();

            // Assert
            expect(draw).toHaveBeenCalledTimes(1);
            expect([(map!.image as HTMLCanvasElement).width, map!.colorSpace, opacity, mesh!.renderOrder]).toEqual([120, "srgb", 0.5, 1014]);
            expect(corner.toArray()).toEqual([2, 2.5, 3]);
            expect([shown, mesh!.visible]).toEqual([true, false]);
        });

        it("keeps its texture until its size changes, and frees it in the end", () => {
            // Arrange
            const image = host.createImage();
            image.paint(60, 20, () => undefined);
            const material = ownMeshes()[0]!.material as THREEJS.MeshBasicMaterial;
            const first = material.map!;
            const freed = vi.fn();
            first.addEventListener("dispose", freed);

            // Act
            image.paint(60, 20, () => undefined);
            const same = material.map === first;
            image.paint(80, 20, () => undefined);
            const freedOnce = freed.mock.calls.length;
            image.dispose();

            // Assert
            expect([same, freedOnce]).toEqual([true, 1]);
            expect(ownMeshes()).toHaveLength(0);
        });
    });

    describe("a highlight", () => {
        const light = { rim: true, color: "#9be7ff", strength: 0.9, width: 0.01 };

        it("is a rim around the part, as wide as asked at any scale", () => {
            // Arrange
            const mesh = box("wheel", [1, 0, 0]);
            mesh.scale.setScalar(4);
            mesh.updateMatrixWorld();

            // Act
            host.highlight("wheels", [mesh], light);
            const [copy] = ownMeshes();
            copy!.geometry.computeBoundingBox();
            const size = copy!.geometry.boundingBox!.clone().applyMatrix4(copy!.matrixWorld).getSize(new THREEJS.Vector3());

            // Assert
            expect(size.x).toBeCloseTo(4.02, 5);
            expect((copy!.material as THREEJS.MeshBasicMaterial).side).toBe(THREEJS.BackSide);
        });

        it("is as wide as asked around copies of another size too", () => {
            // Arrange
            const copies = new THREEJS.InstancedMesh(new THREEJS.BoxGeometry(1, 1, 1), new THREEJS.MeshBasicMaterial(), 2);
            copies.setMatrixAt(0, new THREEJS.Matrix4().makeScale(0.5, 0.5, 0.5));
            copies.setMatrixAt(1, new THREEJS.Matrix4().makeScale(10, 10, 10));
            scene.add(copies);

            // Act
            host.highlight("bolts", [copies], light);
            const [copy] = ownMeshes();
            copy!.geometry.computeBoundingBox();

            // Assert
            expect(copy!.geometry.boundingBox!.max.x * 10).toBeCloseTo(5.01, 5);
        });

        it("lies around the shape a morph gives the part, and is made anew when that changes", () => {
            // Arrange
            const mesh = box("cushion", [0, 0, 0]);
            const wide = mesh.geometry.getAttribute("position").clone();
            wide.applyMatrix4(new THREEJS.Matrix4().makeScale(3, 1, 1));
            mesh.geometry.morphAttributes["position"] = [wide];
            mesh.updateMorphTargets();
            const reach = (influence: number): number => {
                mesh.morphTargetInfluences![0] = influence;
                host.highlight("cushion", [mesh], light);
                const [{ geometry }] = ownMeshes() as [THREEJS.Mesh];
                geometry.computeBoundingBox();
                return geometry.boundingBox!.max.x;
            };

            // Act
            const reaches = [reach(0), reach(0.5), reach(1)];

            // Assert
            [0.51, 1.01, 1.51].forEach((wanted, index) => { expect(reaches[index]).toBeCloseTo(wanted, 5); });
        });

        it("follows its part, is rebuilt only when needed, and goes away with a strength of 0", () => {
            // Arrange
            const mesh = box("wheel", [1, 0, 0]);
            host.highlight("wheels", [mesh], light);
            const [copy] = ownMeshes();

            // Act
            mesh.position.x = 2;
            host.highlight("wheels", [mesh], { ...light, width: 0.011, strength: 0.4 });
            const kept = ownMeshes()[0] === copy;
            const at = new THREEJS.Vector3().setFromMatrixPosition(copy!.matrixWorld).x;
            host.highlight("wheels", [mesh], { ...light, width: 0.02 });
            const rebuilt = ownMeshes()[0] !== copy;
            host.highlight("wheels", [], { ...light, strength: 0 });

            // Assert
            expect([kept, at, rebuilt]).toEqual([true, 2, true]);
            expect(ownMeshes()).toHaveLength(0);
        });

        it("covers copies and bones as the part has them, and leaves the part's own geometry alone", () => {
            // Arrange
            const copies = new THREEJS.InstancedMesh(new THREEJS.BoxGeometry(1, 1, 1), new THREEJS.MeshBasicMaterial(), 3);
            const bone = new THREEJS.Bone();
            const bent = new THREEJS.SkinnedMesh(new THREEJS.BoxGeometry(1, 1, 1), new THREEJS.MeshBasicMaterial());
            bent.add(bone);
            bent.bind(new THREEJS.Skeleton([bone]));
            scene.add(copies, bent);
            const freed = vi.fn();
            copies.geometry.addEventListener("dispose", freed);

            // Act
            host.highlight("all", [copies, bent], { ...light, rim: false });
            const [first, second] = ownMeshes() as [THREEJS.InstancedMesh, THREEJS.SkinnedMesh];
            const made = [first.count, first.instanceMatrix.array === copies.instanceMatrix.array, first.geometry === copies.geometry, second.skeleton === bent.skeleton];
            host.dispose();

            // Assert
            expect(made).toEqual([3, true, true, true]);
            expect(freed).not.toHaveBeenCalled();
        });

        it("sends copies that moved to its own buffer, which it frees without touching the one of the part", () => {
            // Arrange
            const copies = new THREEJS.InstancedMesh(new THREEJS.BoxGeometry(1, 1, 1), new THREEJS.MeshBasicMaterial(), 1);
            scene.add(copies);
            const filled = { ...light, rim: false };
            host.highlight("bolts", [copies], filled);
            const [copy] = ownMeshes() as [THREEJS.InstancedMesh];
            const [ours, theirs] = [vi.fn(), vi.fn()];
            copy.addEventListener("dispose", ours);
            copies.addEventListener("dispose", theirs);

            // Act
            const shared = copy.instanceMatrix === copies.instanceMatrix;
            copies.instanceMatrix.needsUpdate = true;
            host.highlight("bolts", [copies], filled);
            const versions = [copy.instanceMatrix.version, copies.instanceMatrix.version];
            copies.instanceMatrix = new THREEJS.InstancedBufferAttribute(new Float32Array(32), 16);
            host.highlight("bolts", [copies], filled);
            const [grown] = ownMeshes() as [THREEJS.InstancedMesh];

            // Assert
            expect([shared, versions]).toEqual([false, [1, 1]]);
            expect(grown.instanceMatrix.array).toBe(copies.instanceMatrix.array);
            expect(ours).toHaveBeenCalledTimes(1);
            expect(theirs).not.toHaveBeenCalled();
        });
    });

    describe("the frames", () => {
        it("tell the color behind the scene", () => {
            // Arrange
            host.onFrame(() => undefined);
            const before = host.backdrop();
            render();
            const clear = host.backdrop();
            vi.spyOn(renderer, "getClearAlpha").mockReturnValue(1);
            const painted = host.backdrop();

            // Act
            scene.background = new THREEJS.Color("#e3e7eb");
            const plain = host.backdrop();
            scene.background = new THREEJS.Texture();

            // Assert
            expect([before, clear, painted, plain, host.backdrop()]).toEqual(["transparent", "transparent", "#ffffff", "#e3e7eb", undefined]);
        });

        it("tell when colors are mixed as light and toned afterwards, and keep ours as bright as they are", () => {
            // Arrange
            host.createStrokes("front");
            host.createImage();
            host.onFrame(() => undefined);
            const [strokes, picture] = ownMeshes().map(({ material }) => material as THREEJS.MeshBasicMaterial);
            const frame = (into: object | null): [boolean, number, number] => {
                render(camera, into);
                return [host.mixesLight(), strokes!.color.r, picture!.color.g];
            };

            // Act
            const seen = [frame(null), frame({}), frame({ isXRRenderTarget: true }), frame(null)];

            // Assert
            expect(seen).toEqual([[false, 1, 1], [true, 0.75, 0.75], [false, 1, 1], [false, 1, 1]]);
            const brightness = [THREEJS.NoToneMapping, THREEJS.LinearToneMapping, THREEJS.AgXToneMapping].map((toneMapping) => {
                renderer.toneMapping = toneMapping;
                return frame({})[1];
            });
            expect(brightness).toEqual([1, 0.5, 0.75]);
        });

        it("keep the color of a highlight as it is too, when the picture is toned afterwards", () => {
            // Arrange
            const light = { rim: false, color: "#ffffff", strength: 0.9, width: 0.01 };
            const mesh = box("wheel", [1, 0, 0]);
            host.onFrame(() => { host.highlight("wheels", [mesh], light); });

            // Act
            const seen = [null, {}].map((into) => {
                render(camera, into);
                return (ownMeshes()[0]!.material as THREEJS.MeshBasicMaterial).color.r;
            });

            // Assert
            expect(seen).toEqual([1, 0.75]);
        });

        it("stay as bright when the tones are switched off while the scene is drawn and put back afterwards", async () => {
            // Arrange
            host.createStrokes("front");
            host.onFrame(() => undefined);
            const [strokes] = ownMeshes().map(({ material }) => material as THREEJS.MeshBasicMaterial);
            const piped = async (): Promise<number> => {
                const theirs = renderer.toneMapping;
                renderer.toneMapping = THREEJS.NoToneMapping;
                render(camera, {});
                renderer.toneMapping = theirs;
                await Promise.resolve();
                return strokes!.color.r;
            };
            renderer.toneMapping = THREEJS.ACESFilmicToneMapping;

            // Act
            const first = await piped();
            const later = [await piped(), await piped()];

            // Assert
            expect([first, ...later]).toEqual([1, 0.75, 0.75]);
        });

        it("come from both eyes of a headset, and not from any other camera while one is worn", () => {
            // Arrange
            const draw = vi.fn();
            const eyes = new THREEJS.ArrayCamera();
            const worn = vi.spyOn(renderer.xr, "getCamera").mockReturnValue(eyes);
            host.onFrame(draw);

            // Act
            render(eyes);
            const before = draw.mock.calls.length;
            renderer.xr.isPresenting = true;
            render(eyes);
            render(new THREEJS.PerspectiveCamera());
            renderer.xr.isPresenting = false;

            // Assert
            expect([before, draw.mock.calls.length]).toEqual([0, 1]);
            expect(worn).toHaveBeenCalled();
        });

        it("leave the controls out of a pass that draws everything in one material, and out of sight between frames", () => {
            // Arrange
            const draw = vi.fn();
            host.onFrame(draw);
            const atRest = scene.children.includes(root);

            // Act
            scene.overrideMaterial = new THREEJS.MeshNormalMaterial();
            render();
            const inPass = [draw.mock.calls.length, scene.children.includes(root)];
            scene.overrideMaterial = null;
            render();
            const shown = scene.children.includes(root);
            finish();

            // Assert
            expect([atRest, inPass, shown, scene.children.includes(root)]).toEqual([false, [0, false], true, false]);
        });

        it("come from the given camera alone, and other views never show the controls", () => {
            // Arrange
            const draw = vi.fn();
            const theirs = vi.fn();
            scene.onBeforeRender = theirs;
            const stop = host.onFrame(draw);

            // Act
            render(new THREEJS.PerspectiveCamera());
            const elsewhere = [draw.mock.calls.length, scene.children.includes(root)];
            render();
            const here = [draw.mock.calls.length, scene.children.includes(root)];
            stop();
            render();

            // Assert
            expect([elsewhere, here]).toEqual([[0, false], [1, true]]);
            expect(draw).toHaveBeenCalledTimes(1);
            expect(theirs).toHaveBeenCalledTimes(3);
            expect(Object.getOwnPropertyDescriptor(scene, "onBeforeRender")?.value).toBe(theirs);
        });

        it("put the controls into the scene while it is drawn alone, so that a file of it or a copy never holds them", () => {
            // Arrange
            box("table", [0, 0, 0]);
            const withTable = new STLExporter().parse(scene);
            host.createStrokes("front").show(buffers(3, 3));
            host.createStrokes("overlay");
            const added = vi.fn();
            scene.addEventListener("childadded", added);
            host.onFrame(() => undefined);

            // Act
            render();
            const inPicture = scene.children.length;
            finish();

            // Assert
            expect(inPicture).toBe(2);
            expect(new STLExporter().parse(scene)).toBe(withTable);
            expect(scene.clone().children.map(({ name }) => name)).toEqual(["table"]);
            expect(added).not.toHaveBeenCalled();
        });

        it("show the controls again after the application has emptied its scene", () => {
            // Arrange
            host.onFrame(() => undefined);
            render();

            // Act
            scene.clear();
            finish();
            render();

            // Assert
            expect(scene.children).toEqual([root]);
        });

        it("leave nothing in the scene when a callback ends the controls while they are drawn", () => {
            // Arrange
            const stop = host.onFrame(() => {
                stop();
                host.dispose();
            });

            // Act
            render();

            // Assert
            expect(scene.children).toHaveLength(0);
        });

        it("stop even when someone else has hooked in after us, and leave nothing in the scene", () => {
            // Arrange
            const draw = vi.fn();
            const stop = host.onFrame(draw);
            const ours = scene.onBeforeRender.bind(scene);
            const later: THREEJS.Scene["onBeforeRender"] = (...given) => { ours(...given); };
            scene.onBeforeRender = later;

            // Act
            stop();
            host.dispose();
            render();

            // Assert
            expect(draw).not.toHaveBeenCalled();
            expect(Object.getOwnPropertyDescriptor(scene, "onBeforeRender")?.value).toBe(later);
            expect(scene.children).toHaveLength(0);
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
            expect(() => new BitByBitBase().sceneControls.create({ values, camera, canvas })).toThrow("There is no scene yet.");
        });

        it("leaves nothing in the scene when a mistake keeps the controls from being made", () => {
            // Arrange
            const bitbybit = new BitByBitBase();
            bitbybit.context.scene = scene;
            host.dispose();

            // Act
            const make = (): unknown => bitbybit.sceneControls.create({ values, camera, canvas, style: "neon" as "beam" });

            // Assert
            expect(make).toThrow("no look called \"neon\"");
            expect(scene.children).toHaveLength(0);
        });

        it("changes a value by dragging a rail in the scene, and cleans up after itself", () => {
            // Arrange
            const bitbybit = new BitByBitBase();
            bitbybit.context.scene = scene;
            const changes = vi.fn();
            const store = bitbybit.sceneControls.createValues({ values: { width: { value: 100, min: 50, max: 200, unit: "cm" } }, onChange: changes });
            host.dispose();
            const controls = bitbybit.sceneControls.create({ values: store, camera, canvas, reducedMotion: true });
            controls.add({ kind: "rail", value: "width", update: "live", place: { from: [0, 0, 0], direction: [1, 0, 0], scale: 0.01 } });
            const at = (value: number): Vec3 => new THREEJS.Vector3(value * 0.01, 0, 0).project(camera).toArray();
            const pixel = (value: number): [number, number] => [(at(value)[0] + 1) / 2 * WIDTH, (1 - at(value)[1]) / 2 * HEIGHT];
            render();

            // Act
            pointer("pointermove", ...pixel(100), 0);
            render();
            pointer("pointerdown", ...pixel(100), 1);
            pointer("pointermove", ...pixel(150), 1);
            render();
            pointer("pointerup", ...pixel(150), 0);

            // Assert
            expect(store.get("width")).toBe(150);
            expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ changes: { width: 150 }, final: true }));
            controls.dispose();
            expect(scene.children).toHaveLength(0);
        });
    });
});
