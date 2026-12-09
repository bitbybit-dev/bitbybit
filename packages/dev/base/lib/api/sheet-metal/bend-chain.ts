import type * as Inputs from "../inputs";
import { InputError } from "../kernel-calls/errors";
import { radiansOf } from "../services/helpers/geometry/scalars";
import { add2, rotated2, scale2, subtract2 } from "../services/helpers/geometry/vectors";
import type { ChainLink, ChainWalk, FlangeSectionBend } from "./sheet-metal-types";
import { LEG_TOLERANCE, MOST_BEND_SEGMENTS } from "./sheet-metal.constants";

function turnedAbout(point: Inputs.Base.Point2, centre: Inputs.Base.Point2, turn: number): Inputs.Base.Point2 {
    return add2(centre, rotated2(subtract2(point, centre), turn));
}

export function requireBendSegments(bendSegments: number): void {
    if (!(Number.isInteger(bendSegments) && bendSegments >= 1 && bendSegments <= MOST_BEND_SEGMENTS)) {
        throw new InputError(`\`bendSegments\` is not a whole number from 1 to ${String(MOST_BEND_SEGMENTS)}.`, "bendSegments");
    }
}

export function straightRun(length: number): number {
    return length > LEG_TOLERANCE ? length : 0;
}

export function walkedChain(links: readonly ChainLink[], start: number, thickness: number, bendSegments: number): ChainWalk {
    let point: Inputs.Base.Point2 = [start, 0];
    let along: Inputs.Base.Vector2 = [1, 0];
    let normal: Inputs.Base.Vector2 = [0, -1];
    const inside: Inputs.Base.Point2[] = [point];
    const outside: Inputs.Base.Point2[] = [add2(point, scale2(normal, thickness))];
    const bends: FlangeSectionBend[] = [];
    links.forEach(link => {
        const centre = link.isUp ? subtract2(point, scale2(normal, link.innerRadius)) : add2(point, scale2(normal, thickness + link.innerRadius));
        const turn = radiansOf(link.isUp ? link.angle : -link.angle);
        const outer = add2(point, scale2(normal, thickness));
        for (let step = 1; step <= bendSegments; step++) {
            inside.push(turnedAbout(point, centre, turn * step / bendSegments));
            outside.push(turnedAbout(outer, centre, turn * step / bendSegments));
        }
        point = turnedAbout(point, centre, turn);
        along = rotated2(along, turn);
        normal = rotated2(normal, turn);
        bends.push({ centre, innerRadius: link.innerRadius, angle: link.angle, direction: link.isUp ? "up" : "down" });
        if (link.run > 0) {
            point = add2(point, scale2(along, link.run));
            inside.push(point);
            outside.push(add2(point, scale2(normal, thickness)));
        }
    });
    return { inside, outside, bends, end: { origin: point, along, normal } };
}
