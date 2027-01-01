import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { between3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { KnobState } from "./control-knob-types";
import { BOLD_KNOB, QUIET_KNOB, REST_MARK } from "./control-knob.constants";
import type { StageTools } from "./scene-stage-types";
import type { StrokeOffset } from "./scene-strokes-types";
import { chevron } from "./track-look-tools";

const FOUR_WAYS: readonly StrokeOffset[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

function drawWays({ front, theme }: StageTools, at: Base.Point3, reach: number, alpha: number, ways: readonly StrokeOffset[] = FOUR_WAYS): void {
    for (const way of ways) {
        front.flat(at, chevron(way, reach, QUIET_KNOB.arrow), QUIET_KNOB.arrowLine, { color: theme.ink, alpha });
    }
}

function drawQuietKnob(tools: StageTools, at: Base.Point3, { alpha, hot, grab, ways }: KnobState): void {
    const { front, theme } = tools;
    const radius = QUIET_KNOB.radius + QUIET_KNOB.hot * hot + QUIET_KNOB.grab * grab;
    const tone = between3(theme.ink, theme.accent, clamped(grab, 0, 1));
    front.dot(at, radius + 2, theme.paper, alpha * QUIET_KNOB.paperAlpha);
    front.ring(at, radius, QUIET_KNOB.line, tone, alpha);
    front.halo(at, QUIET_KNOB.glow, theme.accent, alpha * QUIET_KNOB.glowAlpha);
    front.dot(at, QUIET_KNOB.dot, theme.accent, alpha);
    drawWays(tools, at, radius + QUIET_KNOB.arrowGap, alpha * clamped(hot, 0, 1) * QUIET_KNOB.arrowAlpha, ways);
}

function drawBoldKnob(tools: StageTools, at: Base.Point3, { alpha, hot, grab, ways }: KnobState): void {
    const { front, theme } = tools;
    const radius = BOLD_KNOB.radius + BOLD_KNOB.hot * hot + BOLD_KNOB.grab * grab;
    front.disc(at, [[radius - 1, BOLD_KNOB.shadow], [radius + BOLD_KNOB.shadowWidth, 0]], theme.shade, alpha, [0, BOLD_KNOB.shadowDrop]);
    front.halo(at, radius * 2, theme.accent, alpha * BOLD_KNOB.glowAlpha);
    front.dot(at, radius, theme.paper, alpha * BOLD_KNOB.paperAlpha);
    front.ring(at, radius, BOLD_KNOB.line, theme.accent, alpha);
    front.dot(at, BOLD_KNOB.dot, theme.accent, alpha);
    drawWays(tools, at, radius + BOLD_KNOB.arrowGap, alpha * (BOLD_KNOB.arrowAlpha + BOLD_KNOB.arrowHot * clamped(hot, 0, 1)), ways);
}

export function drawKnob(tools: StageTools, at: Base.Point3, state: KnobState): void {
    if (state.alpha > REST_MARK.faintest) {
        (tools.theme.quiet ? drawQuietKnob : drawBoldKnob)(tools, at, state);
    }
}

export function drawRestDot({ front, theme, coarse }: StageTools, at: Base.Point3, alpha: number): void {
    if (alpha <= REST_MARK.faintest) {
        return;
    }
    const grown = coarse ? REST_MARK.coarse : 1;
    front.dot(at, REST_MARK.paper * grown, theme.paper, alpha * REST_MARK.paperAlpha);
    front.dot(at, (theme.quiet ? REST_MARK.dot : REST_MARK.boldDot) * grown, theme.accent, alpha);
}

export function drawWave({ front, theme }: StageTools, at: Base.Point3, share: number, alpha: number): void {
    if (share < 1) {
        const left = 1 - share;
        front.ring(at, REST_MARK.wave + REST_MARK.waveGrowth * Math.sqrt(share), 1 + REST_MARK.waveWidth * left * theme.playfulness, theme.accent, left * alpha * (REST_MARK.waveAlpha + (1 - REST_MARK.waveAlpha) * theme.playfulness));
    }
}
