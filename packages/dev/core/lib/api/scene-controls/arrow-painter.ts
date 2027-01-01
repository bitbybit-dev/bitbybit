import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, length2, leftOf2, scale2, scale3, unit2Of } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { isSameWay } from "./arrow-stand";
import type { ArrowFrame, ArrowInk, SeenArrow } from "./arrow-types";
import { ARROW } from "./arrow.constants";
import type { StageTools } from "./scene-stage-types";
import type { StrokeOffset } from "./scene-strokes-types";
import type { SceneView } from "./scene-view";
import { chevron } from "./track-look-tools";

const UPWARDS: StrokeOffset = [0, 1];

export function seenArrow(view: SceneView, from: Base.Point3, tip: Base.Point3): SeenArrow {
    const start = view.project(from);
    const end = view.project(tip);
    const away: StrokeOffset = [end.x - start.x, start.y - end.y];
    return { way: unit2Of(away) ?? UPWARDS, pixels: length2(away) };
}

function drawGuides({ surface, theme, view }: StageTools, { from, ways, along, grab, visible, tone }: ArrowFrame): void {
    const units = view.unitsPerPixel(from);
    for (const way of ways) {
        const isOn = along !== undefined && isSameWay(way, along);
        const end = add3(from, scale3(way, (isOn ? ARROW.guideOn : ARROW.guide) * units));
        surface.line([from, end], ARROW.guideLine, { color: isOn ? tone : theme.ink, alpha: (share) => (isOn ? ARROW.guideOnAlpha : ARROW.guideAlpha) * grab * visible * (1 - share) });
    }
}

function drawWays({ front, theme }: StageTools, { tip, grab, hot, visible }: ArrowFrame, way: StrokeOffset): void {
    const alpha = clamped(hot, 0, 1) * visible;
    const side = leftOf2(way);
    front.flat(tip, chevron(way, ARROW.onwards, ARROW.chevron), ARROW.chevronLine, { color: theme.ink, alpha: ARROW.chevronAlpha * alpha });
    for (const aside of [side, scale2(side, -1)]) {
        front.flat(tip, chevron(aside, ARROW.aside, ARROW.chevron), ARROW.chevronLine, { color: theme.ink, alpha: ARROW.asideAlpha * alpha * (1 - clamped(grab, 0, 1)) });
    }
}

function drawEndOn({ front, theme }: StageTools, { tip, tone, visible }: ArrowFrame): void {
    front.dot(tip, ARROW.endOnRing + ARROW.headHalo, theme.paper, ARROW.haloAlpha * visible);
    front.ring(tip, ARROW.endOnRing, ARROW.line, tone, visible);
    front.dot(tip, ARROW.start / 2, tone, visible);
}

export function drawShaft({ front, theme, view }: StageTools, from: Base.Point3, tip: Base.Point3, { tone, heat, visible }: ArrowInk): void {
    const { way, pixels } = seenArrow(view, from, tip);
    const head = Math.min(ARROW.head, pixels * ARROW.headShare) + ARROW.hotHead * heat;
    const wide = ARROW.wide * Math.min(1, head / ARROW.head) + ARROW.hotHead * heat;
    const shaft = [from, view.offset(tip, -way[0] * head, -way[1] * head)];
    front.line(shaft, ARROW.halo, { color: theme.paper, alpha: ARROW.haloAlpha * visible });
    front.glow(shaft, ARROW.glow, { color: tone, alpha: ARROW.glowAlpha * heat * visible });
    front.line(shaft, ARROW.line + ARROW.hotLine * heat, { color: tone, alpha: visible });
    front.head(view.offset(tip, way[0] * ARROW.headHalo, way[1] * ARROW.headHalo), way, [head + 2 * ARROW.headHalo, wide + ARROW.headHalo], { color: theme.paper, alpha: ARROW.haloAlpha * visible });
    front.head(tip, way, [head, wide], { color: tone, alpha: visible });
}

export function drawArrow(tools: StageTools, frame: ArrowFrame): void {
    const { front, theme, view } = tools;
    const { from, tip, start, tone, hot, grab, visible } = frame;
    const { way, pixels } = seenArrow(view, from, tip);
    if (grab > 0) {
        drawGuides(tools, frame);
    }
    if (start) {
        front.ring(start, ARROW.ghost, 1, theme.ink, ARROW.ghostAlpha * grab * visible);
    }
    front.dot(from, ARROW.startHalo, theme.paper, ARROW.haloAlpha * visible);
    front.dot(from, ARROW.start, tone, visible);
    if (pixels < ARROW.endOn) {
        drawEndOn(tools, frame);
        return;
    }
    drawShaft(tools, from, tip, { tone, heat: clamped(Math.max(hot, grab), 0, 1), visible });
    drawWays(tools, frame, way);
}
