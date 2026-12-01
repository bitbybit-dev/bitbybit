import * as THREEJS from "three";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";

export function textureOf(resolved: Resolved.Draw.GenericTextureDto): THREEJS.Texture {
    const loader = new THREEJS.TextureLoader();
    const texture = loader.load(resolved.url);

    texture.name = resolved.name;
    texture.repeat.set(resolved.uScale, resolved.vScale);
    texture.offset.set(resolved.uOffset, resolved.vOffset);
    texture.rotation = resolved.wAng;
    texture.flipY = !resolved.invertY;
    texture.wrapS = THREEJS.RepeatWrapping;
    texture.wrapT = THREEJS.RepeatWrapping;

    switch (resolved.samplingMode) {
        case Inputs.Draw.samplingModeEnum.nearest:
            texture.minFilter = THREEJS.NearestFilter;
            texture.magFilter = THREEJS.NearestFilter;
            break;
        case Inputs.Draw.samplingModeEnum.bilinear:
            texture.minFilter = THREEJS.LinearFilter;
            texture.magFilter = THREEJS.LinearFilter;
            break;
        case Inputs.Draw.samplingModeEnum.trilinear:
            texture.minFilter = THREEJS.LinearMipmapLinearFilter;
            texture.magFilter = THREEJS.LinearFilter;
            break;
    }

    return texture;
}
