import type { Base } from "../base-inputs";

/**
 * Texture filtering mode - how the texture is sampled when scaled
 */
export enum samplingModeEnum {
    nearest = "nearest",
    bilinear = "bilinear",
    trilinear = "trilinear"
}

/**
 * Feeds `draw.createTexture`: the image to load and how it lies on a surface, its tiling, offset,
 * rotation and flip, and how it is filtered; the texture then goes into a texture slot of
 * `draw.createPBRMaterial`.
 */
export class GenericTextureDto {
    constructor(url?: string, name?: string, uScale?: number, vScale?: number, uOffset?: number, vOffset?: number, wAng?: number, invertY?: boolean, invertZ?: boolean, samplingMode?: samplingModeEnum) {
        if (url !== undefined) { this.url = url; }
        if (name !== undefined) { this.name = name; }
        if (uScale !== undefined) { this.uScale = uScale; }
        if (vScale !== undefined) { this.vScale = vScale; }
        if (uOffset !== undefined) { this.uOffset = uOffset; }
        if (vOffset !== undefined) { this.vOffset = vOffset; }
        if (wAng !== undefined) { this.wAng = wAng; }
        if (invertY !== undefined) { this.invertY = invertY; }
        if (invertZ !== undefined) { this.invertZ = invertZ; }
        if (samplingMode !== undefined) { this.samplingMode = samplingMode; }
    }
    /**
     * Where the image is loaded from, as a path relative to the page or a full web address.
     * @default undefined
     */
    url!: string;
    /**
     * The name the engine gives the texture.
     * @default Texture
     */
    name?: string | undefined = "Texture";
    /**
     * How many times the image repeats along U, the first texture direction of the surface; 0
     * counts as 1.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    uScale?: number | undefined = 1;
    /**
     * How many times the image repeats along V, the second texture direction of the surface; 0
     * counts as 1.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    vScale?: number | undefined = 1;
    /**
     * How far the image is shifted along U, in image widths.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    uOffset?: number | undefined = 0;
    /**
     * How far the image is shifted along V, in image heights.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    vOffset?: number | undefined = 0;
    /**
     * How far the image is turned on the surface, in radians.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    wAng?: number | undefined = 0;
    /**
     * When true, the image is flipped vertically as it loads; false, the default, keeps its rows in
     * file order.
     * @default false
     */
    invertY?: boolean | undefined = false;
    /**
     * Not read by this renderer; the image keeps its orientation whatever the value.
     * @default false
     */
    invertZ?: boolean | undefined = false;
    /**
     * How the image is sampled when shown larger or smaller than its pixels: `nearest` keeps hard
     * pixels, `bilinear` blends neighbors, and `trilinear` also blends between mipmap levels.
     * @default nearest
     */
    samplingMode?: samplingModeEnum | undefined = samplingModeEnum.nearest;
}

/**
 * Alpha/blend modes that determine how transparent materials are rendered
 */
export enum alphaModeEnum {
    opaque = "opaque",
    mask = "mask",
    blend = "blend"
}

/**
 * Feeds `draw.createPBRMaterial`: a physically based material for the `faceMaterial` of the drawing
 * options, from a base color, metallic and roughness values, opacity, glow, texture slots and how
 * the faces are rendered.
 */
