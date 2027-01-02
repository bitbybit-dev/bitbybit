import type { Base } from "@bitbybit-dev/base";
import type { SceneCameraPlace, SceneCameraPose, SceneControlsHost, SceneHighlight, SceneHit, SceneImage, SceneNode, SceneRay, SceneStrokeLayer, SceneStrokeMesh } from "@bitbybit-dev/core";
import * as THREEJS from "three";
import type { ThreeJSSceneControlsOptions } from "../inputs/threejs-scene-controls-inputs";
import type { SceneRenderer, SceneTone } from "./scene-controls-types";
import { LEAST_EXPOSURE, LOST_IN_TONES, MILLISECONDS, SHIFT_IN_PROJECTION, SOLID_FROM, SPAN_IN_PROJECTION } from "./scene-controls.constants";
import { SceneHighlightShell } from "./scene-highlight-shell";
import { boxOf, isDrawnByControls, isMesh, isSeeThrough, joinPicture, leaveOutOfBounds, leavePicture, meshesAmong, newRoot } from "./scene-objects";
import { moveAlone, moveOrbit, orbitTarget } from "./scene-orbit";
import { ScenePicture } from "./scene-picture";
import { hookIntoRender } from "./scene-render-hooks";
import { SceneStrokesMesh } from "./scene-strokes-mesh";

const numbersOf = ({ x, y, z }: THREEJS.Vector3): Base.Point3 => [x, y, z];

const brightnessBefore = ({ toneMapping, toneMappingExposure }: SceneTone): number =>
    toneMapping === THREEJS.NoToneMapping ? 1 : (toneMapping === THREEJS.LinearToneMapping ? 1 : LOST_IN_TONES) / Math.max(LEAST_EXPOSURE, toneMappingExposure);

const isHeadset = (target: object): boolean => "isXRRenderTarget" in target && target.isXRRenderTarget === true;

export class ThreeJSSceneControlsHost implements SceneControlsHost {
    readonly element: HTMLElement;
    readonly colorSpace = "linear";
    private readonly root: THREEJS.Group;
    private readonly square = leaveOutOfBounds(new THREEJS.PlaneGeometry(1, 1));
    private readonly shells = new Map<string, SceneHighlightShell>();
    private readonly raycaster = new THREEJS.Raycaster();
    private readonly axis = new THREEJS.Vector3();
    private readonly color = new THREEJS.Color();
    private readonly brightness = new THREEJS.Color(1, 1, 1);
    private renderer: SceneRenderer | undefined;
    private tone: SceneTone | undefined;
    private tonedLater = false;

    constructor(private readonly scene: THREEJS.Scene, private readonly options: ThreeJSSceneControlsOptions) {
        this.element = options.canvas;
        this.root = newRoot(options.camera.layers);
    }

    camera(): SceneCameraPose {
        const { camera } = this.options;
        const { clientWidth: width, clientHeight: height } = this.element;
        camera.updateWorldMatrix(true, false);
        const { elements } = camera.projectionMatrix;
        const parallel = "isOrthographicCamera" in camera;
        const [across, upwards] = parallel ? SHIFT_IN_PROJECTION.parallel : SHIFT_IN_PROJECTION.perspective;
        const way = parallel ? 1 : -1;
        const eye = numbersOf(this.axis.setFromMatrixPosition(camera.matrixWorld));
        const forward = this.column(2, -1);
        return {
            eye, forward, right: this.column(0, 1), up: this.column(1, 1), parallel, span: 2 / elements[SPAN_IN_PROJECTION], width, height,
            middle: [width / 2 * (1 + way * elements[across]), height / 2 * (1 - way * elements[upwards])], near: camera.near, target: this.target(eye, forward),
        };
    }

    moveCamera(place: SceneCameraPlace): void {
        const { camera, orbit } = this.options;
        if (orbit) {
            moveOrbit(orbit, camera, place);
        } else {
            moveAlone(camera, place);
        }
        camera.updateMatrixWorld();
    }

    createStrokes(layer: SceneStrokeLayer): SceneStrokeMesh {
        return new SceneStrokesMesh(layer, this.root, this.brightness);
    }

    createImage(): SceneImage {
        return new ScenePicture(this.square, this.root, this.element.ownerDocument, this.brightness);
    }

    meshes(): THREEJS.Mesh[] {
        const { layers } = this.options.camera;
        const found: THREEJS.Mesh[] = [];
        const visit = (object: THREEJS.Object3D): void => {
            if (!object.visible || isDrawnByControls(object)) {
                return;
            }
            if (isMesh(object) && object.layers.test(layers)) {
                found.push(object);
            }
            object.children.forEach(visit);
        };
        visit(this.scene);
        return found;
    }

