import type * as Models from "./models";
import type { LookMeshSource } from "./draw-appearance";
import type { ImageUse } from "./draw-look-maps-types";

/**
 * The material a part of a design is made of, as a glb file names its look after it.
 * @beta
 */
export interface GlbDesignMaterial {
    /** The material's id, which names the look when the material has no name. */
    id: string;
    /** The material's name, which names the look. */
    name?: string | undefined;
}

/**
 * The length unit of a design's numbers, which a glb file scales to metres.
 * @beta
 */
export interface GlbDesignUnits {
    /** The unit of every length in the design: its meshes and its placements. */
    length: "mm" | "cm" | "m" | "in";
}

/**
 * A part of a design as a glb file holds it.
 * @beta
 */
export interface GlbDesignPart {
    /** The part's id, which the components place it by and its mesh is found under. */
    id: string;
    /** The name the part's mesh takes, and its node when the design has no components. */
    name: string;
    /** The material the part is made of, which names its base look. */
    material?: GlbDesignMaterial | undefined;
    /** How the part looks: its base look and the looks of its faces. Without one, its faces take the design's `faceColor`. */
    appearance?: Models.OCCT.DesignBuiltAppearance | undefined;
}

/**
 * A placed occurrence of a design as a glb file holds it, as a node.
 * @beta
 */
export interface GlbDesignComponent {
    /** The component's path, which the components under it name as their `parent`. */
    path: string;
    /** The name its node takes. */
    name: string;
    /** The path of the component it sits under. Without one, it sits under the file's root node. */
    parent?: string | undefined;
    /** The id of the part it places. Without one, it is a sub-assembly: a node the components under it hang from. */
    part?: string | undefined;
    /** Its placement relative to its parent: 16 numbers, a column-major 4 x 4 matrix in the design's length unit. */
    matrix: readonly number[];
}

/**
 * A part as a variant of a design dresses it: its material and its look.
 * @beta
 */
export interface GlbDesignVariantPart {
    /** The id of the part the variant dresses. */
    id: string;
    /** The material the part is made of in the variant, which names its base look there. */
    material?: GlbDesignMaterial | undefined;
    /** How the part looks in the variant, its decals included. Without one, its faces take the design's `faceColor` and it wears no decals. */
    appearance?: Models.OCCT.DesignBuiltAppearance | undefined;
}

/**
 * A material variant of a design: the same parts in the same places, dressed another way. A glb file
 * holds it as a `KHR_materials_variants` variant, which viewers list and switch to by its name.
 * @beta
 */
export interface GlbDesignVariant {
    /** The variant's name, as viewers list it. */
    name: string;
    /** How the variant dresses the parts, by part id. A part it does not list looks as it does in the design. */
    parts: readonly GlbDesignVariantPart[];
}

/**
 * A design to write as a glb file: what a design build gives, with the mesh of every part and the
 * bytes of every image its looks draw.
 * @beta
 */
export interface GlbDesign {
    /** The parts of the design. */
    parts: readonly GlbDesignPart[];
    /** The components that place the parts, in any order. Without them, each part is placed once, where its mesh lies. */
    components?: readonly GlbDesignComponent[] | undefined;
    /** The length unit of the design. */
    units: GlbDesignUnits;
    /** Which axis of the design points up. The file stands it on glTF's Y up. */
    up: "y" | "z";
    /** The mesh of every part by its id, as `occt.shapesToMeshes` makes them with `designUnwrapsOf` as its `unwraps`. A part with no triangles gets a node without a mesh. */
    meshes: ReadonlyMap<string, LookMeshSource>;
    /** The bytes of every image the looks draw and every font the text decals name, by the url the look gives (`designImageUrlsOf` lists them). */
    images?: ReadonlyMap<string, Uint8Array> | undefined;
    /**
     * KTX2 twins made for images the texture library keeps none of (`designKtx2SourcesOf` lists them): by the url of
     * an image the looks or decals draw, the url of its twin, whose bytes are among `images`. Each goes in beside its
     * image as the library's twins do.
     */
    ktx2Twins?: ReadonlyMap<string, string> | undefined;
    /** The name of the file's root node. */
    name?: string | undefined;
    /** The color of the faces an appearance gives no color, as a hex color. */
    faceColor?: string | undefined;
    /**
     * The material variants of the design. The file's own materials stay the design's, and each
     * variant's looks are mapped onto the same faces, with texture coordinates of their own where a
     * variant lays its images differently. Each variant shows its own decals and hides the others.
     */
    variants?: readonly GlbDesignVariant[] | undefined;
}

/**
 * An image a design draws, with what it is drawn as: the slot of a look it goes in, or a decal.
 * @beta
 */
export interface GlbDesignImageUse {
    /** The image. */
    image: Models.OCCT.DesignBuiltImage;
    /** What it is drawn as. */
    use: ImageUse;
}
