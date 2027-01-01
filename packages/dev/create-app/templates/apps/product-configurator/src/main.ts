import "./style.css";
import type * as THREE from "three";
import { ACESFilmicToneMapping, Color, MeshPhysicalMaterial, PMREMGenerator } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { BitByBitBase, Inputs, initBitByBit, initThreeJS, type InitBitByBitOptions } from "@bitbybit-dev/threejs";
import { MATERIALS, PRESETS, quoteFor } from "./catalog";
import { mountControls, PLANTER_NAME } from "./controls";
import { downloadGlb } from "./exports";
import { buildModel, clampParams, defaultParams, type MaterialId, type PlanterParams } from "./model";
import type { DrawnPlanter } from "./planter-types";
import { mountPoint, mountUi, type ExportFormat } from "./ui";
import { fitToSize, paramsOf, valueInfos } from "./values";
import { centreBeside, frame } from "./view";

const BUILDS_BETWEEN_CLEANUPS = 20;
const MILLIMETRES_PER_CENTIMETRE = 10;

start().catch((error: unknown) => {
    const status = document.querySelector("#panel .status");
    if (!status) throw error;
    status.textContent = `Could not start: ${messageOf(error)}`;
});

function isMesh(object: THREE.Object3D): object is THREE.Mesh {
    return "isMesh" in object && object.isMesh === true;
}

function cameraOptions(sceneSize: number): Inputs.ThreeJSCamera.OrbitCameraDto {
    const camera = new Inputs.ThreeJSCamera.OrbitCameraDto();
    camera.distance = sceneSize * Math.SQRT2;
    camera.distanceMin = sceneSize * 0.02;
    camera.distanceMax = sceneSize * 10;
    return camera;
}

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

async function start(): Promise<void> {
    const sceneOptions = new Inputs.ThreeJSScene.InitThreeJSDto();
    sceneOptions.canvasId = "three-canvas";
    sceneOptions.sceneSize = 120;
    sceneOptions.enableGround = true;
    sceneOptions.groundColor = "#2a2d31";
    sceneOptions.enableShadows = true;
    sceneOptions.orbitCameraOptions = cameraOptions(sceneOptions.sceneSize);
    const { scene, renderer, orbitCamera: orbit, startAnimationLoop } = initThreeJS(sceneOptions);
    if (!orbit) throw new Error("the scene options switch the orbit camera off, which the controls and the framing need");
    startAnimationLoop();

    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.45;
    const materials = new Map<MaterialId, MeshPhysicalMaterial>();

    const bitbybit = new BitByBitBase();
    const options: InitBitByBitOptions = {
        enableOCCT: true,
        enableJSCAD: false,
        enableManifold: false,
    };
    await initBitByBit(scene, bitbybit, options);

    let current: DrawnPlanter | undefined;
    let asked = "";
    let builds = 0;
    let following: Promise<void> | undefined;

    const values = bitbybit.sceneControls.createValues({
        values: valueInfos(defaultParams),
        onChange: ({ final }) => {
            if (final) fitToSize(values);
            return follow();
        },
    });
    const controls = mountControls(bitbybit, values, { camera: orbit.camera, canvas: renderer.domElement, orbit, drawn: () => current?.params ?? defaultParams });
    const panel = mountPoint("panel");
    const ui = mountUi(panel, values, {
        onPreset: (preset) => { frame(PRESETS[preset].params, orbit); void values.commit({ ...PRESETS[preset].params }); },
        onFocus: (key) => { controls.highlight(key); },
        onExport: (format) => void exportModel(format),
    });

    function follow(): Promise<void> {
        following ??= catchUp().finally(() => { following = undefined; });
        return following;
    }

    async function catchUp(): Promise<void> {
        for (let wanted = paramsOf(values); JSON.stringify(wanted) !== asked; wanted = paramsOf(values)) {
            asked = JSON.stringify(wanted);
            await rebuild(clampParams(wanted));
        }
    }

    async function rebuild(params: PlanterParams): Promise<void> {
        ui.setStatus("Building...");
        try {
            if (++builds % BUILDS_BETWEEN_CLEANUPS === 0) await bitbybit.occt.cleanAllCache();
            const model = await buildModel(bitbybit.occt, params);
            const drawOptions = new Inputs.Draw.DrawOcctShapeOptions();
            drawOptions.faceMaterial = materialFor(params.material);
            drawOptions.drawEdges = false;
            drawOptions.drawTwoSided = false;
            drawOptions.precision = 0.02;
            const group = await bitbybit.draw.drawAnyAsync({ entity: model.shape, options: drawOptions });
            group.name = PLANTER_NAME;
            if (current) dispose(current.group);
            current = { params, model, group };
            ui.setQuote(quoteFor(params, model));
            ui.setStatus(`${model.volume.toFixed(0)} cm³ of ${MATERIALS[params.material].label.toLowerCase()}, ${(model.surfaceArea / 10000).toFixed(2)} m² of surface`);
        } catch (error) {
            ui.setStatus(`Could not build this planter: ${messageOf(error)}`);
        }
    }

    async function exportModel(format: ExportFormat): Promise<void> {
        await follow();
        if (!current || JSON.stringify(current.params) !== JSON.stringify(clampParams(paramsOf(values)))) {
            ui.setStatus("Nothing was downloaded: this planter could not be built.");
            return;
        }
        const { params, model, group } = current;
        const name = `planter-${params.width}x${params.depth}x${params.height}`;
        const upAxis = Inputs.Base.upAxisConversionEnum.yUpToZUp;
        ui.setStatus(`Exporting ${format.toUpperCase()}...`);
        try {
            if (format === "step") {
                await bitbybit.occt.io.saveShapeSTEP({ shape: model.shape, fileName: `${name}.step`, unit: Inputs.Base.unitOfLengthEnum.centimetre, upAxis });
            } else if (format === "stl") {
                const inMillimetres = await bitbybit.occt.transforms.scale({ shape: model.shape, factor: MILLIMETRES_PER_CENTIMETRE });
                await bitbybit.occt.io.saveShapeStl({ shape: inMillimetres, fileName: `${name}.stl`, precision: 0.1, upAxis, binary: true });
            } else {
                await downloadGlb(group, `${name}.glb`);
            }
            ui.setStatus(`${format.toUpperCase()} downloaded.`);
        } catch (error) {
            ui.setStatus(`Could not export the ${format.toUpperCase()} file: ${messageOf(error)}`);
        }
    }

    function materialFor(id: MaterialId): MeshPhysicalMaterial {
        let material = materials.get(id);
        if (!material) {
            const spec = MATERIALS[id];
            material = new MeshPhysicalMaterial({ color: new Color(spec.colour), roughness: spec.roughness, metalness: 0, clearcoat: spec.clearcoat, clearcoatRoughness: 0.2 });
            materials.set(id, material);
        }
        return material;
    }

    function dispose(group: THREE.Group): void {
        scene.remove(group);
        const shared = new Set<THREE.Material>(materials.values());
        group.traverse((object) => {
            if (!isMesh(object)) return;
            object.geometry.dispose();
            for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
                if (!shared.has(material)) material.dispose();
            }
        });
    }

    const centre = (): void => { centreBeside(panel, orbit); };
    window.addEventListener("resize", centre);
    centre();
    frame(defaultParams, orbit);
    await follow();
}
