import type { GeometryHelper } from "./geometry-helper";
import * as Inputs from "../inputs";
import type { Point } from "./point";
import type { Vector } from "./vector";
import type { Line } from "./line";
import { InputError, isFiniteNumber, resolveDto } from "../kernel-calls";
import { isTriple, unitOf } from "./helpers/geometry/frame-axes";
import type { SweepPath } from "./polyline-types";
import { measuredPath, pathLength3, pathTangents, placeAlongPath, roundedPath3, sweepMatrices, transportedAxes } from "./helpers/geometry/paths";
import type { PathPlace } from "./helpers/helper-types";
import { arcPieces, clippedByLine2, isInsidePolygon2, perimeter2, roundedCorners2, signedArea2, wound2 } from "./helpers/geometry/polygons";
import { convexHull2 } from "./helpers/geometry/hulls";
import { checkedNumber, checkedWhole } from "./helpers/geometry/input-checks";
import { outlineIssues2 } from "./helpers/geometry/outline-checks";
import { distance2, distance3, length3 } from "./helpers/geometry/vectors";
import { newellNormal } from "./helpers/geometry/triangulation";
import type * as Resolved from "../resolved-inputs";

const MIN_OUTLINE_POINTS = 3;
const FEWEST_CROSSING_SEGMENTS = 3;

/**
 * Polylines: chains of straight segments through a list of points, held as plain objects of the
 * form `{ points, isClosed }`. A closed polyline joins its last point back to its first. The
 * methods here measure a polyline, convert it to segments or lines, find where polylines cross,
 * sort loose segments into chains and size fillets for its corners. They also measure, orient and
 * round 2D outlines, and frame a sweep along a polyline: the frames or matrices that carry a profile
 * along it without twisting. Lengths are in model units.
 */
export class Polyline {

    constructor(private readonly vector: Vector, private readonly point: Point, private readonly line: Line, private readonly geometryHelper: GeometryHelper) { }

    /**
     * Measures the polyline by adding up the straight distances between neighboring points.
     *
     * The closing segment of a closed polyline is not counted.
     * Example: [[0,0,0], [3,0,0], [3,4,0]] -> 7
     * @param inputs - The polyline
     * @returns The length in model units
     * @group get
     * @shortname polyline length
     * @drawable false
     * @example
     * ```typescript
     * const len = bitbybit.polyline.length({ polyline: { points: [[0, 0, 0], [3, 0, 0], [3, 4, 0]] } });
     * ```
     */
    length(inputs: Inputs.Polyline.PolylineDto): number {
        return pathLength3(inputs.polyline.points);
    }

    /**
     * Finds the point a length along the polyline.
     *
     * A length past an end of an open polyline stays at that end. On a closed one it goes on round,
     * over the closing segment. A polyline without length throws, and so does a length that is no
     * finite number.
     * Example: 5 along [[0,0,0], [3,0,0], [3,4,0]] -> [3, 2, 0]
     * @param inputs - The polyline and the length from its first point
     * @returns The point there
     * @group get
     * @shortname point at length
     * @drawable true
     * @example
     * ```typescript
     * const handle = bitbybit.polyline.pointAtLength({ polyline: { points: [[0, 0, 0], [3, 0, 0], [3, 4, 0]] }, length: 5 });
     * ```
     */
    pointAtLength(inputs: Inputs.Polyline.PolylineLengthDto): Inputs.Base.Point3 {
        const resolved = resolveDto(Inputs.Polyline.PolylineLengthDto, inputs) as Resolved.Polyline.PolylineLengthDto;
        return this.placeOf(resolved).point;
    }

    /**
     * Finds the direction the polyline heads in at a length along it.
     *
     * At a corner it is the direction of the segment that starts there. Lengths past an end are read
     * as in `pointAtLength`, which also says what throws.
     * Example: 5 along [[0,0,0], [3,0,0], [3,4,0]] -> [0, 1, 0]
     * @param inputs - The polyline and the length from its first point
     * @returns The direction there, of length 1
     * @group get
     * @shortname tangent at length
     * @drawable false
     * @example
     * ```typescript
     * const way = bitbybit.polyline.tangentAtLength({ polyline: { points: [[0, 0, 0], [3, 0, 0], [3, 4, 0]] }, length: 5 });
     * ```
     */
    tangentAtLength(inputs: Inputs.Polyline.PolylineLengthDto): Inputs.Base.Vector3 {
        const resolved = resolveDto(Inputs.Polyline.PolylineLengthDto, inputs) as Resolved.Polyline.PolylineLengthDto;
        return this.placeOf(resolved).direction;
    }

    /**
     * Counts the points of the polyline.
     *
     * Example: three points -> 3
     * @param inputs - The polyline
     * @returns The number of points
     * @group get
     * @shortname nr polyline points
     * @drawable false
     */
    countPoints(inputs: Inputs.Polyline.PolylineDto): number {
        return inputs.polyline.points.length;
    }

    /**
     * Reads the list of points out of the polyline.
     *
     * Example: { points: [[0,0,0], [1,0,0]] } -> [[0,0,0], [1,0,0]]
     * @param inputs - The polyline
     * @returns Its points, in order
     * @group get
     * @shortname points
     * @drawable true
     */
    getPoints(inputs: Inputs.Polyline.PolylineDto): Inputs.Base.Point3[] {
        return inputs.polyline.points;
    }

