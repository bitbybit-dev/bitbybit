import type * as Models from "./models";
import type { FaceLook } from "./draw-appearance";
import type { LooksOfFaces } from "./draw-look-maps-types";

/** What an appearance, or an entry of its faces, gives a look; what it leaves out stays as it is. */
export interface LookValues {
    color?: string | undefined;
    metallic?: number | undefined;
    roughness?: number | undefined;
    opacity?: number | undefined;
    emissive?: string | undefined;
    emissiveStrength?: number | undefined;
    maps?: Models.OCCT.DesignBuiltMaps | undefined;
    mapping?: Models.OCCT.DesignBuiltMapping | undefined;
}

/** The look of the faces no entry of an appearance names, and the look of each face one does. */
export interface FaceLooks extends LooksOfFaces {
    base: FaceLook;
    ofFace: Map<number, FaceLook>;
}
