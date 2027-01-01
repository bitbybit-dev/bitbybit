import * as BABYLON from "@babylonjs/core";
import type { LinkMeshOptions } from "@bitbybit-dev/core";

const NEARLY_OPAQUE = 0.999;

export const overOpacity = (isOver: boolean): number => (isOver ? NEARLY_OPAQUE : 1);

export const showOver = (line: BABYLON.Mesh): void => {
    line.alphaIndex = Number.POSITIVE_INFINITY;
    if (line.material !== null) {
        line.material.depthFunction = BABYLON.Constants.ALWAYS;
    }
};

const inLight = (color: string): string => BABYLON.Color3.FromHexString(color).toLinearSpace().toHexString();

export const withColorsAsWritten = (options: LinkMeshOptions): LinkMeshOptions => {
    if (options.look === undefined) {
        return options;
    }
    const color = inLight(options.look.color);
    return { ...options, faceColour: color, backFaceColour: color, look: { ...options.look, color } };
};
