import type { Base } from "@bitbybit-dev/base";
import { between3, distance3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawShaft } from "./arrow-painter";
import type { PlaneArrow, PlaneFrame } from "./plane-types";
import { PLANE } from "./plane.constants";
import type { StageTools } from "./scene-stage-types";

function drawEdges({ surface, theme, view }: StageTools, { corners, open, visible, tone }: PlaneFrame): void {
    const loop = [...corners, corners[0]!];
    surface.line(loop, PLANE.halo, { color: theme.paper, alpha: PLANE.haloAlpha * visible });
    surface.line(loop, PLANE.line, { color: theme.ink, alpha: (PLANE.lineAlpha + PLANE.openAlpha * open) * visible });
    corners.forEach((corner, at) => {
        const ends = [corners.at(at - 1)!, corners[(at + 1) % corners.length]!].map((other): Base.Point3 =>
            between3(corner, other, Math.min(PLANE.bracketShare, PLANE.bracketLength * view.unitsPerPixel(corner) / distance3(corner, other))));
        surface.line([ends[0]!, corner, ends[1]!], PLANE.bracket, { color: tone, alpha: PLANE.bracketAlpha * visible });
    });
}

function drawEndOn({ front, theme }: StageTools, { from, comesNearer }: PlaneArrow, { tone, visible }: PlaneFrame): void {
    front.dot(from, PLANE.endOnRing, theme.paper, PLANE.endOnPaper * visible);
    front.ring(from, PLANE.endOnRing, PLANE.endOnLine, tone, visible);
    if (comesNearer) {
        front.dot(from, PLANE.endOnDot, tone, visible);
        return;
    }
    const reach = PLANE.endOnRing * Math.SQRT1_2;
    front.flat(from, [[-reach, -reach], [reach, reach]], PLANE.endOnLine, { color: tone, alpha: visible });
    front.flat(from, [[-reach, reach], [reach, -reach]], PLANE.endOnLine, { color: tone, alpha: visible });
}

export function drawPlane(tools: StageTools, frame: PlaneFrame): void {
    drawEdges(tools, frame);
    frame.arrows.forEach((arrow, at) => {
        if (arrow.endOn) {
            drawEndOn(tools, arrow, frame);
        } else {
            drawShaft(tools, arrow.from, arrow.tip, { tone: frame.tone, heat: frame.hot === at ? frame.heat : 0, visible: frame.visible });
        }
    });
}
