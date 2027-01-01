import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import initOpenCascade from "@bitbybit-dev/occt/bitbybit-dev-occt/index.js";
import { OCCTService } from "@bitbybit-dev/occt";
import { bottomSize, buildModel, clampParams, defaultParams, drainageHoleCenters, HOLE_SPACING, STYLE, type Occt, type PlanterParams } from "../src/model.ts";
import { PRESETS, quoteFor } from "../src/catalog.ts";
import { paramsOf, valueInfos } from "../src/values.ts";

interface PlanterCheck {
    valid: boolean;
    faces: number;
    edges: number;
    volume: number;
    surfaceArea: number;
    price: number;
}

function inProcess(service: object): Occt {
    return service as Occt;
}

const require = createRequire(import.meta.url);
const kernelDir = dirname(require.resolve("@bitbybit-dev/occt/bitbybit-dev-occt/index.js"));
const wasmFile = readdirSync(kernelDir).find((file) => file.endsWith(".wasm"));
if (!wasmFile) throw new Error(`no Bitbybit OCCT Kernel (.wasm) found in ${kernelDir}`);
const occ = await initOpenCascade({ locateFile: (file: string) => (file.endsWith(".wasm") ? join(kernelDir, wasmFile) : file) });
const occt = inProcess(new OCCTService(occ));

const round = (n: number): number => Math.round(n * 1000) / 1000;
const spans = (box: number[], expected: [number, number, number], tolerance: number): boolean => expected.every((value, i) => Math.abs((box[i] ?? Number.NaN) - value) < tolerance);

const TOLERANCE = STYLE.rimRadius;
const TOLERANCE_OF_SPACING = 1e-6;
const UNUSUAL_SIZES: Record<string, PlanterParams> = {
    wide: { ...defaultParams, width: 64, depth: 36, height: 27 },
    tallAndThin: { ...defaultParams, width: 90, depth: 34, height: 70, wallThickness: 0.6, cornerRadius: 1 },
    narrow: { ...defaultParams, width: 107, depth: 12, height: 62, wallThickness: 2.9, cornerRadius: 2.5 },
    smallBase: { ...defaultParams, width: 12, depth: 12, height: 40, wallThickness: 0.6 },
    manyHoles: { ...defaultParams, width: 24, depth: 16, drainageHoles: 9 },
};
const problems: string[] = [];

async function check(name: string, params: PlanterParams): Promise<PlanterCheck> {
    const p = clampParams(params);
    const model = await buildModel(occt, params);
    const info = await occt.shapes.solid.debugInfo({ shape: model.shape });
    const valid = await occt.shapeFix.isValid({ shape: model.shape });
    const bbox = await occt.analysis.measure.tightBoundingBox({ shape: model.shape });
    const quote = quoteFor(p, model);
    const expectedMin: [number, number, number] = [-p.width / 2, 0, -p.depth / 2];
    const expectedMax: [number, number, number] = [p.width / 2, p.height, p.depth / 2];
    const within = spans(bbox.min, expectedMin, TOLERANCE) && spans(bbox.max, expectedMax, TOLERANCE);
    const solidVolume = p.width * p.depth * p.height;

    const bottom = bottomSize(p);
    const inside = p.wallThickness + STYLE.lipStep;
    const leastCavity = (bottom.width - 2 * inside) * (bottom.depth - 2 * inside) * (p.height - p.wallThickness);
    if (!valid) problems.push(`${name}: the planter is not a valid solid`);
    if (!(model.volume > 0)) problems.push(`${name}: the planter has no volume`);
    if (!(model.volume < solidVolume - leastCavity)) problems.push(`${name}: the planter is not hollow (volume ${round(model.volume)} is not below the block's ${solidVolume} less the least cavity ${round(leastCavity)})`);
    if (!within) problems.push(`${name}: the bounding box ${JSON.stringify([bbox.min, bbox.max])} is not the declared ${JSON.stringify([expectedMin, expectedMax])}`);
    if (!(Number.isFinite(quote.total) && quote.total > 0)) problems.push(`${name}: the quote is ${quote.total}`);
    const centers = drainageHoleCenters(p);
    if (centers.length !== p.drainageHoles) problems.push(`${name}: ${centers.length} hole centers for ${p.drainageHoles} holes`);
    if (centers.some(([x, , z], index) => centers.slice(index + 1).some(([otherX, , otherZ]) => Math.hypot(x - otherX, z - otherZ) < HOLE_SPACING - TOLERANCE_OF_SPACING))) problems.push(`${name}: drainage holes are closer than ${HOLE_SPACING}`);
    return { valid, faces: info.nbFaces, edges: info.nbEdges, volume: round(model.volume), surfaceArea: round(model.surfaceArea), price: quote.total };
}

async function checkAll(planters: [string, PlanterParams][]): Promise<Record<string, PlanterCheck>> {
    return Object.fromEntries(await Promise.all(planters.map(async ([name, params]): Promise<[string, PlanterCheck]> => [name, await check(name, params)])));
}

const infos = valueInfos(defaultParams);
const readBack = new Map<string, unknown>(Object.entries(paramsOf({ get: (key) => infos[key]?.value })));
if (Object.entries(defaultParams).some(([key, value]) => readBack.get(key) !== value)) problems.push("the values of the controls do not lead back to the parameters they were made from");

const summary = {
    template: "product-configurator",
    params: defaultParams,
    default: await check("default", defaultParams),
    presets: await checkAll(Object.entries(PRESETS).map(([id, preset]) => [id, preset.params])),
    unusual: await checkAll(Object.entries(UNUSUAL_SIZES)),
};
console.log(JSON.stringify(summary));

if (problems.length) {
    console.error(`smoke: ${problems.join("; ")}`);
    process.exit(1);
}
