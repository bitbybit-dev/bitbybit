import { hexChannels } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-forms";
import { srgbToLinear } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-space";
import { glbFileOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/glb";
import { millimetresPerUnitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/lengths";
import { vertexTangentsInto } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-tangents";
import { DEFAULT_COLORS, MATERIAL_DEFAULTS } from "./constants";
import {
    ALIGNMENT, ARRAY_BUFFER, CHANNEL_MAX, CLAMP_TO_EDGE, ELEMENT_ARRAY_BUFFER, EMISSIVE_STRENGTH, FLOAT, GENERATOR, HIDDEN_DECAL, IDENTITY, IMAGE_KINDS, LINEAR, LINEAR_MIPMAP_LINEAR, MATERIALS_VARIANTS,
    MATRIX_SIZE, MILLIMETRES_PER_METRE, POSITION_SIZE, REPEAT, ROOT_NAME, SHORT_INDEX_LIMIT, TANGENT_SIZE, TEXTURE_BASISU, UNSIGNED_INT, UNSIGNED_SHORT, UV_SIZE, Z_UP_TO_Y_UP,
} from "./glb-design.constants";
import { lookGroupsOf, lookMeshesOf } from "./draw-appearance";
import { lookUnwrapsOf } from "./draw-unwraps";
import type { FaceLook, LookGroup, LookMesh, LookMeshSource } from "./draw-appearance";
import { lookKey, looksOfFaces } from "./draw-face-looks";
import { lookUvsOf } from "./draw-look-maps";
import { ktx2TwinOf, lookImagesOf } from "./draw-look-maps-images";
import { lookMapsKeyOf } from "./draw-look-maps-keys";
import { facesOfLooks, mappedFacesOf } from "./look-mesh-faces";
import { decalMeshesOf } from "./draw-decals";
import type { DecalMesh } from "./draw-decals-types";
import { decalFontUrlsOf } from "./decal-text";
import type { ImageDecal } from "./decal-text-types";
import { placedDecalsOf, withDrawnDecals, withShownDecals } from "./glb-decals";
import { checkDrawableMesh } from "./mesh-checks";
import type { GlbDesign, GlbDesignComponent, GlbDesignImageUse, GlbDesignPart, GlbDesignVariantPart } from "./glb-design-types";
import type {
    DressedGroup, NamedDressing, GltfAccessor, GltfBounds, GltfBufferView, GltfImageOut, GltfImageSource, GltfMaterial, GltfMeshOut, GltfNodeOut, GltfPrimitive, GltfSamplerOut, GltfTextureInfo,
    GltfTextureOut, ImageKind,
} from "./glb-gltf-types";
import type * as Inputs from "./inputs";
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

function imageUsesOf(maps: Models.OCCT.DesignBuiltMaps | undefined): GlbDesignImageUse[] {
    return lookImagesOf(maps).map(entry => ({ image: entry.image, use: entry.slot }));
}

/**
 * The urls of the images the looks and decals of a design and its variants draw, each once, in the
 * order the parts and their face entries give them, then the decals' images, then the fonts the text
 * decals are drawn in: the files whose bytes `designGlbOf` takes. A decal of no opacity draws nothing.
 * Experimental: what it takes and returns may still change.
 * @param design - The parts of the design
 * @returns The urls
 * @beta
 */
export function designImageUrlsOf(design: Pick<GlbDesign, "parts" | "variants">): string[] {
    return [...new Set([...designImagesOf(design).map(image => image.url), ...decalFontUrlsOf(dressingsOf(design).map(withShownDecals))])];
}

/**
 * The KTX2 twins the texture library keeps beside the images a design's looks and decals draw
 * (`ktx2TwinOf`), each once with the SHA-256 of its bytes, in the order `designImageUrlsOf` gives the
 * images. Handed to `designGlbOf` with their bytes among its `images`, each goes in the file beside its
 * image through `KHR_texture_basisu`, which the file then uses without requiring it: a viewer that
 * reads it keeps the texture compressed on the GPU, and every other reader takes the image.
 * Experimental: what it takes and returns may still change.
 * @param design - The parts of the design
 * @returns The twins, empty when no image the design draws has one
 * @beta
 */
export function designKtx2TwinsOf(design: Pick<GlbDesign, "parts" | "variants">): Models.OCCT.DesignBuiltImage[] {
    const twins = new Map<string, Models.OCCT.DesignBuiltImage>();
    designImagesOf(design).forEach(image => {
        const twin = ktx2TwinOf(image);
        if (twin !== undefined && !twins.has(twin.url)) {
            twins.set(twin.url, twin);
        }
    });
    return [...twins.values()];
}

/**
 * The sets of faces the looks of a design's parts need laid flat together, in the design and in each
 * variant: one list per part, in the order of the parts. Mesh the parts with them as the `unwraps` of
 * `occt.shapesToMeshes`; a mesh without them lays a look whose mapping is `unwrap` as `box` does.
 * Experimental: what it takes and returns may still change.
 * @param design - The parts of the design
 * @returns The lists, each empty for a part no look of which is laid by `unwrap`
 * @beta
 */
export function designUnwrapsOf(design: Pick<GlbDesign, "parts" | "variants">): Inputs.OCCT.UnwrapFacesDto[][] {
    return design.parts.map(part => {
        const worn = (design.variants ?? []).flatMap(variant => variant.parts.filter(each => each.id === part.id));
        return lookUnwrapsOf([part, ...worn].map(each => each.appearance));
    });
}

/**
 * The PNG and JPEG images a design's looks and decals draw that the texture library keeps no KTX2
 * twin of (`ktx2TwinOf`), each once in the order `designImageUrlsOf` gives them, with what it is
 * drawn as where it first appears. They are the images a caller compresses for the GPU itself and
 * hands to `designGlbOf` through `ktx2Twins`, a normal map in a way that keeps its directions. An
 * image whose bytes `images` lacks or holds in another format is left out.
 * Experimental: what it takes and returns may still change.
 * @param design - The parts of the design and the bytes of its images
 * @returns The images, empty when none needs a twin of its own
 * @beta
 */
export function designKtx2SourcesOf(design: Pick<GlbDesign, "parts" | "variants" | "images">): GlbDesignImageUse[] {
    const sources = new Map<string, GlbDesignImageUse>();
    designImageUsesOf(design).forEach(entry => {
        const bytes = design.images?.get(entry.image.url);
        const kind = bytes === undefined ? undefined : imageKindOf(bytes);
        if (kind !== undefined && kind.extension === undefined && ktx2TwinOf(entry.image) === undefined && !sources.has(entry.image.url)) {
            sources.set(entry.image.url, entry);
        }
    });
    return [...sources.values()];
}

function dressingsOf(design: Pick<GlbDesign, "parts" | "variants">): (GlbDesignPart | GlbDesignVariantPart)[] {
    return [...design.parts, ...(design.variants ?? []).flatMap(variant => variant.parts)];
}

function designImageUsesOf(design: Pick<GlbDesign, "parts" | "variants">): GlbDesignImageUse[] {
    const dressings = dressingsOf(design).map(withShownDecals);
    const looks = dressings.flatMap(part => [part.appearance, ...part.appearance?.faces ?? []].flatMap(look => imageUsesOf(look?.maps)));
    const decals = dressings.flatMap(part => (part.appearance?.decals ?? []).flatMap((decal): GlbDesignImageUse[] => decal.image === undefined ? [] : [{ image: decal.image, use: "decal" }]));
    return [...looks, ...decals];
}

function designImagesOf(design: Pick<GlbDesign, "parts" | "variants">): Models.OCCT.DesignBuiltImage[] {
    return designImageUsesOf(design).map(entry => entry.image);
}

function placementKeyOf({ look, unwrap }: LookGroup): string {
    if (look.maps === undefined) {
        return "";
    }
    const { size, rotation, offset } = look.maps;
    return (unwrap ?? "") + lookMapsKeyOf({ mapping: look.mapping, maps: { size, ...(rotation === undefined ? {} : { rotation }), ...(offset === undefined ? {} : { offset }) } });
}

function dressedGroupsOf(dressings: readonly (readonly LookGroup[])[]): DressedGroup[] {
    const groupOfFace = dressings.map(groups => new Map(groups.flatMap((group, at) => group.faces.map(face => [face, at] as const))));
    const dressed = new Map<string, DressedGroup>();
    for (const group of dressings[0]!) {
        for (const face of group.faces) {
            const worn = groupOfFace.map(groups => groups.get(face)!);
            const key = worn.join();
            const known = dressed.get(key);
            if (known) {
                known.group.faces.push(face);
            } else {
                dressed.set(key, { group: { ...group, faces: [face] }, dressings: worn.map((at, dressing) => dressings[dressing]![at]!) });
            }
        }
    }
    return [...dressed.values()];
}

function drawsNormalMap(look: FaceLook): boolean {
    return lookImagesOf(look.maps).some(({ slot }) => slot === "normal");
}

function textureInfoOf(index: number, texCoord: number): GltfTextureInfo {
    return texCoord === 0 ? { index } : { index, texCoord };
}

function materialNamesOf(design: GlbDesign): Map<string, string> {
    return new Map(dressingsOf(design).flatMap(dressing => dressing.material?.name === undefined ? [] : [[dressing.material.id, dressing.material.name] as const]));
}

function lookNamesOf(part: GlbDesignPart, faceColor: string, materialNames: ReadonlyMap<string, string>): Map<string, string> {
    const names = new Map<string, string>();
    const entries = part.appearance?.faces ?? [];
    const { base, ofFace } = looksOfFaces(part.appearance === undefined ? undefined : { ...part.appearance, faces: entries.map((entry, index) => ({ ...entry, indexes: [index] })) }, faceColor);
    const partName = part.material?.name ?? part.material?.id ?? part.name;
    entries.forEach((entry, index) => {
        names.set(lookKey(ofFace.get(index)!), entry.material === undefined ? `${part.name} faces ${index + 1}` : materialNames.get(entry.material) ?? entry.material);
    });
    names.set(lookKey(base), partName);
    return names;
}

class GlbWriter {
    readonly bufferViews: GltfBufferView[] = [];
    readonly accessors: GltfAccessor[] = [];
    readonly images: GltfImageOut[] = [];
    readonly textures: GltfTextureOut[] = [];
    readonly samplers: GltfSamplerOut[] = [];
    readonly materials: GltfMaterial[] = [];
    readonly meshes: GltfMeshOut[] = [];
    readonly extensionsUsed = new Set<string>();
    readonly extensionsRequired = new Set<string>();
    readonly pieces: Uint8Array[] = [];
    byteLength = 0;
    private readonly materialOfKey = new Map<string, number>();
    private readonly textureOfKey = new Map<string, number>();
    private readonly imageOfBytes = new Map<Uint8Array, GltfImageSource>();
    private readonly samplerOfWrap = new Map<number, number>();
    private readonly meshOfPart = new Map<string, number | undefined>();
    private readonly parts: ReadonlyMap<string, GlbDesignPart>;
    private readonly variantParts: readonly ReadonlyMap<string, GlbDesignVariantPart>[];
    private readonly faceColor: string;
    private readonly materialNames: ReadonlyMap<string, string>;

    constructor(private readonly design: GlbDesign) {
        this.parts = new Map(design.parts.map(part => [part.id, part]));
        this.materialNames = materialNamesOf(design);
        this.variantParts = (design.variants ?? []).map(variant => new Map(variant.parts.map(part => [part.id, part])));
        this.faceColor = design.faceColor ?? DEFAULT_COLORS.FACE;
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
        const names = dressings.map(dressing => lookNamesOf({ ...dressing, name: part.name }, this.faceColor, this.materialNames));
        const looks = lookMeshesOf(mesh, dressed.map(each => each.group)).flatMap((look, at) => look.indices.length === 0
            ? []
            : [this.primitiveOf(mesh, look, dressed[at]!.dressings.map((group, dressing) => ({ group, name: names[dressing]!.get(group.key) ?? part.name })))]);
        const decals = placedDecalsOf(dressings).flatMap(({ first, worn }) => decalMeshesOf(mesh, [first], false).map(decal => this.decalPrimitiveOf(decal, worn)));
        const primitives = [...looks, ...decals];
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
        const placedUvs: Float32Array[] = [];
        const texCoordOf = (group: LookGroup): number => {
            const placement = placementKeyOf(group);
            if (placement.length === 0) {
                return 0;
            }
            if (!placements.includes(placement)) {
                const uvs = group === dressings[0]!.group ? look.uvs : this.uvsWorn(mesh, { ...group, faces: look.group.faces });
                attributes[`TEXCOORD_${placements.length}`] = this.accessor(uvs!, "VEC2", ARRAY_BUFFER);
                placements.push(placement);
                placedUvs.push(uvs!);
            }
            return placements.indexOf(placement);
        };
        const worn = dressings.map(({ group, name }) => {
            const texCoord = texCoordOf(group);
            return { texCoord, material: this.materialOf(group, name, texCoord), normalMapped: drawsNormalMap(group.look) };
        });
        const materials = worn.map(each => each.material);
        const normalTexCoords = new Set(worn.flatMap(each => each.normalMapped ? [each.texCoord] : []));
        if (normalTexCoords.size === 1) {
            const [texCoord] = normalTexCoords;
            const tangents = vertexTangentsInto(look.positions, look.normals, placedUvs[texCoord!]!, look.indices, new Float32Array(vertices * TANGENT_SIZE));
            attributes["TANGENT"] = this.accessor(tangents, "VEC4", ARRAY_BUFFER);
        }
        return this.primitiveWearing(attributes, vertices, look.indices, materials);
    }

    private uvsWorn(mesh: LookMeshSource, group: LookGroup): Float32Array | undefined {
        const [faces] = facesOfLooks(mesh, [group]);
        return lookUvsOf([mappedFacesOf(mesh, group, faces!)], false);
    }

    private primitiveWearing(attributes: Record<string, number>, vertices: number, triangles: Uint32Array, materials: readonly number[]): GltfPrimitive {
        const indices = vertices < SHORT_INDEX_LIMIT ? Uint16Array.from(triangles) : triangles;
        const primitive: GltfPrimitive = { attributes, indices: this.accessor(indices, "SCALAR", ELEMENT_ARRAY_BUFFER), material: materials[0]! };
        if (materials.length > 1) {
            const variantsOf = new Map<number, number[]>();
            materials.slice(1).forEach((material, variant) => {
                const wearing = variantsOf.get(material);
                if (wearing) {
                    wearing.push(variant);
                } else {
                    variantsOf.set(material, [variant]);
                }
            });
            primitive.extensions = { [MATERIALS_VARIANTS]: { mappings: [...variantsOf].map(([material, variants]) => ({ material, variants })) } };
        }
        return primitive;
    }

    private decalPrimitiveOf(decal: DecalMesh, worn: readonly (ImageDecal | undefined)[]): GltfPrimitive {
        const vertices = decal.positions.length / POSITION_SIZE;
        const attributes: Record<string, number> = {
            POSITION: this.accessor(decal.positions, "VEC3", ARRAY_BUFFER, boundsOf(decal.positions)),
            NORMAL: this.accessor(decal.normals, "VEC3", ARRAY_BUFFER),
            TEXCOORD_0: this.accessor(decal.uvs, "VEC2", ARRAY_BUFFER),
        };
        return this.primitiveWearing(attributes, vertices, decal.indices, worn.map(each => each === undefined ? this.hiddenDecalMaterial(decal.decal) : this.decalMaterialOf(each)));
    }

    private decalMaterialOf(decal: ImageDecal): number {
        const opacity = decal.opacity ?? 1;
        const key = JSON.stringify(["decal", this.textureOf(decal.image, CLAMP_TO_EDGE), opacity]);
        return this.decalMaterial(key, decal.id, decal.image, opacity, "BLEND");
    }

    private hiddenDecalMaterial(decal: ImageDecal): number {
        return this.decalMaterial(HIDDEN_DECAL, HIDDEN_DECAL, decal.image, 0, "MASK");
    }

    private decalMaterial(key: string, name: string, image: Models.OCCT.DesignBuiltImage, opacity: number, alphaMode: "BLEND" | "MASK"): number {
        const known = this.materialOfKey.get(key);
        if (known !== undefined) {
            return known;
        }
        this.materials.push({
            name,
            pbrMetallicRoughness: {
                baseColorFactor: [1, 1, 1, opacity],
                baseColorTexture: { index: this.textureOf(image, CLAMP_TO_EDGE) },
                metallicFactor: MATERIAL_DEFAULTS.METALNESS.DECAL,
                roughnessFactor: MATERIAL_DEFAULTS.ROUGHNESS.DECAL,
            },
            alphaMode,
        });
        this.materialOfKey.set(key, this.materials.length - 1);
        return this.materials.length - 1;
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
        const size = type === "VEC4" ? TANGENT_SIZE : type === "VEC3" ? POSITION_SIZE : type === "VEC2" ? UV_SIZE : 1;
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
            const texture = textureInfoOf(this.textureOf(image, REPEAT), texCoord);
            if (slot === "baseColor") {
                material.pbrMetallicRoughness.baseColorTexture = texture;
            } else if (slot === "orm") {
                material.pbrMetallicRoughness.metallicRoughnessTexture = texture;
                const occlusion = Math.min(Math.max(strength, 0), 1);
                material.occlusionTexture = occlusion === 1 ? texture : { ...texture, strength: occlusion };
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

    private textureOf(image: Models.OCCT.DesignBuiltImage, wrap: number): number {
        const key = JSON.stringify([image.url, image.sha256?.toLowerCase() ?? null, wrap]);
        const known = this.textureOfKey.get(key);
        if (known !== undefined) {
            return known;
        }
        const { source, extension } = this.imageOf(image);
        const sampler = this.samplerOf(wrap);
        const twin = extension === undefined ? this.twinOf(image) : undefined;
        if (extension !== undefined) {
            this.extensionsUsed.add(extension);
            this.extensionsRequired.add(extension);
            this.textures.push({ sampler, extensions: { [extension]: { source } } });
        } else if (twin !== undefined) {
            this.extensionsUsed.add(TEXTURE_BASISU);
            this.textures.push({ sampler, source, extensions: { [TEXTURE_BASISU]: { source: twin } } });
        } else {
            this.textures.push({ sampler, source });
        }
        this.textureOfKey.set(key, this.textures.length - 1);
        return this.textures.length - 1;
    }

    private twinOf(image: Models.OCCT.DesignBuiltImage): number | undefined {
        const library = ktx2TwinOf(image);
        const given = this.design.ktx2Twins?.get(image.url);
        const twin = library !== undefined && this.design.images?.get(library.url) !== undefined ? library : given === undefined ? undefined : { url: given };
        if (twin === undefined) {
            return undefined;
        }
        const made = this.imageOf(twin);
        if (made.extension !== TEXTURE_BASISU) {
            throw new Error(`The image ${twin.url} is not a KTX2 image`);
        }
        return made.source;
    }

    private samplerOf(wrap: number): number {
        const known = this.samplerOfWrap.get(wrap);
        if (known !== undefined) {
            return known;
        }
        this.samplers.push({ magFilter: LINEAR, minFilter: LINEAR_MIPMAP_LINEAR, wrapS: wrap, wrapT: wrap });
        this.samplerOfWrap.set(wrap, this.samplers.length - 1);
        return this.samplers.length - 1;
    }

    private imageOf(image: Models.OCCT.DesignBuiltImage): GltfImageSource {
        const bytes = this.design.images?.get(image.url);
        if (bytes === undefined) {
            throw new Error(`The image ${image.url} has no bytes to write`);
        }
        const known = this.imageOfBytes.get(bytes);
        if (known !== undefined) {
            return known;
        }
        const kind = imageKindOf(bytes);
        if (kind === undefined) {
            throw new Error(`The image ${image.url} is not a PNG, JPEG, WebP or KTX2 image`);
        }
        const name = imageNameOf(image.url);
        this.images.push({ bufferView: this.view(bytes), mimeType: kind.mimeType, ...(name === undefined ? {} : { name }) });
        const made = { source: this.images.length - 1, extension: kind.extension };
        this.imageOfBytes.set(bytes, made);
        return made;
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

function checkComponents(components: readonly GlbDesignComponent[]): void {
    const parentOf = new Map<string, string | undefined>();
    for (const component of components) {
        if (parentOf.has(component.path)) {
            throw new Error(`Two components have the path ${component.path}`);
        }
        parentOf.set(component.path, component.parent);
        if (component.matrix.length !== MATRIX_SIZE) {
            throw new Error(`The component ${component.path} has a matrix of ${component.matrix.length} numbers, where a matrix has ${MATRIX_SIZE}`);
        }
        if (!component.matrix.every(Number.isFinite)) {
            throw new Error(`The component ${component.path} has a matrix number that is not finite`);
        }
    }
    const rooted = new Set<string>();
    for (const component of components) {
        const chain = [component.path];
        for (let parent = component.parent; parent !== undefined && !rooted.has(parent); parent = parentOf.get(parent)) {
            if (!parentOf.has(parent)) {
                throw new Error(`The component ${chain[chain.length - 1]!} sits under ${parent}, which the design does not have`);
            }
            if (chain.includes(parent)) {
                throw new Error(`The component ${parent} sits under itself`);
            }
            chain.push(parent);
        }
        chain.forEach(path => rooted.add(path));
    }
}

function nodesOf(writer: GlbWriter, design: GlbDesign): GltfNodeOut[] {
    const nodes: GltfNodeOut[] = [rootOf(design)];
    const children = new Map<number, number[]>();
    const adopt = (parent: number, child: number): void => {
        const siblings = children.get(parent);
        if (siblings) {
            siblings.push(child);
        } else {
            children.set(parent, [child]);
        }
    };
    if (design.components === undefined) {
        for (const part of design.parts) {
            const mesh = writer.meshOf(part.id, `The part ${part.name}`);
            nodes.push({ name: part.name, ...(mesh === undefined ? {} : { mesh }) });
            adopt(0, nodes.length - 1);
        }
    } else {
        checkComponents(design.components);
        const nodeOfPath = new Map<string, number>();
        for (const component of design.components) {
            nodes.push(componentNodeOf(writer, component));
            nodeOfPath.set(component.path, nodes.length - 1);
        }
        design.components.forEach((component, index) => adopt(component.parent === undefined ? 0 : nodeOfPath.get(component.parent)!, index + 1));
    }
    return nodes.map((node, index) => children.has(index) ? { ...node, children: children.get(index)! } : node);
}

const listed = <T>(key: string, items: readonly T[]): Record<string, readonly T[]> => items.length === 0 ? {} : { [key]: items };

/**
 * Writes a design as a glb file, the binary form of glTF 2.0. Each part becomes one mesh with a
 * primitive per look its faces wear, shared by every node that places it; the nodes follow the
 * components, sub-assemblies as nodes without a mesh, or give each part one node when the design
 * has no components. Looks become metallic-roughness materials, one per distinct look, named after
 * the material a face entry names, else the part's material, else the part; a material is named by
 * its name where a part, in the design or one of its variants, is made of it, else by its id. A
 * look that draws images carries texture coordinates laid by its mapping and placed by its maps,
 * and the images are embedded: PNG and JPEG as they are, WebP and KTX2 through the
 * `EXT_texture_webp` and `KHR_texture_basisu` extensions, which the file then requires. Each of the
 * design's `variants` becomes a `KHR_materials_variants` variant: faces a variant dresses apart get
 * primitives of their own, every primitive names the material of each variant, and a variant that
 * lays its images differently reads them from texture coordinates of its own. A primitive whose
 * normal maps, in the design and its variants, read one set of texture coordinates carries tangents
 * worked out from them as `mesh.tangents` gives them, so every viewer shades the maps alike; one
 * whose normal maps read two sets carries none, and viewers work tangents out. The root node stands
 * the design on glTF's Y up and scales it to metres. A part's decals follow its looks as primitives
 * of their own, laid as `decalMeshesOf` lays them, each with a blended material that draws its
 * image. Each variant shows the decals of its own looks: one in the same place, with another image
 * or opacity or without either, is the same primitive with another material, and a decal a look does
 * not have, or has at no opacity, is hidden there by a material that cuts it out whole; one no look
 * shows is left out. A text decal's text is drawn into a PNG image first, in the
 * font whose bytes `images` holds under the font's url. Decal images are read clamped at their
 * edges, and an occlusion strength is kept from 0 to 1. A part without a mesh, a component placing
 * a part the design does not have, under a parent it does not have or under itself, two components
 * with one path, a matrix that is not 16 finite numbers, an image or a font without bytes, and an
 * image of another kind are refused, so nothing is dropped without a word.
 * Experimental: what it takes and returns may still change.
 * @param design - The design, with a mesh per part and the bytes of its images and fonts
 * @returns The bytes of the glb file
 * @beta
 */
export function designGlbOf(design: GlbDesign): Uint8Array {
    const drawn = withDrawnDecals(design);
    const writer = new GlbWriter(drawn);
    const nodes = nodesOf(writer, drawn);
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
        ...listed("samplers", writer.samplers),
        ...listed("accessors", writer.accessors),
        ...listed("bufferViews", writer.bufferViews),
        ...listed("buffers", writer.byteLength === 0 ? [] : [{ byteLength: writer.byteLength }]),
        ...(variants.length === 0 ? {} : { extensions: { [MATERIALS_VARIANTS]: { variants } } }),
    };
    return glbFileOf(json, writer.pieces);
}
