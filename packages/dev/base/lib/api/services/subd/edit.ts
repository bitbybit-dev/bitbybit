import * as Inputs from "../../inputs";
import type * as Resolved from "../../resolved-inputs";
import { resolveDto } from "../../kernel-calls";
import { subdBridgeFaces, subdFillHole } from "../helpers/subd/bridging";
import { subdConnectPoints, subdSplitEdges } from "../helpers/subd/cuts";
import { subdDissolveEdges } from "../helpers/subd/dissolve";
import { subdExtrudeEdges } from "../helpers/subd/edge-extrude";
import { subdExtrudeFaces, subdInsetFaces } from "../helpers/subd/extrude";
import { subdInsertEdgeLoop } from "../helpers/subd/loops";
import { subdCrease, subdHoldPoints, subdReleasePoints, subdTagFaces, subdUncrease, subdUntag } from "../helpers/subd/marks";
import { subdMovePoints, subdPlacePoints, subdSoftMove, subdSoftTransformPoints, subdTransformPoints } from "../helpers/subd/moves";
import { subdSubdivideCage } from "../helpers/subd/subdivided-cage";
import { subdMirror, subdSymmetrize } from "../helpers/subd/symmetry";
import { subdThicken } from "../helpers/subd/thicken";
import { subdCollapseEdges, subdDeleteFaces, subdMergePoints, subdWeldPoints } from "../helpers/subd/welding";

