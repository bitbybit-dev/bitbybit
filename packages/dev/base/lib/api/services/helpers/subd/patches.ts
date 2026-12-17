import type * as Inputs from "../../../inputs";
import { InputError } from "../../../kernel-calls";
import { checkedChoice, checkedWhole } from "../geometry/input-checks";
import { rowCountOf, sparseRowsInto } from "../geometry/sparse-rows";
import { vectorAt } from "../geometry/vectors";
import { appliedAlongU, appliedAlongV } from "../nurbs/forms";
import { distinctKnots, knotAverages } from "../nurbs/knots";
import type { SurfaceForm } from "../nurbs/nurbs-types";
import { clampedCurve, copyPoint, refinedCurve } from "../nurbs/refine";
import { checkedCage } from "./cage";
import { smoothCornerInto } from "./corner-smoothing";
import { limitRules } from "./limit";
import { coarseQuadIdsOf, coarseQuadsOf, controlGridOf, fineGridOf, finerLevels, quadLevelOf, sectorsAround } from "./patch-grids";
import { creasedEdgesAt } from "./rules";
import { COORDINATES_3D, CUBIC_DEGREE, INSIDE_REGULAR_VALENCE, LABELS_PER_SPAN, MAX_PATCH_LEVELS, MAX_PATCH_POLES, PATCH_SIDES, POSITION_PATCH_LEVELS, QUAD_CORNERS, TANGENT_PATCH_LEVELS } from "./subd.constants";
import { cornersOf, edgeCountOf, faceCountAt, faceCountOf, valenceOf } from "./topology";
import type { PatchNet, SubdLevel, SubdTopology } from "./subd-types";

type Continuity = "position" | "tangent";

const CONTINUITIES: readonly Continuity[] = ["position", "tangent"];
const EXTRA_POLES = 2;
const LEAST_SMOOTHED_VALENCE = 3;

const checkedContinuity = (continuity: unknown): Continuity => {
    if (continuity === "curvature") {
        throw new InputError("`continuity` is curvature; patches made from a cage meet in position or in tangent, so choose one of those.", "continuity");
    }
    return checkedChoice(continuity, CONTINUITIES, "continuity");
};

const sharpestFiniteCrease = (level: SubdLevel): number => level.sharpness.reduce((most, sharpness) => (Number.isFinite(sharpness) ? Math.max(most, sharpness) : most), 0);

export const checkedPatchLevels = (cage: SubdLevel, fromLevel: number, continuity: Continuity, levels: unknown): number => {
    const sharpest = sharpestFiniteCrease(cage);
    const forContinuity = continuity === "tangent" ? TANGENT_PATCH_LEVELS : POSITION_PATCH_LEVELS;
    const forCreases = Math.ceil(sharpest - fromLevel);
    const least = Math.max(forContinuity, forCreases);
    if (least > MAX_PATCH_LEVELS) {
        throw new InputError(`The cage's sharpest crease has a sharpness of ${sharpest}; patches follow creases with a sharpness of at most ${MAX_PATCH_LEVELS + fromLevel}, or of 10 and more, which stay sharp.`, "cage");
    }
    if (levels === undefined) {
        return least;
    }
    const given = checkedWhole(levels, "levels", 1, MAX_PATCH_LEVELS);
    if (given < least) {
        const reason = forCreases > forContinuity ? `its sharpest crease, of sharpness ${sharpest}, needs ${forCreases}` : `${continuity} continuity needs ${forContinuity}`;
        throw new InputError(`\`levels\` is ${given}, fewer than this cage needs: ${reason}. Leave it out for the least.`, "levels");
    }
    return given;
};

const checkedSize = (patchCount: number, steps: number): void => {
    const poles = (2 ** steps + CUBIC_DEGREE + EXTRA_POLES) ** 2;
    if (patchCount * poles > MAX_PATCH_POLES) {
        throw new InputError(`This cage makes ${patchCount} patches of about ${poles} control points each; at most ${MAX_PATCH_POLES} control points are made, so use fewer faces or fewer levels.`, "cage");
    }
};

const isSmoothedCorner = (level: SubdLevel, point: number): boolean => {
    const { topology } = level;
    const valence = valenceOf(topology, point);
    return valence !== INSIDE_REGULAR_VALENCE && valence >= LEAST_SMOOTHED_VALENCE && level.held[point] === 0 && faceCountAt(topology, point) === valence && creasedEdgesAt(level, point).length === 0;
};

const smoothedCorners = (fine: SubdLevel, coarse: SubdTopology): number[] => Array.from({ length: coarse.pointCount }, (_, point) => point).filter((point) => isSmoothedCorner(fine, point));

const uniformKnotsAround = (span: number): Float64Array => Float64Array.from({ length: span + 2 * CUBIC_DEGREE + 1 }, (_, at) => at - CUBIC_DEGREE);

