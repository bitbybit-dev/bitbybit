import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { cleanedUpOnError, DesignProblem, pointer } from "./problems";
import { connectorFrame, contextOf, decalFrame, edgeFrame, unitOfDocument } from "./helpers";
import { connectorMembers } from "./connectors";
import { resolveEdges, resolveFaces } from "./references";
import * as Inputs from "../../api/inputs";
import { release } from "../base/release";
import { massesAndCentres } from "../base/kernel-arrays";
import type { BodyState, DesignRun } from "./state";
import { bodyKey } from "./state";
import { designFrameOf, tripleOf } from "./placement";
import { declaredValues, numberOf, parametersIn, propertyValue, textOf } from "./values";
import { buildKeyOf, itemKeyOf, versionOf } from "./identity";
import { DECAL_TEXT_DEFAULTS, DIMENSIONS, HEX_COLOR, MAP_STRENGTHS } from "./constants";
import { builtSheetOf, gaugeOf } from "./sheet-features";
import { isSheetStart } from "./sheet-kinds";
import { laysImagesByUv, uvPatchesOf } from "./subd-uv-patches";
import type { SheetStartFeature } from "./sheet-types";


const Z_UP_GROUND: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };

type Look = Pick<Models.OCCT.DesignAppearance, "color" | "metallic" | "roughness" | "opacity" | "emissive" | "emissiveStrength" | "edgeColor" | "maps" | "mapping">;
type BuiltLook = Pick<Models.OCCT.DesignBuiltAppearance, "color" | "metallic" | "roughness" | "opacity" | "emissive" | "emissiveStrength" | "edgeColor" | "maps" | "mapping">;
type WornLook = BuiltLook & Required<Pick<Models.OCCT.DesignBuiltFaceAppearance, "material">>;

function attempt<T>(issues: Models.OCCT.DesignIssue[], run: () => T): T | undefined {
    try {
        return run();
    } catch (error) {
        if (error instanceof DesignProblem) {
            issues.push({ path: error.path, message: error.message });
            return undefined;
        }
        throw error;
    }
}

function propertiesOf(properties: Models.OCCT.DesignProperties | undefined, path: string, run: DesignRun, issues: Models.OCCT.DesignIssue[]): Record<string, string | number | boolean> {
    return Object.fromEntries(Object.entries(properties ?? {}).flatMap(([name, value]) => {
        const evaluated = attempt(issues, () => propertyValue(value, run.parameters, pointer(path, name)));
        return evaluated === undefined ? [] : [[name, evaluated] as const];
    }));
}

function colourOf(value: Models.OCCT.DesignText, path: string, run: DesignRun): string {
    const colour = textOf(value, run.parameters, path);
    if (!HEX_COLOR.test(colour)) {
        throw new DesignProblem(path, `a colour is #rrggbb, not ${JSON.stringify(colour)}`);
    }
    return colour;
}

function lookOf(look: Look, path: string, run: DesignRun, issues: Models.OCCT.DesignIssue[], ground: Inputs.Base.Frame | undefined, body?: BodyState): BuiltLook {
    const built: BuiltLook = {};
    for (const key of ["color", "edgeColor", "emissive"] as const) {
        const value = look[key];
        if (value !== undefined) {
            built[key] = colourOf(value, pointer(path, key), run);
        }
    }
    for (const key of ["metallic", "roughness", "opacity"] as const) {
        const value = look[key];
        if (value !== undefined) {
            built[key] = shareOf(value, key, path, run);
        }
    }
    if (look.emissiveStrength !== undefined) {
        const strength = numberOf(look.emissiveStrength, run.parameters, pointer(path, "emissiveStrength"));
        if (strength < 0) {
            throw new DesignProblem(pointer(path, "emissiveStrength"), `emissiveStrength is from 0, not ${strength}`);
        }
        built.emissiveStrength = strength;
    }
    if (look.maps !== undefined) {
        built.maps = mapsOf(look.maps, pointer(path, "maps"), run);
    }
    if (look.mapping !== undefined) {
        built.mapping = mappingOf(look.mapping, pointer(path, "mapping"), run, issues, ground, body);
    }
    return built;
}

function twoNumbersOf(pair: readonly [Models.OCCT.DesignNumber, Models.OCCT.DesignNumber], path: string, run: DesignRun): Inputs.Base.Vector2 {
    return [numberOf(pair[0], run.parameters, pointer(path, 0)), numberOf(pair[1], run.parameters, pointer(path, 1))];
}