    bounds(meshes: readonly SceneNode[]): Base.BoundingBox | undefined {
        const box = new THREEJS.Box3();
        for (const mesh of meshesAmong(meshes)) {
            box.union(boxOf(mesh));
        }
        return box.isEmpty() ? undefined : { min: numbersOf(box.min), max: numbersOf(box.max) };
    }

    pick({ origin, direction }: SceneRay, wanted: (mesh: SceneNode) => boolean): SceneHit | undefined {
        const { raycaster } = this;
        const { camera } = this.options;
        raycaster.set(new THREEJS.Vector3(...origin), new THREEJS.Vector3(...direction));
        raycaster.camera = camera;
        raycaster.layers.mask = camera.layers.mask;
        const [hit] = raycaster.intersectObjects(this.meshes().filter((mesh) => !isSeeThrough(mesh) || wanted(mesh)), false);
        return hit && { mesh: hit.object, point: numbersOf(hit.point) };
    }

    highlight(part: string, meshes: readonly SceneNode[], highlight: SceneHighlight): void {
        let shell = this.shells.get(part);
        if (shell && (highlight.strength <= 0 || shell.rim !== highlight.rim)) {
            shell.dispose();
            this.shells.delete(part);
            shell = undefined;
        }
        if (highlight.strength > 0) {
            shell ??= new SceneHighlightShell(highlight.rim, this.root, this.brightness);
            this.shells.set(part, shell);
            shell.show(meshesAmong(meshes), highlight);
        }
    }

    backdrop(): string | undefined {
        const { background } = this.scene;
        if (background) {
            return background instanceof THREEJS.Color ? `#${background.getHexString()}` : undefined;
        }
        if (!this.renderer || this.renderer.getClearAlpha() < SOLID_FROM) {
            return "transparent";
        }
        this.renderer.getClearColor(this.color);
        return `#${this.color.getHexString()}`;
    }

    mixesLight(): boolean {
        return this.tonedLater;
    }

    onFrame(draw: (seconds: number) => void): () => void {
        const { scene, root } = this;
        let last = performance.now();
        const stopShowing = hookIntoRender(scene, "onBeforeRender", (renderer, _, through, target) => {
            leavePicture(root);
            if (scene.overrideMaterial === null && this.isOurs(through, renderer)) {
                const now = performance.now();
                joinPicture(root, scene);
                this.follow(renderer, target);
                draw((now - last) / MILLISECONDS);
                last = now;
            }
        });
        const stopHiding = hookIntoRender(scene, "onAfterRender", () => { leavePicture(root); });
        return () => {
            stopShowing();
            stopHiding();
            leavePicture(root);
        };
    }

    dispose(): void {
        this.shells.forEach((shell) => { shell.dispose(); });
        this.shells.clear();
        this.square.dispose();
        leavePicture(this.root);
    }

    private isOurs(through: THREEJS.Camera, { xr }: SceneRenderer): boolean {
        return through === this.options.camera || (xr.isPresenting && through === xr.getCamera());
    }

    private follow(renderer: SceneRenderer, target: object | null): void {
        this.renderer = renderer;
        this.tonedLater = target !== null && !isHeadset(target);
        this.brightness.setScalar(this.tonedLater ? brightnessBefore(this.toneOf(renderer)) : 1);
        if (this.tonedLater) {
            queueMicrotask(() => { this.tone = { toneMapping: renderer.toneMapping, toneMappingExposure: renderer.toneMappingExposure }; });
        }
    }

    private toneOf(renderer: SceneRenderer): SceneTone {
        return renderer.toneMapping === THREEJS.NoToneMapping ? this.tone ?? renderer : renderer;
    }

    private column(index: number, sign: number): Base.Vector3 {
        return numbersOf(this.axis.setFromMatrixColumn(this.options.camera.matrixWorld, index).normalize().multiplyScalar(sign));
    }

    private target(eye: Base.Point3, forward: Base.Vector3): Base.Point3 {
        const { orbit } = this.options;
        if (orbit) {
            return numbersOf(orbitTarget(orbit));
        }
        const start = new THREEJS.Vector3(...eye);
        const way = new THREEJS.Vector3(...forward);
        const toMiddle = -start.dot(way);
        return numbersOf(start.addScaledVector(way, toMiddle > 0 ? toMiddle : 1));
    }
}
