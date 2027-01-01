import type { Base } from "@bitbybit-dev/base";
import { along, axesAlong, base, crossed, frameOf, gapOf, placedPoint, summed } from "./geometry";
import { LEAST_CORNERS, THIN_SHARE } from "./kinematics.constants";
import type { CarriedMass, MechanismModel, Placement, Rule, SupportSide } from "./kinematics-types";
import { linkPlace } from "./tree";

const { frame, point, polyline, vector } = base;

const placedCenters = ({ masses }: MechanismModel, placement: Placement): Base.Point3[] => masses.map(({ link, center }) => placedPoint(linkPlace(placement, link), center));

export const massCenter = (model: MechanismModel, placement: Placement): Base.Point3 =>
    point.weightedAveragePoint({ points: placedCenters(model, placement), weights: model.masses.map(({ mass }) => mass) });

export const supportSides = (points: readonly Base.Point3[], up: Base.Vector3): SupportSide[] | undefined => {
    const ground = frameOf(axesAlong([0, 0, 0], up));
    const seen = frame.pointsToLocal({ frame: ground, points: [...points] }).map(([x, y]): Base.Point2 => [x, y]);
    const outline = polyline.convexHull2d({ points: seen });
    if (outline.length < LEAST_CORNERS || polyline.signedArea2d({ points: outline }) <= THIN_SHARE * polyline.perimeter2d({ points: outline }) ** 2) {
        return undefined;
    }
    const corners = frame.pointsToWorld({ frame: ground, points: outline.map(([x, y]): Base.Point3 => [x, y, 0]) });
    return corners.map((corner, at) => {
        const inward = vector.normalized({ vector: crossed(up, gapOf(corners[(at + 1) % corners.length]!, corner)) }) as Base.Vector3;
        return { normal: inward, offset: along(inward, corner) };
    });
};

const carriedMasses = ({ tree, masses }: MechanismModel): CarriedMass[] => {
    const sumOf = (weights: readonly number[]): number => weights.reduce((sum, weight) => sum + weight, 0);
    const total = sumOf(masses.map(({ mass }) => mass));
    return tree.steps.flatMap(({ firstValue, values }) => {
        const carried = values.length === 0 ? [] : masses.flatMap(({ link }, at) => (tree.movedBy[link]!.includes(firstValue) ? [at] : []));
        const weights = carried.map(at => masses[at]!.mass);
        return carried.length === 0 ? [] : [{ values: values.map((_, at) => firstValue + at), carried, weights, share: sumOf(weights) / total }];
    });
};

export const supportRule = (model: MechanismModel, sides: readonly SupportSide[]): Rule => {
    const groups = carriedMasses(model);
    return {
        rows: sides.length,
        misses: placement => {
            const center = massCenter(model, placement);
            return sides.map(({ normal, offset }) => (along(center, normal) - offset) / model.size);
        },
        slopes: placement => {
            const rows = sides.map(() => new Array<number>(model.values).fill(0));
            const centers = placedCenters(model, placement);
            for (const { values, carried, weights, share } of groups) {
                const center = point.weightedAveragePoint({ points: carried.map(at => centers[at]!), weights });
                for (const value of values) {
                    const { source, ratio } = model.follows[value]!;
                    const { turning, moving } = placement.moves[value]!;
                    const velocity = summed(moving, crossed(turning, center));
                    sides.forEach(({ normal }, side) => {
                        rows[side]![source] = rows[side]![source]! + along(velocity, normal) * share * ratio / model.size;
                    });
                }
            }
            return rows;
        },
    };
};
