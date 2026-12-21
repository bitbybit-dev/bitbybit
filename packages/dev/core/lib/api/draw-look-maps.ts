import { Base as BaseTypes, isRecord } from "@bitbybit-dev/base";
import { GROUND_FRAME, isFrameShaped, squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { FrameAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { UvFace } from "@bitbybit-dev/base/lib/api/services/helpers/helper-types";
import { cornerUvs, mappedUvs, placedUvs, rightHandedTwin, rightHandedTwinFrame, twinCornersBack } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-uvs";
import { laidMesh } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-laid";
import { pngLinkOf, pngOf } from "@bitbybit-dev/base/lib/api/services/helpers/files/png";
import { CACHE_CONFIG } from "./constants";
import { LOOK_MATERIAL_PRESETS } from "./bitbybit/look-presets.constants";
import { LOOK_PRESET_FILES, LOOK_PRESET_TWIN_FILES } from "./bitbybit/look.constants";
import type { LookPresetTwin } from "./bitbybit/look-presets-types";
import type * as Models from "./models";
import type { CachedTexture, ImageUse, LookImage, MappedFace, MappedFaces, MappedLook, TextureColorSpace } from "./draw-look-maps-types";
import type { ManifoldMeshAttributes } from "./draw-helper-types";

const UV_SIZE = 2;
const POSITION_SIZE = 3;
const PAIR_SIZE = 2;
const UV_MODES: ReadonlySet<unknown> = new Set(Object.values(BaseTypes.uvMappingEnum));
const IMAGE_KEYS = ["baseColor", "normal", "orm", "emissive"] as const;
const NO_OFFSET: readonly [number, number] = [0, 0];
const COLOR_SLOTS: ReadonlySet<string> = new Set(["baseColor", "emissive"]);
const DATA_LINK_IN_KEY = "\"data:";
const DATA_LINK_BODY = /("data:[^,"]*),[^"]*/g;
const FULL = 255;
const HALF = 128;
const STAND_IN_PIXELS: Readonly<Record<ImageUse, readonly number[]>> = {
    baseColor: [FULL, FULL, FULL, FULL],
    normal: [HALF, HALF, FULL, FULL],
    orm: [FULL, FULL, 0, FULL],
    emissive: [0, 0, 0, FULL],
    decal: [0, 0, 0, 0],
};
const standInLinks = new Map<ImageUse, string>();
const TWIN_SLOTS = ["baseColor", "normal", "orm"] as const;
const LIBRARY_TWINS: ReadonlyMap<string, LookPresetTwin> = new Map(Object.values(LOOK_MATERIAL_PRESETS).flatMap(row => TWIN_SLOTS.map(slot => [
    row.sha256[slot], { file: LOOK_PRESET_FILES[slot], twin: LOOK_PRESET_TWIN_FILES[slot], sha256: row.ktx2[slot] },
] as const)));

function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function isPair(value: unknown, positive: boolean): boolean {
    return Array.isArray(value) && value.length === PAIR_SIZE && value.every(item => isFiniteNumber(item) && (!positive || item > 0));
}

function isImage(value: unknown): boolean {
    return value === undefined || (isRecord(value) && typeof value["url"] === "string" && value["url"].length > 0
        && (value["sha256"] === undefined || typeof value["sha256"] === "string")
        && (value["strength"] === undefined || isFiniteNumber(value["strength"])));
}

/**
 * Whether a value is the images of a look as an appearance gives them: a `size` of two positive
 * numbers, a finite `rotation` and an `offset` of two finite numbers when given, and each image a
 * `url` text with a `sha256` text and a finite `strength` when given.
 * Experimental: what it takes and returns may still change.
 * @param value - The value to check
 * @returns True when a renderer can draw it
 * @beta
 */
export function isLookMaps(value: unknown): boolean {
    return isRecord(value) && isPair(value["size"], true)
        && (value["rotation"] === undefined || isFiniteNumber(value["rotation"]))
        && (value["offset"] === undefined || isPair(value["offset"], false))
        && IMAGE_KEYS.every(key => isImage(value[key]));
}

/**
 * Whether a value is how a look's images are laid on its faces: a `mode` of `Base.uvMappingEnum`,
 * and a `frame` whose normal has a length and whose direction leaves it when given.
 * Experimental: what it takes and returns may still change.
 * @param value - The value to check
 * @returns True when a renderer can lay images by it
 * @beta
 */
export function isLookMapping(value: unknown): boolean {
    if (!isRecord(value) || !UV_MODES.has(value["mode"])) {
        return false;
    }
    const frame = value["frame"];
    return frame === undefined || (isFrameShaped(frame) && typeof squareFrame(frame.origin, frame.normal, frame.direction) !== "string");
}

function isDecalText(value: unknown): boolean {
    return isRecord(value) && typeof value["text"] === "string" && isImage(value["font"]);
}

function isDecalPicture(value: Record<string, unknown>): boolean {
    const image = value["image"];
    const text = value["text"];
    return image === undefined ? isDecalText(text) : text === undefined && isImage(image);
}

function isDecal(value: unknown): boolean {
    if (!isRecord(value) || typeof value["id"] !== "string" || !isDecalPicture(value)
        || !Array.isArray(value["faces"]) || !value["faces"].every(face => Number.isInteger(face)) || !isPair(value["size"], true)
        || (value["rotation"] !== undefined && !isFiniteNumber(value["rotation"])) || (value["opacity"] !== undefined && !isFiniteNumber(value["opacity"]))) {
        return false;
    }
    const frame = value["frame"];
    return isFrameShaped(frame) && typeof squareFrame(frame.origin, frame.normal, frame.direction) !== "string";
}

/**
 * Whether a value is the decals of an appearance as a renderer draws them: a list whose entries each
 * have an `id` text, either an `image` with a `url` text (and a `sha256` text when given) or a `text`
 * whose own `text` is a text (and whose `font` has a `url` text when given), `faces` of
 * integer indexes, a `size` of two positive numbers, a `frame` whose normal has a length and whose
 * direction leaves it, and a finite `rotation` and `opacity` when given.
 * Experimental: what it takes and returns may still change.
 * @param value - The value to check
 * @returns True when a renderer can draw them
 * @beta
 */
export function isLookDecals(value: unknown): boolean {
    return Array.isArray(value) && value.every(isDecal);
}

function imageKeyOf(image: Models.OCCT.DesignBuiltWeightedImage | undefined): (string | number | null)[] | null {
    return image === undefined ? null : [image.url, image.sha256?.toLowerCase() ?? null, image.strength ?? null];
}

/**
 * A text that every look drawing the same images, placed and laid the same way, shares: each
 * image by its `url` and `sha256`, with its strength, the placement and the mapping. Empty for a
 * look that draws no images, so the keys of plain looks stay as they were.
 * Experimental: what it takes and returns may still change.
 * @param look - The images of a look and how they are laid
 * @returns The text, or an empty one
 * @beta
 */
export function lookMapsKeyOf(look: MappedLook): string {
    const { maps, mapping } = look;
    if (maps === undefined) {
        return "";
    }
    const frame = mapping?.frame;
    return JSON.stringify([
        maps.size, maps.rotation ?? 0, maps.offset ?? NO_OFFSET,
        ...IMAGE_KEYS.map(key => imageKeyOf(maps[key])),
        mapping?.mode ?? BaseTypes.uvMappingEnum.auto,
        frame === undefined ? null : [frame.origin, frame.normal, frame.direction],
    ]);
}

function axesOf(frame: BaseTypes.Frame | undefined, leftHanded: boolean): FrameAxes {
    const given = frame ?? GROUND_FRAME;
    const placed = leftHanded ? rightHandedTwinFrame(given) : given;
    const axes = squareFrame(placed.origin, placed.normal, placed.direction);
    return typeof axes === "string" ? axesOf(undefined, leftHanded) : axes;
}

function faceUvsOf(face: MappedFace, maps: Models.OCCT.DesignBuiltMaps, mapping: Models.OCCT.DesignBuiltMapping | undefined, leftHanded: boolean): number[] {
    const points = face.vertexCoord.length / POSITION_SIZE;
    const uvFace: UvFace = {
        positions: face.vertexCoord,
        indices: face.triIndexes,
        normals: face.normalCoord.length === face.vertexCoord.length ? face.normalCoord : undefined,
        uvs: face.uvs !== undefined && face.uvs.length === points * UV_SIZE ? face.uvs : undefined,
    };
    const mapped = mappedUvs(leftHanded ? rightHandedTwin(uvFace) : uvFace, mapping?.mode ?? BaseTypes.uvMappingEnum.auto, axesOf(mapping?.frame, leftHanded));
    return placedUvs(mapped, { size: maps.size, rotation: maps.rotation ?? 0, offset: maps.offset ?? NO_OFFSET });
}

/**
 * The texture coordinates of the faces of each look, in the order the faces are merged: two numbers
 * per point, laid as the look's `mapping` says (`auto` when it gives none) and placed as its `maps`
 * say, each face on its own, and zeros on the faces of a look that draws no images. A face whose
 * normals or own parameters do not fit its points is laid without them. For a scene that shows the
 * numbers left-handed they are laid as on the faces mirrored across the YZ plane, the mapping's
 * frame with them (the ground when it gives none), as a file written from them holds them, so the
 * images read the right way round there.
 * Experimental: what it takes and returns may still change.
 * @param looks - The looks and their faces
 * @param leftHanded - Whether the scene shows the numbers in a left-handed system
 * @returns The coordinates, or undefined when no look draws images
 * @beta
 */
export function lookUvsOf(looks: readonly MappedFaces[], leftHanded: boolean): Float32Array | undefined {
    if (!looks.some(({ look }) => look.maps !== undefined)) {
        return undefined;
    }
    const points = looks.reduce((sum, { faces }) => faces.reduce((count, face) => count + face.vertexCoord.length / POSITION_SIZE, sum), 0);
    const uvs = new Float32Array(points * UV_SIZE);
    let at = 0;
    for (const { look, faces } of looks) {
        for (const face of faces) {
            if (look.maps !== undefined) {
                uvs.set(faceUvsOf(face, look.maps, look.mapping, leftHanded), at);
            }
            at += face.vertexCoord.length / POSITION_SIZE * UV_SIZE;
        }
    }
    return uvs;
}

/**
 * A solid's mesh with the texture coordinates a look's images need. Coordinates the mesh carries
 * are placed as the look's `maps` say. A mesh without them gets them laid as the look's `mapping`
 * says, then placed, and is split and creased at `minSharpAngle` as `mesh.mappedMesh` does, laid
 * on its twin in a left-handed scene as `lookUvsOf` lays them. A look without images keeps the mesh.
 * Experimental: what it takes and returns may still change.
 * @param mesh - The positions, normals, triangles and any coordinates of the solid
 * @param look - The images and how they are laid
 * @param leftHanded - Whether the scene shows the numbers in a left-handed system
 * @param minSharpAngle - The angle in degrees above which an edge stays sharp, for a mesh laid here
 * @returns The mesh to draw
 * @beta
 */
export function lookedSolidMeshOf(mesh: ManifoldMeshAttributes, look: MappedLook, leftHanded: boolean, minSharpAngle: number): ManifoldMeshAttributes {
    const { maps, mapping } = look;
    if (maps === undefined) {
        return mesh;
    }
    const placement = { size: maps.size, rotation: maps.rotation ?? 0, offset: maps.offset ?? NO_OFFSET };
    if (mesh.uvs !== undefined) {
        return { ...mesh, uvs: Float32Array.from(placedUvs(mesh.uvs, placement)) };
    }
    const face: UvFace = { positions: mesh.positions, indices: mesh.indices };
    const mode = mapping?.mode ?? BaseTypes.uvMappingEnum.auto;
    const axes = axesOf(mapping?.frame, leftHanded);
    const corners = leftHanded ? twinCornersBack(cornerUvs(rightHandedTwin(face), mode, axes)) : cornerUvs(face, mode, axes);
    const laid = laidMesh(mesh.positions, mesh.indices, placedUvs(corners, placement), minSharpAngle);
    return { positions: Float32Array.from(laid.positions), normals: Float32Array.from(laid.normals), indices: laid.indices, uvs: Float32Array.from(laid.uvs) };
}

/**
 * The images a look draws, each with the slot it goes in, its color space (sRGB for the base color
 * and emissive images, linear for the normal and occlusion-roughness-metalness ones) and its
 * strength, 1 when it gives none, in the order base color, normal, orm, emissive.
 * Experimental: what it takes and returns may still change.
 * @param maps - The images of the look, or undefined for a look that draws none
 * @returns The images, empty when there are none
 * @beta
 */
export function lookImagesOf(maps: Models.OCCT.DesignBuiltMaps | undefined): LookImage[] {
    if (maps === undefined) {
        return [];
    }
    return IMAGE_KEYS.flatMap((slot): LookImage[] => {
        const image: Models.OCCT.DesignBuiltWeightedImage | undefined = maps[slot];
        return image === undefined ? [] : [{ slot, image, colorSpace: COLOR_SLOTS.has(slot) ? "srgb" : "linear", strength: image.strength ?? 1 }];
    });
}

/**
 * The KTX2 twin of an image of the texture library: the same image compressed for the GPU, as glTF's
 * `KHR_texture_basisu` reads it, in the file beside it. An image is the library's when its `sha256`
 * is that of one of a preset's images and its `url` ends in that image's file name, wherever it is
 * served; the twin's url is the same with the twin's file name, and the twin has its own `sha256`.
 * Every other image has none.
 * Experimental: what it takes and returns may still change.
 * @param image - The image
 * @returns The twin, or undefined for an image the library keeps no twin of
 * @beta
 */
export function ktx2TwinOf(image: Models.OCCT.DesignBuiltImage): Models.OCCT.DesignBuiltImage | undefined {
    const known = image.sha256 === undefined ? undefined : LIBRARY_TWINS.get(image.sha256.toLowerCase());
    if (known === undefined || !image.url.endsWith(`/${known.file}`)) {
        return undefined;
    }
    return { url: `${image.url.slice(0, -known.file.length)}${known.twin}`, sha256: known.sha256 };
}

/**
 * The text a texture cache knows an image by: its `url` and `sha256`, with the color space it is
 * read in and, when given, a variant for an engine that keeps a setting on the texture itself, such
 * as a normal map's strength.
 * Experimental: what it takes and returns may still change.
 * @param image - The image
 * @param colorSpace - How its numbers are read
 * @param variant - What else tells two textures of the image apart, empty for nothing
 * @returns The key
 * @beta
 */
export function textureKeyOf(image: Models.OCCT.DesignBuiltImage, colorSpace: TextureColorSpace, variant = ""): string {
    return JSON.stringify([image.url, image.sha256?.toLowerCase() ?? null, colorSpace, variant]);
}

/**
 * Textures shared by the materials that draw the same image, counted by their users, so a texture is
 * disposed only when the last material using it lets it go and never while one still draws it.
 * Experimental: its members may still change.
 * @beta
 */
export class TextureCache<T> {
    private readonly textures = new Map<string, CachedTexture<T>>();
    private readonly dispose: (texture: T) => void;

    /**
     * @param dispose - Frees a texture no material uses any more
     */
    constructor(dispose: (texture: T) => void) {
        this.dispose = dispose;
    }

    /** How many textures the cache holds. */
    get size(): number {
        return this.textures.size;
    }

    /**
     * The texture of an image read in a color space, made by `create` from the image's url the first
     * time and shared after, with one more user counted.
     * @param image - The image
     * @param colorSpace - How its numbers are read
     * @param create - Makes the texture from the image's url
     * @param variant - What else tells two textures of the image apart, as `textureKeyOf` takes it
     * @returns The texture
     */
    acquire(image: Models.OCCT.DesignBuiltImage, colorSpace: TextureColorSpace, create: (url: string) => T, variant = ""): T {
        const key = textureKeyOf(image, colorSpace, variant);
        const cached = this.textures.get(key);
        if (cached !== undefined) {
            cached.users++;
            return cached.texture;
        }
        const texture = create(image.url);
        this.textures.set(key, { texture, users: 1 });
        return texture;
    }

    /**
     * One user of an image's texture lets it go; when it was the last, the texture is disposed. Each
     * user releases once, as each acquired once; an image the cache does not hold is ignored.
     * @param image - The image
     * @param colorSpace - How its numbers are read
     * @param variant - The variant it was acquired with
     */
    release(image: Models.OCCT.DesignBuiltImage, colorSpace: TextureColorSpace, variant = ""): void {
        const key = textureKeyOf(image, colorSpace, variant);
        const cached = this.textures.get(key);
        if (cached === undefined) {
            return;
        }
        cached.users--;
        if (cached.users === 0) {
            this.textures.delete(key);
            this.dispose(cached.texture);
        }
    }

    /** Disposes every texture the cache holds, in use or not, for a scene that is going away. */
    clear(): void {
        const textures = [...this.textures.values()];
        this.textures.clear();
        textures.forEach(cached => this.dispose(cached.texture));
    }
}

/**
 * A material key as a log line shows it, each data link in it cut after its media type, since one
 * can run to megabytes.
 * Experimental: what it takes and returns may still change.
 * @param key - The material's cache key
 * @returns The key with its data links cut short
 * @beta
 */
export function materialKeyForLog(key: string): string {
    return key.replace(DATA_LINK_BODY, "$1,...");
}

/**
 * The order in which the cached materials whose images are data links were last asked for, so a
 * renderer keeps only the latest of them: each new text a decal draws is a new data link, and its
 * texture stays in memory as long as the material that wears it.
 * Experimental: its members may still change.
 * @beta
 */
export class DataLinkMaterials {
    private readonly order = new Set<string>();
    private readonly most: number;

    /**
     * @param most - How many such materials are kept
     */
    constructor(most: number = CACHE_CONFIG.MAX_DATA_LINK_MATERIALS) {
        this.most = most;
    }

    /** How many such materials are kept. */
    get size(): number {
        return this.order.size;
    }

    /**
     * Notes that the material under a key was asked for.
     * @param key - The material's cache key
     * @returns The key of the material to let go, when the key holds a data link and more such
     * materials are kept than allowed
     */
    used(key: string): string | undefined {
        if (!key.includes(DATA_LINK_IN_KEY)) {
            return undefined;
        }
        this.order.delete(key);
        this.order.add(key);
        if (this.order.size <= this.most) {
            return undefined;
        }
        const oldest = this.order.values().next().value!;
        this.order.delete(oldest);
        return oldest;
    }

    /**
     * Forgets a material that went another way.
     * @param key - The material's cache key
     */
    forget(key: string): void {
        this.order.delete(key);
    }

    /** Forgets every material, for a cache that was emptied. */
    clear(): void {
        this.order.clear();
    }
}

/**
 * The data link of a one-pixel image a renderer draws in place of an image that failed to load,
 * chosen so the surface looks as it would without that image: white for a base color, a flat normal,
 * full occlusion with the look's roughness and no metalness, no glow, and nothing at all for a decal.
 * Experimental: what it takes and returns may still change.
 * @param use - What the image that failed was drawn as
 * @returns A `data:image/png;base64,` link
 * @beta
 */
export function standInImageLinkOf(use: ImageUse): string {
    const known = standInLinks.get(use);
    if (known !== undefined) {
        return known;
    }
    const link = pngLinkOf(pngOf({ width: 1, height: 1, pixels: Uint8Array.from(STAND_IN_PIXELS[use]) }));
    standInLinks.set(use, link);
    return link;
}

/**
 * The links a renderer loads an image of a look from, each tried when the one before it fails: the
 * image's KTX2 twin (`ktx2TwinOf`) when the renderer reads KTX2 and the texture library keeps one,
 * then the image itself, then the stand-in that leaves the surface as it would look without the
 * image (`standInImageLinkOf`).
 * Experimental: what it takes and returns may still change.
 * @param image - The image
 * @param use - What the image is drawn as
 * @param readsKtx2 - Whether the renderer reads KTX2 images
 * @returns The links, the stand-in last
 * @beta
 */
export function imageSourcesOf(image: Models.OCCT.DesignBuiltImage, use: ImageUse, readsKtx2: boolean): string[] {
    const twin = readsKtx2 ? ktx2TwinOf(image) : undefined;
    return [...(twin === undefined ? [] : [twin.url]), image.url, standInImageLinkOf(use)];
}
