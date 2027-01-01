import type { Base } from "@bitbybit-dev/base";
import { interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { polar2, scale2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { ChoiceSpotState } from "./choice-types";
import { BUTTON, CHOICE, SWATCH } from "./choice.constants";
import type { StageTools } from "./scene-stage-types";
import type { StrokeOffset } from "./scene-strokes-types";
import type { SceneRgb } from "./scene-style-types";
import { rowsAround, scaledRows } from "./track-look-tools";

const drawSlash = ({ overlay, theme }: StageTools, at: Base.Point3, radius: number, alpha: number): void => {
    const reach = radius * SWATCH.slash;
    overlay.flat(at, [[-reach, -reach], [reach, reach]], SWATCH.slashLine, { color: theme.ink, alpha });
};

function drawQuietSwatch({ overlay, theme }: StageTools, color: SceneRgb, { at, out, hot, chosen, locked }: ChoiceSpotState): number {
    const radius = (SWATCH.quiet + SWATCH.quietHot * hot) * interpolated(SWATCH.smallQuiet, 1, out);
    overlay.dot(at, radius + SWATCH.quietPaper, theme.paper, out * SWATCH.quietPaperAlpha);
    overlay.dot(at, radius, color, out * (locked ? SWATCH.locked : 1));
    overlay.ring(at, radius, SWATCH.quietRim, theme.ink, out * SWATCH.quietRimAlpha);
    const mark = chosen ? 1 : hot * SWATCH.quietHotAlpha;
    if (mark > 0) {
        overlay.ring(at, radius + SWATCH.quietChosen, SWATCH.quietLine, chosen ? theme.accent : theme.ink, out * mark);
    }
    return radius;
}

function drawBoldSwatch({ overlay, theme }: StageTools, color: SceneRgb, { at, out, hot, chosen, locked }: ChoiceSpotState): number {
    const radius = SWATCH.bold * (1 + SWATCH.boldHot * hot) * interpolated(SWATCH.small, 1, out);
    overlay.disc(at, rowsAround(SWATCH.shadow, radius), theme.shade, out, [0, SWATCH.shadowDrop]);
    overlay.dot(at, radius, color, out * (locked ? SWATCH.locked : 1));
    overlay.disc(at, scaledRows(SWATCH.round, radius), theme.shade, out);
    overlay.disc(at, scaledRows(SWATCH.shine, radius), theme.white, out * SWATCH.shineAlpha, scale2([...SWATCH.shineAside], radius));
    overlay.ring(at, radius, 1, theme.white, out * SWATCH.rimAlpha);
    if (chosen || hot > 0) {
        overlay.ring(at, radius + SWATCH.chosen, chosen ? SWATCH.chosenLine : SWATCH.hotLine, theme.accent, out * (chosen ? 1 : hot));
    }
    return radius;
}

export function drawSwatch(tools: StageTools, color: SceneRgb, state: ChoiceSpotState): void {
    if (state.out <= CHOICE.faintest) {
        return;
    }
    const radius = (tools.theme.quiet ? drawQuietSwatch : drawBoldSwatch)(tools, color, state);
    if (state.locked) {
        drawSlash(tools, state.at, radius, state.out);
    }
}

export function drawSwatchRing({ overlay, theme }: StageTools, center: Base.Point3, radius: number, alpha: number, closes: boolean): void {
    overlay.disc(center, rowsAround(SWATCH.band, radius), theme.paper, alpha * (theme.quiet ? SWATCH.bandQuiet : 1));
    overlay.ring(center, radius * alpha, 1, theme.ink, alpha * SWATCH.thread);
    if (!closes) {
        overlay.dot(center, CHOICE.centerDot, theme.accent, alpha);
    }
}

export function drawRestSwatch({ front, theme }: StageTools, at: Base.Point3, color: SceneRgb, alpha: number): void {
    front.dot(at, SWATCH.restPaper, theme.paper, alpha * SWATCH.quietPaperAlpha);
    front.dot(at, SWATCH.rest, color, alpha);
    front.ring(at, SWATCH.restPaper, SWATCH.quietLine, theme.ink, alpha);
}

export function drawStepButton({ overlay, theme }: StageTools, more: boolean, { at, out, hot, locked }: ChoiceSpotState): void {
    const alpha = out * (locked ? SWATCH.locked : 1);
    const radius = BUTTON.radius + BUTTON.hot * hot;
    const { sign, signLine } = BUTTON;
    overlay.dot(at, radius, theme.paper, alpha * BUTTON.paperAlpha);
    overlay.halo(at, BUTTON.halo, theme.accent, alpha * hot * BUTTON.haloAlpha);
    overlay.ring(at, radius, theme.quiet ? BUTTON.line : BUTTON.boldLine, hot > 1 / 2 ? theme.accent : theme.ink, alpha);
    overlay.flat(at, [[-sign, 0], [sign, 0]], signLine, { color: theme.ink, alpha });
    if (more) {
        overlay.flat(at, [[0, -sign], [0, sign]], signLine, { color: theme.ink, alpha });
    }
}

const switchOutline = (radius: number): StrokeOffset[] => {
    const halves = ([1, -1] as const).flatMap((side) => Array.from({ length: BUTTON.switchSteps + 1 }, (_, index): StrokeOffset => {
        const [x, y] = polar2(radius, side * (index / BUTTON.switchSteps - 1 / 2) * Math.PI + (side < 0 ? Math.PI : 0));
        return [x + side * BUTTON.switchHalf, side < 0 ? -y : y];
    }));
    return [...halves, halves[0]!];
};

export function drawSwitch({ overlay, theme }: StageTools, share: number, { at, out, hot, locked }: ChoiceSpotState): void {
    const alpha = out * (locked ? SWATCH.locked : 1);
    const color = share > 1 / 2 ? theme.accent : theme.ink;
    overlay.disc(at, scaledRows(BUTTON.switchPaperRows, BUTTON.switchPaper), theme.paper, alpha);
    overlay.flat(at, switchOutline(BUTTON.switchRadius + hot), theme.quiet ? BUTTON.line : BUTTON.boldLine, { color, alpha: alpha * interpolated(BUTTON.offAlpha, 1, share) });
    overlay.dot(at, BUTTON.knob, color, alpha, [interpolated(-BUTTON.switchHalf, BUTTON.switchHalf, share), 0]);
}
