import type { Base } from "../../inputs";
import type { DesignEdgeReference, DesignFaceReference, DesignFrame, DesignNumber, DesignPoint } from "./document";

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
 * occlusion map shades, from 0 (at most 1 for an occlusion map), 1 when left out.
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
 * `spherical`, `surface`, `triplanar` or `uv`, as `mesh.mappedUvs` takes it, or `unwrap`, which lays
 * the faces the look covers flat together, so an image runs on across every edge that is not cut.
 * `seams` lists the edges to cut; left out, they are found, and an empty list cuts nothing. `frame`
 * is the frame its projections work in, which stays where it is when the part changes size; left
 * out, the ground: normal along Y and X along X. `align` names one edge of the part instead of a
 * frame: the projections then work in the frame at the edge's middle, its x axis along the edge and
 * its normal the normal there of the face the reference's first set finds the edge on, so a wood
 * grain runs along a board's long edge and follows it when the part changes. In the mode `unwrap`
 * images stand upright in the frame, and with `align` right along the edge. A part's look and its
 * face entries take `align` and `seams`; a material's look, which many parts share, takes `frame`
 * only, and a mapping takes `frame` or `align`, never both, and `seams` only in the mode `unwrap`.
 * @beta
 */
export interface DesignMapping {
    mode: `${Base.uvMappingEnum}`;
    frame?: DesignFrame;
    align?: DesignEdgeReference;
    seams?: DesignEdgeReference[];
}

/**
 * Text a decal draws in place of an image, as large as fits the decal's size inside `padding`, a
 * share of its shorter side from 0 to 0.5, 0.1 when left out. `text` is plain text of at most 10000
 * characters, a line break starting a new line. `font` is the id of one of the document's TrueType
 * font assets (`font/ttf`); left out, the built-in line font draws the text, its strokes
 * `strokeWidth` of the letter height wide, from 0 to 1, 0.12 when left out. `color` is the letters'
 * color, black when left out, and `background` the color behind them, white when left out, shown
 * as far as `backgroundOpacity` says, from 0, the default, to 1. `align` lines up lines of
 * different length, `center` when left out; `lineSpacing`, 1.4 when left out, and `letterSpacing`,
 * 0 when left out, are multiples of the letter height. `resolution` is how many pixels the image
 * takes along the decal's longer side, a whole number from 16 to 4096, 1024 when left out. Every
 * value is written as it is, never as an expression.
 * @beta
 */
export interface DesignDecalText {
    text: string;
    font?: string;
    color?: string;
    background?: string;
    backgroundOpacity?: number;
    align?: `${Base.horizontalAlignEnum}`;
    lineSpacing?: number;
    letterSpacing?: number;
    padding?: number;
    strokeWidth?: number;
    resolution?: number;
}

/**
 * An image laid on faces of a part like a sticker: `asset`, the id of one of the document's image
 * assets, or `text`, text drawn into the image, exactly one of the two, on the faces `on` names. It
 * is centered where those faces come nearest `origin`, the document's origin when left out, facing
 * out of the face there, with the image's right along `direction` laid into the face; `direction`
 * may be left out where the face there faces along a world axis (it is then X, or Y on a face facing
 * along X). `size` is the width and height the image covers in the document's length unit,
 * `rotation` turns it counterclockwise in degrees, and `opacity`, from 0 to 1, fades it, 1 when left
 * out. It bends round curved faces and follows its faces through rebuilds as references do. Only a
 * part's look takes decals.
 * @beta
 */
export interface DesignDecal {
    id: string;
    asset?: string;
    text?: DesignDecalText;
    on: DesignFaceReference;
    origin?: DesignPoint;
    direction?: DesignPoint;
    size: [DesignNumber, DesignNumber];
    rotation?: DesignNumber;
    opacity?: DesignNumber;
}
