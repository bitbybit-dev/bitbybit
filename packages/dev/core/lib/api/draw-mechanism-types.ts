import type { MeshFilePart } from "@bitbybit-dev/base/lib/api/services/helpers/files/mesh-file-types";
import type { CollisionColors } from "./draw-collisions-types";
import type { MarkerLineGroup, MarkerLineGroupName, MechanismLineWidths, MechanismMarkerStyle } from "./draw-markers-types";
import type * as Inputs from "./inputs";
import type { MeshFile } from "./mesh-files-types";

/**
 * The plain look of a mesh of a link's shape, in the words of the options an indexed mesh is drawn
 * with.
 * @beta
 */
export interface LinkMeshOptions {
    faceColour: string;
    drawTwoSided: boolean;
    backFaceColour: string;
    backFaceOpacity: number;
    look?: LinkMeshLook;
}

/**
 * The material of a mesh of a link's shape, when its file gives it one.
 * @beta
 */
export interface LinkMeshLook {
    color: string;
    metallic: number;
    roughness: number;
    opacity: number;
    faces: [];
}

/**
 * How a mechanism is drawn: the style of its lines and marks, whether its links show their shapes,
 * and whether an earlier drawing of it is moved in place.
 * @beta
 */
export interface MechanismStyle extends MechanismMarkerStyle {
    drawShapes: boolean;
    updatable: boolean;
}

/**
 * A mechanism's pose to draw, how wide the renderer draws its lines, the earlier drawing, and what
 * finishes a drawing: called when it is drawn, and again each time shapes have arrived in it.
 * @beta
 */
export interface MechanismDrawing<TRoot> {
    readonly pose: Inputs.Simulation.MechanismPose;
    readonly style: MechanismStyle;
    readonly widths: MechanismLineWidths;
    readonly earlier: TRoot | undefined;
    readonly finish: (drawn: TRoot) => void;
}

/**
 * How a collision report is drawn: the colors of what touches and of what is only near, how much of a
 * body its color covers, how wide the lines are in the renderer's own measure, and what is drawn of it.
 * @beta
 */
export interface CollisionStyle extends CollisionColors {
    opacity: number;
    lineWidth?: number | undefined;
    drawBodies: boolean;
    drawLines: boolean;
}

/**
 * What a collision check found, to draw: how, how wide the renderer draws its lines, the earlier
 * drawing, and what finishes a drawing, as for a mechanism.
 * @beta
 */
export interface CollisionDrawing<TRoot> extends Omit<MechanismDrawing<TRoot>, "pose" | "style"> {
    readonly report: Inputs.Simulation.CollisionReport;
    readonly style: CollisionStyle;
}

/**
 * Bodies and lines to draw as one object: the shapes, the lines that go with them, given the links
 * that show their shape, and whether an earlier drawing is moved in place.
 * @beta
 */
export interface BodiesDrawing<TRoot> extends Pick<MechanismDrawing<TRoot>, "earlier" | "finish"> {
    readonly shapes: readonly ShapeToDraw[];
    readonly linesBeside: (shaped: ReadonlySet<string>) => MarkerLineGroup[];
    readonly updatable: boolean;
}

/**
 * What drawing a mechanism as one object asks of a renderer: the object that holds it, the lines of
 * one group, drawn in place of earlier ones where those can be kept, a mesh of a link's shape, in front
 * of what is drawn at the same place when it is raised, fastening, placing and removing what is drawn, whether an object is gone for good rather than only
 * out of the scene, and another frame once shapes have arrived.
 * @beta
 */
export interface MechanismScene<TNode, TRoot extends TNode> {
    newRoot(): TRoot;
    childrenOf(root: TRoot): readonly TNode[];
    drawLines(group: MarkerLineGroup, updatable: boolean, earlier: TNode | undefined): TNode;
    drawMesh(mesh: Inputs.Base.IndexedMesh, options: LinkMeshOptions, isRaised: boolean): TNode | undefined;
    attach(node: TNode, root: TRoot): void;
    place(root: TRoot, matrix: Inputs.Base.TransformMatrix): void;
    remove(node: TNode): void;
    isGone(root: TRoot): boolean;
    askForFrame(): void;
}

/**
 * A color laid over a body that is drawn already, and how much of the body it covers.
 * @beta
 */
export interface ShapeTint {
    readonly color: string;
    readonly opacity: number;
}

/**
 * A shape a drawing shows: what a redraw finds it by, the matrix of the link that carries it, the
 * link whose lines it takes the place of, which an add-on has none of, the color of what has none of its
 * own, and the tint it is shown in instead of its own look.
 * @beta
 */
export interface ShapeToDraw {
    readonly key: string;
    readonly link: string | undefined;
    readonly matrix: Inputs.Base.TransformMatrix;
    readonly shape: Inputs.Simulation.LinkShape;
    readonly colorLinks: string;
    readonly tint?: ShapeTint | undefined;
}

/**
 * What a shape's meshes are drawn from, by which a redraw tells whether they can stay.
 * @beta
 */
export interface ShapeSource {
    readonly file: string | undefined;
    readonly part: string | undefined;
    readonly bodies: readonly Inputs.Simulation.ShapeBody[] | undefined;
    readonly isMirrored: boolean;
    readonly color: string | undefined;
    readonly colorLinks: string;
    readonly tint: ShapeTint | undefined;
}

/**
 * A shape ready to draw, before anything of it is in the scene: where it stands, and the object that
 * shows it already or the meshes to draw it with.
 * @beta
 */
export interface ShapeMade<TRoot> {
    readonly key: string;
    readonly link: string | undefined;
    readonly from: ShapeSource;
    readonly place: Inputs.Base.TransformMatrix;
    readonly kept: TRoot | undefined;
    readonly parts: readonly MeshFilePart[];
}

/**
 * A shape as it is drawn: the object that holds its meshes, what they were drawn from, and the link
 * whose lines it takes the place of.
 * @beta
 */
export interface DrawnShape<TRoot> {
    readonly from: ShapeSource;
    readonly link: string | undefined;
    readonly body: TRoot;
}

/**
 * What is drawn of a mechanism under one object of the scene, and the files its shapes still wait
 * for.
 * @beta
 */
export interface DrawnMechanism<TNode, TRoot> {
    drawing: BodiesDrawing<TRoot>;
    lines: ReadonlyMap<MarkerLineGroupName, TNode>;
    shapes: ReadonlyMap<string, DrawnShape<TRoot>>;
    readonly waiting: Set<MeshFile>;
}
