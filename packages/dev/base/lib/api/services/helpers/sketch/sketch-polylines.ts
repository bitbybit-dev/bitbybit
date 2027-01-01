import type * as Inputs from "../../../inputs";
import type { FrameAxes } from "../geometry/frame-axes";
import { ellipseFramePoint } from "../curves/conic-arcs";
import { pointToWorld, squareFrame } from "../geometry/frame-axes";
import { interpolated } from "../geometry/scalars";
import { distance2, scale3 } from "../geometry/vectors";
import { angleFrom, sweepBetween } from "./round-parts";
import { EXACT, FULL } from "./sketch.constants";

type Place = Inputs.Base.Point2;
type Point3 = Inputs.Base.Point3;

const laid = (axes: FrameAxes, [x, y]: Place): Point3 => pointToWorld(axes, [x, y, 0]);

const pointAround = (axes: FrameAxes, center: Place, radius: number, angle: number): Point3 =>
    ellipseFramePoint({ center: laid(axes, center), xAxis: scale3(axes.x, radius), yAxis: scale3(axes.y, radius) }, angle);

const pointsBetween = (axes: FrameAxes, center: Place, start: Place, end: Place, clockwise: boolean, segments: number): Point3[] => {
    const from = angleFrom(center, start);
    const sweep = sweepBetween(center, start, end, clockwise);
    const pieces = Math.max(1, Math.ceil(segments * sweep / FULL - EXACT));
    return Array.from({ length: pieces - 1 }, (_, at) => {
        const share = (at + 1) / pieces;
        return pointAround(axes, center, interpolated(distance2(center, start), distance2(center, end), share), from + (clockwise ? -sweep : sweep) * share);
    });
};

export const sketchPolylines = ({ points, lines = [], circles = [], arcs = [] }: Inputs.Constraints.ConstrainedSketch, { origin, normal, direction }: Inputs.Base.Frame, segments: number): Inputs.Base.Polyline3[] => {
    const axes = squareFrame(origin, normal, direction) as FrameAxes;
    const places = new Map(points.map(({ id, at }) => [id, at]));
    const placeOf = (id: string): Place => places.get(id)!;
    return [
        ...lines.map(({ start, end }) => ({ points: [laid(axes, placeOf(start)), laid(axes, placeOf(end))], isClosed: false })),
        ...circles.map(({ center, radius }) => ({ points: Array.from({ length: segments }, (_, at) => pointAround(axes, placeOf(center), radius, FULL * at / segments)), isClosed: true })),
        ...arcs.map(({ center, start, end, clockwise = false }) => ({
            points: [laid(axes, placeOf(start)), ...pointsBetween(axes, placeOf(center), placeOf(start), placeOf(end), clockwise, segments), laid(axes, placeOf(end))],
            isClosed: false,
        })),
    ];
};
