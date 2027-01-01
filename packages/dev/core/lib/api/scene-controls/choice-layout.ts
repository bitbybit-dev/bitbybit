import type { Base } from "@bitbybit-dev/base";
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

function ringOf(count: number, quiet: boolean): ChoiceLayout {
    const spacing = count >= CHOICE.tightFrom ? CHOICE.tight : quiet ? CHOICE.spacing : CHOICE.spacingBold;
    const radius = Math.max(quiet ? CHOICE.ringLeast : CHOICE.ringLeastBold, count * spacing / (2 * Math.PI));
    const reach = radius + spacing / 2;
    return { spots: Array.from({ length: count }, (_, index) => polar2(radius, Math.PI / 2 - index / count * 2 * Math.PI)), reach: [reach, reach], radius, closeSpot: NO_SPOT };
}

function gridOf(count: number, columns: number, [across, down]: Base.Vector2): ChoiceLayout {
    const rows = Math.ceil(count / columns);
    const spots = Array.from({ length: count }, (_, index): Base.Vector2 => {
        const row = Math.floor(index / columns);
        const inRow = Math.min(columns, count - row * columns);
        return [(index % columns - (inRow - 1) / 2) * across, ((rows - 1) / 2 - row) * down];
    });
    const reach: Base.Vector2 = [columns * across / 2, rows * down / 2];
    return { spots, reach, radius: 0, closeSpot: [reach[0] + CHOICE.closeRoom, reach[1] - down / 2] };
}

export function choiceLayoutOf(form: ChoiceForm, { value, options = [] }: SceneValueInfo, layout: SceneChoiceLayout, { width, height }: SceneCameraPose, quiet: boolean): ChoiceLayout {
    const count = options.length;
    if (form === "swatches") {
        const spacing = quiet ? CHOICE.spacing : CHOICE.spacingBold;
        const columns = Math.max(1, Math.min(count, Math.floor((width - 2 * CHOICE.edge) / spacing)));
        const ring = ringOf(count, quiet);
        const fits = 2 * (ring.radius + spacing / 2 + CHOICE.edge) <= width && 2 * ring.reach[1] + CHOICE.labelRoom + CHOICE.edge <= height;
        return layout === "ring" && fits ? ring : gridOf(count, columns, [spacing, spacing]);
    }
    if (form === "names") {
        const line = options.some(({ note }) => note !== undefined) ? CHOICE.nameLineNoted : CHOICE.nameLine;
        const rows = Math.max(1, Math.floor(height * CHOICE.namesShare / line));
        return gridOf(count, Math.max(1, Math.ceil(count / rows)), [2 * CHOICE.nameReach, line]);
    }
    const reach = typeof value === "number" ? CHOICE.stepsReach : CHOICE.switchReach;
    return { spots: typeof value === "number" ? [[-reach, 0], [reach, 0]] : [NO_SPOT], reach: [reach + CHOICE.closeRoom, CHOICE.switchReach], radius: 0, closeSpot: [reach + CHOICE.closeGap + CHOICE.closeRoom, 0] };
}