function assetFileOf(id: string, run: DesignRun): Models.OCCT.DesignBuiltImage {
    const asset = run.declaredAssets.find(declared => declared.id === id)!;
    return { url: asset.uri, ...(asset.sha256 === undefined ? {} : { sha256: asset.sha256 }) };
}

function imageOf(image: Models.OCCT.DesignImage, run: DesignRun): Models.OCCT.DesignBuiltImage {
    return assetFileOf(image.asset, run);
}

function decalTextOf(text: Models.OCCT.DesignDecalText, run: DesignRun): Models.OCCT.DesignBuiltDecalText {
    const { font, ...values } = text;
    const given = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as Omit<Models.OCCT.DesignDecalText, "font">;
    return { ...DECAL_TEXT_DEFAULTS, ...given, ...(font === undefined ? {} : { font: assetFileOf(font, run) }) };
}

function decalPictureOf(decal: Models.OCCT.DesignDecal, run: DesignRun): Pick<Models.OCCT.DesignBuiltDecal, "image" | "text"> {
    return decal.text === undefined ? { image: assetFileOf(decal.asset!, run) } : { text: decalTextOf(decal.text, run) };
}

function weightedImageOf(image: Models.OCCT.DesignWeightedImage, key: keyof typeof MAP_STRENGTHS, path: string, run: DesignRun): Models.OCCT.DesignBuiltWeightedImage {
    const built = imageOf(image, run);
    if (image.strength === undefined) {
        return built;
    }
    const strength = numberOf(image.strength, run.parameters, pointer(path, "strength"));
    const limit = MAP_STRENGTHS[key];
    if (strength < 0 || strength > limit.most) {
        throw new DesignProblem(pointer(path, "strength"), `${limit.range}, not ${strength}`);
    }
    return { ...built, strength };
}

function sizeOf(pair: readonly [Models.OCCT.DesignNumber, Models.OCCT.DesignNumber], path: string, run: DesignRun): Inputs.Base.Vector2 {
    const size = twoNumbersOf(pair, path, run);
    size.forEach((side, index) => {
        if (side <= 0) {
            throw new DesignProblem(pointer(path, index), `a size is above 0, not ${side}`);
        }
    });
    return size;
}

function shareOf(value: Models.OCCT.DesignNumber, key: string, path: string, run: DesignRun): number {
    const number = numberOf(value, run.parameters, pointer(path, key));
    if (number < 0 || number > 1) {
        throw new DesignProblem(pointer(path, key), `${key} is from 0 to 1, not ${number}`);
    }
    return number;
}

function mapsOf(maps: Models.OCCT.DesignMaps, path: string, run: DesignRun): Models.OCCT.DesignBuiltMaps {
    const built: Models.OCCT.DesignBuiltMaps = { size: sizeOf(maps.size, pointer(path, "size"), run) };
    if (maps.rotation !== undefined) {
        built.rotation = numberOf(maps.rotation, run.parameters, pointer(path, "rotation"));
    }
    if (maps.offset !== undefined) {
        built.offset = twoNumbersOf(maps.offset, pointer(path, "offset"), run);
    }
    for (const key of ["baseColor", "emissive"] as const) {
        const image = maps[key];
        if (image !== undefined) {
            built[key] = imageOf(image, run);
        }
    }
    for (const key of ["normal", "orm"] as const) {
        const image = maps[key];
        if (image !== undefined) {
            built[key] = weightedImageOf(image, key, pointer(path, key), run);
        }
    }
    return built;
}

function alignedFrame(align: Models.OCCT.DesignEdgeReference, mode: Models.OCCT.DesignMapping["mode"], body: BodyState, path: string, run: DesignRun): Inputs.Base.Frame {
    const frame = edgeFrame(align, body, path, run);
    return mode === "unwrap"
        ? { ...frame, normal: tripleOf(run.base.vector.cross({ first: frame.normal, second: frame.direction })) }
        : frame;
}

function mappingOf(mapping: Models.OCCT.DesignMapping, path: string, run: DesignRun, issues: Models.OCCT.DesignIssue[], ground: Inputs.Base.Frame | undefined, body: BodyState | undefined): Models.OCCT.DesignBuiltMapping {
    const frame = attempt(issues, () => mapping.align !== undefined && body !== undefined
        ? alignedFrame(mapping.align, mapping.mode, body, pointer(path, "align"), run)
        : mapping.frame === undefined ? ground : designFrameOf(mapping.frame, run.parameters, pointer(path, "frame"), run.base)) ?? ground;
    const seams = mapping.seams === undefined || body === undefined ? undefined : mapping.seams.flatMap((reference, index) => attempt(issues, () => resolveEdges(reference, contextOf(body, run), pointer(path, "seams", index))) ?? []);
    return { mode: mapping.mode, ...(frame === undefined ? {} : { frame }), ...(seams === undefined ? {} : { seams: [...new Set(seams)].sort((first, second) => first - second) }) };
}

