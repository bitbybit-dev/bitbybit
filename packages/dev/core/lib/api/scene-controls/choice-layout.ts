import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { polar2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { ChoiceForm, ChoiceLayout } from "./choice-types";
import { CHOICE } from "./choice.constants";
import type { SceneCameraPose } from "./scene-host-types";
import type { SceneChoiceLayout } from "./scene-kinds-types";
import type { SceneValueInfo } from "./scene-values-types";

export function choiceFormOf({ value, options }: SceneValueInfo): ChoiceForm | undefined {
    if (options) {
        return options.some(({ color }) => color !== undefined) ? "swatches" : "names";
    }
    return typeof value === "boolean" ? "switch" : typeof value === "number" ? "steps" : undefined;
}

const NO_SPOT: Base.Vector2 = [0, 0];
const LEAST_CELLS = 2;

function ringOf(count: number, quiet: boolean): ChoiceLayout {
    const spacing = count >= CHOICE.tightFrom ? CHOICE.tight : quiet ? CHOICE.spacing : CHOICE.spacingBold;
    const radius = Math.max(quiet ? CHOICE.ringLeast : CHOICE.ringLeastBold, count * spacing / (2 * Math.PI));
    const reach = radius + spacing / 2;
    return { spots: Array.from({ length: count }, (_, index) => polar2(radius, Math.PI / 2 - index / count * 2 * Math.PI)), reach: [reach, reach], radius, closeSpot: NO_SPOT, perPage: count };
}

function gridOf(count: number, columns: number, [across, down]: Base.Vector2, width: number): ChoiceLayout {
    const rows = Math.ceil(count / columns);
    const spots = Array.from({ length: count }, (_, index): Base.Vector2 => {
        const row = Math.floor(index / columns);
        const inRow = Math.min(columns, count - row * columns);
        return [(index % columns - (inRow - 1) / 2) * across, ((rows - 1) / 2 - row) * down];
    });
    const reach: Base.Vector2 = [columns * across / 2, rows * down / 2];
    const beside = reach[0] + CHOICE.closeRoom;
    const closeSpot: Base.Vector2 = 2 * (beside + CHOICE.edge) <= width ? [beside, reach[1] - down / 2] : [reach[0] - CHOICE.edge, reach[1] + CHOICE.labelLift];
    return { spots, reach, radius: 0, closeSpot, perPage: count };
}

function gridWithin(count: number, wanted: number, [widest, tightest]: readonly [Base.Vector2, Base.Vector2], { width, height }: SceneCameraPose): ChoiceLayout {
    const [across, down] = [width - 2 * CHOICE.edge, height - CHOICE.labelRoom - CHOICE.edge];
    const fitting = ([cellWidth, cellHeight]: Base.Vector2): Base.Vector2 => [clamped(Math.floor(across / cellWidth), 1, wanted), Math.max(1, Math.floor(down / cellHeight))];
    const fits = ([columns, rows]: Base.Vector2): boolean => columns * rows >= count;
    const roomy = fitting(widest);
    const [columns, rows] = fits(roomy) ? roomy : fitting(tightest);
    const cells = Math.max(LEAST_CELLS, columns * rows);
    const used = Math.min(count, cells);
    const cell: Base.Vector2 = [Math.min(widest[0], across / columns), clamped(down / Math.ceil(used / columns), tightest[1], widest[1])];
    return { ...gridOf(used, columns, cell, width), perPage: count > cells ? cells - 1 : count };
}

export function choiceLayoutOf(form: ChoiceForm, { value, options = [] }: SceneValueInfo, layout: SceneChoiceLayout, pose: SceneCameraPose, quiet: boolean): ChoiceLayout {
    const { width, height } = pose;
    const count = options.length;
    if (form === "swatches") {
        const spacing = quiet ? CHOICE.spacing : CHOICE.spacingBold;
        const ring = ringOf(count, quiet);
        const fits = 2 * (ring.radius + spacing / 2 + CHOICE.edge) <= width && 2 * ring.reach[1] + CHOICE.labelRoom + CHOICE.edge <= height;
        return layout === "ring" && fits ? ring : gridWithin(count, count, [[spacing, spacing], [CHOICE.tight, CHOICE.tight]], pose);
    }
    if (form === "names") {
        const line = options.some(({ note }) => note !== undefined) ? CHOICE.nameLineNoted : CHOICE.nameLine;
        const rows = Math.max(1, Math.floor(height * CHOICE.namesShare / line));
        return gridWithin(count, Math.max(1, Math.ceil(count / rows)), [[2 * CHOICE.nameReach, line], [2 * CHOICE.nameReachLeast, line]], pose);
    }
    const reach = typeof value === "number" ? CHOICE.stepsReach : CHOICE.switchReach;
    const spots: Base.Vector2[] = typeof value === "number" ? [[-reach, 0], [reach, 0]] : [NO_SPOT];
    return { spots, reach: [reach + CHOICE.closeRoom, CHOICE.switchReach], radius: 0, closeSpot: [reach + CHOICE.closeGap + CHOICE.closeRoom, 0], perPage: spots.length };
}
