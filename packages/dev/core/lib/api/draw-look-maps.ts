import { Base as BaseTypes, isRecord } from "@bitbybit-dev/base";
import { GROUND_AXES, isFrameShaped, squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { FrameAxes } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { UvFace } from "@bitbybit-dev/base/lib/api/services/helpers/helper-types";
import { mappedUvs, placedUvs, rightHandedTwin, rightHandedTwinFrame } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-uvs";
import type * as Models from "./models";
import type { CachedTexture, LookImage, MappedFace, MappedFaces, MappedLook, TextureColorSpace } from "./draw-look-maps-types";

const UV_SIZE = 2;
const POSITION_SIZE = 3;
const PAIR_SIZE = 2;
const UV_MODES: ReadonlySet<unknown> = new Set(Object.values(BaseTypes.uvMappingEnum));
const IMAGE_KEYS = ["baseColor", "normal", "orm", "emissive"] as const;
const NO_OFFSET: readonly [number, number] = [0, 0];
const COLOR_SLOTS: ReadonlySet<string> = new Set(["baseColor", "emissive"]);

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

function imageKeyOf(image: Models.OCCT.DesignBuiltWeightedImage | undefined): (string | number | null)[] | null {
    return image === undefined ? null : [image.sha256 ?? image.url, image.strength ?? null];
}

/**
 * A text that every look drawing the same images, placed and laid the same way, shares: each
 * image by its `sha256`, else its `url`, with its strength, the placement and the mapping. Empty
 * for a look that draws no images, so the keys of plain looks stay as they were.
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
    if (frame === undefined) {
        return GROUND_AXES;
    }
    const placed = leftHanded ? rightHandedTwinFrame(frame) : frame;
    const axes = squareFrame(placed.origin, placed.normal, placed.direction);
    return typeof axes === "string" ? GROUND_AXES : axes;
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
 * numbers left-handed they are laid as on the faces mirrored across the YZ plane, as a file written
 * from them holds them, so the images read the right way round there.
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
 * The images a look draws, each with the slot it goes in, its color space (sRGB for the base color
 * and emissive images, linear for the normal and occlusion-roughness-metalness ones) and its
 * strength, 1 when it gives none, in the order base color, normal, orm, emissive.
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
 * The text a texture cache knows an image by: its `sha256` when it has one, else its `url`, with the
 * color space it is read in and, when given, a variant for an engine that keeps a setting on the
 * texture itself, such as a normal map's strength.
 * @param image - The image
 * @param colorSpace - How its numbers are read
 * @param variant - What else tells two textures of the image apart, empty for nothing
 * @returns The key
 * @beta
 */
export function textureKeyOf(image: Models.OCCT.DesignBuiltImage, colorSpace: TextureColorSpace, variant = ""): string {
    const key = `${image.sha256 ?? image.url}|${colorSpace}`;
    return variant === "" ? key : `${key}|${variant}`;
}

/**
 * Textures shared by the materials that draw the same image, counted by their users, so a texture is
 * disposed only when the last material using it lets it go and never while one still draws it.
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
     * One user of an image's texture lets it go; when it was the last, the texture is disposed. An
     * image the cache does not hold is ignored, so releasing twice disposes nothing in use.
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
