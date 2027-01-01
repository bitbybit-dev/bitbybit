import type { Base } from "@bitbybit-dev/base";
import { interpolated, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { between3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { TiePath } from "./cards-types";
import { CARDS } from "./cards.constants";
import type { StageTools } from "./scene-stage-types";
import type { SceneView } from "./scene-view";
import type { ScreenPoint } from "./scene-view-types";

export function tiePath(view: SceneView, [x, y]: Base.Vector2, target: ScreenPoint): TiePath {
    const top = y - CARDS.tieRoom;
    return [view.inFront(x, top), view.inFront(x, interpolated(top, target.y, CARDS.tieKnee)), view.inFront(target.x, target.y)];
}

export function drawRunner({ overlay, theme }: StageTools, [start, knee, end]: TiePath, share: number): void {
    const { tieFirst } = CARDS;
    overlay.dot(share < tieFirst ? between3(start, knee, share / tieFirst) : between3(knee, end, (share - tieFirst) / (1 - tieFirst)), CARDS.runner, theme.accent, 1);
}

export function drawAim({ overlay, theme }: StageTools, at: Base.Point3, share: number): void {
    overlay.ring(at, CARDS.aim + CARDS.aimGrowth * (1 - share), CARDS.aimLine, theme.accent, share);
    overlay.ring(at, CARDS.aim, CARDS.aimRing, theme.accent, CARDS.shimmerAlpha);
}

export class CardTie {
    last = 0;
    private share = 0;

    draw(tools: StageTools, from: Base.Vector2, target: ScreenPoint, wanted: boolean, seconds: number): void {
        const { overlay, theme, view } = tools;
        const goal = wanted ? 1 : 0;
        this.share += (goal - this.share) * Math.min(1, seconds * CARDS.tieSpeed);
        if (Math.abs(goal - this.share) > CARDS.gone) {
            tools.stir();
        }
        if (this.share <= CARDS.gone) {
            return;
        }
        const [start, knee, end] = tiePath(view, from, target);
        const ink = { color: theme.ink, alpha: CARDS.tieAlpha * this.share };
        overlay.line([start, knee], 1, ink);
        overlay.line([knee, between3(knee, end, smoothstep(this.share))], 1, ink);
        overlay.ring(end, CARDS.tieRing, 1, theme.accent, this.share);
        overlay.dot(end, CARDS.tieDot, theme.accent, this.share);
    }
}
