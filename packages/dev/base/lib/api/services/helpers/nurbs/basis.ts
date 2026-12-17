import { spanOf } from "./knots";
import { NEGLIGIBLE_SHARE } from "./nurbs.constants";
import type { BasisScratch } from "./nurbs-types";

export const basisScratch = (degree: number, order: number): BasisScratch => ({
    degree,
    order,
    derivatives: new Float64Array((order + 1) * (degree + 1)),
});

const raiseDegree = (knots: ArrayLike<number>, span: number, t: number, raised: number, scratch: BasisScratch): void => {
    const { degree, order, derivatives } = scratch;
    const width = degree + 1;
    for (let lower = raised - 1; lower >= 0; lower--) {
        const start = knots[span - raised + 1 + lower]!;
        const end = knots[span + 1 + lower]!;
        const steepness = 1 / (end - start);
        const given = (t - start) / (end - start);
        const kept = (end - t) / (end - start);
        for (let k = order; k >= 0; k--) {
            const at = k * width + lower;
            const value = derivatives[at]!;
            const turned = k > 0 ? k * steepness * derivatives[at - width]! : 0;
            derivatives[at + 1]! += given * value + turned;
            derivatives[at] = kept * value - turned;
        }
    }
};

export const basisDerivatives = (knots: ArrayLike<number>, span: number, t: number, scratch: BasisScratch): Float64Array => {
    const { degree, derivatives } = scratch;
    derivatives.fill(0);
    derivatives[0] = 1;
    for (let raised = 1; raised <= degree; raised++) {
        raiseDegree(knots, span, t, raised, scratch);
    }
    return derivatives;
};

export const heldRows = (degree: number, knots: Float64Array, order: number): number => {
    const start = knots[degree]!;
    const span = spanOf(degree, knots, start);
    const derivatives = basisDerivatives(knots, span, start, basisScratch(degree, order));
    const width = degree + 1;
    let reached = 0;
    for (let k = 0; k <= order; k++) {
        let largest = 0;
        for (let j = 0; j <= degree; j++) {
            largest = Math.max(largest, Math.abs(derivatives[k * width + j]!));
        }
        for (let j = 0; j <= degree; j++) {
            if (Math.abs(derivatives[k * width + j]!) > NEGLIGIBLE_SHARE * largest) {
                reached = Math.max(reached, j);
            }
        }
    }
    return span - degree + reached + 1;
};
