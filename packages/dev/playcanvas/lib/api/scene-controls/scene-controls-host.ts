import type { Base } from "@bitbybit-dev/base";
import type { SceneCameraPlace, SceneCameraPose, SceneControlsHost, SceneHighlight, SceneHit, SceneImage, SceneNode, SceneRay, SceneStrokeLayer, SceneStrokeMesh } from "@bitbybit-dev/core";
import * as pc from "playcanvas";
import type { PlayCanvasSceneControlsOptions } from "../inputs/playcanvas-scene-controls-inputs";
import { MILLISECONDS, NUMBERS_PER_POINT, SHIFT_IN_PROJECTION, SOLID_FROM, SPAN_IN_PROJECTION, SQUARE, STRAIGHT_DOWN, TURN_KEPT } from "./scene-controls.constants";
import { SceneHighlightShell } from "./scene-highlight-shell";
import { boxOf, instancesAmong, instancesOf, isSeeThrough, nodesSeenBy } from "./scene-objects";
import { moveCameraTo, orbitTarget } from "./scene-orbit";
import { SceneOwnLayer } from "./scene-own-layer";
import { ScenePaints } from "./scene-paints";
import { reachAlong } from "./scene-pick";
import { ScenePicture } from "./scene-picture";
import { SceneStrokesMesh } from "./scene-strokes-mesh";

const numbersOf = ({ x, y, z }: pc.Vec3): Base.Point3 => [x, y, z];

function newSquare(device: pc.GraphicsDevice): pc.Mesh {
    const square = new pc.Mesh(device);
    square.setPositions([...SQUARE.positions], NUMBERS_PER_POINT);
    square.setUvs(0, [...SQUARE.uvs]);
    square.setIndices([...SQUARE.indices]);
    square.update();
    square.incRefCount();
    return square;
}

export class PlayCanvasSceneControlsHost implements SceneControlsHost {
    readonly element: HTMLElement;
    readonly colorSpace = "linear";
    private readonly layer: SceneOwnLayer;
    private readonly paints: ScenePaints;
    private readonly square: pc.Mesh;
    private readonly shells = new Map<string, SceneHighlightShell>();
    private appEnds: pc.EventHandle | undefined;
    private isAsked = false;

    readonly requestRender = (): void => {
        this.isAsked = true;
        this.app.renderNextFrame = true;
    };

    constructor(private readonly app: pc.AppBase, private readonly scene: pc.Entity, private readonly options: PlayCanvasSceneControlsOptions) {
        this.element = options.canvas ?? app.graphicsDevice.canvas;
        this.layer = new SceneOwnLayer(app, options.camera);
        this.paints = new ScenePaints(app, options.camera);
        this.square = newSquare(app.graphicsDevice);
    }

    whenAppEnds(end: () => void): void {
        this.appEnds = this.app.on("destroy", end);
    }

    camera(): SceneCameraPose | undefined {
        const { camera: entity } = this.options;
        const { camera } = entity;
        if (!camera) {
            return undefined;
        }
        const { clientWidth: width, clientHeight: height } = this.element;
        const { data } = camera.projectionMatrix;
        const parallel = camera.projection === pc.PROJECTION_ORTHOGRAPHIC;
        const [across, upwards] = parallel ? SHIFT_IN_PROJECTION.parallel : SHIFT_IN_PROJECTION.perspective;
        const way = parallel ? 1 : -1;
        const eye = numbersOf(entity.getPosition());
        const forward = numbersOf(entity.forward);
        return {
            eye, forward, right: numbersOf(entity.right), up: numbersOf(entity.up), parallel, span: 2 / data[SPAN_IN_PROJECTION]!, width, height,
            middle: [width / 2 * (1 + way * data[across]!), height / 2 * (1 - way * data[upwards]!)], near: camera.nearClip, target: this.target(entity),
        };
    }

    moveCamera(place: SceneCameraPlace): void {
        moveCameraTo(this.options.camera, this.options.orbit, place);
    }

    createStrokes(layer: SceneStrokeLayer): SceneStrokeMesh {
        return new SceneStrokesMesh(layer, this.app.graphicsDevice, this.layer, this.paints);
    }

    createImage(): SceneImage {
        return new ScenePicture(this.square, this.element.ownerDocument, this.layer, this.paints);
    }

