import { ASSET_URI_SCHEMES } from "./constants";
import type { Check, Known } from "./document-check-types";
import { DesignProblem } from "./problems";

const URI_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

export const checkAsset: Check = (value, path, known) => {
    if (typeof value !== "string" || !known.assets.has(value)) {
        throw new DesignProblem(path, `${JSON.stringify(value)} is not one of the document's assets`);
    }
};

export function checkAssetOfMedia(value: unknown, path: string, known: Known, mediaTypes: readonly string[], kind: string): void {
    checkAsset(value, path, known);
    const mediaType = known.mediaTypes.get(String(value));
    if (mediaType !== undefined && !mediaTypes.includes(mediaType.split(";")[0]!.trim().toLowerCase())) {
        const allowed = mediaTypes.length === 1 ? mediaTypes[0]! : `one of ${mediaTypes.join(", ")}`;
        throw new DesignProblem(path, `the asset "${String(value)}" is ${mediaType}, where ${kind} is ${allowed}`);
    }
}

export function checkAssetUri(uri: string, path: string): void {
    const scheme = URI_SCHEME.exec(uri)?.[1]?.toLowerCase();
    const allowed = scheme === undefined ? !uri.startsWith("//") && !uri.startsWith("\\") : ASSET_URI_SCHEMES.includes(scheme);
    if (!allowed) {
        throw new DesignProblem(path, "a uri is a path relative to the document or an https, http or data address");
    }
}
