import type * as Models from "../../api/models";

/** A feature that makes a subdivision cage, which later features may take as their source. */
export type CageFeature = Models.OCCT.DesignSubdFeature | Models.OCCT.DesignSubdThickenFeature;

/** A feature that makes a cage, and where it sits in its document. */
export interface CageSource {
    feature: CageFeature;
    path: string;
}

/** The role of the faces a thickened cage keeps from its source, and of the skin it adds. */
export interface ThickenRoles {
    kept: string;
    added: string;
}

/** Anything that may carry a cage's tags. */
export interface Tagged {
    readonly tags?: unknown;
}

/** The added skin of a thickened cage as a fit moves it: a group of its own for each inner point and -1 for every other, the points round each point (the added skin's twins of the source's neighbours, none for a point that stays), and the faces it is made of. */
export interface AddedSkin {
    readonly groups: Int32Array;
    readonly ringStarts: Int32Array;
    readonly rings: Int32Array;
    readonly faces: Uint8Array;
}

/** The kept skin's surface a fit measures from: its samples' positions, `x, y, z` each, and its triangles, three sample numbers each. */
export interface KeptSkin {
    readonly positions: Float64Array;
    readonly indices: Int32Array;
}

/** What the fit of an added skin reports: the rounds that moved points, the farthest a sample ended from its place, whether that is within the tolerance, and the pieces facing the kept skin after the first fit and after the last. */
export interface EvenSkinRecord {
    readonly rounds: number;
    readonly worst: number;
    readonly within: boolean;
    readonly folded: number;
    readonly stillFolded: number;
}
