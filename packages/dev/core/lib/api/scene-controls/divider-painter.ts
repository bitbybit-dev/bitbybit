import type { Base } from "@bitbybit-dev/base";
import { clamped, fractionOf, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { drawRestDot } from "./control-knob";
import type { DividerFrame } from "./divider-types";
import { DIVIDER } from "./divider.constants";
import type { StageTools } from "./scene-stage-types";
import type { SceneStrokes } from "./scene-strokes";
import type { StrokeInk } from "./scene-strokes-types";

const drawPlus = (strokes: SceneStrokes, at: Base.Point3, size: number, width: number, ink: StrokeInk): void => {
    strokes.flat(at, [[-size, 0], [size, 0]], width, ink);
    strokes.flat(at, [[0, -size], [0, size]], width, ink);
};

function drawCut({ surface, front: near, theme }: StageTools, { front, open, grab, visible, hot, leaving }: DividerFrame, share: number, index: number): void {
    const isHot = hot === index;
    const color = leaving === index ? theme.warning : isHot || !theme.dark ? theme.accent : theme.ink;
    const alpha = smoothstep(open) * visible;
    const reach = DIVIDER.reach * smoothstep(open);
    const path = [front.pointAt(DIVIDER.middle - reach, share), front.pointAt(DIVIDER.middle + reach, share)];
    const middle = front.pointAt(DIVIDER.middle, share);
    const notch = (isHot ? DIVIDER.notchHot : DIVIDER.notch) + DIVIDER.notchGrab * grab;
    surface.line(path, DIVIDER.halo, { color: theme.paper, alpha: DIVIDER.haloAlpha * alpha });
    surface.glow(path, DIVIDER.glow, { color, alpha: DIVIDER.glowAlpha * alpha });
    surface.line(path, isHot ? DIVIDER.lineHot : DIVIDER.line, { color, alpha: alpha * (isHot ? 1 : DIVIDER.quietAlpha) });
    near.flat(middle, [[0, -notch], [0, notch]], DIVIDER.notchHalo, { color: theme.paper, alpha: DIVIDER.notchPaper * alpha });
    near.flat(middle, [[0, -notch], [0, notch]], DIVIDER.notchLine, { color, alpha });
}

function drawAim({ surface, front: near, theme, time, lively }: StageTools, { front, visible, open }: DividerFrame, [side, share]: Base.Vector2): void {
    const alpha = smoothstep(open) * visible;
    const spill = lively ? fractionOf(time * DIVIDER.dashSpeed) : 0;
    for (let index = -1; index < DIVIDER.dashes; index++) {
        const start = clamped((index + spill) / DIVIDER.dashes, 0, 1);
        const end = clamped((index + spill + DIVIDER.dashShare) / DIVIDER.dashes, 0, 1);
        if (end > start) {
            surface.line([front.pointAt(start, share), front.pointAt(end, share)], DIVIDER.dash, { color: theme.accent, alpha });
        }
    }
    const at = front.pointAt(side, share);
    near.halo(at, DIVIDER.addHalo, theme.accent, DIVIDER.glowAlpha * alpha);
    near.dot(at, DIVIDER.addRadius, theme.accent, alpha);
    drawPlus(near, at, DIVIDER.addSign, DIVIDER.addLine, { color: theme.dark ? theme.paper : theme.white, alpha });
}

function drawFlash({ surface, theme }: StageTools, { front, flash }: DividerFrame): void {
    const [share, time] = flash;
    if (time < 1) {
        const reach = DIVIDER.reach * smoothstep(time * 2);
        const path = [front.pointAt(DIVIDER.middle - reach, share), front.pointAt(DIVIDER.middle + reach, share)];
        surface.glow(path, DIVIDER.flashGlow * (1 - time) + DIVIDER.flashLeast, { color: theme.accent, alpha: 1 - time });
        surface.line(path, DIVIDER.flashLine, { color: theme.dark ? theme.ink : theme.accent, alpha: 1 - time });
    }
}

export function drawDividers(tools: StageTools, frame: DividerFrame, resting: number): void {
    const { front, shares, open, visible, openBays, aim } = frame;
    drawRestDot(tools, front.pointAt(DIVIDER.middle, DIVIDER.middle), resting);
    drawFlash(tools, frame);
    if (open <= DIVIDER.faintest) {
        return;
    }
    shares.forEach((share, index) => { drawCut(tools, frame, share, index); });
    const { front: near, theme } = tools;
    const alpha = smoothstep(open) * visible;
    const edges = [0, ...shares, 1];
    for (const bay of openBays) {
        const at = front.pointAt(DIVIDER.middle, (edges[bay]! + edges[bay + 1]!) / 2);
        near.dot(at, DIVIDER.plusPaper, theme.paper, DIVIDER.plusPaperAlpha * alpha);
        drawPlus(near, at, DIVIDER.plus, DIVIDER.plusLine, { color: theme.ink, alpha: DIVIDER.plusAlpha * alpha });
    }
    if (aim) {
        drawAim(tools, frame, aim);
    }
}
