import type { Base } from "@bitbybit-dev/base";
import type * as Models from "../../models";
import { sheetMetalBendLineEnum } from "./enums";

/**
 * A sheet metal part for `fabrication.sheetMetal.check`, `fabrication.sheetMetal.regionNames` and `fabrication.sheetMetal.bendNames`,
 * which read its record.
 */
export class SheetMetalPartDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>) {
        if (part !== undefined) { this.part = part; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
}
/**
 * A sheet metal part and the name of one of its regions, for `fabrication.sheetMetal.insideFace` and
 * `fabrication.sheetMetal.outsideFace`.
 */
export class SheetMetalRegionDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, region?: string) {
        if (part !== undefined) { this.part = part; }
        if (region !== undefined) { this.region = region; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The region's name, as `fabrication.sheetMetal.regionNames` lists it, such as `plate1`.
     * @default undefined
     */
    region!: string;
}
/**
 * A sheet metal part and the name of a role its last operation returned, for
 * `fabrication.sheetMetal.facesOfRole`.
 */
export class SheetMetalRoleDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, role?: string) {
        if (part !== undefined) { this.part = part; }
        if (role !== undefined) { this.role = role; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * A key of the part's `roles`, such as `end` or `reliefs`.
     * @default undefined
     */
    role!: string;
}
/**
 * A sheet metal part, a region and a point, for `fabrication.sheetMetal.insideEdgeNearest`, which picks the edge
 * of the region's inside face nearest the point.
 */
export class SheetMetalEdgeNearestDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, region?: string, point?: Base.Point3) {
        if (part !== undefined) { this.part = part; }
        if (region !== undefined) { this.region = region; }
        if (point !== undefined) { this.point = point; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The region's name, as `fabrication.sheetMetal.regionNames` lists it, such as `plate1`.
     * @default undefined
     */
    region!: string;
    /**
     * A point near the edge's middle.
     * @default undefined
     */
    point!: Base.Point3;
}
/**
 * A sheet metal part, a region and a direction, for `fabrication.sheetMetal.insideEdgeToward`, which picks the
 * edge of the region's inside face lying furthest that way.
 */
export class SheetMetalEdgeTowardDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, region?: string, direction?: Base.Vector3) {
        if (part !== undefined) { this.part = part; }
        if (region !== undefined) { this.region = region; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The region's name, as `fabrication.sheetMetal.regionNames` lists it, such as `plate1`.
     * @default undefined
     */
    region!: string;
    /**
     * The direction the edge lies furthest along, such as `[1, 0, 0]` for the edge at the largest x.
     * @default undefined
     */
    direction!: Base.Vector3;
}
/**
 * A sheet metal part, a region and a direction, for `fabrication.sheetMetal.endFaceToward`, which picks the face
 * through the thickness at the region's outline lying furthest that way.
 */
export class SheetMetalEndFaceTowardDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, region?: string, direction?: Base.Vector3) {
        if (part !== undefined) { this.part = part; }
        if (region !== undefined) { this.region = region; }
        if (direction !== undefined) { this.direction = direction; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The region's name, as `fabrication.sheetMetal.regionNames` lists it, such as `flange1`.
     * @default undefined
     */
    region!: string;
    /**
     * The direction the face lies furthest along, such as `[0, 0, 1]` for a flange's end at the
     * largest z.
     * @default undefined
     */
    direction!: Base.Vector3;
}
/**
 * A sheet metal part and two of its regions, for `fabrication.sheetMetal.edgeBetween`, which picks the edge
 * where their faces meet, as `fabrication.sheetMetal.ripEdge` takes it.
 */
export class SheetMetalEdgeBetweenDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, first?: string, second?: string) {
        if (part !== undefined) { this.part = part; }
        if (first !== undefined) { this.first = first; }
        if (second !== undefined) { this.second = second; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The name of one region, as `fabrication.sheetMetal.regionNames` lists it.
     * @default undefined
     */
    first!: string;
    /**
     * The name of the other region.
     * @default undefined
     */
    second!: string;
}
/**
 * A sheet metal part and a color for each kind of face, for `fabrication.sheetMetal.colorByKind`, which returns
 * the part with an appearance read from its record.
 */
export class SheetMetalColorByKindDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, regionColor?: Base.Color, bendColor?: Base.Color, formedColor?: Base.Color, formColor?: Base.Color, wallColor?: Base.Color, insideColor?: Base.Color, outsideColor?: Base.Color, edgeColor?: Base.Color, tangentEdgeColor?: Base.Color) {
        if (part !== undefined) { this.part = part; }
        if (regionColor !== undefined) { this.regionColor = regionColor; }
        if (bendColor !== undefined) { this.bendColor = bendColor; }
        if (formedColor !== undefined) { this.formedColor = formedColor; }
        if (formColor !== undefined) { this.formColor = formColor; }
        if (wallColor !== undefined) { this.wallColor = wallColor; }
        if (insideColor !== undefined) { this.insideColor = insideColor; }
        if (outsideColor !== undefined) { this.outsideColor = outsideColor; }
        if (edgeColor !== undefined) { this.edgeColor = edgeColor; }
        if (tangentEdgeColor !== undefined) { this.tangentEdgeColor = tangentEdgeColor; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * The color of the flat regions' faces, and of every face no other color here names.
     * @default #ffffff
     */
    regionColor?: Base.Color | undefined = "#ffffff";
    /**
     * The color of the bends' faces, their ends through the thickness included.
     * @default #9fb8d6
     */
    bendColor?: Base.Color | undefined = "#9fb8d6";
    /**
     * The color of the faces of formed regions, the smooth regions a formed loft makes.
     * @default #c6d2e0
     */
    formedColor?: Base.Color | undefined = "#c6d2e0";
    /**
     * The color of the forms' faces: dimples, louvers, bridges, extruded holes, embosses, beads,
     * gussets and pockets.
     * @default #ff4400
     */
    formColor?: Base.Color | undefined = "#ff4400";
    /**
     * The color of the faces through the thickness round the regions' outlines. Left out or empty,
     * the region color.
     * @default undefined
     * @optional true
     */
    wallColor?: Base.Color | undefined;
    /**
     * The color of the material's inside, which bends turn toward when they bend up, through every
     * bend; bend ends, walls and forms keep theirs. Left out or empty, none.
     * @default undefined
     * @optional true
     */
    insideColor?: Base.Color | undefined;
    /**
     * The color of the material's outside, the side opposite `insideColor`'s, painted the same way.
     * Left out or empty, none.
     * @default undefined
     * @optional true
     */
    outsideColor?: Base.Color | undefined;
    /**
     * The color of the part's edges.
     * @default #5f6773
     */
    edgeColor?: Base.Color | undefined = "#5f6773";
    /**
     * The color of the edges where the bends meet their flat regions, on both layers; the edge color
     * by default, so give it another to mark them.
     * @default #5f6773
     */
    tangentEdgeColor?: Base.Color | undefined = "#5f6773";
}
/**
 * A sheet metal part, which lines of its bends to draw and, optionally, one bend by name, for
 * `fabrication.sheetMetal.bendLines`.
 */
export class SheetMetalBendLinesDto<T> {
    constructor(part?: Models.OCCT.SheetPart<T>, kind?: sheetMetalBendLineEnum, bend?: string, lift?: number) {
        if (part !== undefined) { this.part = part; }
        if (kind !== undefined) { this.kind = kind; }
        if (bend !== undefined) { this.bend = bend; }
        if (lift !== undefined) { this.lift = lift; }
    }
    /**
     * The sheet metal part a previous operation returned.
     * @default undefined
     */
    part!: Models.OCCT.SheetPart<T>;
    /**
     * Which lines: where the bends meet the flat regions on the inside or the outside layer, or the
     * line halfway round each bend on that layer.
     * @default insideTangents
     */
    kind?: sheetMetalBendLineEnum | undefined = sheetMetalBendLineEnum.insideTangents;
    /**
     * The name of one bend, as `fabrication.sheetMetal.bendNames` lists it. Left out or empty, every bend's lines,
     * bend after bend.
     * @default undefined
     * @optional true
     */
    bend?: string | undefined;
    /**
     * How far each line stands off the part, square to the bend's axis and away from the material, at
     * most halfway to the axis. Drawings lift lines clear of facets.
     * @default 0
     * @minimum 0
     * @maximum Infinity
     * @step 0.01
     */
    lift?: number | undefined = 0;
}
