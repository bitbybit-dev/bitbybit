import type { Base } from "../../inputs";
import type { DesignEdgeReference, DesignFrame, DesignNumber } from "./document";

/**
 * An image a look draws: `asset`, the id of one of the document's assets. The build hands on the
 * asset's `uri` as it is written, so an application resolves a relative one against where it keeps
 * the document.
 * @beta
 */
export interface DesignImage {
    asset: string;
}

/**
 * An image a look draws, with how strongly: `strength` scales a normal map's bumps and how dark an
 * occlusion map shades, from 0, 1 when left out.
 * @beta
 */
export interface DesignWeightedImage extends DesignImage {
    strength?: DesignNumber;
}

/**
 * The images a look draws, as glTF's metallic-roughness material reads them: `baseColor` in sRGB,
 * multiplied by the look's color; `normal`; `orm`, with occlusion, roughness and metalness in its
 * red, green and blue, the last two multiplied by the look's own; and `emissive` in sRGB, multiplied
 * by the look's emissive color. One copy of each image covers `size`, its width and height in the
 * document's length unit, turned `rotation` degrees counterclockwise and moved by `offset`, right and
 * up in the same unit, so the images keep their scale whatever size the part takes.
 * @beta
 */
export interface DesignMaps {
    size: [DesignNumber, DesignNumber];
    rotation?: DesignNumber;
    offset?: [DesignNumber, DesignNumber];
    baseColor?: DesignImage;
    normal?: DesignWeightedImage;
    orm?: DesignWeightedImage;
    emissive?: DesignImage;
}

/**
 * How a look's images are laid on its faces: `mode` is `auto`, `planar`, `box`, `cylindrical`,
 * `spherical`, `surface`, `triplanar` or `uv`, as `mesh.mappedUvs` takes it, and `frame` is the frame
 * its projections work in, which stays where it is when the part changes size; left out, the ground:
 * normal along Y and X along X. `align` names one edge of the part instead of a frame: the
 * projections then work in the frame at the edge's middle, its x axis along the edge and its normal
 * the normal there of the face the reference's first set finds the edge on, so a wood grain runs
 * along a board's long edge and follows it when the part changes. A part's look and its face entries
 * take `align`; a material's look, which many parts share, takes `frame` only, and a mapping takes
 * `frame` or `align`, never both.
 * @beta
 */
export interface DesignMapping {
    mode: `${Base.uvMappingEnum}`;
    frame?: DesignFrame;
    align?: DesignEdgeReference;
}