export class GenericPBRMaterialDto {
    constructor(name?: string, baseColor?: Base.Color, metallic?: number, roughness?: number, alpha?: number, emissiveColor?: Base.Color, emissiveIntensity?: number, zOffset?: number, zOffsetUnits?: number, baseColorTexture?: Base.Texture, metallicRoughnessTexture?: Base.Texture, normalTexture?: Base.Texture, emissiveTexture?: Base.Texture, occlusionTexture?: Base.Texture, alphaMode?: alphaModeEnum, alphaCutoff?: number, doubleSided?: boolean, wireframe?: boolean, unlit?: boolean) {
        if (name !== undefined) { this.name = name; }
        if (baseColor !== undefined) { this.baseColor = baseColor; }
        if (metallic !== undefined) { this.metallic = metallic; }
        if (roughness !== undefined) { this.roughness = roughness; }
        if (alpha !== undefined) { this.alpha = alpha; }
        if (emissiveColor !== undefined) { this.emissiveColor = emissiveColor; }
        if (emissiveIntensity !== undefined) { this.emissiveIntensity = emissiveIntensity; }
        if (zOffset !== undefined) { this.zOffset = zOffset; }
        if (zOffsetUnits !== undefined) { this.zOffsetUnits = zOffsetUnits; }
        if (baseColorTexture !== undefined) { this.baseColorTexture = baseColorTexture; }
        if (metallicRoughnessTexture !== undefined) { this.metallicRoughnessTexture = metallicRoughnessTexture; }
        if (normalTexture !== undefined) { this.normalTexture = normalTexture; }
        if (emissiveTexture !== undefined) { this.emissiveTexture = emissiveTexture; }
        if (occlusionTexture !== undefined) { this.occlusionTexture = occlusionTexture; }
        if (alphaMode !== undefined) { this.alphaMode = alphaMode; }
        if (alphaCutoff !== undefined) { this.alphaCutoff = alphaCutoff; }
        if (doubleSided !== undefined) { this.doubleSided = doubleSided; }
        if (wireframe !== undefined) { this.wireframe = wireframe; }
        if (unlit !== undefined) { this.unlit = unlit; }
    }
    /**
     * The name the engine gives the material.
     * @default PBRMaterial
     */
    name?: string | undefined = "PBRMaterial";
    /**
     * The base color of the surface, as a hex string.
     * @default #0000ff
     */
    baseColor?: Base.Color | undefined = "#0000ff";
    /**
     * How metallic the surface is, from 0 for plastic-like to 1 for metal.
     * @default 0.5
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    metallic?: number | undefined = 0.5;
    /**
     * How rough the surface is, from 0 for a mirror-like shine to 1 for a matte finish.
     * @default 0.5
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    roughness?: number | undefined = 0.5;
    /**
     * How opaque the material is, from 0 for invisible to 1 for opaque; the default `opaque` mode
     * of `alphaMode` ignores it and `blend` shows it.
     * @default 1
     * @minimum 0
     * @maximum 1
     * @step 0.1
     */
    alpha?: number | undefined = 1;
    /**
     * The color the surface glows with whatever the scene's lights, as a hex string; black, the
     * default, adds no glow.
     * @default #000000
     */
    emissiveColor?: Base.Color | undefined = "#000000";
    /**
     * How strongly the surface glows: the emissive color is multiplied by it.
     * @default 1
     * @minimum 0
     * @maximum Infinity
     * @step 0.1
     */
    emissiveIntensity?: number | undefined = 1;
    /**
     * Not read by this renderer; its materials keep no depth offset.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 0.1
     */
    zOffset?: number | undefined = 0;
    /**
     * Not read by this renderer; its materials keep no depth offset.
     * @default 0
     * @minimum -Infinity
     * @maximum Infinity
     * @step 1
     */
    zOffsetUnits?: number | undefined = 0;
    /**
     * An image from `draw.createTexture` for the base color of the surface.
     * @default undefined
     * @optional true
     */
    baseColorTexture?: Base.Texture | undefined;
    /**
     * An image holding metallic in its blue channel and roughness in its green channel, as glTF
     * lays them out.
     * @default undefined
     * @optional true
     */
    metallicRoughnessTexture?: Base.Texture | undefined;
    /**
     * A normal map, which adds surface detail by bending the lighting without changing the
     * geometry.
     * @default undefined
     * @optional true
     */
    normalTexture?: Base.Texture | undefined;
    /**
     * An image giving where and in which color the surface glows.
     * @default undefined
     * @optional true
     */
    emissiveTexture?: Base.Texture | undefined;
    /**
     * An ambient occlusion map, which darkens the creases and corners light reaches less.
     * @default undefined
     * @optional true
     */
    occlusionTexture?: Base.Texture | undefined;
    /**
     * How opacity is applied: `opaque` ignores it, `mask` cuts away pixels below `alphaCutoff`, and
     * `blend` draws the faces see-through.
     * @default opaque
     */
    alphaMode?: alphaModeEnum | undefined = alphaModeEnum.opaque;
    /**
     * The opacity below which a pixel is cut away; used with `alphaMode` set to `mask`.
     * @default 0.5
     * @minimum 0
     * @maximum 1
     * @step 0.05
     */
    alphaCutoff?: number | undefined = 0.5;
    /**
     * When true, both sides of each face are drawn; when false, the back is culled.
     * @default false
     */
    doubleSided?: boolean | undefined = false;
    /**
     * Not read by this renderer; the faces are drawn filled whatever the value.
     * @default false
     */
    wireframe?: boolean | undefined = false;
    /**
     * When true, the scene's lights are ignored and the surface shows its colors flat.
     * @default false
     */
    unlit?: boolean | undefined = false;
}

