import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { eased, isEaseCurve } from "../geometry/easing";
import { checkedPoint, checkedPoints, checkedTransformation, checkedVector, checkedWithin } from "../geometry/input-checks";
import { affineInverse, composed, movedPoint } from "../geometry/matrices";
import { nearestWithin } from "../geometry/nearest";
import { uniqueVectors } from "../geometry/vector-grid";
import { add3, distance3, scale3, subtract3 } from "../geometry/vectors";
import { counted } from "../text/wording";
import { draftOfCage, finishedOnSameFaces } from "./draft";
import { checkedPointList } from "./guards";
import { checkedIdList } from "./ids";
import type { EditRequest, SubdCage, SymmetryMove } from "./subd-types";

type Point3 = Inputs.Base.Point3;
type TransformMatrix = Inputs.Base.TransformMatrix;

const MOVE: EditRequest = { request: "Moving the points", property: "offset" };
const TRANSFORM: EditRequest = { request: "Transforming the points", property: "transformation" };
const PLACE: EditRequest = { request: "Placing the points", property: "points" };
const MOST_SYMMETRIES = 1024;
const SAME_MATRIX_SHARE = 1e-9;

const withMoved = (cage: unknown, ids: unknown, move: (point: Point3) => Point3, request: EditRequest): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const points = [...draft.points];
    checkedPointList(ids, checked, "ids").forEach((point) => {
        points[point] = move(points[point]!);
    });
    return finishedOnSameFaces(checked, { ...draft, points }, request);
};

export const subdMovePoints = (cage: unknown, ids: unknown, offset: unknown): SubdCage => {
    const by = checkedVector(offset, "offset");
    return withMoved(cage, ids, (point) => add3(point, by), MOVE);
};

export const subdTransformPoints = (cage: unknown, ids: unknown, transformation: unknown): SubdCage => {
    const matrix = composed(checkedTransformation(transformation, "transformation"));
    return withMoved(cage, ids, (point) => movedPoint(matrix, point), TRANSFORM);
};

export const subdPlacePoints = (cage: unknown, ids: unknown, points: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const chosen = checkedIdList(ids, checked.pointIndex, "point", "ids", "ids");
    const places = checkedPoints(points, "points");
    if (places.length !== chosen.length) {
        throw new InputError(`\`ids\` names ${counted(chosen.length, "point")} and \`points\` holds ${counted(places.length, "position")}; give one position for each id.`, "points");
    }
    const placed = [...draft.points];
    chosen.forEach((point, at) => {
        placed[point] = [...places[at]!];
    });
    return finishedOnSameFaces(checked, { ...draft, points: placed }, PLACE);
};

const checkedEase = (ease: unknown): Inputs.Math.easeEnum => {
    if (!isEaseCurve(ease)) {
        throw new InputError(`\`ease\` is ${String(ease)}, which names no easing curve; use one of \`math.ease\`'s.`, "ease");
    }
    return ease;
};

export const subdSoftMove = (cage: unknown, center: unknown, radius: unknown, offset: unknown, ease: unknown): SubdCage => {
    const middle = checkedPoint(center, "center");
    const reach = checkedWithin(radius, "radius", { above: 0 });
    const by = checkedVector(offset, "offset");
    const curve = checkedEase(ease);
    return withMoved(cage, undefined, (point) => {
        const distance = distance3(point, middle);
        return distance < reach ? add3(point, scale3(by, eased(curve, 1 - distance / reach))) : point;
    }, MOVE);
};

const checkedSymmetries = (symmetries: unknown): TransformMatrix[] => {
    if (!Array.isArray(symmetries)) {
        throw new InputError("`symmetries` is not a list of transformations.", "symmetries");
    }
    return symmetries.map((value: unknown, at) => {
        const shown = `symmetries[${at}]`;
        const symmetry = composed(checkedTransformation(value, "symmetries", false, shown));
        if (affineInverse(symmetry) === undefined) {
            throw new InputError(`\`${shown}\` flattens space, so nothing undoes it; a symmetry maps the cage onto itself.`, "symmetries");
        }
        return symmetry;
    });
};

