import { distinctKnots, fullKnots, spanOf } from "./knots";
import { blendInto, clampedCurve } from "./refine";
import type { CurveForm } from "./nurbs-types";

const blossomInto = (form: CurveForm, span: number, args: Float64Array, work: Float64Array): void => {
    const { degree: p, knots, points, stride } = form;
    work.set(points.subarray((span - p) * stride, (span + 1) * stride));
    for (let r = 1; r <= p; r++) {
        const value = args[r - 1]!;
        for (let j = p; j >= r; j--) {
            const index = span - p + j;
            blendInto(work, j, j - 1, (value - knots[index]!) / (knots[index + p + 1 - r]! - knots[index]!), stride);
        }
    }
};

const pieceSpanOf = (knots: Float64Array, from: number, to: number): number => {
    let span = from;
    while (span < to && !(knots[span]! < knots[span + 1]!)) {
        span++;
    }
    return span;
};

const elevatedOnce = (form: CurveForm): CurveForm => {
    const { degree: p, knots, stride } = form;
    const grouped = distinctKnots(knots);
    const raised = fullKnots(grouped.knots, grouped.multiplicities.map((multiplicity) => multiplicity + 1));
    const q = p + 1;
    const count = raised.length - q - 1;
    const points = new Float64Array(count * stride);
    const work = new Float64Array((p + 1) * stride);
    const args = new Float64Array(p);
    for (let i = 0; i < count; i++) {
        const piece = pieceSpanOf(raised, Math.max(i, q), Math.min(i + q, count - 1));
        const span = spanOf(p, knots, (raised[piece]! + raised[piece + 1]!) / 2);
        for (let drop = 0; drop < q; drop++) {
            let at = 0;
            for (let arg = 0; arg < q; arg++) {
                if (arg !== drop) {
                    args[at++] = raised[i + 1 + arg]!;
                }
            }
            blossomInto(form, span, args, work);
            for (let c = 0; c < stride; c++) {
                points[i * stride + c] = points[i * stride + c]! + work[p * stride + c]! / q;
            }
        }
    }
    return { degree: q, knots: raised, points, stride };
};

export const elevatedCurve = (form: CurveForm, times: number): CurveForm => {
    let elevated = clampedCurve(form);
    for (let round = 0; round < times; round++) {
        elevated = elevatedOnce(elevated);
    }
    return elevated;
};