const labelsOf = (knots: Float64Array, count: number): Map<number, number> => new Map(knotAverages(CUBIC_DEGREE, knots, count).map((average, index) => [Math.round(average * LABELS_PER_SPAN), index]));

const doubledKnots = (span: number, atStart: boolean, atEnd: boolean): number[] => [...(atStart ? [1] : []), ...(atEnd ? [span - 1] : [])];

const patchNetOf = (control: Float64Array, span: number, smoothed: readonly boolean[]): PatchNet => {
    const knots = uniformKnotsAround(span);
    const count = span + CUBIC_DEGREE;
    const uniform: SurfaceForm = { degreeU: CUBIC_DEGREE, degreeV: CUBIC_DEGREE, knotsU: knots, knotsV: knots.slice(), points: control, countU: count, countV: count, stride: COORDINATES_3D };
    const clamped = appliedAlongV(appliedAlongU(uniform, clampedCurve), clampedCurve);
    const [c0, c1, c2, c3] = smoothed;
    const doubledU = doubledKnots(span, c0! || c3!, c1! || c2!);
    const doubledV = doubledKnots(span, c0! || c1!, c2! || c3!);
    const form = appliedAlongV(appliedAlongU(clamped, (curve) => refinedCurve(curve, doubledU)), (curve) => refinedCurve(curve, doubledV));
    return { form, labelsU: labelsOf(form.knotsU, form.countU), labelsV: labelsOf(form.knotsV, form.countV) };
};

const placeCornersInto = (net: PatchNet, corners: readonly number[], limits: Float64Array): void => {
    const { countU, countV, points } = net.form;
    const poles = [0, (countU - 1) * countV, countU * countV - 1, countV - 1];
    poles.forEach((pole, slot) => copyPoint(limits, corners[slot]!, points, pole, COORDINATES_3D));
};

const surfaceOfNet = (net: PatchNet, span: number): Inputs.Base.NurbsSurface => {
    const { form } = net;
    const alongU = distinctKnots(form.knotsU);
    const alongV = distinctKnots(form.knotsV);
    return {
        degreeU: CUBIC_DEGREE,
        degreeV: CUBIC_DEGREE,
        poles: Array.from({ length: form.countU }, (_, i) => Array.from({ length: form.countV }, (__, j) => vectorAt(form.points, i * form.countV + j))),
        knotsU: alongU.knots.map((knot) => knot / span),
        multiplicitiesU: alongU.multiplicities,
        knotsV: alongV.knots.map((knot) => knot / span),
        multiplicitiesV: alongV.multiplicities,
    };
};

const seamsOf = (topology: SubdTopology): Inputs.Base.NurbsSeam[] => {
    const firstSide = new Int32Array(edgeCountOf(topology)).fill(-1);
    const seams: Inputs.Base.NurbsSeam[] = [];
    for (let side = 0; side < topology.sideEdges.length; side++) {
        const edge = topology.sideEdges[side]!;
        const other = firstSide[edge]!;
        if (other < 0) {
            firstSide[edge] = side;
        } else {
            seams.push({ patch: Math.floor(other / QUAD_CORNERS), side: PATCH_SIDES[other % QUAD_CORNERS]!, otherPatch: Math.floor(side / QUAD_CORNERS), otherSide: PATCH_SIDES[side % QUAD_CORNERS]! });
        }
    }
    return seams;
};

export const subdNurbsPatches = (cage: unknown, continuity: unknown, levels: unknown): Inputs.Base.SubdPatches => {
    const checked = checkedCage(cage, "cage.");
    const chosen = checkedContinuity(continuity);
    const ids = coarseQuadIdsOf(checked.level.topology, checked.faceIds);
    const steps = checkedPatchLevels(checked.level, quadLevelOf(checked.level.topology), chosen, levels);
    checkedSize(ids.quadIds.length, steps);
    const coarse = coarseQuadsOf(checked, ids);
    const { topology } = coarse.level;
    const fine = finerLevels(coarse.level, coarse.positions, steps);
    const fineLevel = fine.levels[steps]!;
    const rules = limitRules(fineLevel);
    const limits = sparseRowsInto(rules, fine.positions, new Float64Array(rowCountOf(rules) * COORDINATES_3D));
    const smoothed = new Set(chosen === "tangent" ? smoothedCorners(fineLevel, topology) : []);
    const span = 2 ** steps;
    const nets = Array.from({ length: faceCountOf(topology) }, (_, face) => {
        const corners = cornersOf(topology, face);
        const net = patchNetOf(controlGridOf(fineLevel, fine.positions, fineGridOf(fine.levels, face)), span, corners.map((corner) => smoothed.has(corner)));
        placeCornersInto(net, corners, limits);
        return net;
    });
    smoothed.forEach((point) => smoothCornerInto(nets, sectorsAround(topology, point), LABELS_PER_SPAN * span));
    return { patches: nets.map((net) => surfaceOfNet(net, span)), seams: seamsOf(topology), faceIds: [...coarse.faceIds], quadIds: [...coarse.quadIds] };
};
