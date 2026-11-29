import * as BABYLON from "@babylonjs/core";
import { LINE_LEAST_WIDTH_PIXELS } from "./constants";

export const LINE_LEAST_WIDTH_PLUGIN = "BitbybitLineLeastWidth";

export const LINE_LEAST_WIDTH_UNIFORM = "bitbybit_lineLeastWidth";

const AFTER_GREASED_LINE = 201;

type PluginUniforms = ReturnType<BABYLON.MaterialPluginBase["getUniforms"]>;

type PluginCode = ReturnType<BABYLON.MaterialPluginBase["getCustomCode"]>;

const GLSL_VERTEX = `
#ifdef GREASED_LINE_CAMERA_FACING
    vec2 bitbybitLineOffset = grlNormal.xy * grlSide;
    float bitbybitLineHalf = length(bitbybitLineOffset / gl_Position.w * 0.5 * ${LINE_LEAST_WIDTH_UNIFORM}.xy);
    float bitbybitLineLeast = 0.5 * ${LINE_LEAST_WIDTH_UNIFORM}.z;
    if (gl_Position.w > 0.0 && bitbybitLineHalf > 0.0 && bitbybitLineHalf < bitbybitLineLeast) {
        gl_Position.xy += bitbybitLineOffset * (bitbybitLineLeast / bitbybitLineHalf - 1.0);
    }
#endif
`;

const WGSL_VERTEX = `
#ifdef GREASED_LINE_CAMERA_FACING
    let bitbybitLineOffset: vec2f = grlNormal.xy * grlSide;
    let bitbybitLineHalf: f32 = length(bitbybitLineOffset / vertexOutputs.position.w * 0.5 * uniforms.${LINE_LEAST_WIDTH_UNIFORM}.xy);
    let bitbybitLineLeast: f32 = 0.5 * uniforms.${LINE_LEAST_WIDTH_UNIFORM}.z;
    if (vertexOutputs.position.w > 0.0 && bitbybitLineHalf > 0.0 && bitbybitLineHalf < bitbybitLineLeast) {
        vertexOutputs.position = vec4f(vertexOutputs.position.xy + bitbybitLineOffset * (bitbybitLineLeast / bitbybitLineHalf - 1.0), vertexOutputs.position.zw);
    }
#endif
`;

let pluginMaker: ((material: BABYLON.Material) => BABYLON.MaterialPluginBase) | undefined;

function definePluginMaker(): (material: BABYLON.Material) => BABYLON.MaterialPluginBase {
    class LineLeastWidthPlugin extends BABYLON.MaterialPluginBase {
        constructor(material: BABYLON.Material) {
            super(material, LINE_LEAST_WIDTH_PLUGIN, AFTER_GREASED_LINE, undefined, true, true);
            this.doNotSerialize = true;
        }

        override getClassName(): string {
            return LINE_LEAST_WIDTH_PLUGIN;
        }

        override isCompatible(): boolean {
            return true;
        }

        override getUniforms(shaderLanguage?: BABYLON.ShaderLanguage): PluginUniforms {
            const ubo = [{ name: LINE_LEAST_WIDTH_UNIFORM, size: 3, type: "vec3" }];
            return shaderLanguage === BABYLON.ShaderLanguage.WGSL ? { ubo } : { ubo, vertex: `uniform vec3 ${LINE_LEAST_WIDTH_UNIFORM};` };
        }

        override bindForSubMesh(uniformBuffer: BABYLON.UniformBuffer, _scene: BABYLON.Scene, engine: BABYLON.AbstractEngine): void {
            uniformBuffer.updateFloat3(LINE_LEAST_WIDTH_UNIFORM, engine.getRenderWidth(), engine.getRenderHeight(), LINE_LEAST_WIDTH_PIXELS / engine.getHardwareScalingLevel());
        }

        override getCustomCode(shaderType: string, shaderLanguage?: BABYLON.ShaderLanguage): PluginCode {
            if (shaderType !== "vertex") {
                return null;
            }
            return { CUSTOM_VERTEX_MAIN_END: shaderLanguage === BABYLON.ShaderLanguage.WGSL ? WGSL_VERTEX : GLSL_VERTEX };
        }
    }
    return (material) => new LineLeastWidthPlugin(material);
}

export function keepLineAPixelWide(material: BABYLON.Material): void {
    if (material.pluginManager?.getPlugin(LINE_LEAST_WIDTH_PLUGIN)) {
        return;
    }
    pluginMaker ??= definePluginMaker();
    pluginMaker(material);
}
