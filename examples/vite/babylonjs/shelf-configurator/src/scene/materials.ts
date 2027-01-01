import { Color3, PBRMaterial, Texture } from "@babylonjs/core";
import type { BaseTexture, Scene } from "@babylonjs/core";
import { GlobalCDNProvider } from "@bitbybit-dev/base";
import { LightPlugin } from "../light/light-plugin";
import type { RoomLight } from "../light/room-light";
import type { MaterialLook } from "./scene-types";

const ANISOTROPY = 16;

export class Materials {
    private readonly textures = new Map<string, Texture>();
    private readonly plugins = new Map<PBRMaterial, LightPlugin>();
    private readonly scene: Scene;
    private readonly light: RoomLight;
    private readonly reflection: BaseTexture;

    constructor(scene: Scene, light: RoomLight, reflection: BaseTexture) {
        this.scene = scene;
        this.light = light;
        this.reflection = reflection;
    }

    make(name: string, look: MaterialLook): PBRMaterial {
        const material = new PBRMaterial(name, this.scene);
        material.reflectionTexture = this.reflection;
        this.plugins.set(material, new LightPlugin(material, this.light));
        this.dress(material, look);
        return material;
    }

    dress(material: PBRMaterial, { texture, tint = [1, 1, 1], roughness = 1, metallic = 0, relief = 1, matte = false, shine = 1, sunShine = 1, sheenLimit = 0 }: MaterialLook): void {
        const plugin = this.plugins.get(material);
        if (plugin) {
            plugin.sheenLimit = sheenLimit;
        }
        material.albedoColor = new Color3(...tint);
        material.roughness = roughness;
        material.environmentIntensity = shine;
        material.enableSpecularAntiAliasing = true;
        material.metallic = metallic;
        material.specularIntensity = sunShine;
        if (!texture) {
            return;
        }
        const normal = this.map(texture, "normal.jpg", false);
        const rough = this.map(texture, "orm.jpg", false);
        normal.level = relief;
        material.albedoTexture = this.map(texture, "base-color.jpg", true);
        material.bumpTexture = normal;
        material.invertNormalMapX = true;
        material.metallicTexture = matte ? null : rough;
        material.useRoughnessFromMetallicTextureAlpha = false;
        material.useRoughnessFromMetallicTextureGreen = true;
        material.useMetallnessFromMetallicTextureBlue = true;
    }

    private map(preset: string, file: string, colour: boolean): Texture {
        const url = `${GlobalCDNProvider.BITBYBIT_CDN_URL}/textures/materials/${preset}/v1/${file}`;
        const known = this.textures.get(url);
        if (known) {
            return known;
        }
        const made = new Texture(url, this.scene, { gammaSpace: colour });
        made.anisotropicFilteringLevel = ANISOTROPY;
        this.textures.set(url, made);
        return made;
    }
}
