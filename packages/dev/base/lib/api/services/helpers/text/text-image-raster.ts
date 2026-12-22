import type { TrueTypePoint } from "../files/truetype-types";
import { clamped } from "../geometry/scalars";
import { between2, length2 } from "../geometry/vectors";
import { RGBA_CHANNELS } from "../files/png.constants";
import { ACCUMULATION_MARGIN, ALPHA_CHANNEL, CHANNEL_MAX, CURVE_ERROR_DIVISOR, CURVE_TOLERANCE_PIXELS, HALF, MOST_CURVE_PIECES, SOFT_EDGE_PIXELS } from "./text-image.constants";
import type { OutlinePoints, RasterPoint, RasterSize, RasterSpan, TextImageLook } from "./text-image-types";

export function accumulationOf(size: RasterSize): Float32Array {
    return new Float32Array((size.width + ACCUMULATION_MARGIN) * size.height);
}

function addWithinCell(accumulation: Float32Array, base: number, span: RasterSpan): void {
    const cell = Math.floor(Math.min(span.from, span.to));
    const share = (span.from + span.to) * HALF - cell;
    accumulation[base + cell]! += span.area * (1 - share);
    accumulation[base + cell + 1]! += span.area * share;
}

function addSpan(accumulation: Float32Array, base: number, span: RasterSpan): void {
    const right = Math.max(span.from, span.to);
    let from = Math.min(span.from, span.to);
    const areaPerColumn = span.area / (right - from);
    let next = Math.floor(from) + 1;
    if (next >= right) {
        addWithinCell(accumulation, base, span);
        return;
    }
    while (from < right) {
        const to = Math.min(next, right);
        addWithinCell(accumulation, base, { from, to, area: areaPerColumn * (to - from) });
        from = to;
        next++;
    }
}

export function accumulateEdge(accumulation: Float32Array, size: RasterSize, edge: readonly [RasterPoint, RasterPoint]): number {
    const [start, end] = edge;
    if (start[1] === end[1]) {
        return 1;
    }
    const direction = start[1] < end[1] ? 1 : -1;
    const [top, bottom] = direction > 0 ? [start, end] : [end, start];
    const run = (bottom[0] - top[0]) / (bottom[1] - top[1]);
    const stride = size.width + ACCUMULATION_MARGIN;
    const firstRow = Math.max(0, Math.floor(top[1]));
    const lastRow = Math.min(size.height, Math.ceil(bottom[1]));
    for (let row = firstRow; row < lastRow; row++) {
        const upper = Math.max(row, top[1]);
        const lower = Math.min(row + 1, bottom[1]);
        if (lower <= upper) {
            continue;
        }
        const from = clamped(top[0] + (upper - top[1]) * run, 0, size.width);
        const to = clamped(top[0] + (lower - top[1]) * run, 0, size.width);
        addSpan(accumulation, row * stride, { from, to, area: (lower - upper) * direction });
    }
    return 1 + Math.max(0, lastRow - firstRow);
}

export function fillCoverage(accumulation: Float32Array, size: RasterSize, coverage: Float32Array): void {
    const stride = size.width + ACCUMULATION_MARGIN;
    for (let row = 0; row < size.height; row++) {
        let sum = 0;
        for (let column = 0; column < size.width; column++) {
            sum += accumulation[row * stride + column]!;
            const at = row * size.width + column;
            coverage[at] = Math.max(coverage[at]!, Math.min(1, Math.abs(sum)));
        }
    }
}

