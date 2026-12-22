import { decalTextPngOf, imageDecalOf, pngLinkOf } from "./decal-text";
import type { ImageDecal, WithDecals } from "./decal-text-types";
import type { PlacedDecal } from "./glb-gltf-types";
import type { GlbDesign } from "./glb-design-types";
import type * as Models from "./models";

export function withShownDecals<T extends WithDecals>(dressing: T): T {
    const appearance = dressing.appearance;
    return appearance?.decals === undefined ? dressing : { ...dressing, appearance: { ...appearance, decals: appearance.decals.filter(decal => (decal.opacity ?? 1) > 0) } };
}

function fontBytesOf(text: Models.OCCT.DesignBuiltDecalText, images: ReadonlyMap<string, Uint8Array> | undefined): Uint8Array | undefined {
    if (text.font === undefined) {
        return undefined;
    }
    const bytes = images?.get(text.font.url);
    if (bytes === undefined) {
        throw new Error(`The font ${text.font.url} has no bytes to read`);
    }
    return bytes;
}

export function withDrawnDecals(design: GlbDesign): GlbDesign {
    const images = new Map(design.images ?? []);
    const urlOfText = new Map<string, string>();
    const drawnUrlOf = (text: Models.OCCT.DesignBuiltDecalText, size: Models.OCCT.DesignBuiltDecal["size"]): string => {
        const key = JSON.stringify([text, size]);
        const known = urlOfText.get(key);
        if (known !== undefined) {
            return known;
        }
        const png = decalTextPngOf(text, size, fontBytesOf(text, design.images));
        const url = pngLinkOf(png);
        images.set(url, png);
        urlOfText.set(key, url);
        return url;
    };
    const dressed = <T extends WithDecals>(dressing: T): T => {
        const shown = withShownDecals(dressing);
        const appearance = shown.appearance;
        return appearance?.decals === undefined ? shown : {
            ...shown,
            appearance: { ...appearance, decals: appearance.decals.map(decal => decal.text === undefined ? decal : imageDecalOf(decal, { url: drawnUrlOf(decal.text, decal.size) })) },
        };
    };
    const variants = design.variants?.map(variant => ({ ...variant, parts: variant.parts.map(dressed) }));
    return { ...design, parts: design.parts.map(dressed), images, variants };
}

function placeKeyOf({ faces, frame, size, rotation }: ImageDecal): string {
    return JSON.stringify([faces, frame.origin, frame.normal, frame.direction, size, rotation ?? 0]);
}

export function placedDecalsOf(dressings: readonly WithDecals[]): PlacedDecal[] {
    const placed: PlacedDecal[] = [];
    dressings.forEach((dressing, at) => {
        for (const decal of dressing.appearance?.decals ?? []) {
            if (decal.image === undefined) {
                continue;
            }
            const worn: ImageDecal = { ...decal, image: decal.image };
            const place = placeKeyOf(worn);
            const free = placed.find(each => each.place === place && each.worn[at] === undefined);
            if (free === undefined) {
                placed.push({ place, first: worn, worn: dressings.map((_, dressed) => dressed === at ? worn : undefined) });
            } else {
                free.worn[at] = worn;
            }
        }
    });
    return placed;
}