function decalOf(decal: Models.OCCT.DesignDecal, path: string, body: BodyState, run: DesignRun): Models.OCCT.DesignBuiltDecal {
    const faces = resolveFaces(decal.on, contextOf(body, run), pointer(path, "on"));
    const built: Models.OCCT.DesignBuiltDecal = { id: decal.id, ...decalPictureOf(decal, run), faces, frame: decalFrame(decal, faces, body, path, run), size: sizeOf(decal.size, pointer(path, "size"), run) };
    if (decal.rotation !== undefined) {
        built.rotation = numberOf(decal.rotation, run.parameters, pointer(path, "rotation"));
    }
    if (decal.opacity !== undefined) {
        built.opacity = shareOf(decal.opacity, "opacity", path, run);
    }
    return built;
}

function groundOf(document: Models.OCCT.DesignPartDocument): Inputs.Base.Frame | undefined {
    return document.up === "z" ? Z_UP_GROUND : undefined;
}

function materialIdOf(value: Models.OCCT.DesignText, materials: readonly Models.OCCT.DesignMaterial[], path: string, run: DesignRun): string {
    const id = textOf(value, run.parameters, path);
    if (!materials.some(material => material.id === id)) {
        throw new DesignProblem(path, `${JSON.stringify(id)} is not a material of this document`);
    }
    return id;
}

function materialOf(materials: Models.OCCT.DesignMaterial[], id: string, run: DesignRun, issues: Models.OCCT.DesignIssue[]): Models.OCCT.DesignBuiltMaterial | undefined {
    const index = materials.findIndex(material => material.id === id);
    const material = materials[index]!;
    const path = pointer("/materials", index);
    const density = material.density === undefined ? undefined : attempt(issues, () => {
        const value = numberOf(material.density, run.parameters, pointer(path, "density"));
        if (value <= 0) {
            throw new DesignProblem(pointer(path, "density"), `a density is above 0, not ${value}`);
        }
        return value;
    });
    if (material.density !== undefined && density === undefined) {
        return undefined;
    }
    return {
        id,
        ...(material.name === undefined ? {} : { name: material.name }),
        ...(material.standard === undefined ? {} : { standard: material.standard }),
        ...(density === undefined ? {} : { density }),
        properties: propertiesOf(material.properties, pointer(path, "properties"), run, issues),
    };
}

function faceMaterialLookOf(value: Models.OCCT.DesignText, path: string, run: DesignRun, issues: Models.OCCT.DesignIssue[], ground: Inputs.Base.Frame | undefined, worn: Set<number>): WornLook {
    const id = materialIdOf(value, run.materials, path, run);
    const index = run.materials.findIndex(material => material.id === id);
    worn.add(index);
    const appearance = run.materials[index]!.appearance;
    return { material: id, ...(appearance === undefined ? {} : lookOf(appearance, pointer("/materials", index, "appearance"), run, issues, ground)) };
}

function withGroundMapping<T extends BuiltLook>(look: T, ground: Inputs.Base.Frame | undefined, drawsImages: boolean): T {
    return ground === undefined || look.mapping !== undefined || !drawsImages ? look : { ...look, mapping: { mode: Inputs.Base.uvMappingEnum.auto, frame: ground } };
}

