import type * as Inputs from "../../../inputs";
import { weightedPointInto } from "../geometry/sparse-rows";
import { gridTriangles } from "../geometry/triangulation";
import { basisDerivatives, basisScratch } from "./basis";
import { knotDomain, knotScale, sameKnot, spanOf, spanSteps } from "./knots";
import { COORDINATES_3D } from "./nurbs.constants";
import type { SampledBasis, SurfaceForm } from "./nurbs-types";

const sampledBasis = (degree: number, knots: Float64Array, parameters: readonly number[]): SampledBasis => {
    const width = degree + 1;
    const scratch = basisScratch(degree, 1);
    const spans = new Int32Array(parameters.length);
    const values = new Float64Array(parameters.length * 2 * width);
    parameters.forEach((t, at) => {
        spans[at] = spanOf(degree, knots, t);
        values.set(basisDerivatives(knots, spans[at], t, scratch), at * 2 * width);
    });
    return { spans, values };
};

const sampleParameters = (degree: number, knots: Float64Array, samples: number, extra: readonly number[] = []): number[] => {
    const [first, last] = knotDomain(degree, knots);
    const scale = knotScale(knots);
    const sorted = [...spanSteps([first, last], () => samples - 1), last, ...extra].sort((a, b) => a - b);
    return sorted.filter((t, at) => at === 0 || !sameKnot(t, sorted[at - 1]!, scale));
};

export const compiledSurfaceMap = (form: SurfaceForm, poleCounts: readonly [number, number], samplesU: number, samplesV: number, extraU: readonly number[] = [], extraV: readonly number[] = []): Inputs.Base.NurbsSurfaceMap => {
    const { degreeU: p, degreeV: q, knotsU, knotsV, points, countV, stride } = form;
    const [poleCountU, poleCountV] = poleCounts;
    const parametersU = sampleParameters(p, knotsU, samplesU, extraU);
    const parametersV = sampleParameters(q, knotsV, samplesV, extraV);
    const basisU = sampledBasis(p, knotsU, parametersU);
    const basisV = sampledBasis(q, knotsV, parametersV);
    const rows = parametersU.length;
    const columns = parametersV.length;
    const entriesPerSample = (p + 1) * (q + 1);
    const total = rows * columns * entriesPerSample;
    const indices = new Array<number>(total);
    const weights = new Array<number>(total);
    const weightsU = new Array<number>(total);
    const weightsV = new Array<number>(total);
    for (let i = 0; i < rows; i++) {
        const spanU = basisU.spans[i]!;
        const fromU = i * 2 * (p + 1);
        for (let j = 0; j < columns; j++) {
            const spanV = basisV.spans[j]!;
            const fromV = j * 2 * (q + 1);
            const from = (i * columns + j) * entriesPerSample;
            let sum = 0;
            let sumU = 0;
            let sumV = 0;
            for (let r = 0; r <= p; r++) {
                for (let s = 0; s <= q; s++) {
                    const windowIndex = (spanU - p + r) * countV + spanV - q + s;
                    const weight = points[windowIndex * stride + stride - 1]!;
                    const nu = basisU.values[fromU + r]!;
                    const nv = basisV.values[fromV + s]!;
                    const entry = from + r * (q + 1) + s;
                    indices[entry] = ((spanU - p + r) % poleCountU) * poleCountV + ((spanV - q + s) % poleCountV);
                    weights[entry] = nu * nv * weight;
                    weightsU[entry] = basisU.values[fromU + p + 1 + r]! * nv * weight;
                    weightsV[entry] = nu * basisV.values[fromV + q + 1 + s]! * weight;
                    sum += weights[entry];
                    sumU += weightsU[entry];
                    sumV += weightsV[entry];
                }
            }
            for (let entry = from; entry < from + entriesPerSample; entry++) {
                const share = weights[entry]! / sum;
                weightsU[entry] = (weightsU[entry]! - share * sumU) / sum;
                weightsV[entry] = (weightsV[entry]! - share * sumV) / sum;
                weights[entry] = share;
            }
        }
    }
    return { poleCountU, poleCountV, samplesU: rows, samplesV: columns, parametersU, parametersV, entriesPerSample, indices, weights, weightsU, weightsV, triangles: gridTriangles(rows, columns) };
};

const normalInto = (map: Inputs.Base.NurbsSurfaceMap, poles: ArrayLike<number>, sample: number, output: Float32Array | Float64Array, at: number): boolean => {
    const { indices, weightsU, weightsV, entriesPerSample } = map;
    let ux = 0;
    let uy = 0;
    let uz = 0;
    let vx = 0;
    let vy = 0;
    let vz = 0;
    const from = sample * entriesPerSample;
    for (let entry = from; entry < from + entriesPerSample; entry++) {
        const pole = indices[entry]! * COORDINATES_3D;
        const px = poles[pole]!;
        const py = poles[pole + 1]!;
        const pz = poles[pole + 2]!;
        const shareU = weightsU[entry]!;
        const shareV = weightsV[entry]!;
        ux += shareU * px;
        uy += shareU * py;
        uz += shareU * pz;
        vx += shareV * px;
        vy += shareV * py;
        vz += shareV * pz;
    }
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(length > 0)) {
        return false;
    }
    const inverse = 1 / length;
    output[at] = nx * inverse;
    output[at + 1] = ny * inverse;
    output[at + 2] = nz * inverse;
    return true;
};

const inwardOf = (index: number, count: number): number => (index < (count - 1) / 2 ? index + 1 : index - 1);

const inwardSample = (map: Inputs.Base.NurbsSurfaceMap, sample: number): number => {
    const i = Math.floor(sample / map.samplesV);
    const j = sample - i * map.samplesV;
    return inwardOf(i, map.samplesU) * map.samplesV + inwardOf(j, map.samplesV);
};

export const evaluatedSurfaceMap = <T extends Float32Array | Float64Array>(map: Inputs.Base.NurbsSurfaceMap, poles: ArrayLike<number>, output: T): T => {
    const samples = map.samplesU * map.samplesV;
    const normals = samples * COORDINATES_3D;
    for (let sample = 0; sample < samples; sample++) {
        const position = sample * COORDINATES_3D;
        const from = sample * map.entriesPerSample;
        weightedPointInto(map.indices, map.weights, from, from + map.entriesPerSample, poles, output, position);
        const normal = normals + position;
        if (!normalInto(map, poles, sample, output, normal) && !normalInto(map, poles, inwardSample(map, sample), output, normal)) {
            output.fill(0, normal, normal + COORDINATES_3D);
        }
    }
    return output;
};
