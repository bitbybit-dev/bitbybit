import * as BABYLON from "@babylonjs/core";
import type { Base } from "@bitbybit-dev/base";
import type { SceneCameraPlace, SceneCameraPose, SceneControlsHost, SceneHighlight, SceneHit, SceneImage, SceneNode, SceneRay, SceneStrokeLayer, SceneStrokeMesh } from "@bitbybit-dev/core";
import type { BabylonSceneControlsOptions } from "../inputs/babylon-scene-controls-inputs";
import { moveTo, poseOf } from "./scene-camera";
import type { FacePredicate } from "./scene-controls-types";
import { MILLISECONDS, SOLID_FROM } from "./scene-controls.constants";
import { drawnFacesOf } from "./scene-faces";
import { SceneHighlightShell } from "./scene-highlight-shell";
import { forgetControls } from "./living-controls";
import { ScenePaints } from "./scene-materials";
import { isDrawnByControls, isSeeThrough, isShown, meshesAmong, SceneOwnMeshes } from "./scene-objects";
import { ScenePicture } from "./scene-picture";
import { SceneStrokesMesh } from "./scene-strokes-mesh";

const numbersOf = ({ x, y, z }: BABYLON.Vector3): Base.Point3 => [x, y, z];

export class BabylonSceneControlsHost implements SceneControlsHost {
    readonly element: HTMLElement;
    readonly colorSpace = "srgb";
    private readonly own: SceneOwnMeshes;
    private readonly paints: ScenePaints;
    private readonly shells = new Map<string, SceneHighlightShell>();

    constructor(private readonly scene: BABYLON.Scene, private readonly options: BabylonSceneControlsOptions) {
        const element = options.canvas ?? scene.getEngine().getRenderingCanvas();
        if (!element) {
            throw new Error("The engine draws into no canvas. Give the `canvas` the scene is shown in.");
        }
        this.element = element;
        this.own = new SceneOwnMeshes(scene);
        this.paints = new ScenePaints(scene);
    }

    camera(): SceneCameraPose | undefined {
        const camera = this.active();
        return camera ? poseOf(camera, this.element) : undefined;
    }

    moveCamera(place: SceneCameraPlace): void {
        const camera = this.active();
        if (camera) {
            moveTo(camera, place);
        }
    }

    createStrokes(layer: SceneStrokeLayer): SceneStrokeMesh {
        return new SceneStrokesMesh(layer, this.own, this.paints);
    }

    createImage(): SceneImage {
        return new ScenePicture(this.own, this.paints, this.element.ownerDocument);
    }

    meshes(): BABYLON.AbstractMesh[] {
        const camera = this.active();
        return this.scene.meshes.filter((mesh) => !isDrawnByControls(mesh) && isShown(mesh, camera));
    }

    bounds(meshes: readonly SceneNode[]): Base.BoundingBox | undefined {
        const [first, ...others] = meshesAmong(meshes).map((mesh) => {
            mesh.computeWorldMatrix(true);
            return mesh.getBoundingInfo().boundingBox;
        });
        if (!first) {
            return undefined;
        }
        const min = first.minimumWorld.clone();
        const max = first.maximumWorld.clone();
        for (const { minimumWorld, maximumWorld } of others) {
            min.minimizeInPlace(minimumWorld);
            max.maximizeInPlace(maximumWorld);
        }
        return { min: numbersOf(min), max: numbersOf(max) };
    }

    pick({ origin, direction }: SceneRay, wanted: (mesh: SceneNode) => boolean): SceneHit | undefined {
        const targets = new Set(this.meshes().filter((mesh) => !isSeeThrough(mesh) || wanted(mesh)));
        const ray = new BABYLON.Ray(BABYLON.Vector3.FromArray(origin), BABYLON.Vector3.FromArray(direction));
        const closed = [...targets].filter((mesh): mesh is BABYLON.Mesh => mesh instanceof BABYLON.Mesh && mesh.thinInstanceCount > 0 && !mesh.thinInstanceEnablePicking);
        closed.forEach((mesh) => { mesh.thinInstanceEnablePicking = true; });
        let isDrawn: FacePredicate = () => true;
        const hit = this.scene.pickWithRay(ray, (mesh) => {
            const isTarget = targets.has(mesh);
            isDrawn = isTarget ? drawnFacesOf(mesh) : isDrawn;
            return isTarget;
        }, false, (p0, p1, p2, local) => isDrawn(p0, p1, p2, local));
        closed.forEach((mesh) => { mesh.thinInstanceEnablePicking = false; });
        return hit?.pickedMesh && hit.pickedPoint ? { mesh: hit.pickedMesh, point: numbersOf(hit.pickedPoint) } : undefined;
    }

    highlight(part: string, meshes: readonly SceneNode[], highlight: SceneHighlight): void {
        let shell = this.shells.get(part);
        if (shell && (highlight.strength <= 0 || shell.rim !== highlight.rim)) {
            shell.dispose();
            this.shells.delete(part);
            shell = undefined;
        }
        if (highlight.strength > 0) {
            shell ??= new SceneHighlightShell(highlight.rim, this.own, this.paints);
            this.shells.set(part, shell);
            shell.show(meshesAmong(meshes), highlight);
        }
    }

    backdrop(): string | undefined {
        const { clearColor, meshes } = this.scene;
        if (meshes.some((mesh) => mesh.infiniteDistance && !isDrawnByControls(mesh) && mesh.isVisible && mesh.isEnabled())) {
            return undefined;
        }
        if (clearColor.a < SOLID_FROM) {
            return "transparent";
        }
        const color = new BABYLON.Color3(clearColor.r, clearColor.g, clearColor.b);
        return (this.mixesLight() ? color.toGammaSpace() : color).toHexString();
    }

    mixesLight(): boolean {
        return this.paints.tonedLater;
    }

    onFrame(draw: (seconds: number) => void): () => void {
        let last = performance.now();
        let through: BABYLON.Camera | null = null;
        const views = this.scene.onBeforeCameraRenderObservable.add((camera) => {
            this.own.showOn(camera === through || camera.rigParent === through ? camera.layerMask : 0);
        });
        const observer = this.scene.onBeforeRenderObservable.add(() => {
            through = this.active();
            const now = performance.now();
            this.own.keepFromGlowing();
            this.paints.followScene();
            draw((now - last) / MILLISECONDS);
            last = now;
        });
        return () => {
            observer.remove();
            views.remove();
        };
    }

    dispose(): void {
        this.shells.forEach((shell) => { shell.dispose(); });
        this.shells.clear();
        forgetControls(this.scene, this);
    }

    private active(): BABYLON.Camera | null {
        return this.options.camera ?? this.scene.activeCamera ?? this.scene.activeCameras?.[0] ?? null;
    }
}
