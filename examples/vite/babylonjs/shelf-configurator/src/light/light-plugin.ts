import { MaterialPluginBase, VertexBuffer } from "@babylonjs/core";
import type { AbstractMesh, PBRMaterial, Scene, UniformBuffer } from "@babylonjs/core";
import type { RoomLight } from "./room-light";
import { SUN_SHADOW, SUN_SHADOW_CALL } from "./sun-shadow";
import { SUN_WINDOW } from "./sun-window";

export const LIGHT_PLACE = "lightPlace";
export const LIGHT_PLACE_DEEP = "lightPlaceDeep";

const PRIORITY = 200;

const VERTEX = {
    CUSTOM_VERTEX_DEFINITIONS: `attribute vec4 ${LIGHT_PLACE}; attribute vec2 ${LIGHT_PLACE_DEEP}; varying vec4 vLightPlace; varying vec2 vLightPlaceDeep;`,
    CUSTOM_VERTEX_MAIN_END: `vLightPlace = ${LIGHT_PLACE}; vLightPlaceDeep = ${LIGHT_PLACE_DEEP};`,
};

const FRAGMENT = {
    [SUN_SHADOW_CALL]: "sunShadow(vPositionFromLight0, depthTexture0, shadowTexture0, sunShadowScale) * sunThroughWindow(vPositionW, sunWindow, toSun.xyz, toSun.w, sunWindowFrame);",
    CUSTOM_FRAGMENT_DEFINITIONS: `${SUN_SHADOW}${SUN_WINDOW}
varying vec4 vLightPlace;
varying vec2 vLightPlaceDeep;
uniform sampler2D roomLight;
uniform sampler2D sunWindow;
vec3 roomLightAt(vec2 place) {
    vec2 texel = 0.5 / vec2(textureSize(roomLight, 0));
    return 0.25 * (texture2D(roomLight, place + texel).rgb + texture2D(roomLight, place - texel).rgb
        + texture2D(roomLight, place + vec2(texel.x, -texel.y)).rgb + texture2D(roomLight, place + vec2(-texel.x, texel.y)).rgb);
}
float reflectionPastBoards(vec3 point, vec3 way) {
    float reach = (-shelfGrid.z - point.z) / min(way.z, -1e-4);
    float column = (point.x - shelfGrid.x) / shelfGrid.y;
    if (reach <= 0.0 || point.z > 0.0 || column < 0.0 || column > shelfGrid.w || point.y > shelfHeight) {
        return 1.0;
    }
    float left = shelfGrid.x + floor(column) * shelfGrid.y;
    vec2 at = point.xy + way.xy * reach;
    float clear = min(min(at.x - left, left + shelfGrid.y - at.x), shelfHeight - at.y);
    float softness = 0.4 + 0.35 * min(reach, 200.0);
    return mix(0.1, 1.0, smoothstep(-softness, softness, clear));
}
vec3 roomLightTowards(vec3 normal) {
    vec3 share = normal * normal * vec3(vLightPlace.x >= 0.0, vLightPlace.z >= 0.0, vLightPlaceDeep.x >= 0.0);
    vec3 light = share.x * roomLightAt(vLightPlace.xy) + share.y * roomLightAt(vLightPlace.zw) + share.z * roomLightAt(vLightPlaceDeep);
    return light / max(share.x + share.y + share.z, 0.02);
}`,
    CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
vec3 lightHere = roomLightTowards(geometricNormalW);
#ifdef REFLECTION
finalIrradiance = lightHere * surfaceAlbedo.rgb;
finalRadianceScaled *= clamp(dot(lightHere, vec3(0.3, 0.6, 0.1)) * 2.2, 0.05, 1.0);
finalRadianceScaled *= reflectionPastBoards(vPositionW, reflect(-viewDirectionW, geometricNormalW));
finalRadianceScaled /= 1.0 + dot(finalRadianceScaled, vec3(0.3, 0.6, 0.1)) * sheenLimit;
#else
finalDiffuse += lightHere * surfaceAlbedo.rgb;
#endif
`,
};

export class LightPlugin extends MaterialPluginBase {
    sheenLimit = 0;
    private readonly light: RoomLight;

    constructor(material: PBRMaterial, light: RoomLight) {
        super(material, "RoomLight", PRIORITY, { ROOMLIGHT: true });
        this.light = light;
        this.doNotSerialize = true;
        this._enable(true);
    }

    override getClassName(): string {
        return "LightPlugin";
    }

    override getAttributes(attributes: string[], _scene: Scene, mesh: AbstractMesh): void {
        if (mesh.isVerticesDataPresent(LIGHT_PLACE) || mesh.isVerticesDataPresent(VertexBuffer.PositionKind)) {
            attributes.push(LIGHT_PLACE, LIGHT_PLACE_DEEP);
        }
    }

    override getSamplers(samplers: string[]): void {
        samplers.push("roomLight", "sunWindow");
    }

    override getUniforms(): ReturnType<MaterialPluginBase["getUniforms"]> {
        return {
            ubo: [{ name: "sunShadowScale", size: 3, type: "vec3" }, { name: "sheenLimit", size: 1, type: "float" }, { name: "shelfGrid", size: 4, type: "vec4" }, { name: "shelfHeight", size: 1, type: "float" }, { name: "toSun", size: 4, type: "vec4" }, { name: "sunWindowFrame", size: 4, type: "vec4" }],
            fragment: "uniform vec3 sunShadowScale; uniform float sheenLimit; uniform vec4 shelfGrid; uniform float shelfHeight; uniform vec4 toSun; uniform vec4 sunWindowFrame;",
        };
    }

    override bindForSubMesh(uniforms: UniformBuffer): void {
        uniforms.updateFloat3("sunShadowScale", ...this.light.sunShadowScale);
        uniforms.updateFloat("sheenLimit", this.sheenLimit);
        const { left, pitch, depth, columns, height } = this.light.shelf;
        uniforms.updateFloat4("shelfGrid", left, pitch, depth, columns);
        uniforms.updateFloat("shelfHeight", height);
        uniforms.updateFloat4("toSun", ...this.light.toSun, this.light.wall);
        uniforms.updateFloat4("sunWindowFrame", ...this.light.sunWindowFrame);
        uniforms.setTexture("roomLight", this.light.texture);
        uniforms.setTexture("sunWindow", this.light.sunWindow);
    }

    override getCustomCode(shader: string): Record<string, string> {
        return shader === "vertex" ? VERTEX : FRAGMENT;
    }
}