function appearanceOf(part: Models.OCCT.DesignPart, partPath: string, material: Models.OCCT.DesignMaterial | undefined, materialPath: string, body: BodyState, run: DesignRun, issues: Models.OCCT.DesignIssue[], ground: Inputs.Base.Frame | undefined, worn: Set<number>): Models.OCCT.DesignBuiltAppearance | undefined {
    if (part.appearance === undefined && material?.appearance === undefined) {
        return undefined;
    }
    const fromMaterial = material?.appearance === undefined ? {} : attempt(issues, () => lookOf(material.appearance!, pointer(materialPath, "appearance"), run, issues, ground)) ?? {};
    const fromPart = part.appearance === undefined ? {} : attempt(issues, () => lookOf(part.appearance!, pointer(partPath, "appearance"), run, issues, ground, body)) ?? {};
    const context = contextOf(body, run);
    const faces = (part.appearance?.faces ?? []).flatMap((entry, index) => {
        const entryPath = pointer(partPath, "appearance", "faces", index);
        const resolved = attempt(issues, (): Models.OCCT.DesignBuiltFaceAppearance => {
            const indexes = resolveFaces(entry.faces, context, pointer(entryPath, "faces"));
            if (entry.material === undefined) {
                return { indexes, ...lookOf(entry, entryPath, run, issues, ground, body) };
            }
            const look = { ...faceMaterialLookOf(entry.material, pointer(entryPath, "material"), run, issues, ground, worn), ...lookOf(entry, entryPath, run, issues, ground, body) };
            return { indexes, ...withGroundMapping(look, ground, look.maps !== undefined) };
        });
        return resolved === undefined ? [] : [resolved];
    });
    const edgeEntries = part.appearance?.edges;
    const edges = (edgeEntries ?? []).flatMap((entry, index) => {
        const entryPath = pointer(partPath, "appearance", "edges", index);
        const resolved = attempt(issues, () => ({
            indexes: resolveEdges(entry.edges, context, pointer(entryPath, "edges")),
            ...(entry.color === undefined ? {} : { color: colourOf(entry.color, pointer(entryPath, "color"), run) }),
        }));
        return resolved === undefined ? [] : [resolved];
    });
    const decalEntries = part.appearance?.decals;
    const decals = (decalEntries ?? []).flatMap((entry, index) => {
        const resolved = attempt(issues, () => decalOf(entry, pointer(partPath, "appearance", "decals", index), body, run));
        return resolved === undefined ? [] : [resolved];
    });
    const merged: BuiltLook = { ...fromMaterial, ...fromPart };
    const look = withGroundMapping(merged, ground, merged.maps !== undefined || faces.some(face => face.material === undefined && face.maps !== undefined));
    const built: Models.OCCT.DesignBuiltAppearance = { ...look, faces, ...(edgeEntries === undefined ? {} : { edges }), ...(decalEntries === undefined ? {} : { decals }) };
    const uvPatches = laysImagesByUv(built) ? uvPatchesOf(body.names, run) : [];
    return uvPatches.length === 0 ? built : { ...built, uvPatches };
}

function declaredParts(document: Models.OCCT.DesignPartDocument, run: DesignRun): Models.OCCT.DesignPart[] {
    return document.parts ?? run.order.filter(name => run.bodies.has(name)).map(name => ({ id: name, body: name }));
}

/**
 * The parts of a built document: each part's body with its evaluated properties, material and
 * appearance, its volume and, when its material has a density, its mass in kilograms. A part whose
 * body failed, waits for a script, or was lost when a feature that changes it was skipped is left out,
 * and why is added to `issues`, as is any property, material value, face look or edge colour that
 * could not be evaluated. A look whose images are aligned to an edge or cut along seams that cannot be
 * found keeps its colour, finish and images, laid without them. A part whose body was suppressed, or made by a feature skipped because
 * something it read was suppressed, is left out with no issue: that is an option switched off, not a
 * problem.
 */