    /**
     * Reverses the order of the points, so the polyline runs the other way.
     *
     * The given polyline's own point list is reversed in place and handed back inside a new
     * polyline object.
     * Example: [[0,0,0], [1,0,0], [2,0,0]] -> [[2,0,0], [1,0,0], [0,0,0]]
     * @param inputs - The polyline
     * @returns A polyline with the points in reverse order
     * @group convert
     * @shortname reverse polyline
     * @drawable true
     * @example
     * ```typescript
     * const back = bitbybit.polyline.reverse({ polyline: { points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]] } });
     * ```
     */
    reverse(inputs: Inputs.Polyline.PolylineDto): Inputs.Polyline.PolylinePropertiesDto {
        return { points: inputs.polyline.points.reverse() };
    }

    /**
     * Applies a transformation matrix, or a list of them in order, to every point of the polyline.
     *
     * Example: a translation by [5,0,0] -> every point moved 5 along X
     * @param inputs - The polyline and the transformation
     * @returns A new polyline with the transformed points
     * @group transforms
     * @shortname transform polyline
     * @drawable true
     * @example
     * ```typescript
     * const moved = bitbybit.polyline.transformPolyline({
     *     polyline: { points: [[0, 0, 0], [1, 0, 0]] },
     *     transformation: bitbybit.transforms.translationXYZ({ translation: [5, 0, 0] }),
     * });
     * ```
     */
    transformPolyline(inputs: Inputs.Polyline.TransformPolylineDto): Inputs.Polyline.PolylinePropertiesDto {
        const transformation = inputs.transformation;
        let transformedControlPoints = inputs.polyline.points;
        transformedControlPoints = this.geometryHelper.transformControlPoints(transformation, transformedControlPoints);
        return { points: transformedControlPoints };
    }

    /**
     * Builds a polyline object from points, open or closed.
     *
     * Example: three points with isClosed true -> a triangle
     * @param inputs - The points and whether the last joins back to the first
     * @returns The polyline object
     * @group create
     * @shortname polyline
     * @drawable true
     * @example
     * ```typescript
     * const triangle = bitbybit.polyline.create({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], isClosed: true });
     * ```
     */
    create(inputs: Inputs.Polyline.PolylineCreateDto): Inputs.Polyline.PolylinePropertiesDto {
        const resolved = resolveDto(Inputs.Polyline.PolylineCreateDto, inputs) as Resolved.Polyline.PolylineCreateDto;
        return {
            points: resolved.points,
            isClosed: resolved.isClosed,
        };
    }

    /**
     * Splits the polyline into line objects, one per segment, each with a start and an end point.
     *
     * A closed polyline also gets the segment from its last point back to its first, unless the two
     * coincide.
     * Example: three points -> two lines, or three when closed
     * @param inputs - The polyline
     * @returns One line per segment, in order
     * @group convert
     * @shortname polyline to lines
     * @drawable true
     * @example
     * ```typescript
     * const lines = bitbybit.polyline.polylineToLines({ polyline: { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], isClosed: true } });
     * ```
     */
    polylineToLines(inputs: Inputs.Polyline.PolylineDto): Inputs.Base.Line3[] {
        const segments = this.polylineToSegments(inputs);
        return segments.map((segment) => ({
            start: segment[0],
            end: segment[1],
        }));
    }

    /**
     * Splits the polyline into segments, each a pair of points.
     *
     * A closed polyline also gets the segment from its last point back to its first, unless the two
     * coincide. Fewer than two points give no segments.
     * Example: four points, closed -> four segments around the loop
     * @param inputs - The polyline
     * @returns One point pair per segment, in order
     * @group convert
     * @shortname polyline to segments
     * @drawable false
     * @example
     * ```typescript
     * const segments = bitbybit.polyline.polylineToSegments({ polyline: { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], isClosed: false } });
     * ```
     */
    polylineToSegments(inputs: Inputs.Polyline.PolylineDto): Inputs.Base.Segment3[] {
        const polyline = inputs.polyline;

        const segments: Inputs.Base.Segment3[] = [];
        const points = polyline.points;
        const numPoints = points.length;

        if (numPoints < 2) {
            return segments;
        }

        for (let i = 0; i < numPoints - 1; i++) {
            segments.push([points[i]!, points[i + 1]!]);
        }

        if (polyline.isClosed && numPoints >= 2) {
            if (!this.point.twoPointsAlmostEqual({ point1: points[numPoints - 1]!, point2: points[0]!, tolerance: 1e-9 })) {
                segments.push([points[numPoints - 1]!, points[0]!]);
            }
        }

        return segments;
    }

