import type { Base } from "@bitbybit-dev/base";
import { clamped, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { between3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawKnob } from "./control-knob";
import type { StageTools } from "./scene-stage-types";
import type { ShapeFrame } from "./shape-types";
import { SHAPE } from "./shape.constants";

function drawLines({ surface, theme }: StageTools, { lines, cage, grab }: ShapeFrame, alpha: number): void {
    const color = between3(theme.ink, theme.accent, clamped(grab, 0, 1));
    surface.line(cage, 1, { color: theme.ink, alpha: SHAPE.cageAlpha * alpha });
    for (const line of lines) {
        surface.line(line, SHAPE.halo, { color: theme.paper, alpha: SHAPE.haloAlpha * alpha });
        surface.line(line, SHAPE.line, { color, alpha: SHAPE.lineAlpha * alpha });
    }
}

function drawGrip({ surface, front, theme }: StageTools, { points, grip, grab }: ShapeFrame, alpha: number): void {
    if (!grip) {
        return;
    }
    const { index, start, travels } = grip;
    for (const travel of travels) {
        surface.line(travel, SHAPE.travel, { color: theme.ink, alpha: SHAPE.farAlpha * alpha });
    }
    if (start && grab > 0) {
        const shown = SHAPE.ghostAlpha * clamped(grab, 0, 1) * alpha;
        front.ring(start, SHAPE.ghost, 1, theme.ink, shown);
        surface.line([start, points[index]!], 1, { color: theme.accent, alpha: shown });
    }
}

function drawPoint(tools: StageTools, point: Base.Point3, alpha: number): void {
    const { front, theme, coarse } = tools;
    const radius = coarse ? SHAPE.pointCoarse : SHAPE.point;
    front.dot(point, radius + SHAPE.paper, theme.paper, SHAPE.paperAlpha * alpha);
    front.ring(point, radius, SHAPE.pointLine, theme.ink, alpha);
}

function drawResting({ front, theme }: StageTools, point: Base.Point3, alpha: number): void {
    front.dot(point, SHAPE.restPaper, theme.paper, SHAPE.paperAlpha * alpha);
    front.dot(point, SHAPE.rest, theme.accent, SHAPE.restAlpha * alpha);
}

export function drawShape(tools: StageTools, frame: ShapeFrame): void {
    const { points, lights, grip, open, hot, grab, visible } = frame;
    const awake = smoothstep(open) * visible;
    const rest = (1 - clamped(open, 0, 1)) * visible;
    if (awake > 0) {
        drawLines(tools, frame, awake);
        drawGrip(tools, frame, awake);
    }
    points.forEach((point, index) => {
        const light = clamped(lights[index]!, 0, 1);
        if (rest > 0) {
            drawResting(tools, point, rest);
        }
        if (awake > 0) {
            drawPoint(tools, point, awake * (1 - light));
            drawKnob(tools, point, { alpha: awake * light, hot, grab, ways: grip?.index === index ? grip.ways : undefined });
        }
    });
}