export function buildParts(document: Models.OCCT.DesignPartDocument, run: DesignRun, issues: Models.OCCT.DesignIssue[]): Models.OCCT.DesignBuiltPart<TopoDS_Shape>[] {
    const materials = document.materials ?? [];
    const builtMaterials = new Map<string, Models.OCCT.DesignBuiltMaterial | undefined>();
    const metres = run.base.math.convertLength({ value: 1, from: unitOfDocument(document), to: Inputs.Base.unitOfLengthEnum.metre });
    const version = versionOf(document);
    const builtPart = (part: Models.OCCT.DesignPart, index: number): Models.OCCT.DesignBuiltPart<TopoDS_Shape> | undefined => {
        const path = pointer("/parts", index);
        const body = run.bodies.get(part.body);
        if (body === undefined) {
            const reason = run.failed.get(bodyKey(part.body));
            if (reason === "suppressed") {
                return undefined;
            }
            const message = reason === "pending"
                ? `the body "${part.body}" waits for the outcome of its script, so the part was not built yet`
                : reason === "skipped"
                    ? `the body "${part.body}" was not built, as a feature that changes it was skipped`
                    : `the body "${part.body}" failed, so the part was not built`;
            issues.push({ path: pointer(path, "body"), message });
            return undefined;
        }
        const gauge = gaugeNamed(document, part.body, run, issues);
        const materialId = part.material === undefined ? gauge : attempt(issues, () => materialIdOf(part.material!, materials, pointer(path, "material"), run));
        const materialIndex = materials.findIndex(material => material.id === materialId);
        if (materialId !== undefined && !builtMaterials.has(materialId)) {
            builtMaterials.set(materialId, materialOf(materials, materialId, run, issues));
        }
        const material = materialId === undefined ? undefined : builtMaterials.get(materialId);
        const worn = new Set<number>();
        const appearance = appearanceOf(part, path, materials[materialIndex], pointer("/materials", materialIndex), body, run, issues, groundOf(document), worn);
        const measured = volumeOf(body.shape, run);
        const volume = measured?.volume;
        if (volume === undefined && material?.density !== undefined) {
            issues.push({ path: pointer(path, "body"), message: `the body "${part.body}" is not a solid, so the part has no volume or mass` });
        }
        const connectors = (part.connectors ?? []).flatMap((declared, connectorIndex): Models.OCCT.DesignBuiltConnector[] => connectorMembers(declared, document).flatMap(member => {
            const frame = attempt(issues, () => connectorFrame(member.connector, body, pointer(path, "connectors", connectorIndex), run));
            return frame === undefined ? [] : [{ id: member.id, frame }];
        }));
        const properties = propertiesOf(part.properties, pointer(path, "properties"), run, issues);
        const reads = new Set([...body.reads, ...parametersIn({ material: part.material, appearance: part.appearance, properties: part.properties, connectors: part.connectors, materialEntry: materials[materialIndex], wornMaterials: [...worn].map(index => materials[index]) }, run.parameters)]);
        const values = declaredValues(reads, run.parameters, run.derived);
        const itemKey = itemKeyOf(document.id, part.id, values);
        return {
            id: part.id,
            itemKey,
            buildKey: buildKeyOf(itemKey, version),
            parameters: values,
            name: part.name ?? part.id,
            body: part.body,
            shape: body.shape.clone(),
            shapeHash: body.hash,
            faceNames: body.names.map(list => [...list]),
            properties,
            connectors,
            ...(measured === undefined ? {} : { volume: measured.volume, center: [...measured.center] }),
            ...(material === undefined ? {} : { material }),
            ...(appearance === undefined ? {} : { appearance }),
            ...(material?.density === undefined || volume === undefined ? {} : { mass: volume * metres ** DIMENSIONS * material.density }),
            ...sheetOf(body, gauge),
        };
    };
    const built: Models.OCCT.DesignBuiltPart<TopoDS_Shape>[] = [];
    return cleanedUpOnError(() => {
        declaredParts(document, run).forEach((part, index) => {
            const made = builtPart(part, index);
            if (made !== undefined) {
                built.push(made);
            }
        });
        return built;
    }, () => built.forEach(part => release(part.shape)));
}

function gaugeNamed(document: Models.OCCT.DesignPartDocument, body: string, run: DesignRun, issues: Models.OCCT.DesignIssue[]): string | undefined {
    const index = document.features.findIndex(feature => feature.id === body && isSheetStart(feature.type));
    const start = document.features[index] as SheetStartFeature | undefined;
    return start === undefined ? undefined : attempt(issues, () => gaugeOf(start, pointer("/features", index), run)?.id);
}

function sheetOf(body: BodyState, gauge: string | undefined): Pick<Models.OCCT.DesignBuiltPart<TopoDS_Shape>, "sheet"> {
    const sheet = body.sheet === undefined ? undefined : builtSheetOf(body.sheet.record, gauge);
    return sheet === undefined ? {} : { sheet };
}

interface MeasuredVolume {
    volume: number;
    center: Inputs.Base.Point3;
}

const volumes = new WeakMap<TopoDS_Shape, MeasuredVolume | null>();

function volumeOf(shape: TopoDS_Shape, run: DesignRun): MeasuredVolume | undefined {
    let measured = volumes.get(shape);
    if (measured === undefined) {
        const [properties] = isSolid(shape, run) ? massesAndCentres(run.occ.VolumePropertiesOfEach([shape])) : [];
        measured = properties === undefined ? null : { volume: properties.mass, center: properties.centre };
        volumes.set(shape, measured);
    }
    return measured ?? undefined;
}

function isSolid(shape: TopoDS_Shape, run: DesignRun): boolean {
    const type = run.occt.shapes.shape.getShapeType({ shape });
    if (type === Inputs.OCCT.shapeTypeEnum.solid || type === Inputs.OCCT.shapeTypeEnum.compSolid) {
        return true;
    }
    if (type !== Inputs.OCCT.shapeTypeEnum.compound) {
        return false;
    }
    const solids = run.occt.shapes.solid.getSolids({ shape });
    const solid = solids.length > 0;
    solids.forEach(release);
    return solid;
}
