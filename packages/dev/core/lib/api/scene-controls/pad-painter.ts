import type { Base } from "@bitbybit-dev/base";
import { clamped, shortestAngle, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, between2, between3, length2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawKnob, drawRestDot } from "./control-knob";
import { padLine } from "./pad-area";
import type { PadAxis, PadFrame } from "./pad-types";
import { PAD, SURFACE } from "./pad.constants";
import { onGrid, spanOf } from "./scene-numbers";
import type { NumberScale } from "./scene-numbers-types";
import type { StageTools } from "./scene-stage-types";
import { tickMultiple } from "./track-painter";

const zeroOf = ({ min, max }: NumberScale): number => clamped(0, min, max);

export function padSpan({ scales, numbers }: PadFrame, axis: PadAxis): [start: Base.Vector2, end: Base.Vector2] {
    const zero = zeroOf(scales[axis]);
    return [axis === 0 ? [zero, numbers[1]] : [numbers[0], zero], numbers];
}

function drawFrame({ surface, theme }: StageTools, { area, scales }: PadFrame, alpha: number): void {
    const [first, second] = scales;
    const { closed } = area;
    const corners: readonly Base.Vector2[] = [[first.min, second.min], [first.max, second.min], [first.max, second.max], [first.min, second.max]];
    corners.forEach((corner, index) => {
        if (closed[index % 2 === 0 ? 1 : 0]) {
            return;
        }
        const next = corners[(index + 1) % corners.length]!;
        const whole = !theme.quiet || closed[index % 2];
        const sides: readonly (readonly [Base.Vector2, Base.Vector2])[] = whole ? [[corner, next]] : [[corner, between2(corner, next, PAD.frameCorner)], [between2(next, corner, PAD.frameCorner), next]];
        for (const [start, end] of sides) {
            const side = padLine(area, start, end, whole ? undefined : SURFACE.cornerPieces);
            surface.line(side, PAD.halo, { color: theme.paper, alpha: PAD.haloAlpha * alpha });
            surface.line(side, PAD.frame, { color: theme.ink, alpha: PAD.frameAlpha * alpha });
        }
    });
}

function drawSpans({ surface, theme }: StageTools, frame: PadFrame, alpha: number): void {
    const { area, scales, numbers, grab } = frame;
    for (const axis of [0, 1] as const) {
        const [start, end] = padSpan(frame, axis);
        const farEnd: Base.Vector2 = axis === 0 ? [scales[0].max, numbers[1]] : [numbers[0], scales[1].max];
        const span = padLine(area, start, end);
        surface.line(padLine(area, end, farEnd), 1, { color: theme.ink, alpha: PAD.farAlpha * alpha });
        surface.line(span, PAD.halo, { color: theme.paper, alpha: PAD.haloAlpha * alpha });
        surface.line(span, PAD.line, { color: between3(theme.ink, theme.accent, clamped(grab, 0, 1)), alpha });
    }
}

function drawGrid({ surface, theme, view }: StageTools, { area, scales, numbers }: PadFrame, alpha: number): void {
    const units = area.unitsAt(numbers);
    const unitsPerPixel = view.unitsPerPixel(area.pointAt(numbers));
    const steps = scales.map(({ step, min, max }, axis) => {
        const least = step > 0 ? step : (max - min) / PAD.gridRoom;
        return least * tickMultiple(Math.max(units[axis]! / unitsPerPixel, PAD.leastPixels) * least, PAD.gridRoom);
    });
    for (let along = -PAD.gridReach; along <= PAD.gridReach; along++) {
        for (let across = -PAD.gridReach; across <= PAD.gridReach; across++) {
            const share = 1 - length2([along, across]) / (PAD.gridReach + 1);
            const at = [along, across].map((count, axis) => onGrid(numbers[axis as PadAxis], scales[axis as PadAxis]) + count * steps[axis]!) as Base.Vector2;
            if (share > 0 && at.every((number, axis) => area.closed[axis] || (number >= scales[axis]!.min && number <= scales[axis]!.max))) {
                surface.dot(area.pointAt(at), PAD.gridDot, theme.ink, alpha * share * PAD.gridAlpha);
            }
        }
    }
}

export function drawPad(tools: StageTools, frame: PadFrame): void {
    const { front, theme, view } = tools;
    const { area, scales, numbers, start, open, hot, grab, visible, marks } = frame;
    const at = area.pointAt(numbers);
    const awake = smoothstep(open) * visible;
    const rest = (1 - clamped(open, 0, 1)) * visible;
    if (rest > 0) {
        const reach = PAD.cross * view.unitsPerPixel(at);
        for (const way of area.waysAt(numbers)) {
            const stroke = [add3(at, scale3(way, -reach)), add3(at, scale3(way, reach))];
            front.line(stroke, PAD.halo, { color: theme.paper, alpha: PAD.haloAlpha * rest });
            front.line(stroke, PAD.crossLine, { color: theme.ink, alpha: PAD.crossAlpha * rest });
        }
        drawRestDot(tools, at, rest);
    }
    if (awake > 0) {
        drawFrame(tools, frame, awake);
        for (const mark of marks) {
            front.ring(area.pointAt([mark.value[0], mark.value[1]]), PAD.mark, PAD.markLine, theme.ink, PAD.markAlpha * awake);
        }
    }
    if (awake > 0 || frame.dimension) {
        drawSpans(tools, frame, frame.dimension ? visible : awake);
    }
    if (grab > 0) {
        drawGrid(tools, frame, clamped(grab, 0, 1) * visible);
        front.ring(area.pointAt(start), PAD.ghost, 1, theme.ink, PAD.ghostAlpha * grab * visible);
        const nearStart = numbers.map((number, axis) => (area.closed[axis] ? shortestAngle(number, start[axis]!, spanOf(scales[axis]!)) : start[axis]!)) as Base.Vector2;
        tools.surface.line(padLine(area, nearStart, numbers), 1, { color: theme.ink, alpha: PAD.ghostAlpha * grab * visible });
    }
    drawKnob(tools, at, { alpha: awake, hot, grab });
}
