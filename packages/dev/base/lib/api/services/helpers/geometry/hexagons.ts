import type * as Inputs from "../../../inputs";
import type { HexagonEdges, HexagonStretch } from "../helper-types";
import { HEXAGON_CORNERS } from "./hexagons.constants";

export const hexagonCorners = ([x, y, z]: Inputs.Base.Point3, radius: number): Inputs.Base.Point3[] =>
    Array.from({ length: HEXAGON_CORNERS }, (_, corner) => {
        const angle = 2 * Math.PI / HEXAGON_CORNERS * corner;
        return [x + radius * Math.sin(angle), y + radius * Math.cos(angle), z];
    });

export const stretchesPastEdges = (width: number, height: number, cutWidth: number, cutHeight: number, past: HexagonEdges): HexagonStretch[] => {
    const stretches: HexagonStretch[] = [];
    if (past.top || past.bottom) {
        const isBoth = past.top && past.bottom;
        stretches.push({
            center: [0, isBoth ? height / 2 : past.top ? 0 : height, 0],
            direction: [0, past.top ? 1 : -1, 0],
            scale: height / (height - (isBoth ? cutHeight * 2 : cutHeight)),
        });
    }
    if (past.left || past.right) {
        const isBoth = past.left && past.right;
        stretches.push({
            center: [isBoth ? width / 2 : past.right ? 0 : width, 0, 0],
            direction: [1, 0, 0],
            scale: width / (width - (isBoth ? cutWidth * 2 : cutWidth)),
        });
    }
    return stretches;
};