export function strokeCoverage(coverage: Float32Array, size: RasterSize, segment: readonly [RasterPoint, RasterPoint], halfWidth: number): number {
    const [start, end] = segment;
    const reach = halfWidth + SOFT_EDGE_PIXELS;
    const firstColumn = Math.max(0, Math.floor(Math.min(start[0], end[0]) - reach));
    const lastColumn = Math.min(size.width - 1, Math.ceil(Math.max(start[0], end[0]) + reach));
    const firstRow = Math.max(0, Math.floor(Math.min(start[1], end[1]) - reach));
    const lastRow = Math.min(size.height - 1, Math.ceil(Math.max(start[1], end[1]) + reach));
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const lengthSquared = dx * dx + dy * dy;
    for (let row = firstRow; row <= lastRow; row++) {
        const y = row + HALF;
        for (let column = firstColumn; column <= lastColumn; column++) {
            const x = column + HALF;
            const share = lengthSquared > 0 ? clamped(((x - start[0]) * dx + (y - start[1]) * dy) / lengthSquared, 0, 1) : 0;
            const distance = length2([start[0] + share * dx - x, start[1] + share * dy - y]);
            const value = clamped(halfWidth - distance + HALF, 0, 1);
            const at = row * size.width + column;
            if (value > coverage[at]!) {
                coverage[at] = value;
            }
        }
    }
    return 1 + Math.max(0, lastRow - firstRow + 1) * Math.max(0, lastColumn - firstColumn + 1);
}

function quadraticPoints(from: RasterPoint, control: RasterPoint, to: RasterPoint): RasterPoint[] {
    const bend = length2([from[0] - 2 * control[0] + to[0], from[1] - 2 * control[1] + to[1]]);
    const pieces = clamped(Math.ceil(Math.sqrt(bend / (CURVE_ERROR_DIVISOR * CURVE_TOLERANCE_PIXELS))), 1, MOST_CURVE_PIECES);
    const points: RasterPoint[] = [];
    for (let piece = 1; piece <= pieces; piece++) {
        const share = piece / pieces;
        points.push(between2(between2(from, control, share), between2(control, to, share), share));
    }
    return points;
}

function withImpliedPoints(contour: readonly RasterPoint[], onCurve: readonly boolean[]): OutlinePoints {
    const points: RasterPoint[] = [];
    const flags: boolean[] = [];
    contour.forEach((point, index) => {
        const next = (index + 1) % contour.length;
        points.push(point);
        flags.push(onCurve[index]!);
        if (!onCurve[index] && !onCurve[next]) {
            points.push(between2(point, contour[next]!, HALF));
            flags.push(true);
        }
    });
    const start = flags.indexOf(true);
    return { points: [...points.slice(start), ...points.slice(0, start)], onCurve: [...flags.slice(start), ...flags.slice(0, start)] };
}

export function* outlinePolygon(contour: readonly TrueTypePoint[], place: (point: TrueTypePoint) => RasterPoint): Generator<RasterPoint, void> {
    if (contour.length < 2) {
        return;
    }
    const { points, onCurve } = withImpliedPoints(contour.map(place), contour.map(point => point.onCurve));
    let last = points[0]!;
    yield last;
    for (let index = 1; index <= points.length; index++) {
        const point = points[index % points.length]!;
        if (onCurve[index % points.length]) {
            last = point;
            yield last;
        } else {
            const end = points[(index + 1) % points.length]!;
            yield* quadraticPoints(last, point, end);
            last = end;
            index++;
        }
    }
}

export function pixelsOf(coverage: Float32Array, look: TextImageLook): Uint8Array {
    const pixels = new Uint8Array(coverage.length * RGBA_CHANNELS);
    const backdrop = clamped(look.backgroundOpacity, 0, 1);
    coverage.forEach((ink, at) => {
        const alpha = ink + backdrop * (1 - ink);
        const offset = at * RGBA_CHANNELS;
        for (let channel = 0; channel < ALPHA_CHANNEL; channel++) {
            const blended = alpha > 0 ? (look.color[channel]! * ink + look.background[channel]! * backdrop * (1 - ink)) / alpha : look.color[channel]!;
            pixels[offset + channel] = Math.round(blended);
        }
        pixels[offset + ALPHA_CHANNEL] = Math.round(alpha * CHANNEL_MAX);
    });
    return pixels;
}
