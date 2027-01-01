import type { Base } from "@bitbybit-dev/base";
import { along, AT_REST, crossed, gapOf, inRadians, placeAfter, placedPoint, summed, times, turnedBy, turnFrom, turnVectorOf } from "../kinematics/geometry";
import { GROUND } from "../kinematics/kinematics.constants";
import type { LinkPlace, Placement, ValueMove } from "../kinematics/kinematics-types";
import { linkPlace } from "../kinematics/tree";
import type { ClosedMechanism, CompiledMechanism } from "../mechanisms/mechanism-types";
import { closedAt } from "../mechanisms/posed";
import { inertiaOver } from "./link-bodies";
import { isDetached } from "./physical-scene";
import { placeBack, placedMove, speedAt, turnBack } from "./places";
import type { LinkWeight, NodePlaces, PhysicalScene, PlacedPieces, SceneValue, ValueField } from "./physics-types";
import { LOOP_STEP } from "./physics.constants";

type LinkFields = ReadonlyMap<number, ValueMove>;

const RADIANS_IN_A_DEGREE = inRadians(1);
const STILL: ValueMove = { turning: [0, 0, 0], moving: [0, 0, 0] };

const joined = (first: ValueMove, second: ValueMove, share: number): ValueMove => ({
    turning: summed(first.turning, times(second.turning, share)), moving: summed(first.moving, times(second.moving, share)),
});

const ballMoves = ({ model: { tree } }: CompiledMechanism, { links }: Placement): ReadonlyMap<number, ValueMove> => new Map(tree.steps.filter(({ joint: { motion } }) => motion === "ball").flatMap(({ joint: { child, axes }, firstValue, values }) => {
    const place = links[child]!;
    const center = placedPoint(place, axes.origin);
    return values.map(({ axis }, at): [number, ValueMove] => {
        const turning = times(turnedBy(place.turn, axis), RADIANS_IN_A_DEGREE);
        return [firstValue + at, { turning, moving: crossed(center, turning) }];
    });
}));

const treeFields = (own: CompiledMechanism, { placement }: ClosedMechanism): LinkFields[] => {
    const { model: { tree, follows } } = own;
    const turned = ballMoves(own, placement);
    return own.links.map((_, link) => {
        const fields = new Map<number, ValueMove>();
        tree.movedBy[link]!.forEach(value => {
            const { source, ratio } = follows[value]!;
            fields.set(source, joined(fields.get(source) ?? STILL, turned.get(value) ?? placement.moves[value]!, ratio));
        });
        return fields;
    });
};

const moveBetween = (before: LinkPlace, place: LinkPlace, next: LinkPlace, apart: number): ValueMove => {
    const turning = times(turnVectorOf(turnFrom(before.turn, next.turn)), 1 / apart);
    return { turning, moving: gapOf(times(gapOf(next.move, before.move), 1 / apart), speedAt({ turning, moving: [0, 0, 0] }, place.move)) };
};

export const drivenValues = ({ values }: CompiledMechanism): number[] => values.flatMap(({ isPassive }, at) => (isPassive ? [] : [at]));

const loopFields = (own: CompiledMechanism, { placement }: ClosedMechanism): LinkFields[] => {
    const back = placeBack(placement.ground ?? AT_REST);
    const nudged = drivenValues(own).map(value => {
        const by = LOOP_STEP * own.model.paces[value]!;
        const at = (share: number): ClosedMechanism => closedAt(own, placement.values.map((known, other) => (other === value ? known + share * by : known)));
        return { value, apart: 2 * by, before: at(-1).placement, next: at(1).placement };
    });
    return own.links.map((_, link) => new Map(nudged.map(({ value, apart, before, next }) => [value, moveBetween(linkPlace(before, link), placeAfter(back, linkPlace(placement, link)), linkPlace(next, link), apart)])));
};

const mechanismFields = (own: CompiledMechanism, closed: ClosedMechanism): LinkFields[] =>
    (own.model.loops.length === 0 ? treeFields(own, closed) : loopFields(own, closed));

export const fieldsOf = ({ pieces, nodes, groundOf }: PhysicalScene, placed: PlacedPieces, isCarryingLoose = false): ValueField[][] => {
    const own = new Map([...placed].map(([name, closed]) => [name, mechanismFields(pieces.get(name)!.own, closed)]));
    const fields: ValueField[][] = [];
    nodes.forEach(({ piece: { name }, link, parent, joint }) => {
        if (link === GROUND) {
            fields.push(parent === undefined ? [] : fields[parent]!);
            return;
        }
        const { ground = AT_REST } = placed.get(name)!.placement;
        const moved = [...own.get(name)![link]!].map(([value, move]): ValueField => ({ object: name, value, ...placedMove(ground, move) }));
        fields.push(isDetached(joint) && !isCarryingLoose ? moved : [...fields[groundOf.get(name)!]!, ...moved]);
    });
    return fields;
};

export const movedAt = (place: LinkPlace, { center }: LinkWeight, field: ValueMove): Base.Vector3 => speedAt(field, placedPoint(place, center));

export const inertiaAgainst = (place: LinkPlace, { inertia }: LinkWeight, turning: Base.Vector3): Base.Vector3 => turnedBy(place.turn, inertiaOver(inertia, turnedBy(turnBack(place.turn), turning)));

export const heaviness = ({ nodes }: PhysicalScene, places: NodePlaces, fields: readonly (readonly ValueField[])[], { object, value }: SceneValue): number =>
    nodes.reduce((sum, { body }, at) => {
        const field = fields[at]!.find(known => known.object === object && known.value === value);
        if (body === undefined || field === undefined) {
            return sum;
        }
        const speed = movedAt(places[at]!, body, field);
        return sum + body.mass * along(speed, speed) + along(field.turning, inertiaAgainst(places[at]!, body, field.turning));
    }, 0);