    meshes(): pc.GraphNode[] {
        const { camera } = this.options.camera;
        const { layers } = this.app.scene;
        return camera ? nodesSeenBy(camera.layers.filter((id) => layers.getLayerById(id)?.enabled), this.scene) : [];
    }

    bounds(meshes: readonly SceneNode[]): Base.BoundingBox | undefined {
        const [first, ...others] = instancesAmong(meshes).map(boxOf).filter((box) => box !== undefined);
        if (!first) {
            return undefined;
        }
        const all = first.clone();
        others.forEach((box) => { all.add(box); });
        return { min: numbersOf(all.getMin()), max: numbersOf(all.getMax()) };
    }

    pick(ray: SceneRay, wanted: (mesh: SceneNode) => boolean): SceneHit | undefined {
        let found: pc.GraphNode | undefined;
        let nearest = Infinity;
        for (const node of this.meshes()) {
            const counts = wanted(node);
            for (const instance of instancesOf(node)) {
                const reach = counts || !isSeeThrough(instance) ? reachAlong(instance, ray) : undefined;
                if (reach !== undefined && reach < nearest) {
                    nearest = reach;
                    found = node;
                }
            }
        }
        return found && { mesh: found, point: numbersOf(new pc.Vec3(...ray.direction).mulScalar(nearest).add(new pc.Vec3(...ray.origin))) };
    }

    highlight(part: string, meshes: readonly SceneNode[], highlight: SceneHighlight): void {
        let shell = this.shells.get(part);
        if (shell && (highlight.strength <= 0 || shell.rim !== highlight.rim)) {
            shell.dispose();
            this.shells.delete(part);
            shell = undefined;
        }
        if (highlight.strength > 0) {
            shell ??= new SceneHighlightShell(highlight.rim, this.layer, this.paints);
            this.shells.set(part, shell);
            shell.show(instancesAmong(meshes), highlight);
        }
    }

    backdrop(): string | undefined {
        const { camera } = this.options.camera;
        if (!camera || this.showsSky(camera)) {
            return undefined;
        }
        const { clearColor } = camera;
        return clearColor.a < SOLID_FROM ? "transparent" : (this.paints.isClearedAsLight ? clearColor.clone().gamma() : clearColor).toString(false);
    }

    mixesLight(): boolean {
        return this.paints.mixesLight;
    }

    onFrame(draw: (seconds: number) => void): () => void {
        let last = performance.now();
        const frames = this.app.on("prerender", () => {
            this.isAsked = false;
            const { camera } = this.options.camera;
            if (!camera?.enabled || !this.options.camera.enabled) {
                return;
            }
            if (camera.aspectRatioMode === pc.ASPECT_AUTO) {
                camera.aspectRatio = camera.calculateAspectRatio(camera.renderTarget);
            }
            this.layer.follow();
            this.paints.follow();
            const now = performance.now();
            draw((now - last) / MILLISECONDS);
            last = now;
        });
        const ends = this.app.on("frameend", () => {
            if (this.isAsked) {
                this.app.renderNextFrame = true;
            }
        });
        return () => {
            frames.off();
            ends.off();
        };
    }

    dispose(): void {
        this.appEnds?.off();
        this.shells.forEach((shell) => { shell.dispose(); });
        this.shells.clear();
        this.layer.dispose();
        this.square.destroy();
    }

    private showsSky({ layers }: pc.CameraComponent): boolean {
        const { scene } = this.app;
        const sky = scene.layers.getLayerById(pc.LAYERID_SKYBOX);
        return (scene.skybox !== null || scene.envAtlas !== null) && sky?.enabled === true && layers.includes(sky.id);
    }

    private target(camera: pc.Entity): Base.Point3 {
        const target = this.lookedAt(camera);
        const isStraight = Math.abs(camera.forward.y) > STRAIGHT_DOWN;
        return numbersOf(isStraight ? target.addScaled(camera.up, target.distance(camera.getPosition()) * TURN_KEPT) : target);
    }

    private lookedAt(camera: pc.Entity): pc.Vec3 {
        const { orbit } = this.options;
        if (orbit) {
            return orbitTarget(orbit).clone();
        }
        const eye = camera.getPosition();
        const { forward } = camera;
        const toMiddle = -eye.dot(forward);
        return eye.clone().addScaled(forward, toMiddle > 0 ? toMiddle : 1);
    }
}
