import type * as Models from "./models";
import type { FaceLook } from "./draw-appearance";
import { lookMapsKeyOf } from "./draw-look-maps-keys";
import type { FaceLooks, LookValues } from "./draw-face-looks-types";

export const WHITE = "#ffffff";

export function lookOver(values: LookValues | undefined, under: FaceLook): FaceLook {
    const look: FaceLook = {
        color: (values?.color ?? (values?.maps?.baseColor === undefined ? under.color : WHITE)).toLowerCase(),
        opacity: values?.opacity ?? under.opacity,
    };
    const metallic = values?.metallic ?? (values?.maps?.orm === undefined ? under.metallic : 1);
    const roughness = values?.roughness ?? (values?.maps?.orm === undefined ? under.roughness : 1);
    const emissive = values?.emissive?.toLowerCase() ?? (values?.maps?.emissive === undefined ? under.emissive : WHITE);
    const emissiveStrength = values?.emissiveStrength ?? under.emissiveStrength;
    const maps = values?.maps ?? under.maps;
    const mapping = values?.mapping ?? under.mapping;
    if (maps !== undefined) {
        look.maps = maps;
    }
    if (mapping !== undefined) {
        look.mapping = mapping;
    }
    if (metallic !== undefined) {
        look.metallic = metallic;
    }
    if (roughness !== undefined) {
        look.roughness = roughness;
    }
    if (emissive !== undefined) {
        look.emissive = emissive;
    }
    if (emissiveStrength !== undefined) {
        look.emissiveStrength = emissiveStrength;
    }
    return look;
}

export function looksOfFaces(appearance: Models.OCCT.DesignBuiltAppearance | undefined, fallbackColor: string): FaceLooks {
    const plain: FaceLook = { color: fallbackColor, opacity: 1 };
    const base = lookOver(appearance, plain);
    const bare = appearance?.maps === undefined ? base : lookOver({ ...appearance, maps: undefined }, plain);
    const ofFace = new Map<number, FaceLook>();
    for (const entry of appearance?.faces ?? []) {
        const look = lookOver(entry, entry.material !== undefined ? plain : entry.maps === undefined ? base : bare);
        for (const face of entry.indexes) {
            ofFace.set(face, look);
        }
    }
    return { base, ofFace };
}

/** A text that faces drawn in one look share: every value of the look, and where its images lie. */
export function lookKey(look: FaceLook): string {
    const plain = `${look.color}|${look.metallic ?? ""}|${look.roughness ?? ""}|${look.opacity}|${look.emissive ?? ""}|${look.emissiveStrength ?? ""}`;
    return look.maps === undefined ? plain : `${plain}|${lookMapsKeyOf(look)}`;
}