    /**
     * Finds the points where the polyline crosses itself.
     *
     * Neighboring segments are not tested against each other, and crossings closer together than
     * the tolerance are reported once.
     * Example: a figure-eight -> its one crossing point
     * @param inputs - The polyline and the tolerance
     * @returns The crossing points; empty when there are none
     * @group intersections
     * @shortname polyline self intersections
     * @drawable true
     * @example
     * ```typescript
     * const crossings = bitbybit.polyline.polylineSelfIntersection({
     *     polyline: { points: [[0, 0, 0], [2, 2, 0], [2, 0, 0], [0, 2, 0]] },
     *     tolerance: 1e-6,
     * });
     * ```
     */
    polylineSelfIntersection(inputs: Inputs.Polyline.PolylineToleranceDto): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.Polyline.PolylineToleranceDto, inputs) as Resolved.Polyline.PolylineToleranceDto;
        const { polyline, tolerance } = resolved;
        const lines = this.polylineToLines({ polyline });
        const numSegments = lines.length;

        if (numSegments < FEWEST_CROSSING_SEGMENTS) {
            return [];
        }

        const selfIntersectionPoints: Inputs.Base.Point3[] = [];

        for (let i = 0; i < numSegments; i++) {
            for (let j = i + 1; j < numSegments; j++) {
                let areAdjacent = (j === i + 1);
                if (!areAdjacent && polyline.isClosed && i === 0 && j === numSegments - 1) {
                    areAdjacent = true;
                }

                if (areAdjacent) {
                    continue;
                }

                const intersection = this.line.lineLineIntersection({
                    line1: lines[i]!,
                    line2: lines[j]!,
                    checkSegmentsOnly: true,
                    tolerance,
                });

                if (intersection) {
                    let foundClose = false;
                    for (const existingPoint of selfIntersectionPoints) {
                        if (this.point.twoPointsAlmostEqual({
                            point1: intersection,
                            point2: existingPoint,
                            tolerance
                        })) {
                            foundClose = true;
                            break;
                        }
                    }
                    if (!foundClose) {
                        selfIntersectionPoints.push(intersection);
                    }
                }
            }
        }

        return selfIntersectionPoints;
    }

    /**
     * Finds the points where two polylines cross each other, testing every segment of one against
     * every segment of the other.
     *
     * Crossings closer together than the tolerance are reported once.
     * Example: two polylines forming an X -> the point in the middle
     * @param inputs - The two polylines and the tolerance
     * @returns The crossing points; empty when there are none
     * @group intersection
     * @shortname two polyline intersection
     * @drawable true
     * @example
     * ```typescript
     * const crossings = bitbybit.polyline.twoPolylineIntersection({
     *     polyline1: { points: [[0, 0, 0], [2, 2, 0]] },
     *     polyline2: { points: [[0, 2, 0], [2, 0, 0]] },
     *     tolerance: 1e-6,
     * });
     * ```
     */
    twoPolylineIntersection(inputs: Inputs.Polyline.TwoPolylinesToleranceDto): Inputs.Base.Point3[] {
        const resolved = resolveDto(Inputs.Polyline.TwoPolylinesToleranceDto, inputs) as Resolved.Polyline.TwoPolylinesToleranceDto;
        const { polyline1, polyline2, tolerance } = resolved;
        const lines1 = this.polylineToLines({ polyline: polyline1 });
        const lines2 = this.polylineToLines({ polyline: polyline2 });

        const intersectionPoints: Inputs.Base.Point3[] = [];

        for (const seg1 of lines1) {
            for (const seg2 of lines2) {
                const intersection = this.line.lineLineIntersection({
                    line1: seg1,
                    line2: seg2,
                    checkSegmentsOnly: true,
                    tolerance,
                });

                if (intersection) {
                    let foundClose = false;
                    for (const existingPoint of intersectionPoints) {
                        if (this.point.twoPointsAlmostEqual({
                            point1: intersection,
                            point2: existingPoint,
                            tolerance
                        })) {
                            foundClose = true;
                            break;
                        }
                    }

                    if (!foundClose) {
                        intersectionPoints.push(intersection);
                    }
                }
            }
        }

        return intersectionPoints;
    }

    /**
     * Joins loose segments into polylines by matching up ends that meet within the tolerance.
     *
     * Segments that connect end to end become one polyline each chain; segments that touch nothing
     * become single-segment polylines.
     * Example: ten scattered segments forming two chains -> two polylines
     * @param inputs - The segments and the tolerance for two ends to count as touching
     * @returns The polylines the segments form
     * @group sort
     * @shortname segments to polylines
     * @drawable true
     * @example
     * ```typescript
     * const chains = bitbybit.polyline.sortSegmentsIntoPolylines({
     *     segments: [[[0, 0, 0], [1, 0, 0]], [[1, 0, 0], [1, 1, 0]], [[5, 5, 0], [6, 5, 0]]],
     *     tolerance: 1e-5,
     * });
     * ```
     */
    sortSegmentsIntoPolylines(inputs: Inputs.Polyline.SegmentsToleranceDto): Inputs.Base.Polyline3[] {
        const resolved = resolveDto(Inputs.Polyline.SegmentsToleranceDto, inputs) as Resolved.Polyline.SegmentsToleranceDto;
        const tolerance = resolved.tolerance;
        const segments = resolved.segments;
        if (!segments || segments.length === 0) {
            return [];
        }

        const toleranceSq = tolerance * tolerance;
        const numSegments = segments.length;
        const used = new Array<boolean>(numSegments).fill(false);
        const results: Inputs.Base.Polyline3[] = [];

        interface EndpointInfo {
            segmentIndex: number;
            endpointIndex: 0 | 1;
            coords: Inputs.Base.Point3;
        }
        const endpointMap = new Map<string, EndpointInfo[]>();
        const invTolerance = 1.0 / tolerance;

        const getGridKey = (p: Inputs.Base.Point3): string => {
            const ix = Math.round(p[0] * invTolerance);
            const iy = Math.round(p[1] * invTolerance);
            const iz = Math.round(p[2] * invTolerance);
            return `${ix},${iy},${iz}`;
        };

        for (let i = 0; i < numSegments; i++) {
            const segment = segments[i]!;
            if (this.point.twoPointsAlmostEqual({ point1: segment[0], point2: segment[1], tolerance: tolerance })) {
                used[i] = true;
                continue;
            }

            const key0 = getGridKey(segment[0]);
            const key1 = getGridKey(segment[1]);
            const info0: EndpointInfo = { segmentIndex: i, endpointIndex: 0, coords: segment[0] };
            const info1: EndpointInfo = { segmentIndex: i, endpointIndex: 1, coords: segment[1] };

            if (!endpointMap.has(key0)) {
                endpointMap.set(key0, []);
            }

            endpointMap.get(key0)!.push(info0);

            if (key1 !== key0) {
                if (!endpointMap.has(key1)) {
                    endpointMap.set(key1, []);
                }

                endpointMap.get(key1)!.push(info1);
            } else {

                endpointMap.get(key0)!.push(info1);
            }
        }

        const findConnection = (
            pointToMatch: Inputs.Base.Point3
        ): EndpointInfo | undefined => {
            const searchKeys: string[] = [];
            const px = Math.round(pointToMatch[0] * invTolerance);
            const py = Math.round(pointToMatch[1] * invTolerance);
            const pz = Math.round(pointToMatch[2] * invTolerance);

            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dz = -1; dz <= 1; dz++) {
                        searchKeys.push(`${px + dx},${py + dy},${pz + dz}`);
                    }
                }
            }

            let bestMatch: EndpointInfo | undefined = undefined;
            let minDistanceSq = toleranceSq;

            for (const searchKey of searchKeys) {
                const candidates = endpointMap.get(searchKey);
                if (!candidates) {
                    continue;
                }

                for (const candidate of candidates) {
                    if (!used[candidate.segmentIndex]) {
                        const diffVector = this.vector.sub({ first: candidate.coords, second: pointToMatch });
                        const distSq = this.vector.lengthSq({ vector: diffVector as Inputs.Base.Vector3 });

                        if (distSq < minDistanceSq) {
                            if (this.point.twoPointsAlmostEqual({ point1: candidate.coords, point2: pointToMatch, tolerance: tolerance })) {
                                bestMatch = candidate;
                                minDistanceSq = distSq;
                            }
                        }
                    }
                }
            }
            if (bestMatch && !used[bestMatch.segmentIndex]) {
                return bestMatch;
            }
            return undefined;
        };


        for (let i = 0; i < numSegments; i++) {
            if (used[i]) {
                continue;
            }

            used[i] = true;
            const startSegment = segments[i]!;
            const currentPoints: Inputs.Base.Point3[] = [startSegment[0], startSegment[1]];
            let currentHead = startSegment[0];
            let currentTail = startSegment[1];
            let isClosed = false;
            let iterations = 0;

            while (iterations++ < numSegments) {
                const nextMatch = findConnection(currentTail);
                if (!nextMatch) {
                    break;
                }

                const nextSegment = segments[nextMatch.segmentIndex]!;
                const pointToAdd = (nextMatch.endpointIndex === 0) ? nextSegment[1] : nextSegment[0];

                if (this.point.twoPointsAlmostEqual({ point1: pointToAdd, point2: currentHead, tolerance: tolerance })) {
                    isClosed = true;
                    used[nextMatch.segmentIndex] = true;
                    break;
                }

                used[nextMatch.segmentIndex] = true;
                currentPoints.push(pointToAdd);
                currentTail = pointToAdd;
            }

            iterations = 0;
            if (!isClosed) {
                while (iterations++ < numSegments) {
                    const prevMatch = findConnection(currentHead);
                    if (!prevMatch) {
                        break;
                    }

                    const prevSegment = segments[prevMatch.segmentIndex]!;
                    const pointToAdd = (prevMatch.endpointIndex === 0) ? prevSegment[1] : prevSegment[0];

                    if (this.point.twoPointsAlmostEqual({ point1: pointToAdd, point2: currentTail, tolerance: tolerance })) {
                        isClosed = true;
                        used[prevMatch.segmentIndex] = true;
                        break;
                    }

                    used[prevMatch.segmentIndex] = true;
                    currentPoints.unshift(pointToAdd);
                    currentHead = pointToAdd;
                }
            }

            if (!isClosed && currentPoints.length >= 2) {
                isClosed = this.point.twoPointsAlmostEqual({ point1: currentHead, point2: currentTail, tolerance: tolerance });
            }

            if (isClosed && currentPoints.length > 2) {
                if (this.point.twoPointsAlmostEqual({ point1: currentPoints[currentPoints.length - 1]!, point2: currentPoints[0]!, tolerance: tolerance })) {
                    currentPoints.pop();
                }
            }

            results.push({
                points: currentPoints,
                isClosed: isClosed,
            });
        }

        return results;
    }

    /**
     * Finds the largest fillet for every corner of the polyline, each limited to the nearer half of
     * its segments so the fillets never overlap.
     *
     * A closed polyline includes the two corners at its ends. Fewer than three points give an empty
     * list.
     * @param inputs - The polyline and the tolerance
     * @returns One radius per corner, in the order of the corners
     * @group fillet
     * @shortname polyline max fillet radii
     * @drawable false
     * @example
     * ```typescript
     * const radii = bitbybit.polyline.maxFilletsHalfLine({
     *     polyline: { points: [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]], isClosed: true },
     *     tolerance: 1e-7,
     * });
     * ```
     */
    maxFilletsHalfLine(
        inputs: Inputs.Polyline.PolylineToleranceDto
    ): number[] {
        const resolved = resolveDto(Inputs.Polyline.PolylineToleranceDto, inputs) as Resolved.Polyline.PolylineToleranceDto;
        return this.point.maxFilletsHalfLine({
            points: resolved.polyline.points,
            checkLastWithFirst: resolved.polyline.isClosed,
            tolerance: resolved.tolerance,
        });
    }

    /**
     * Finds one fillet radius that fits every corner of the polyline: the smallest of the
     * per-corner maximums under the half-segment rule.
     *
     * Fewer than three points, or any corner that allows no fillet, give 0.
     * @param inputs - The polyline and the tolerance
     * @returns The radius that fits every corner, in model units
     * @group fillet
     * @shortname polyline safest fillet radius
     * @drawable false
     * @example
     * ```typescript
     * const radius = bitbybit.polyline.safestFilletRadius({
     *     polyline: { points: [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]], isClosed: true },
     *     tolerance: 1e-7,
     * });
     * ```
     */
    safestFilletRadius(
        inputs: Inputs.Polyline.PolylineToleranceDto
    ): number {
        const resolved = resolveDto(Inputs.Polyline.PolylineToleranceDto, inputs) as Resolved.Polyline.PolylineToleranceDto;
        const allMaxRadii = this.maxFilletsHalfLine(resolved);

        if (allMaxRadii.length === 0) {
            return 0;
        }

        const safestRadius = Math.min(...allMaxRadii);

        return Math.max(0, safestRadius);
    }

    /**
     * Finds the unit normal of the plane a polyline encloses, read as a closed outline.
     *
     * Newell's method makes it hold for an outline that is not convex or not quite flat. It points
     * the way the outline turns by the right-hand rule; an outline with no area gives undefined.
     * Example: [[0,0,0], [4,0,0], [4,4,0], [0,4,0]] -> [0, 0, 1]
     * @param inputs - The polyline
     * @returns The unit normal, or undefined
     * @group polygon
     * @shortname polygon normal
     * @drawable false
     * @example
     * ```typescript
     * const normal = bitbybit.polyline.polygonNormal({ polyline: { points: [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]] } });
     * ```
     */
    polygonNormal(inputs: Inputs.Polyline.PolylineDto): Inputs.Base.Vector3 | undefined {
        return unitOf(this.newellOf(inputs.polyline.points));
    }

    /**
     * Measures the area a polyline encloses, read as a closed outline in its own plane.
     *
     * The polyline need not repeat its first point at its end. An outline that is not quite flat
     * gives the area of its outline seen along its normal.
     * Example: [[0,0,0], [4,0,0], [4,4,0], [0,4,0]] -> 16
     * @param inputs - The polyline
     * @returns The area in square model units
     * @group polygon
     * @shortname polygon area
     * @drawable false
     * @example
     * ```typescript
     * const area = bitbybit.polyline.polygonArea({ polyline: { points: [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]] } });
     * ```
     */
    polygonArea(inputs: Inputs.Polyline.PolylineDto): number {
        return length3(this.newellOf(inputs.polyline.points)) / 2;
    }

    /**
     * Measures the area of a flat outline, signed by the way it runs.
     *
     * The area is positive when the outline runs counter-clockwise and negative when it runs
     * clockwise, so the sign tells which way an outline turns.
     * Example: [[0,0], [4,0], [4,4], [0,4]] -> 16; the same corners reversed -> -16
     * @param inputs - The outline's corners
     * @returns The signed area in square model units
     * @group polygon 2d
     * @shortname signed area 2d
     * @drawable false
     * @example
     * ```typescript
     * const area = bitbybit.polyline.signedArea2d({ points: [[0, 0], [4, 0], [4, 4], [0, 4]] });
     * ```
     */
    signedArea2d(inputs: Inputs.Polyline.Polygon2Dto): number {
        return signedArea2(this.outlineOf(inputs.points));
    }

    /**
     * Measures the length around a flat outline, its closing side included.
     *
     * Example: [[0,0], [3,0], [3,4]] -> 12
     * @param inputs - The outline's corners
     * @returns The perimeter in model units
     * @group polygon 2d
     * @shortname perimeter 2d
     * @drawable false
     * @example
     * ```typescript
     * const around = bitbybit.polyline.perimeter2d({ points: [[0, 0], [3, 0], [3, 4]] });
     * ```
     */
    perimeter2d(inputs: Inputs.Polyline.Polygon2Dto): number {
        return perimeter2(this.outlineOf(inputs.points));
    }

    /**
     * Finds the smallest outline without a dent that holds every point, like a rubber band around
     * them.
     *
     * The corners come counter-clockwise, starting from the leftmost point, without the points on a
     * straight side. Points on one line give its two ends, and a single point gives itself.
     * Example: [[0,0], [4,0], [2,1], [4,4], [0,4]] -> [[0,0], [4,0], [4,4], [0,4]]
     * @param inputs - The points in any order
     * @returns The corners of the outline
     * @group polygon 2d
     * @shortname convex hull 2d
     * @drawable false
     * @example
     * ```typescript
     * const hull = bitbybit.polyline.convexHull2d({ points: [[0, 0], [4, 0], [2, 1], [4, 4], [0, 4]] });
     * const area = bitbybit.polyline.signedArea2d({ points: hull });
     * ```
     */
    convexHull2d(inputs: Inputs.Polyline.Points2Dto): Inputs.Base.Point2[] {
        const points: unknown = inputs.points;
        if (!Array.isArray(points) || !points.every(point => this.isPoint2(point))) {
            throw new InputError("`points` is not a list of points of two finite numbers.", "points");
        }
        return convexHull2(points).map(([x, y]) => [x, y]);
    }

    /**
     * Tells whether a point lies inside a flat outline.
     *
     * It counts the outline's sides a ray from the point crosses, so it holds for outlines that are
     * not convex; a point exactly on a side may fall either way.
     * Example: [2,2] in [[0,0], [4,0], [4,4], [0,4]] -> true
     * @param inputs - The outline's corners and the point
     * @returns True when the point is inside
     * @group polygon 2d
     * @shortname is point inside 2d
     * @drawable false
     * @example
     * ```typescript
     * const inside = bitbybit.polyline.isPointInside2d({ points: [[0, 0], [4, 0], [4, 4], [0, 4]], point: [2, 2] });
     * ```
     */
    isPointInside2d(inputs: Inputs.Polyline.PointInPolygon2Dto): boolean {
        return isInsidePolygon2(this.pointOf(inputs.point, "point"), this.outlineOf(inputs.points));
    }

    /**
     * Makes a flat outline run counter-clockwise, or clockwise.
     *
     * An outline already running that way comes back as it was; otherwise its corners are reversed.
     * Example: [[0,0], [0,4], [4,4], [4,0]], counter-clockwise -> [[4,0], [4,4], [0,4], [0,0]]
     * @param inputs - The outline's corners and the way it should run
     * @returns The corners, running the asked way
     * @group polygon 2d
     * @shortname orient 2d
     * @drawable false
     * @example
     * ```typescript
     * const ccw = bitbybit.polyline.orient2d({ points: [[0, 0], [0, 4], [4, 4], [4, 0]], counterClockwise: true });
     * ```
     */
    orient2d(inputs: Inputs.Polyline.OrientPolygon2Dto): Inputs.Base.Point2[] {
        const resolved = resolveDto(Inputs.Polyline.OrientPolygon2Dto, inputs) as Resolved.Polyline.OrientPolygon2Dto;
        return wound2(this.outlineOf(resolved.points), resolved.counterClockwise);
    }

    /**
     * Rounds the corners of a flat outline with arcs, drawn as short straight pieces.
     *
     * Every corner takes `radius`, or its own entry of `radiusList`; a radius of 0 leaves it sharp.
     * A radius too large for the sides beside its corner is refused.
     * Example: a 10 by 10 square, radius 2 -> four quarter arcs at the corners
     * @param inputs - The outline, the radius or radii and the pieces per quarter turn
     * @returns The rounded outline's points
     * @group polygon 2d
     * @shortname round corners 2d
     * @drawable false
     * @example
     * ```typescript
     * const rounded = bitbybit.polyline.roundCorners2d({ points: [[0, 0], [10, 0], [10, 10], [0, 10]], radius: 2, segments: 8 });
     * ```
     */
    roundCorners2d(inputs: Inputs.Polyline.RoundPolygon2Dto): Inputs.Base.Point2[] {
        const resolved = resolveDto(Inputs.Polyline.RoundPolygon2Dto, inputs) as Resolved.Polyline.RoundPolygon2Dto;
        const points = this.outlineOf(resolved.points);
        if (resolved.radiusList === undefined && !(resolved.radius >= 0)) {
            throw new InputError("`radius` is not a number of 0 or more.", "radius");
        }
        const radii = resolved.radiusList ?? points.map(() => resolved.radius);
        if (radii.length !== points.length || !radii.every(radius => radius >= 0)) {
            throw new InputError("`radiusList` does not hold one radius of 0 or more for each point.", "radiusList");
        }
        const repeated = points.findIndex((point, at) => distance2(point, points[(at + 1) % points.length]!) === 0);
        if (repeated >= 0) {
            throw new InputError(`\`points\` holds the same point at positions ${repeated} and ${(repeated + 1) % points.length}, so the corner between them has no sides: remove one of them.`, "points");
        }
        const segmentsFor = this.segmentsFor(resolved.segments);
        try {
            return roundedCorners2(points, radii, segmentsFor);
        } catch (error) {
            if (!(error instanceof InputError)) {
                throw error;
            }
            const property = resolved.radiusList === undefined ? "radius" : "radiusList";
            throw new InputError(`\`${property}\` is too large for a corner: ${error.message}.`, property);
        }
    }

    /**
     * Checks that a flat outline and the holes in it make one flat piece.
     *
     * No outline may cross itself, and every hole has to lie inside, touching nothing. `scales` are
     * checked too when given.
     * Example: a 4 by 4 square with a hole that reaches past its side -> `holes[0]` crosses or touches the outline
     * @param inputs - The outline, its holes and the rounding of their corners
     * @returns What is wrong, each with the name of the outline and a few words; empty when nothing is
     * @group polygon 2d
     * @shortname check outline 2d
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const issues = bitbybit.polyline.checkOutline2d({ outline: [[0, 0], [4, 0], [4, 4], [0, 4]], holes: [[[1, 1], [2, 1], [2, 2]]] });
     * const isFlatPiece = issues.length === 0;
     * ```
     */
    checkOutline2d(inputs: Inputs.Polyline.CheckOutline2Dto): Inputs.Polyline.OutlineIssue[] {
        const resolved = resolveDto(Inputs.Polyline.CheckOutline2Dto, inputs) as Resolved.Polyline.CheckOutline2Dto;
        const { outline, holes, scales } = resolved;
        const cornerRadius = checkedNumber(resolved.cornerRadius, "cornerRadius", 0);
        return outlineIssues2({ outline, holes, scales, cornerRadius, segments: checkedWhole(resolved.segments, "segments", 1) });
    }

    /**
     * Cuts a flat outline by a line and keeps the part on one side of it.
     *
     * The left side, looking along `direction`, is kept, or the right when `keepLeft` is false. An
     * outline crossing the line more than twice comes back joined along it.
     * Example: [[0,0], [4,0], [4,4], [0,4]], line [2,0] along [0,1] -> [[0,0], [2,0], [2,4], [0,4]]
     * @param inputs - The outline, a point on the line, its direction and the side to keep
     * @returns The kept part's corners, in the outline's order
     * @group polygon 2d
     * @shortname clip by line 2d
     * @drawable false
     * @example
     * ```typescript
     * const leftHalf = bitbybit.polyline.clipByLine2d({ points: [[0, 0], [4, 0], [4, 4], [0, 4]], point: [2, 0], direction: [0, 1] });
     * ```
     */
    clipByLine2d(inputs: Inputs.Polyline.ClipPolygonByLine2Dto): Inputs.Base.Point2[] {
        const resolved = resolveDto(Inputs.Polyline.ClipPolygonByLine2Dto, inputs) as Resolved.Polyline.ClipPolygonByLine2Dto;
        const direction: unknown = resolved.direction;
        if (!this.isPoint2(direction) || (direction[0] === 0 && direction[1] === 0)) {
            throw new InputError("`direction` is not a vector of two finite numbers with a length.", "direction");
        }
        return clippedByLine2(this.outlineOf(resolved.points), this.pointOf(resolved.point, "point"), direction, resolved.keepLeft);
    }

    /**
     * Finds the direction a path heads in at each of its points.
     *
     * At an inner point it bisects the segments either side; at the ends it follows the end
     * segments, unless `startTangent` or `endTangent` is given. Every direction has length 1. A
     * closed polyline is refused.
     * Example: [[0,0,0], [1,0,0], [1,1,0]] -> [[1,0,0], [0.707,0.707,0], [0,1,0]]
     * @param inputs - The path and, optionally, its end directions
     * @returns One unit direction per point
     * @group sweep
     * @shortname tangents
     * @drawable false
     * @example
     * ```typescript
     * const directions = bitbybit.polyline.tangents({ polyline: { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] } });
     * ```
     */
    tangents(inputs: Inputs.Polyline.PolylineTangentsDto): Inputs.Base.Vector3[] {
        const points = this.pathOf(inputs.polyline);
        return pathTangents(points, this.directionOf(inputs.startTangent, "startTangent"), this.directionOf(inputs.endTangent, "endTangent"));
    }

    /**
     * Places a frame at each point of a path, facing along it without twisting.
     *
     * Each normal is the path's direction there. Each direction, the profile's X axis, turns by the
     * smallest angle between points, so a swept profile does not spin. `firstDirection` sets it at
     * the start.
     * Example: a straight path along X -> frames that differ only in origin
     * @param inputs - The path and the first X direction
     * @returns One frame per point
     * @group sweep
     * @shortname sweep frames
     * @drawable true
     * @example
     * ```typescript
     * const frames = bitbybit.polyline.sweepFrames({ polyline: { points: [[0, 0, 0], [0, 0, 5], [5, 0, 10]] }, firstDirection: [1, 0, 0] });
     * ```
     */
    sweepFrames(inputs: Inputs.Polyline.PolylineSweepDto): Inputs.Base.Frame[] {
        const resolved = resolveDto(Inputs.Polyline.PolylineSweepDto, inputs) as Resolved.Polyline.PolylineSweepDto;
        const { points, tangents, axes } = this.sweepOf(resolved);
        return points.map((origin, at): Inputs.Base.Frame => ({ origin, normal: tangents[at]!, direction: axes[at]! }));
    }

    /**
     * Builds a matrix per point of a path that places a flat profile there, for sweeping it.
     *
     * Each puts the XY plane on that point's `sweepFrames` frame, Z along the path, and stretches it
     * across a bend so the pieces either side meet.
     * Example: a straight path along Z -> matrices that only move up it
     * @param inputs - The path and the first X direction
     * @returns One placement matrix per point
     * @group sweep
     * @shortname sweep placements
     * @drawable false
     * @example
     * ```typescript
     * const placements = bitbybit.polyline.sweepPlacements({ polyline: { points: [[0, 0, 0], [0, 0, 5], [5, 0, 10]] } });
     * const ring = bitbybit.point.transformPoints({ points: [[1, 0, 0], [0, 1, 0], [-1, 0, 0]], transformation: [placements[1]] });
     * ```
     */
    sweepPlacements(inputs: Inputs.Polyline.PolylineSweepDto): Inputs.Base.TransformMatrix[] {
        const resolved = resolveDto(Inputs.Polyline.PolylineSweepDto, inputs) as Resolved.Polyline.PolylineSweepDto;
        const { points, tangents, axes } = this.sweepOf(resolved);
        return sweepMatrices(points, tangents, axes);
    }

    /**
     * Rounds the corners of a path in space with arcs, drawn as short straight pieces.
     *
     * Where the segments beside a corner are too short for `radius`, it gets the largest arc that
     * fits half of each. The ends stay; a closed polyline is refused.
     * Example: [[0,0,0], [10,0,0], [10,10,0]], radius 2 -> one quarter arc at the corner
     * @param inputs - The path, the radius and the pieces per quarter turn
     * @returns The rounded path
     * @group sweep
     * @shortname round corners
     * @drawable true
     * @example
     * ```typescript
     * const rounded = bitbybit.polyline.roundCorners({ polyline: { points: [[0, 0, 0], [10, 0, 0], [10, 10, 0]] }, radius: 2, segments: 8 });
     * ```
     */
    roundCorners(inputs: Inputs.Polyline.RoundPolylineDto): Inputs.Polyline.PolylinePropertiesDto {
        const resolved = resolveDto(Inputs.Polyline.RoundPolylineDto, inputs) as Resolved.Polyline.RoundPolylineDto;
        const points = this.pathOf(resolved.polyline);
        if (!(resolved.radius >= 0)) {
            throw new InputError("`radius` is not a number of 0 or more.", "radius");
        }
        return { points: roundedPath3(points, resolved.radius, this.segmentsFor(resolved.segments)), isClosed: false };
    }

    private newellOf(points: readonly Inputs.Base.Point3[]): Inputs.Base.Vector3 {
        return newellNormal(points.flat(), points.map((_, at) => at));
    }

    private sweepOf(resolved: Resolved.Polyline.PolylineSweepDto): SweepPath {
        const points = this.pathOf(resolved.polyline);
        const tangents = pathTangents(points);
        return { points, tangents, axes: transportedAxes(points, tangents, this.directionOf(resolved.firstDirection, "firstDirection") ?? [1, 0, 0]) };
    }

    private placeOf({ polyline, length }: Resolved.Polyline.PolylineLengthDto): PathPlace {
        const points: unknown = polyline?.points;
        const path = Array.isArray(points) && points.every(isTriple) ? measuredPath(points, polyline.isClosed === true) : undefined;
        if (path === undefined) {
            throw new InputError("`polyline` has no length: it needs at least two points of three finite numbers in different places.", "polyline");
        }
        if (!Number.isFinite(length)) {
            throw new InputError("`length` is not a finite number.", "length");
        }
        return placeAlongPath(path, length);
    }

    private pathOf(polyline: Inputs.Polyline.PolylinePropertiesDto | undefined): Inputs.Base.Point3[] {
        const points: unknown = polyline?.points;
        if (!Array.isArray(points) || points.length < 2 || !points.every(isTriple)) {
            throw new InputError("`polyline` does not hold a path of at least two points of three finite numbers.", "polyline");
        }
        if (polyline?.isClosed === true) {
            throw new InputError("`polyline` is closed; give it as an open path, repeating its first point at the end to follow it all the way round.", "polyline");
        }
        const repeated = points.findIndex((point, at) => at > 0 && distance3(point, points[at - 1]!) === 0);
        if (repeated > 0) {
            throw new InputError(`\`polyline\` has two points in one place, at positions ${repeated - 1} and ${repeated}.`, "polyline");
        }
        return points;
    }

    private outlineOf(points: unknown): Inputs.Base.Point2[] {
        if (!Array.isArray(points) || points.length < MIN_OUTLINE_POINTS || !points.every(point => this.isPoint2(point))) {
            throw new InputError("`points` does not hold an outline of at least three points of two finite numbers.", "points");
        }
        return points;
    }

    private pointOf(point: unknown, property: string): Inputs.Base.Point2 {
        if (!this.isPoint2(point)) {
            throw new InputError(`\`${property}\` is not a point of two finite numbers.`, property);
        }
        return point;
    }

    private isPoint2(value: unknown): value is Inputs.Base.Point2 {
        return Array.isArray(value) && value.length === 2 && value.every(isFiniteNumber);
    }

    private directionOf(direction: Inputs.Base.Vector3 | undefined, property: string): Inputs.Base.Vector3 | undefined {
        if (direction === undefined) {
            return undefined;
        }
        if (!isTriple(direction) || unitOf(direction) === undefined) {
            throw new InputError(`\`${property}\` is not a direction of three finite numbers with some length.`, property);
        }
        return direction;
    }

    private segmentsFor(segments: number): (sweep: number) => number {
        if (!Number.isInteger(segments) || segments < 1) {
            throw new InputError("`segments` is not a whole number of at least 1.", "segments");
        }
        return arcPieces(segments);
    }
}