const symmetryGroup = (generators: readonly TransformMatrix[]): TransformMatrix[] => {
    const tolerance = SAME_MATRIX_SHARE * Math.max(1, ...generators.flatMap((matrix) => matrix.map(Math.abs)));
    let group = [composed([])];
    let fresh = group;
    while (fresh.length > 0) {
        const candidates = [...group, ...fresh.flatMap((member) => generators.map((generator) => composed([member, generator])))];
        const kept = new Set(uniqueVectors(candidates, tolerance).kept);
        const next = candidates.filter((matrix) => kept.has(matrix));
        if (next.length > MOST_SYMMETRIES + 1) {
            throw new InputError(`\`symmetries\` and their combinations make more than ${MOST_SYMMETRIES} transformations; a turn among them must go into a full turn a whole number of times.`, "symmetries");
        }
        fresh = next.slice(group.length);
        group = next;
    }
    return group.slice(1);
};

const symmetryMoves = (symmetries: unknown, matrix: TransformMatrix): SymmetryMove[] =>
    symmetryGroup(checkedSymmetries(symmetries)).map((symmetry) => ({ symmetry, transformation: composed([affineInverse(symmetry)!, matrix, symmetry]) }));

const groupsOfPoints = (points: readonly Point3[], chosen: readonly number[], moves: readonly SymmetryMove[], tolerance: number): number[][] => {
    const groups: number[][] = points.map(() => []);
    chosen.forEach((point) => groups[point]!.push(0));
    const images = moves.flatMap((move) => chosen.map((point) => movedPoint(move.symmetry, points[point]!)));
    nearestWithin(images, points, tolerance, 0).forEach((found, at) => {
        const image = found?.members[0];
        const group = Math.floor(at / chosen.length) + 1;
        if (image !== undefined && !groups[image]!.includes(group)) {
            groups[image]!.push(group);
        }
    });
    return groups;
};

const meanMoved = (matrices: readonly TransformMatrix[], point: Point3): Point3 => {
    if (matrices.length === 1) {
        return movedPoint(matrices[0]!, point);
    }
    return scale3(matrices.reduce<Point3>((sum, matrix) => add3(sum, movedPoint(matrix, point)), [0, 0, 0]), 1 / matrices.length);
};

const unionOf = (lists: readonly (readonly number[])[]): number[] => [...new Set(lists.flat())].sort((first, second) => first - second);

export const subdSoftTransformPoints = (cage: unknown, ids: unknown, transformation: unknown, radius: unknown, ease: unknown, symmetries: unknown, tolerance: unknown, fixed?: unknown): SubdCage => {
    const [checked, draft] = draftOfCage(cage);
    const kept = new Set(fixed === undefined ? [] : checkedIdList(fixed, checked.pointIndex, "point", "fixed", "fixed"));
    const chosen = checkedIdList(ids, checked.pointIndex, "point", "ids", "ids").filter((point) => !kept.has(point));
    const matrix = composed(checkedTransformation(transformation, "transformation"));
    const reach = checkedWithin(radius, "radius", { atLeast: 0 });
    const curve = checkedEase(ease);
    const moves = symmetryMoves(symmetries, matrix);
    const near = checkedWithin(tolerance, "tolerance", { above: 0 });
    const transformations = [matrix, ...moves.map((move) => move.transformation)];
    const groups = groupsOfPoints(draft.points, chosen, moves, near).map((group, point) => (kept.has(point) ? [] : group));
    const members = groups.flatMap((group, point) => (group.length > 0 ? [point] : []));
    const nearest = reach > 0 ? nearestWithin(draft.points, members.map((member) => draft.points[member]!), reach, near) : [];
    const points = draft.points.map((point, at) => {
        const own = groups[at]!;
        if (kept.has(at)) {
            return point;
        }
        if (own.length > 0) {
            return meanMoved(own.map((group) => transformations[group]!), point);
        }
        const found = nearest[at];
        if (found === undefined) {
            return point;
        }
        const target = meanMoved(unionOf(found.members.map((member) => groups[members[member]!]!)).map((group) => transformations[group]!), point);
        return add3(point, scale3(subtract3(target, point), eased(curve, 1 - found.distance / reach)));
    });
    return finishedOnSameFaces(checked, { ...draft, points }, TRANSFORM);
};