/**
 * Edits subdivision cages: moves and softly transforms points, extrudes and insets faces, extrudes
 * open edges, thickens cages into shells, inserts edge loops, splits edges, cuts faces, dissolves
 * edges, bridges faces, fills holes, deletes faces, welds, merges and collapses points, creases
 * edges, holds points as corners, mirrors, subdivides and tags.
 * Every method gives a new, checked cage and leaves the one it was given unchanged; points and
 * faces an edit does not touch keep their ids, and new ones get ids made from their parents'.
 * Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class SubdEdit {

    /**
     * Moves points of a subdivision cage by one offset; the faces, creases, corners and tags stay
     * as they are.
     * @param inputs - The cage, the ids of the points, or none for every point, and the offset
     * @returns A new cage
     * @group edit
     * @shortname move points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const ids = bitbybit.subd.select.pointsInBox({ cage: box, min: [-2, 0.5, -2], max: [2, 2, 2] });
     * const cage = bitbybit.subd.edit.movePoints({ cage: box, ids, offset: [0, 1, 0] });
     * ```
     */
    movePoints(inputs: Inputs.Subd.SubdMovePointsDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdMovePointsDto, inputs) as Resolved.Subd.SubdMovePointsDto;
        return subdMovePoints(resolved.cage, resolved.ids, resolved.offset);
    }

    /**
     * Applies a transformation, or a list of them in order, to points of a subdivision cage, such
     * as a rotation of one end or a scale of a ring.
     * @param inputs - The cage, the ids of the points, or none for every point, and the transformation
     * @returns A new cage
     * @group edit
     * @shortname transform points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const ids = bitbybit.subd.select.pointsInBox({ cage: box, min: [-2, 0.5, -2], max: [2, 2, 2] });
     * const transformation = bitbybit.transforms.scaleCenterXYZ({ center: [0, 1, 0], scaleXyz: [0.5, 1, 0.5] });
     * const cage = bitbybit.subd.edit.transformPoints({ cage: box, ids, transformation });
     * ```
     */
    transformPoints(inputs: Inputs.Subd.SubdTransformPointsDto): Inputs.Base.SubdCage {
        return subdTransformPoints(inputs.cage, inputs.ids, inputs.transformation);
    }

    /**
     * Puts points of a subdivision cage at the given positions, each id at the position in the
     * same place of `points`, such as points read with `subd.inspect.pointsOf` before an edit to
     * put them back.
     * @param inputs - The cage, the ids of the points and where each goes
     * @returns A new cage
     * @group edit
     * @shortname place points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.placePoints({ cage: box, ids: ["p0", "p1"], points: [[-1.5, -1, -1], [1.5, -1, -1]] });
     * ```
     */
    placePoints(inputs: Inputs.Subd.SubdPlacePointsDto): Inputs.Base.SubdCage {
        return subdPlacePoints(inputs.cage, inputs.ids, inputs.points);
    }

    /**
     * Moves the points within `radius` of `center` by a share of `offset` that falls from all of it
     * at the center to none at the rim, along an easing curve, for smooth bumps and dents.
     * @param inputs - The cage, the center and radius of the region, the offset and the easing curve
     * @returns A new cage
     * @group edit
     * @shortname soft move
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const plane = bitbybit.subd.create.plane({ width: 4, length: 4, widthSpans: 8, lengthSpans: 8 });
     * const cage = bitbybit.subd.edit.softMove({ cage: plane, center: [0, 0, 0], radius: 1.5, offset: [0, 1, 0] });
     * ```
     */
    softMove(inputs: Inputs.Subd.SubdSoftMoveDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdSoftMoveDto, inputs) as Resolved.Subd.SubdSoftMoveDto;
        return subdSoftMove(resolved.cage, resolved.center, resolved.radius, resolved.offset, resolved.ease);
    }

    /**
     * Transforms points of a subdivision cage and eases the points within `radius` of them part of
     * the way, less the farther they lie.
     *
     * With `symmetries`, the chosen points' images move to match. A point several moves reach, or
     * equally near several chosen points, goes to the middle of where they put it. Ids and faces stay.
     * @param inputs - The cage, the ids of the points, the transformation, the radius, the easing curve, the symmetries and the fixed points
     * @returns A new cage
     * @group edit
     * @shortname soft transform points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const plane = bitbybit.subd.create.plane({ width: 4, length: 4, widthSpans: 8, lengthSpans: 8 });
     * const ids = bitbybit.subd.select.pointsInBox({ cage: plane, min: [0.9, -1, -0.1], max: [1.1, 1, 0.1] });
     * const transformation = bitbybit.transforms.translationXYZ({ translation: [0, 1, 0] });
     * const mirror = bitbybit.transforms.scaleXYZ({ scaleXyz: [-1, 1, 1] });
     * const cage = bitbybit.subd.edit.softTransformPoints({ cage: plane, ids, transformation, radius: 1, symmetries: [mirror] });
     * ```
     */
    softTransformPoints(inputs: Inputs.Subd.SubdSoftTransformDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdSoftTransformDto, inputs) as Resolved.Subd.SubdSoftTransformDto;
        return subdSoftTransformPoints(resolved.cage, resolved.ids, resolved.transformation, resolved.radius, resolved.ease, resolved.symmetries ?? [], resolved.tolerance, resolved.fixed);
    }

    /**
     * Pulls faces out of a subdivision cage, walled by four-sided side faces. Faces sharing an edge
     * move as one group, walled only along its outline.
     *
     * Each group moves `distance` along `direction`, or its faces' average normal, scaled about its
     * middle by `scale`. Moved faces keep their ids; a side face is named after its face, `f3.s0`.
     * @param inputs - The cage, the faces, the distance, the optional direction, the scale and the optional tag for the side faces
     * @returns A new cage
     * @group edit
     * @shortname extrude faces
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const top = bitbybit.subd.select.facesFacing({ cage: box, direction: [0, 1, 0], angle: 10 });
     * const cage = bitbybit.subd.edit.extrudeFaces({ cage: box, faces: top, distance: 1, scale: 0.5 });
     * ```
     */
    extrudeFaces(inputs: Inputs.Subd.SubdExtrudeDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdExtrudeDto, inputs) as Resolved.Subd.SubdExtrudeDto;
        return subdExtrudeFaces(resolved.cage, resolved.faces, resolved.distance, resolved.direction, resolved.scale, resolved.tag);
    }

    /**
     * Shrinks faces of a subdivision cage within their own outline and fills the gap with a ring of
     * four-sided border faces; faces that share an edge are inset together as one group.
     *
     * The inset faces keep their ids; a border face is named after the face it borders, `f3.i0`
     * for the border along the first edge of `f3`.
     * @param inputs - The cage, the faces, the distance and the optional tag for the border faces
     * @returns A new cage
     * @group edit
     * @shortname inset faces
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.insetFaces({ cage: box, faces: ["f2"], distance: 0.3 });
     * ```
     */
    insetFaces(inputs: Inputs.Subd.SubdInsetDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdInsetDto, inputs) as Resolved.Subd.SubdInsetDto;
        return subdInsetFaces(resolved.cage, resolved.faces, resolved.distance, resolved.tag);
    }

    /**
     * Grows a strip of four-sided faces from edges on a subdivision cage's open boundary, one face
     * per edge, sharing new points where edges meet.
     *
     * New points are named after the points they grow from, `p3.x`, and new faces after the face
     * beside their edge, `f2.e1`. An edge between two faces is refused.
     * @param inputs - The cage, the edges, how far and which way, and the optional tag for the new faces
     * @returns A new cage
     * @group edit
     * @shortname extrude edges
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const plane = bitbybit.subd.create.plane({ widthSpans: 2, lengthSpans: 2 });
     * const lip = bitbybit.subd.edit.extrudeEdges({ cage: plane, edges: [{ a: "p0", b: "p1" }, { a: "p1", b: "p2" }], distance: 0.5 });
     * ```
     */
    extrudeEdges(inputs: Inputs.Subd.SubdExtrudeEdgesDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdExtrudeEdgesDto, inputs) as Resolved.Subd.SubdExtrudeEdgesDto;
        return subdExtrudeEdges(resolved.cage, resolved.edges, resolved.distance, resolved.direction, resolved.tag);
    }

    /**
     * Thickens a cage into a shell: a second skin `thickness` away, joined along every open edge by a rim.
     *
     * An open cage comes out closed, a closed one hollow; `outside` turns the cage's faces in.
     * Copies are `p3.t` and `f2.t`, rim faces `f2.r1` after the face beside them, and a
     * `rimLoop`'s points and faces `p3.i` and `f2.i1`.
     * @param inputs - The cage, the thickness, the side, how sharp the rim stays, the optional tags for the new skin and the rim, and the optional rim loop
     * @returns A new cage
     * @group edit
     * @shortname thicken
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const sphere = bitbybit.subd.create.sphere({ radius: 10, spans: 3 });
     * const bottom = bitbybit.subd.select.facesFacing({ cage: sphere, direction: [0, -1, 0], angle: 60 });
     * const dome = bitbybit.subd.edit.deleteFaces({ cage: sphere, faces: bottom });
     * const shell = bitbybit.subd.edit.thicken({ cage: dome, thickness: 0.5 });
     * ```
     */
    thicken(inputs: Inputs.Subd.SubdThickenDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdThickenDto, inputs) as Resolved.Subd.SubdThickenDto;
        return subdThicken(resolved.cage, resolved.thickness, resolved.side, resolved.rimSharpness, resolved.skinTag, resolved.rimTag, resolved.rimLoop);
    }

    /**
     * Splits in two each face of the ring of four-sided faces `edge` starts, adding a loop of edges
     * that tightens the surface there.
     *
     * The ring stops at a boundary or a face of another shape, which gains the new point. New points
     * are named `p1-p2` after their edge; the half away from `edge`'s `a` becomes `f3.l`.
     * @param inputs - The cage, an edge the loop crosses and where along each edge it crosses
     * @returns A new cage
     * @group edit
     * @shortname insert edge loop
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.insertEdgeLoop({ cage: box, edge: { a: "p0", b: "p1" }, ratio: 0.2 });
     * ```
     */
    insertEdgeLoop(inputs: Inputs.Subd.SubdInsertLoopDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdInsertLoopDto, inputs) as Resolved.Subd.SubdInsertLoopDto;
        return subdInsertEdgeLoop(resolved.cage, resolved.edge, resolved.ratio);
    }

    /**
     * Puts a new point on each edge given, at the same share of the way along each, so every face
     * beside an edge gains a point; the points are named `p1-p2` after their edge, and a crease on
     * an edge carries on along both halves.
     * @param inputs - The cage, the edges and where along each the new point goes
     * @returns A new cage
     * @group edit
     * @shortname split edges
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.splitEdges({ cage: box, edges: [{ a: "p0", b: "p1" }], ratio: 0.25 });
     * ```
     */
    splitEdges(inputs: Inputs.Subd.SubdSplitEdgesDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdSplitEdgesDto, inputs) as Resolved.Subd.SubdSplitEdgesDto;
        return subdSplitEdges(resolved.cage, resolved.edges, resolved.ratio);
    }

    /**
     * Cuts a subdivision cage's faces along a path of points, joining each to the next across the
     * face they share, which splits in two: one half keeps its id, the other is named `f3.k` and
     * joins its tags.
     *
     * Steps along an existing edge are skipped, steps between points sharing no face refused; split
     * edges first to cut through them.
     * @param inputs - The cage and the points the cut runs through, in order
     * @returns A new cage
     * @group edit
     * @shortname connect points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const split = bitbybit.subd.edit.splitEdges({ cage: box, edges: [{ a: "p0", b: "p1" }, { a: "p2", b: "p3" }] });
     * const cage = bitbybit.subd.edit.connectPoints({ cage: split, ids: ["p0-p1", "p2-p3"] });
     * ```
     */
    connectPoints(inputs: Inputs.Subd.SubdConnectDto): Inputs.Base.SubdCage {
        return subdConnectPoints(inputs.cage, inputs.ids);
    }

    /**
     * Takes edges out of a subdivision cage, joining the faces beside each under the earlier face's id.
     *
     * A point left with two edges goes too, its crease carried on, so a dissolved loop goes whole;
     * the joined face keeps every tag of its faces. Boundary edges, and joins leaving a hole or a
     * point visited twice, are refused.
     * @param inputs - The cage and the edges
     * @returns A new cage
     * @group edit
     * @shortname dissolve edges
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const looped = bitbybit.subd.edit.insertEdgeLoop({ cage: box, edge: { a: "p0", b: "p1" } });
     * const loop = bitbybit.subd.select.edgeLoop({ cage: looped, edge: { a: "p0-p1", b: "p2-p3" } });
     * const cage = bitbybit.subd.edit.dissolveEdges({ cage: looped, edges: loop });
     * ```
     */
    dissolveEdges(inputs: Inputs.Subd.SubdEdgesDto): Inputs.Base.SubdCage {
        return subdDissolveEdges(inputs.cage, inputs.edges);
    }

    /**
     * Removes two faces with as many points each and joins their outlines with a tube of
     * four-sided faces, pairing the points so the tube twists least.
     *
     * The tube's faces are named after `first`, `f3.b0`, `f3.b1` and so on; the faces must share
     * no point.
     * @param inputs - The cage, the two faces and the optional tag for the tube's faces
     * @returns A new cage
     * @group edit
     * @shortname bridge faces
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({ width: 4, widthSpans: 4 });
     * const handle = bitbybit.subd.edit.bridgeFaces({ cage: box, first: "f6", second: "f9" });
     * ```
     */
    bridgeFaces(inputs: Inputs.Subd.SubdBridgeDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdBridgeDto, inputs);
        return subdBridgeFaces(resolved.cage, resolved.first, resolved.second, resolved.tag);
    }

    /**
     * Closes an open hole of a subdivision cage with one face through every point of its rim; the
     * hole is named by any point on the rim.
     *
     * The new face is named after the rim point that comes first in the cage, `p4.h`, so naming
     * another point of the same rim gives the same id.
     * @param inputs - The cage, a point on the rim and the optional tag for the new face
     * @returns A new cage
     * @group edit
     * @shortname fill hole
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const tube = bitbybit.subd.create.cylinder({ capped: false });
     * const cage = bitbybit.subd.edit.fillHole({ cage: tube, point: "p0" });
     * ```
     */
    fillHole(inputs: Inputs.Subd.SubdFillHoleDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdFillHoleDto, inputs);
        return subdFillHole(resolved.cage, resolved.point, resolved.tag);
    }

    /**
     * Deletes faces of a subdivision cage, and the points no remaining face uses; the edges around
     * the gap become an open boundary. Deleting every face, or leaving faces that meet only at a
     * point, is refused.
     * @param inputs - The cage and the ids of the faces
     * @returns A new cage
     * @group edit
     * @shortname delete faces
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cup = bitbybit.subd.edit.deleteFaces({ cage: box, faces: ["f3"] });
     * ```
     */
    deleteFaces(inputs: Inputs.Subd.SubdFacesDto): Inputs.Base.SubdCage {
        return subdDeleteFaces(inputs.cage, inputs.faces);
    }

    /**
     * Joins points of a subdivision cage that lie within `tolerance` into one, which keeps the id and
     * place of the first. Faces left with fewer than three points are removed; joining points of one
     * face that are not neighbors is refused. Each face keeps its own texture coordinates, so faces
     * reading different parts of an image meet at a seam.
     * @param inputs - The cage, the ids of the points that may be welded, or none for every point, and the tolerance
     * @returns A new cage
     * @group edit
     * @shortname weld points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const loose = bitbybit.subd.create.cage({
     *     points: [[0, 0, 0], [0, 0, 1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1]],
     *     faces: [[0, 1, 2], [3, 4, 5]],
     * });
     * const cage = bitbybit.subd.edit.weldPoints({ cage: loose });
     * ```
     */
    weldPoints(inputs: Inputs.Subd.SubdWeldDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdWeldDto, inputs) as Resolved.Subd.SubdWeldDto;
        return subdWeldPoints(resolved.cage, resolved.ids, resolved.tolerance);
    }

    /**
     * Joins points of a subdivision cage into one at their middle, under the first id listed.
     *
     * Faces left with under three points go: merging an edge's ends makes its faces triangles. The
     * new point is held if any was and keeps their creases. Merges making a face visit a point twice,
     * or faces meet only there, are refused.
     * @param inputs - The cage and the ids of the points
     * @returns A new cage
     * @group edit
     * @shortname merge points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const wedge = bitbybit.subd.edit.mergePoints({ cage: box, ids: ["p3", "p7"] });
     * ```
     */
    mergePoints(inputs: Inputs.Subd.SubdPointIdsDto): Inputs.Base.SubdCage {
        return subdMergePoints(inputs.cage, inputs.ids);
    }

    /**
     * Shrinks edges of a subdivision cage to points: the edges given that join up merge into one
     * point at their middle, each run into its own, keeping the id of the run's first point.
     *
     * A run's point is held when any point of the run was, and creases that ended in the run end at
     * it.
     * @param inputs - The cage and the edges
     * @returns A new cage
     * @group edit
     * @shortname collapse edges
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.collapseEdges({ cage: box, edges: [{ a: "p3", b: "p7" }, { a: "p0", b: "p4" }] });
     * ```
     */
    collapseEdges(inputs: Inputs.Subd.SubdEdgesDto): Inputs.Base.SubdCage {
        return subdCollapseEdges(inputs.cage, inputs.edges);
    }

    /**
     * Holds edges of a subdivision cage sharp for a number of levels of subdivision, replacing any
     * sharpness they had; a sharpness of 0 makes them smooth again.
     * @param inputs - The cage, the edges and the sharpness
     * @returns A new cage
     * @group edit
     * @shortname crease
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const edges = bitbybit.subd.select.edgesOfFaces({ cage: box, faces: ["f2"] });
     * const cage = bitbybit.subd.edit.crease({ cage: box, edges, sharpness: 10 });
     * ```
     */
    crease(inputs: Inputs.Subd.SubdCreaseDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdCreaseDto, inputs) as Resolved.Subd.SubdCreaseDto;
        return subdCrease(resolved.cage, resolved.edges, resolved.sharpness);
    }

    /**
     * Makes creased edges of a subdivision cage smooth again, or every creased edge when none are
     * given; an open boundary stays sharp all the same.
     * @param inputs - The cage and the edges, or none for every crease
     * @returns A new cage
     * @group edit
     * @shortname uncrease
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const edges = bitbybit.subd.select.edgesOfFaces({ cage: box, faces: ["f2"] });
     * const creased = bitbybit.subd.edit.crease({ cage: box, edges });
     * const cage = bitbybit.subd.edit.uncrease({ cage: creased });
     * ```
     */
    uncrease(inputs: Inputs.Subd.SubdUncreaseDto): Inputs.Base.SubdCage {
        return subdUncrease(inputs.cage, inputs.edges);
    }

    /**
     * Holds points of a subdivision cage in place, as sharp corners the surface passes through;
     * points held before stay held.
     * @param inputs - The cage and the ids of the points
     * @returns A new cage
     * @group edit
     * @shortname hold points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.holdPoints({ cage: box, ids: ["p0", "p7"] });
     * ```
     */
    holdPoints(inputs: Inputs.Subd.SubdPointIdsDto): Inputs.Base.SubdCage {
        return subdHoldPoints(inputs.cage, inputs.ids);
    }

    /**
     * Lets held points of a subdivision cage go smooth again, or every held point when none are
     * given; a point on the boundary with only one face stays held all the same.
     * @param inputs - The cage and the ids of the points, or none for every held point
     * @returns A new cage
     * @group edit
     * @shortname release points
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const held = bitbybit.subd.edit.holdPoints({ cage: box, ids: ["p0", "p7"] });
     * const cage = bitbybit.subd.edit.releasePoints({ cage: held, ids: ["p7"] });
     * ```
     */
    releasePoints(inputs: Inputs.Subd.SubdReleaseDto): Inputs.Base.SubdCage {
        return subdReleasePoints(inputs.cage, inputs.ids);
    }

    /**
     * Adds the mirror image of a subdivision cage in a plane, or in the cage's own `symmetry` plane
     * when none is given.
     *
     * Points within `tolerance` of the plane move onto it, shared by both halves; every other point
     * and face gets an image, `p3.m` and `f3.m`, with its creases, corners and tags. A face in the
     * plane is refused.
     * @param inputs - The cage, the optional plane and the tolerance
     * @returns A new cage
     * @group edit
     * @shortname mirror
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const half = bitbybit.subd.create.box({ center: [1, 0, 0] });
     * const open = bitbybit.subd.edit.deleteFaces({ cage: half, faces: ["f0"] });
     * const cage = bitbybit.subd.edit.mirror({ cage: open, plane: { origin: [0, 0, 0], normal: [1, 0, 0] } });
     * ```
     */
    mirror(inputs: Inputs.Subd.SubdMirrorDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdMirrorDto, inputs) as Resolved.Subd.SubdMirrorDto;
        return subdMirror(resolved.cage, resolved.plane, resolved.tolerance);
    }

    /**
     * Makes a subdivision cage mirror symmetric: keeps the half on the side the plane's normal
     * points to, removes the other half and puts the kept half's mirror image in its place.
     *
     * A face that crosses the plane or lies in it is refused; images are named as
     * `subd.edit.mirror` names them, so symmetrizing a mirrored cage again gives the same ids.
     * @param inputs - The cage, the optional plane and the tolerance
     * @returns A new cage
     * @group edit
     * @shortname symmetrize
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({ widthSpans: 2 });
     * const moved = bitbybit.subd.edit.movePoints({ cage: box, ids: ["p0"], offset: [-0.5, 0, 0] });
     * const cage = bitbybit.subd.edit.symmetrize({ cage: moved, plane: { origin: [0, 0, 0], normal: [-1, 0, 0] } });
     * ```
     */
    symmetrize(inputs: Inputs.Subd.SubdMirrorDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdMirrorDto, inputs) as Resolved.Subd.SubdMirrorDto;
        return subdSymmetrize(resolved.cage, resolved.plane, resolved.tolerance);
    }

    /**
     * Applies Catmull-Clark subdivision to a subdivision cage, giving a finer cage with the same
     * smooth surface; creases lose one level of sharpness each time.
     *
     * Points keep their ids; an edge's new point is named `p1-p2`, a face's middle point `f3.c`, and
     * the quads at the corners of `f3` are `f3.0`, `f3.1` and so on.
     * @param inputs - The cage and how many times to subdivide it
     * @returns A new cage
     * @group edit
     * @shortname subdivide
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.subdivide({ cage: box, levels: 1 });
     * ```
     */
    subdivide(inputs: Inputs.Subd.SubdSubdivideDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.Subd.SubdSubdivideDto, inputs) as Resolved.Subd.SubdSubdivideDto;
        return subdSubdivideCage(resolved.cage, resolved.levels);
    }

    /**
     * Adds faces of a subdivision cage to a tag, making the tag when the cage has none of that name;
     * faces already in it stay where they are.
     * @param inputs - The cage, the name of the tag and the ids of the faces
     * @returns A new cage
     * @group edit
     * @shortname tag faces
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const cage = bitbybit.subd.edit.tagFaces({ cage: box, tag: "lid", faces: ["f3"] });
     * ```
     */
    tagFaces(inputs: Inputs.Subd.SubdTagFacesDto): Inputs.Base.SubdCage {
        return subdTagFaces(inputs.cage, inputs.tag, inputs.faces);
    }

    /**
     * Takes faces out of a tag of a subdivision cage, or removes the whole tag when no faces are
     * given; a tag the cage does not have is refused.
     * @param inputs - The cage, the name of the tag and the ids of the faces, or none for the whole tag
     * @returns A new cage
     * @group edit
     * @shortname untag
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const box = bitbybit.subd.create.box({});
     * const tagged = bitbybit.subd.edit.tagFaces({ cage: box, tag: "ends", faces: ["f0", "f1"] });
     * const cage = bitbybit.subd.edit.untag({ cage: tagged, tag: "ends", faces: ["f1"] });
     * ```
     */
    untag(inputs: Inputs.Subd.SubdUntagDto): Inputs.Base.SubdCage {
        return subdUntag(inputs.cage, inputs.tag, inputs.faces);
    }
}
