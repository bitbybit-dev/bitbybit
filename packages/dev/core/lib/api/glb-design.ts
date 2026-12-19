import { hexChannels } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-forms";
import { srgbToLinear } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-space";
import { glbFileOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb";
import { millimetresPerUnitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/lengths";
import { DEFAULT_COLORS, MATERIAL_DEFAULTS } from "./constants";
import {
    ALIGNMENT, ARRAY_BUFFER, CHANNEL_MAX, ELEMENT_ARRAY_BUFFER, EMISSIVE_STRENGTH, FLOAT, GENERATOR, IDENTITY, IMAGE_KINDS, LINEAR, LINEAR_MIPMAP_LINEAR, MATERIALS_VARIANTS, MILLIMETRES_PER_METRE,
    POSITION_SIZE, REPEAT, ROOT_NAME, SHORT_INDEX_LIMIT, UNSIGNED_INT, UNSIGNED_SHORT, UV_SIZE, Z_UP_TO_Y_UP,
} from "./glb-design.constants";
import { lookGroupsOf, lookMeshesOf } from "./draw-appearance";
import type { FaceLook, LookGroup, LookMesh, LookMeshSource } from "./draw-appearance";
import { lookImagesOf, lookMapsKeyOf } from "./draw-look-maps";
import { checkDrawableMesh } from "./mesh-checks";
import type { GlbDesign, GlbDesignComponent, GlbDesignPart, GlbDesignVariantPart } from "./glb-design-types";
import type {
    DressedGroup, NamedDressing, GltfAccessor, GltfBounds, GltfBufferView, GltfImageOut, GltfMaterial, GltfMeshOut, GltfNodeOut, GltfPrimitive, GltfTextureInfo, GltfTextureOut, ImageKind,
} from "./glb-gltf-types";
import type * as Models from "./models";

function bytesOf(array: Float32Array | Uint16Array | Uint32Array): Uint8Array {
    return new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
}

function imageKindOf(bytes: Uint8Array): ImageKind | undefined {
    return IMAGE_KINDS.find(kind => kind.signature.every(([at, expected]) => expected.every((byte, index) => bytes[at + index] === byte)));
}

function imageNameOf(url: string): string | undefined {
    if (url.startsWith("data:")) {
        return undefined;
    }
    const name = url.split(/[?#]/)[0]!.split("/").pop();
    return name === undefined || name.length === 0 ? undefined : name;
}

function boundsOf(positions: Float32Array): GltfBounds {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    positions.forEach((value, at) => {
        const axis = at % POSITION_SIZE;
        min[axis] = Math.min(min[axis]!, value);
        max[axis] = Math.max(max[axis]!, value);
    });
    return { min, max };
}

function linearColorOf(color: string, owner: string): number[] {
    const channels = hexChannels(color);
    if (channels === undefined) {
        throw new Error(`The color ${color} of ${owner} is not a hex color`);
    }
    return channels.map(channel => srgbToLinear(channel / CHANNEL_MAX));
}

function isIdentity(matrix: readonly number[]): boolean {
    return matrix.length === IDENTITY.length && matrix.every((value, index) => value === IDENTITY[index]);
}

function imagesOf(maps: Models.OCCT.DesignBuiltMaps | undefined): Models.OCCT.DesignBuiltImage[] {
    return lookImagesOf(maps).map(entry => entry.image);
}

/**
 * The urls of the images a design's looks draw, each once, in the order the parts and their face
 * entries give them: the images whose bytes `designGlbOf` takes.
 * @param design - The parts of the design
 * @returns The urls
 * @beta
 */
export function designImageUrlsOf(design: Pick<GlbDesign, "parts" | "variants">): string[] {
    const parts = [...design.parts, ...(design.variants ?? []).flatMap(variant => variant.parts)];
    const urls = parts.flatMap(part => [part.appearance, ...part.appearance?.faces ?? []].flatMap(look => imagesOf(look?.maps).map(image => image.url)));
    return [...new Set(urls)];
}

function placementKeyOf(look: FaceLook): string {
    if (look.maps === undefined) {
        return "";
    }
    const { size, rotation, offset } = look.maps;
    return lookMapsKeyOf({ mapping: look.mapping, maps: { size, ...(rotation === undefined ? {} : { rotation }), ...(offset === undefined ? {} : { offset }) } });
}

function dressedGroupsOf(dressings: readonly (readonly LookGroup[])[]): DressedGroup[] {
    const groupOfFace = dressings.map(groups => new Map(groups.flatMap(group => group.faces.map(face => [face, group] as const))));
    const dressed = new Map<string, DressedGroup>();
    for (const group of dressings[0]!) {
        for (const face of group.faces) {
            const worn = groupOfFace.map(groups => groups.get(face)!);
            const key = JSON.stringify(worn.map(each => each.key));
            const known = dressed.get(key);
            if (known) {
                known.group.faces.push(face);
            } else {
                dressed.set(key, { group: { key, look: group.look, faces: [face] }, dressings: worn });
            }
        }
    }
    return [...dressed.values()];
}

function textureInfoOf(index: number, texCoord: number): GltfTextureInfo {
    return texCoord === 0 ? { index } : { index, texCoord };
}

function lookNamesOf(part: GlbDesignPart, faceColor: string): Map<string, string> {
    const names = new Map<string, string>();
    const appearance = part.appearance;
    const partName = part.material?.name ?? part.material?.id ?? part.name;
    (appearance?.faces ?? []).forEach((entry, index) => {
        const [group] = lookGroupsOf({ ...appearance!, faces: [{ ...entry, indexes: [0] }] }, [0], faceColor);
        names.set(group!.key, entry.material ?? `${part.name} faces ${index + 1}`);
    });
    const [base] = lookGroupsOf(appearance === undefined ? undefined : { ...appearance, faces: [] }, [0], faceColor);
    names.set(base!.key, partName);
    return names;
}

class GlbWriter {
    readonly bufferViews: GltfBufferView[] = [];
    readonly accessors: GltfAccessor[] = [];
    readonly images: GltfImageOut[] = [];
    readonly textures: GltfTextureOut[] = [];
    readonly materials: GltfMaterial[] = [];
    readonly meshes: GltfMeshOut[] = [];
    readonly extensionsUsed = new Set<string>();
    readonly extensionsRequired = new Set<string>();
    private readonly pieces: Uint8Array[] = [];
    private byteLength = 0;
    private readonly materialOfKey = new Map<string, number>();
    private readonly textureOfKey = new Map<string, number>();
    private readonly meshOfPart = new Map<string, number | undefined>();
    private readonly parts: ReadonlyMap<string, GlbDesignPart>;
    private readonly variantParts: readonly ReadonlyMap<string, GlbDesignVariantPart>[];
    private readonly faceColor: string;

    constructor(private readonly design: GlbDesign) {
        this.parts = new Map(design.parts.map(part => [part.id, part]));
        this.variantParts = (design.variants ?? []).map(variant => new Map(variant.parts.map(part => [part.id, part])));
        this.faceColor = design.faceColor ?? DEFAULT_COLORS.FACE;
    }

    binary(): Uint8Array {
        const result = new Uint8Array(this.byteLength);
        let at = 0;
        for (const piece of this.pieces) {
            result.set(piece, at);
            at += piece.length;
        }
        return result;
    }

    meshOf(partId: string, owner: string): number | undefined {
        if (this.meshOfPart.has(partId)) {
            return this.meshOfPart.get(partId);
        }
        const part = this.parts.get(partId);
        if (part === undefined) {
            throw new Error(`${owner} places the part ${partId}, which the design does not have`);
        }
        const mesh = this.design.meshes.get(partId);
        if (mesh === undefined) {
            throw new Error(`The part ${part.name} has no mesh to write`);
        }
        checkDrawableMesh(mesh);
        const index = this.meshFrom(part, mesh);
        this.meshOfPart.set(partId, index);
        return index;
    }

    private meshFrom(part: GlbDesignPart, mesh: LookMeshSource): number | undefined {
        const faces = mesh.faceList.map(face => face.faceIndex);
        const dressings = [part, ...this.variantParts.map(parts => parts.get(part.id) ?? part)];
        const dressed = dressedGroupsOf(dressings.map(dressing => lookGroupsOf(dressing.appearance, faces, this.faceColor)));
        const names = dressings.map(dressing => lookNamesOf({ ...dressing, name: part.name }, this.faceColor));
        const primitives = lookMeshesOf(mesh, dressed.map(each => each.group)).flatMap((look, at) => look.indices.length === 0
            ? []
            : [this.primitiveOf(mesh, look, dressed[at]!.dressings.map((group, dressing) => ({ group, name: names[dressing]!.get(group.key) ?? part.name })))]);
        if (primitives.length === 0) {
            return undefined;
        }
        this.meshes.push({ name: part.name, primitives });
        return this.meshes.length - 1;
    }

    private primitiveOf(mesh: LookMeshSource, look: LookMesh, dressings: readonly NamedDressing[]): GltfPrimitive {
        const vertices = look.positions.length / POSITION_SIZE;
        const attributes: Record<string, number> = {
            POSITION: this.accessor(look.positions, "VEC3", ARRAY_BUFFER, boundsOf(look.positions)),
            NORMAL: this.accessor(look.normals, "VEC3", ARRAY_BUFFER),
        };
        const placements: string[] = [];
        const texCoordOf = (group: LookGroup): number => {
            const placement = placementKeyOf(group.look);
            if (placement.length === 0) {
                return 0;
            }
            if (!placements.includes(placement)) {
                const uvs = group === dressings[0]!.group ? look.uvs : lookMeshesOf(mesh, [{ ...look.group, look: group.look }])[0]!.uvs;
                attributes[`TEXCOORD_${placements.length}`] = this.accessor(uvs!, "VEC2", ARRAY_BUFFER);
                placements.push(placement);
            }
            return placements.indexOf(placement);
        };
        const materials = dressings.map(({ group, name }) => this.materialOf(group, name, texCoordOf(group)));
        const indices = vertices < SHORT_INDEX_LIMIT ? Uint16Array.from(look.indices) : look.indices;
        const primitive: GltfPrimitive = { attributes, indices: this.accessor(indices, "SCALAR", ELEMENT_ARRAY_BUFFER), material: materials[0]! };
        if (materials.length > 1) {
            const variantsOf = new Map<number, number[]>();
            materials.slice(1).forEach((material, variant) => variantsOf.set(material, [...variantsOf.get(material) ?? [], variant]));
            primitive.extensions = { [MATERIALS_VARIANTS]: { mappings: [...variantsOf].map(([material, variants]) => ({ material, variants })) } };
        }
        return primitive;
    }

    private view(bytes: Uint8Array, target?: number): number {
        const padded = Math.ceil(bytes.length / ALIGNMENT) * ALIGNMENT;
        this.bufferViews.push({ buffer: 0, byteOffset: this.byteLength, byteLength: bytes.length, ...(target === undefined ? {} : { target }) });
        this.pieces.push(bytes);
        if (padded > bytes.length) {
            this.pieces.push(new Uint8Array(padded - bytes.length));
        }
        this.byteLength += padded;
        return this.bufferViews.length - 1;
    }

    private accessor(array: Float32Array | Uint16Array | Uint32Array, type: GltfAccessor["type"], target: number, bounds?: GltfBounds): number {
        const componentType = array instanceof Float32Array ? FLOAT : array instanceof Uint16Array ? UNSIGNED_SHORT : UNSIGNED_INT;
        const size = type === "VEC3" ? POSITION_SIZE : type === "VEC2" ? UV_SIZE : 1;
        this.accessors.push({ bufferView: this.view(bytesOf(array), target), componentType, count: array.length / size, type, ...bounds });
        return this.accessors.length - 1;
    }

    private materialOf(group: LookGroup, name: string, texCoord: number): number {
        const key = texCoord === 0 ? group.key : `${group.key}|${texCoord}`;
        const known = this.materialOfKey.get(key);
        if (known !== undefined) {
            return known;
        }
        this.materials.push(this.materialFrom(group.look, name, texCoord));
        this.materialOfKey.set(key, this.materials.length - 1);
        return this.materials.length - 1;
    }

    private materialFrom(look: FaceLook, name: string, texCoord: number): GltfMaterial {
        const material: GltfMaterial = {
            name,
            pbrMetallicRoughness: {
                baseColorFactor: [...linearColorOf(look.color, name), look.opacity],
                metallicFactor: look.metallic ?? MATERIAL_DEFAULTS.METALNESS.OCCT,
                roughnessFactor: look.roughness ?? MATERIAL_DEFAULTS.ROUGHNESS.OCCT,
            },
        };
        for (const { slot, image, strength } of lookImagesOf(look.maps)) {
            const texture = textureInfoOf(this.textureOf(image), texCoord);
            if (slot === "baseColor") {
                material.pbrMetallicRoughness.baseColorTexture = texture;
            } else if (slot === "orm") {
                material.pbrMetallicRoughness.metallicRoughnessTexture = texture;
                material.occlusionTexture = strength === 1 ? texture : { ...texture, strength };
            } else if (slot === "normal") {
                material.normalTexture = strength === 1 ? texture : { ...texture, scale: strength };
            } else {
                material.emissiveTexture = texture;
            }
        }
        this.emit(material, look);
        if (look.opacity < 1) {
            material.alphaMode = "BLEND";
        }
        return material;
    }

    private emit(material: GltfMaterial, look: FaceLook): void {
        if (look.emissive === undefined) {
            return;
        }
        const strength = look.emissiveStrength ?? 1;
        const factor = linearColorOf(look.emissive, material.name);
        material.emissiveFactor = strength < 1 ? factor.map(channel => channel * strength) : factor;
        if (strength > 1) {
            material.extensions = { [EMISSIVE_STRENGTH]: { emissiveStrength: strength } };
            this.extensionsUsed.add(EMISSIVE_STRENGTH);
        }
    }

    private textureOf(image: Models.OCCT.DesignBuiltImage): number {
        const key = image.sha256?.toLowerCase() ?? image.url;
        const known = this.textureOfKey.get(key);
        if (known !== undefined) {
            return known;
        }
        const bytes = this.design.images?.get(image.url);
        if (bytes === undefined) {
            throw new Error(`The image ${image.url} has no bytes to write`);
        }
        const kind = imageKindOf(bytes);
        if (kind === undefined) {
            throw new Error(`The image ${image.url} is not a PNG, JPEG, WebP or KTX2 image`);
        }
        const name = imageNameOf(image.url);
        this.images.push({ bufferView: this.view(bytes), mimeType: kind.mimeType, ...(name === undefined ? {} : { name }) });
        const source = this.images.length - 1;
        if (kind.extension === undefined) {
            this.textures.push({ sampler: 0, source });
        } else {
            this.textures.push({ sampler: 0, extensions: { [kind.extension]: { source } } });
            this.extensionsUsed.add(kind.extension);
            this.extensionsRequired.add(kind.extension);
        }
        this.textureOfKey.set(key, this.textures.length - 1);
        return this.textures.length - 1;
    }
}

function rootOf(design: GlbDesign): GltfNodeOut {
    const scale = millimetresPerUnitOf(design.units.length) / MILLIMETRES_PER_METRE;
    return {
        name: design.name ?? ROOT_NAME,
        ...(design.up === "z" ? { rotation: Z_UP_TO_Y_UP } : {}),
        ...(scale === 1 ? {} : { scale: [scale, scale, scale] }),
    };
}

function componentNodeOf(writer: GlbWriter, component: GlbDesignComponent): GltfNodeOut {
    const mesh = component.part === undefined ? undefined : writer.meshOf(component.part, `The component ${component.path}`);
    return {
        name: component.name,
        ...(isIdentity(component.matrix) ? {} : { matrix: [...component.matrix] }),
        ...(mesh === undefined ? {} : { mesh }),
    };
}

function nodesOf(writer: GlbWriter, design: GlbDesign): GltfNodeOut[] {
    const nodes: GltfNodeOut[] = [rootOf(design)];
    const children = new Map<number, number[]>();
    const adopt = (parent: number, child: number): void => {
        children.set(parent, [...children.get(parent) ?? [], child]);
    };
    if (design.components === undefined) {
        for (const part of design.parts) {
            const mesh = writer.meshOf(part.id, `The part ${part.name}`);
            nodes.push({ name: part.name, ...(mesh === undefined ? {} : { mesh }) });
            adopt(0, nodes.length - 1);
        }
    } else {
        const nodeOfPath = new Map<string, number>();
        for (const component of design.components) {
            nodes.push(componentNodeOf(writer, component));
            nodeOfPath.set(component.path, nodes.length - 1);
        }
        design.components.forEach((component, index) => adopt(component.parent === undefined ? 0 : nodeOfPath.get(component.parent) ?? 0, index + 1));
    }
    return nodes.map((node, index) => children.has(index) ? { ...node, children: children.get(index)! } : node);
}

const listed = <T>(key: string, items: readonly T[]): Record<string, readonly T[]> => items.length === 0 ? {} : { [key]: items };

/**
 * Writes a design as a glb file, the binary form of glTF 2.0. Each part becomes one mesh with a
 * primitive per look its faces wear, shared by every node that places it; the nodes follow the
 * components, sub-assemblies as nodes without a mesh, or give each part one node when the design has
 * no components. Looks become metallic-roughness materials, one per distinct look, named after the
 * material a face entry names, else the part's material, else the part. A look that draws images
 * carries texture coordinates laid by its mapping and placed by its maps, and the images are
 * embedded: PNG and JPEG as they are, WebP and KTX2 through the `EXT_texture_webp` and
 * `KHR_texture_basisu` extensions, which the file then requires. Each of the design's `variants`
 * becomes a `KHR_materials_variants` variant: faces a variant dresses apart get primitives of their
 * own, every primitive names the material of each variant, and a variant that lays its images
 * differently reads them from texture coordinates of its own. The root node stands the design on
 * glTF's Y up and scales it to metres. A part without a mesh, a component placing a part the design
 * does not have, and an image without bytes or of another kind are refused, so nothing is dropped
 * without a word.
 * @param design - The design, with a mesh per part and the bytes of its images
 * @returns The bytes of the glb file
 * @beta
 */
export function designGlbOf(design: GlbDesign): Uint8Array {
    const writer = new GlbWriter(design);
    const nodes = nodesOf(writer, design);
    const binary = writer.binary();
    const variants = (design.variants ?? []).map(variant => ({ name: variant.name }));
    if (variants.length > 0) {
        writer.extensionsUsed.add(MATERIALS_VARIANTS);
    }
    const json = {
        asset: { version: "2.0", generator: GENERATOR },
        ...listed("extensionsUsed", [...writer.extensionsUsed]),
        ...listed("extensionsRequired", [...writer.extensionsRequired]),
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes,
        ...listed("meshes", writer.meshes),
        ...listed("materials", writer.materials),
        ...listed("textures", writer.textures),
        ...listed("images", writer.images),
        ...listed("samplers", writer.textures.length === 0 ? [] : [{ magFilter: LINEAR, minFilter: LINEAR_MIPMAP_LINEAR, wrapS: REPEAT, wrapT: REPEAT }]),
        ...listed("accessors", writer.accessors),
        ...listed("bufferViews", writer.bufferViews),
        ...listed("buffers", binary.length === 0 ? [] : [{ byteLength: binary.length }]),
        ...(variants.length === 0 ? {} : { extensions: { [MATERIALS_VARIANTS]: { variants } } }),
    };
    return glbFileOf(json, binary);
}
