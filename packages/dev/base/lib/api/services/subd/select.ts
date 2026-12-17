import * as Inputs from "../../inputs";
import type * as Resolved from "../../resolved-inputs";
import { resolveDto } from "../../kernel-calls";
import {
    subdBoundaryOf, subdEdgeLoop, subdEdgeRing, subdEdgesInBox, subdEdgesOfFaces, subdEdgesOfPoints, subdFacesByIds, subdFacesFacing, subdFacesInBox, subdFacesOfPoints,
    subdFacesTagged, subdGrow, subdGrowPoints, subdPointsInBox, subdPointsOfFaces, subdShrink, subdShrinkPoints,
} from "../helpers/subd/selection";

/**
 * Chooses parts of a subdivision cage for the `subd.edit` methods to work on: faces by the way they
 * face, by a box, by a tag or by id, the points and edges of faces, the faces and edges of points,
 * loops and rings of edges, sets of faces and points grown or shrunk across edges, and the outline
 * of a set of faces. Every method gives ids, which stay valid through edits that leave those parts
 * alone. Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class SubdSelect {

    /**
     * Gives the ids of the faces whose normals point within `angle` degrees of `direction`, in the
     * order of the cage's faces; a face's normal is the average way it faces, so a bent face counts
     * as a whole.
     * @param inputs - The cage, the direction and the widest angle
     * @returns The ids of the faces
     * @group select
     * @shortname faces facing
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({ widthSpans: 2, heightSpans: 2, lengthSpans: 2 });
     * const top = bitbybit.subd.select.facesFacing({ cage, direction: [0, 1, 0], angle: 10 });
     * ```
     */
    facesFacing(inputs: Inputs.Subd.SubdFacingDto): string[] {
        const resolved = resolveDto(Inputs.Subd.SubdFacingDto, inputs) as Resolved.Subd.SubdFacingDto;
        return subdFacesFacing(resolved.cage, resolved.direction, resolved.angle);
    }

    /**
     * Gives the ids of the faces whose points all lie inside a box parallel to the axes, in the
     * order of the cage's faces; points on the box's sides count as inside.
     * @param inputs - The cage and the box's lowest and highest corners
     * @returns The ids of the faces
     * @group select
     * @shortname faces in box
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ width: 4, length: 4, widthSpans: 4, lengthSpans: 4 });
     * const left = bitbybit.subd.select.facesInBox({ cage, min: [-2, -1, -2], max: [0, 1, 2] });
     * ```
     */
    facesInBox(inputs: Inputs.Subd.SubdInBoxDto): string[] {
        const resolved = resolveDto(Inputs.Subd.SubdInBoxDto, inputs) as Resolved.Subd.SubdInBoxDto;
        return subdFacesInBox(resolved.cage, resolved.min, resolved.max);
    }

    /**
     * Gives the ids of the faces a tag of the cage names, in the order of the cage's faces; a tag
     * the cage does not have is refused.
     * @param inputs - The cage and the name of the tag
     * @returns The ids of the faces
     * @group select
     * @shortname faces tagged
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.tagFaces({ cage: box, tag: "lid", faces: ["f3"] });
     * const lid = bitbybit.subd.select.facesTagged({ cage, tag: "lid" });
     * ```
     */
    facesTagged(inputs: Inputs.Subd.SubdTagDto): string[] {
        return subdFacesTagged(inputs.cage, inputs.tag);
    }

    /**
     * Checks that every id names a face of the cage and gives the ids back in the order of the
     * cage's faces, so typed or stored ids can start a selection.
     * @param inputs - The cage and the ids of the faces
     * @returns The ids of the faces, in the cage's order
     * @group select
     * @shortname faces by ids
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const faces = bitbybit.subd.select.facesByIds({ cage, faces: ["f3", "f1"] });
     * ```
     */
    facesByIds(inputs: Inputs.Subd.SubdFacesDto): string[] {
        return subdFacesByIds(inputs.cage, inputs.faces);
    }

    /**
     * Gives the ids of the points that lie inside a box parallel to the axes, in the order of the
     * cage's points; points on the box's sides count as inside.
     * @param inputs - The cage and the box's lowest and highest corners
     * @returns The ids of the points
     * @group select
     * @shortname points in box
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const top = bitbybit.subd.select.pointsInBox({ cage, min: [-2, 0.5, -2], max: [2, 2, 2] });
     * ```
     */
    pointsInBox(inputs: Inputs.Subd.SubdInBoxDto): string[] {
        const resolved = resolveDto(Inputs.Subd.SubdInBoxDto, inputs) as Resolved.Subd.SubdInBoxDto;
        return subdPointsInBox(resolved.cage, resolved.min, resolved.max);
    }

    /**
     * Gives the ids of the points the given faces use, each once, in the order of the cage's
     * points.
     * @param inputs - The cage and the ids of the faces
     * @returns The ids of the points
     * @group select
     * @shortname points of faces
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const corners = bitbybit.subd.select.pointsOfFaces({ cage, faces: ["f0"] });
     * ```
     */
    pointsOfFaces(inputs: Inputs.Subd.SubdFacesDto): string[] {
        return subdPointsOfFaces(inputs.cage, inputs.faces);
    }

    /**
     * Gives the faces whose every point is among the given points, in the order of the cage's
     * faces, such as the faces a set of picked points encloses.
     * @param inputs - The cage and the ids of the points
     * @returns The ids of the faces
     * @group select
     * @shortname faces of points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ widthSpans: 2, lengthSpans: 2 });
     * const faces = bitbybit.subd.select.facesOfPoints({ cage, points: ["p0", "p1", "p3", "p4"] });
     * ```
     */
    facesOfPoints(inputs: Inputs.Subd.SubdPointsDto): string[] {
        return subdFacesOfPoints(inputs.cage, inputs.points);
    }

    /**
     * Gives the edges of the given faces, each once, as pairs of point ids, the edges inside the
     * set and those around it alike.
     * @param inputs - The cage and the ids of the faces
     * @returns The edges, each named by the ids of its two points
     * @group select
     * @shortname edges of faces
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const edges = bitbybit.subd.select.edgesOfFaces({ cage, faces: ["f2"] });
     * const creased = bitbybit.subd.edit.crease({ cage, edges });
     * ```
     */
    edgesOfFaces(inputs: Inputs.Subd.SubdFacesDto): Inputs.Base.SubdEdge[] {
        return subdEdgesOfFaces(inputs.cage, inputs.faces);
    }

    /**
     * Gives the edges whose two points both lie inside a box parallel to the axes, as pairs of
     * point ids; points on the box's sides count as inside.
     * @param inputs - The cage and the box's lowest and highest corners
     * @returns The edges, each named by the ids of its two points
     * @group select
     * @shortname edges in box
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const edges = bitbybit.subd.select.edgesInBox({ cage, min: [-2, 0.5, -2], max: [2, 2, 2] });
     * ```
     */
    edgesInBox(inputs: Inputs.Subd.SubdInBoxDto): Inputs.Base.SubdEdge[] {
        const resolved = resolveDto(Inputs.Subd.SubdInBoxDto, inputs) as Resolved.Subd.SubdInBoxDto;
        return subdEdgesInBox(resolved.cage, resolved.min, resolved.max);
    }

    /**
     * Gives the edges whose two points are both among the given points, as pairs of point ids, in
     * the order of the cage's edges.
     * @param inputs - The cage and the ids of the points
     * @returns The edges, each named by the ids of its two points
     * @group select
     * @shortname edges of points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ widthSpans: 2, lengthSpans: 2 });
     * const edges = bitbybit.subd.select.edgesOfPoints({ cage, points: ["p0", "p1", "p2"] });
     * ```
     */
    edgesOfPoints(inputs: Inputs.Subd.SubdPointsDto): Inputs.Base.SubdEdge[] {
        return subdEdgesOfPoints(inputs.cage, inputs.points);
    }

    /**
     * Follows a loop of edges end to end from one edge, through every point with four edges, and
     * along an open boundary through its points with three; it stops at other points.
     *
     * The edges come in order along the loop, each named the way the loop runs.
     * @param inputs - The cage and the edge to start from
     * @returns The edges of the loop, in order
     * @group select
     * @shortname edge loop
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.torus({});
     * const loop = bitbybit.subd.select.edgeLoop({ cage, edge: { a: "p0", b: "p1" } });
     * ```
     */
    edgeLoop(inputs: Inputs.Subd.SubdEdgeDto): Inputs.Base.SubdEdge[] {
        return subdEdgeLoop(inputs.cage, inputs.edge);
    }

    /**
     * Follows a ring of edges from one edge across four-sided faces, each time to the opposite
     * side, until an open boundary or a face of another shape stops it.
     *
     * The edges come in order across the ring, each named to run the same way as the first.
     * @param inputs - The cage and the edge to start from
     * @returns The edges of the ring, in order
     * @group select
     * @shortname edge ring
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.torus({});
     * const ring = bitbybit.subd.select.edgeRing({ cage, edge: { a: "p0", b: "p1" } });
     * ```
     */
    edgeRing(inputs: Inputs.Subd.SubdEdgeDto): Inputs.Base.SubdEdge[] {
        return subdEdgeRing(inputs.cage, inputs.edge);
    }

    /**
     * Adds to a set of faces every face that shares an edge with it, `steps` times over, and gives
     * the ids of the grown set in the order of the cage's faces.
     * @param inputs - The cage, the ids of the faces and how many times to grow
     * @returns The ids of the faces
     * @group select
     * @shortname grow
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ widthSpans: 5, lengthSpans: 5 });
     * const patch = bitbybit.subd.select.grow({ cage, faces: ["f12"], steps: 1 });
     * ```
     */
    grow(inputs: Inputs.Subd.SubdFaceStepsDto): string[] {
        const resolved = resolveDto(Inputs.Subd.SubdFaceStepsDto, inputs) as Resolved.Subd.SubdFaceStepsDto;
        return subdGrow(resolved.cage, resolved.faces, resolved.steps);
    }

    /**
     * Drops from a set of faces every face that shares an edge with a face outside it, `steps` times
     * over.
     *
     * Gives the ids of what is left in the order of the cage's faces; an edge on the cage's boundary
     * leaves its face in the set.
     * @param inputs - The cage, the ids of the faces and how many times to shrink
     * @returns The ids of the faces
     * @group select
     * @shortname shrink
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ widthSpans: 5, lengthSpans: 5 });
     * const patch = bitbybit.subd.select.grow({ cage, faces: ["f12"], steps: 2 });
     * const middle = bitbybit.subd.select.shrink({ cage, faces: patch, steps: 1 });
     * ```
     */
    shrink(inputs: Inputs.Subd.SubdFaceStepsDto): string[] {
        const resolved = resolveDto(Inputs.Subd.SubdFaceStepsDto, inputs) as Resolved.Subd.SubdFaceStepsDto;
        return subdShrink(resolved.cage, resolved.faces, resolved.steps);
    }

    /**
     * Adds to a set of points every point joined to it by an edge, `steps` times over, and gives
     * the ids of the grown set in the order of the cage's points.
     * @param inputs - The cage, the ids of the points and how many steps to grow
     * @returns The ids of the points
     * @group select
     * @shortname grow points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ widthSpans: 4, lengthSpans: 4 });
     * const around = bitbybit.subd.select.growPoints({ cage, points: ["p12"], steps: 1 });
     * ```
     */
    growPoints(inputs: Inputs.Subd.SubdPointStepsDto): string[] {
        const resolved = resolveDto(Inputs.Subd.SubdPointStepsDto, inputs) as Resolved.Subd.SubdPointStepsDto;
        return subdGrowPoints(resolved.cage, resolved.points, resolved.steps);
    }

    /**
     * Drops from a set of points every point joined by an edge to a point outside it, `steps` times
     * over, and gives the ids of what is left in the order of the cage's points.
     * @param inputs - The cage, the ids of the points and how many steps to shrink
     * @returns The ids of the points
     * @group select
     * @shortname shrink points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ widthSpans: 4, lengthSpans: 4 });
     * const around = bitbybit.subd.select.growPoints({ cage, points: ["p12"], steps: 2 });
     * const middle = bitbybit.subd.select.shrinkPoints({ cage, points: around, steps: 1 });
     * ```
     */
    shrinkPoints(inputs: Inputs.Subd.SubdPointStepsDto): string[] {
        const resolved = resolveDto(Inputs.Subd.SubdPointStepsDto, inputs) as Resolved.Subd.SubdPointStepsDto;
        return subdShrinkPoints(resolved.cage, resolved.points, resolved.steps);
    }

    /**
     * Gives the outline of a set of faces: every edge with a face of the set on one side only,
     * named the way that face runs, so each closed outline runs counterclockwise seen from outside.
     * @param inputs - The cage and the ids of the faces
     * @returns The edges of the outline, each named by the ids of its two points
     * @group select
     * @shortname boundary of
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ widthSpans: 3, lengthSpans: 3 });
     * const outline = bitbybit.subd.select.boundaryOf({ cage, faces: ["f4"] });
     * ```
     */
    boundaryOf(inputs: Inputs.Subd.SubdFacesDto): Inputs.Base.SubdEdge[] {
        return subdBoundaryOf(inputs.cage, inputs.faces);
    }
}
