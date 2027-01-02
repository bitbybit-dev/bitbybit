import type { Base } from "@bitbybit-dev/base";
import { fractionOf, interpolated, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import type { ScenePartOptions } from "./scene-controls-types";
import type { PartRecord } from "./scene-parts-types";
import { BOLD_MARKER, PARTS, QUIET_MARKER } from "./scene-parts.constants";
import type { StageTools } from "./scene-stage-types";

const titleOf = ({ title }: ScenePartOptions, tools: StageTools): string | undefined => (typeof title === "function" ? tools.ask(title) : title);

function drawQuietMarker({ front, theme, time, lively }: StageTools, at: Base.Point3, found: boolean, hot: number, alpha: number, order: number): void {
    const pulse = lively ? fractionOf(time * QUIET_MARKER.pulseSpeed + order * QUIET_MARKER.pulseGap) : QUIET_MARKER.pulseStill;
    if (!found) {
        front.ring(at, QUIET_MARKER.pulse + pulse * QUIET_MARKER.pulseGrowth, 1, theme.ink, alpha * (1 - pulse) * QUIET_MARKER.pulseAlpha);
    }
    front.dot(at, QUIET_MARKER.paper + QUIET_MARKER.hot * hot, theme.paper, alpha * QUIET_MARKER.paperAlpha);
    front.ring(at, QUIET_MARKER.ring + QUIET_MARKER.hot * hot, 1, theme.ink, alpha * QUIET_MARKER.ringAlpha);
    front.dot(at, QUIET_MARKER.dot + QUIET_MARKER.dotHot * hot, theme.accent, alpha);
    front.flat(at, [[0, QUIET_MARKER.stemStart], [0, QUIET_MARKER.stemEnd]], 1, { color: theme.ink, alpha: QUIET_MARKER.stemAlpha * smoothstep(hot) * alpha });
}

function drawBoldMarker({ front, theme, time, lively }: StageTools, at: Base.Point3, found: boolean, hot: number, alpha: number, order: number): void {
    const speed = found ? BOLD_MARKER.pulseSpeedFound : BOLD_MARKER.pulseSpeed;
    const pulse = lively ? fractionOf(time * speed + order * BOLD_MARKER.pulseGap) : BOLD_MARKER.pulseStill;
    const growth = found ? BOLD_MARKER.pulseGrowthFound : BOLD_MARKER.pulseGrowth;
    const disc = BOLD_MARKER.disc + BOLD_MARKER.hot * hot;
    front.ring(at, BOLD_MARKER.pulse + pulse * growth, BOLD_MARKER.pulseWidth, theme.accent, alpha * (1 - pulse) * (found ? BOLD_MARKER.pulseAlphaFound : BOLD_MARKER.pulseAlpha));
    front.disc(at, BOLD_MARKER.shadow, theme.shade, alpha * BOLD_MARKER.shadowAlpha);
    front.dot(at, disc, theme.paper, alpha * BOLD_MARKER.discAlpha);
    front.ring(at, disc, BOLD_MARKER.ring, found ? theme.accent : theme.ink, alpha);
    if (found) {
        front.dot(at, BOLD_MARKER.found, theme.accent, alpha);
        return;
    }
    const { sign, signLine } = BOLD_MARKER;
    front.flat(at, [[-sign, 0], [sign, 0]], signLine, { color: theme.ink, alpha });
    front.flat(at, [[0, -sign], [0, sign]], signLine, { color: theme.ink, alpha });
}

export function drawPartMarker(tools: StageTools, record: PartRecord, alpha: number, order: number): void {
    const { marker, glow, label, options, found } = record;
    const hot = glow.value;
    if (!marker || alpha <= PARTS.faintest) {
        label.hide();
        return;
    }
    const { theme, print } = tools;
    if (options.marker !== false) {
        const draw = theme.quiet ? drawQuietMarker : drawBoldMarker;
        draw(tools, marker, found, hot, alpha, order);
    }
    const title = smoothstep(hot) > PARTS.faintest ? titleOf(options, tools) : undefined;
    if (title === undefined) {
        label.hide();
        return;
    }
    label.write(theme, print, { main: title, note: options.note && tools.ask(options.note), lit: true });
    label.draw(marker, { x: 0, y: theme.quiet ? PARTS.labelQuiet : PARTS.label, alpha: smoothstep(hot) * alpha, scale: theme.quiet ? 1 : interpolated(PARTS.labelSmall, 1, hot), order: PARTS.labelOrder });
}

export function drawCloseSign({ overlay, theme, view }: StageTools, [x, y]: Base.Vector2, alpha: number): void {
    const at = view.inFront(x, y);
    const { cross, crossLine } = PARTS;
    overlay.dot(at, PARTS.crossPlate, theme.paper, alpha * (theme.quiet ? PARTS.crossPaperQuiet : PARTS.crossPaper));
    if (!theme.quiet) {
        overlay.ring(at, PARTS.crossPlate, PARTS.crossRing, theme.ink, alpha * PARTS.crossRingAlpha);
    }
    overlay.flat(at, [[-cross, -cross], [cross, cross]], crossLine, { color: theme.ink, alpha });
    overlay.flat(at, [[-cross, cross], [cross, -cross]], crossLine, { color: theme.ink, alpha });
}
