import type { Base } from "./inputs/base-inputs";
import type { GrowingMeshData } from "./draw-helper-types";

/** The arrow heads that show the direction of drawn lines and polylines. */
export interface ArrowHeadOptions {
    /** The length of the arrow head at the end of each line, in model units; 0 draws none. */
    arrowSize?: number | undefined;
    /** The angle between each side of the arrow head and the line, in degrees. */
    arrowAngle?: number | undefined;
}

/** How a list of colors is spread over what is drawn. */
export interface ColorMapOptions {
    /** What happens when there are fewer colors than things to draw. */
    colorMapStrategy?: Base.colorMapStrategyEnum | undefined;
}

/** A surface cut into flat faces: its points, one normal for each of them, and the point indexes of every face. */
export interface TessellatedSurface {
    points: number[][];
    normals: number[][];
    faces: number[][];
}

/** The mesh of a JSCAD solid or polygon, with the matrix that places it. */
export interface PlacedMeshData extends GrowingMeshData {
    transforms: [];
}

/** The mesh of one of several JSCAD solids or polygons, with its own color when it carries one. */
export interface ColoredPlacedMeshData extends PlacedMeshData {
    color?: number[];
}

/** How the mesh of a JSCAD solid or polygon is drawn: its colors as hex text, its opacities from 0 to 1. */
export interface PlacedMeshLook {
    updatable: boolean;
    opacity: number;
    colour: string;
    hidden: boolean;
    drawTwoSided: boolean;
    backFaceColour: string;
    backFaceOpacity: number;
}

/** The material an engine draws the faces with, when a script gives its own. */
export interface FaceMaterialOption<M> {
    faceMaterial?: M | undefined;
}
