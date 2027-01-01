import type { Base } from "@bitbybit-dev/base";
import { AT_REST, base, crossed, placedPoint, summed, turnedBy, turnFrom } from "../kinematics/geometry";
import type { LinkPlace, ValueMove } from "../kinematics/kinematics-types";

export const turnBack = (turn: Base.Quaternion): Base.Quaternion => turnFrom(turn, AT_REST.turn);

export const placeBack = ({ turn, move }: LinkPlace): LinkPlace => {
    const back = turnBack(turn);
    return { turn: back, move: base.vector.neg({ vector: turnedBy(back, move) }) as Base.Vector3 };
};

export const placedMove = (place: LinkPlace, { turning, moving }: ValueMove): ValueMove => {
    const turned = turnedBy(place.turn, turning);
    return { turning: turned, moving: summed(turnedBy(place.turn, moving), crossed(place.move, turned)) };
};

export const speedAt = ({ turning, moving }: ValueMove, point: Base.Point3): Base.Vector3 => summed(moving, crossed(turning, point));

export const centerAt = (place: LinkPlace, center: Base.Point3): Base.Point3 => placedPoint(place, center);
