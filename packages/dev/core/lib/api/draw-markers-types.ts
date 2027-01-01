import type * as Inputs from "./inputs";

/**
 * How a frame is drawn: the length of its axes and their colors, and whether the small grid in its
 * plane is drawn and in which color.
 */
export interface FrameMarkerStyle {
    size: number;
    colorX: string;
    colorY: string;
    colorZ: string;
    drawPlane: boolean;
    colorPlane: string;
}

/** The lines a list of frames is drawn with, and one color per line in the same order. */
export interface FrameMarkerLines {
    polylines: Inputs.Base.Polyline3[];
    colours: string[];
}

/**
 * How a mechanism's pose is drawn: the colors of its links, its joints, those that cannot follow
 * among them, and the axes of its connectors, which of them are drawn, how wide the lines are in the
 * renderer's own measure, and how long the marks are. Without `markSize` the marks follow the length
 * of its links; without a width the lines are as wide as the renderer draws them on its own.
 * @beta
 */
export interface MechanismMarkerStyle {
    markSize?: number | undefined;
    linkWidth?: number | undefined;
    markWidth?: number | undefined;
    colorLinks: string;
    colorJoints: string;
    colorStopped: string;
    colorX: string;
    colorY: string;
    colorZ: string;
    drawJoints: boolean;
    drawConnectors: boolean;
}

/**
 * How wide a renderer draws the links and the marks of a mechanism on its own, and whether that is a
 * share of the length of the links, for a renderer that measures a line's width in the model.
 * @beta
 */
export interface MechanismLineWidths {
    linkWidth: number;
    markWidth: number;
    followsLinkLength: boolean;
}

/**
 * Which lines a group holds: the links of a mechanism, the marks of its joints and connectors, the
 * marks of the joints that cannot follow, or the lines where bodies come too near each other.
 * @beta
 */
export type MarkerLineGroupName = "links" | "marks" | "stopped" | "near";

/**
 * Lines drawn with one width, and whether they show over whatever stands in front of them.
 * @beta
 */
export interface MarkerLineGroup extends FrameMarkerLines {
    name: MarkerLineGroupName;
    width: number;
    isOver: boolean;
}
