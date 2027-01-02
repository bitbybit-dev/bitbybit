import type { Base } from "@bitbybit-dev/base";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type { Axes, LinkPlace } from "./kinematics-types";

type Vec3 = Base.Vector3;

export const base = new BaseBitByBit();

const { frame, math, point, transforms, vector } = base;

export const AT_REST: LinkPlace = { turn: [0, 0, 0, 1], move: [0, 0, 0] };

export const summed = (first: Vec3, second: Vec3): Vec3 => vector.add({ first, second }) as Vec3;

export const gapOf = (first: Vec3, second: Vec3): Vec3 => vector.sub({ first, second }) as Vec3;

export const times = (scaled: Vec3, scalar: number): Vec3 => vector.mul({ vector: scaled, scalar }) as Vec3;

export const crossed = (first: Vec3, second: Vec3): Vec3 => vector.cross({ first, second }) as Vec3;

export const along = (first: readonly number[], second: readonly number[]): number => vector.dot({ first: first as number[], second: second as number[] });

export const lengthOf = (measured: Vec3): number => vector.length({ vector: measured });

export const distanceOf = (startPoint: Vec3, endPoint: Vec3): number => point.distance({ startPoint, endPoint });

export const inDegrees = (radians: number): number => math.radToDeg({ number: radians });

export const inRadians = (degrees: number): number => math.degToRad({ number: degrees });

export const turnedBy = (quaternion: Base.Quaternion, turned: Vec3): Vec3 => transforms.quaternionRotateVector({ quaternion, vector: turned });

export const after = (second: Base.Quaternion, first: Base.Quaternion): Base.Quaternion => transforms.quaternionCombine({ first, second });

export const turnFrom = (first: Base.Quaternion, second: Base.Quaternion): Base.Quaternion => transforms.quaternionDifference({ first, second });

export const turnAbout = (axis: Vec3, angle: number): Base.Quaternion => transforms.quaternionFromAxisAngle({ axis, angle });

export const turnOnto = (from: Vec3, to: Vec3): Base.Quaternion => transforms.quaternionFromDirections({ from, to });

export const turnVectorOf = (quaternion: Base.Quaternion): Vec3 => {
    const { axis, angle } = transforms.quaternionToAxisAngle({ quaternion });
    return times(axis, inRadians(angle));
};

export const turnOver = (axis: Vec3, first: Vec3, second: Vec3): number | undefined => vector.angleAroundAxis({ first, second, axis });

export const placedPoint = ({ turn, move }: LinkPlace, placed: Vec3): Vec3 => summed(turnedBy(turn, placed), move);

export const placeAfter = (second: LinkPlace, first: LinkPlace): LinkPlace => (first === AT_REST ? second : { turn: after(second.turn, first.turn), move: placedPoint(second, first.move) });

export const placeBringing = (axes: Axes, goal: Axes): LinkPlace => {
    const turn = turnFrom(axes.turn, goal.turn);
    return { turn, move: gapOf(goal.origin, turnedBy(turn, axes.origin)) };
};

export const placedAxes = (place: LinkPlace, axes: Axes): Axes => (place === AT_REST ? axes : {
    origin: placedPoint(place, axes.origin),
    x: turnedBy(place.turn, axes.x),
    y: turnedBy(place.turn, axes.y),
    z: turnedBy(place.turn, axes.z),
    turn: after(place.turn, axes.turn),
});

export const placeMatrix = ({ turn, move }: LinkPlace): Base.TransformMatrix =>
    transforms.combine({ transformation: [transforms.quaternionToMatrix({ quaternion: turn }), ...transforms.translationXYZ({ translation: move })] })[0]!;

export const axesOf = (given: Base.Frame): Axes => ({
    origin: frame.origin({ frame: given }), x: frame.direction({ frame: given }), y: frame.yDirection({ frame: given }), z: frame.normal({ frame: given }),
    turn: transforms.quaternionFromFrame({ frame: given }),
});

export const axesAlong = (origin: Base.Point3, normal: Vec3): Axes => axesOf(frame.fromPointAndNormal({ origin, normal }));

export const copyOf = ({ origin, normal, direction }: Base.Frame): Base.Frame => ({ origin: [...origin], normal: [...normal], direction: [...direction] });

export const frameOf = ({ origin, x, z }: Axes): Base.Frame => ({ origin, normal: z, direction: x });
