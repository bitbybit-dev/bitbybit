import { BaseBitByBit } from "@bitbybit-dev/base";
import type { CollisionColors, CollisionLabelStyle } from "./draw-collisions-types";
import { contrastColor } from "./draw-appearance";
import { LABEL_GAP_SHARE, NEAR_WIDTH_SHARE } from "./draw-collisions.constants";
import type { MarkerLineGroup, MechanismLineWidths } from "./draw-markers-types";
import type { CollisionStyle, ShapeToDraw } from "./draw-mechanism-types";
import * as Inputs from "./inputs";

type Report = Inputs.Simulation.CollisionReport;

const { point } = new BaseBitByBit();

const colorOf = ({ touching }: Pick<Inputs.Simulation.NearBodies, "touching">, { colorTouching, colorNear }: CollisionColors): string => (touching ? colorTouching : colorNear);

export const warnedShapes = ({ bodies }: Report, style: CollisionStyle): ShapeToDraw[] => (style.drawBodies ? bodies.map((body): ShapeToDraw => {
    const color = colorOf(body, style);
    return { key: JSON.stringify([body.name]), link: undefined, matrix: body.matrix, shape: body.shape, colorLinks: color, tint: { color, opacity: style.opacity } };
}) : []);

export const nearLines = ({ pairs, linkLength }: Report, style: CollisionStyle, own: MechanismLineWidths): MarkerLineGroup[] => {
    const lines = style.drawLines ? pairs.flatMap(pair => {
        const { touching, outline, point1, point2 } = pair;
        const drawn = touching ? outline : [{ start: point1, end: point2 }];
        const color = colorOf(pair, style);
        return drawn.map(({ start, end }) => ({ points: [start, end], color: style.drawBodies ? contrastColor(color, 1) : color }));
    }) : [];
    const width = style.lineWidth ?? own.markWidth * NEAR_WIDTH_SHARE * (own.followsLinkLength ? linkLength : 1);
    return lines.length === 0 ? [] : [{ name: "near", polylines: lines.map(({ points }) => ({ points })), colours: lines.map(({ color }) => color), width, isOver: true }];
};

export const nearLabels = ({ pairs, linkLength }: Report, style: CollisionLabelStyle): Inputs.Tag.TagDto[] => {
    const labels: Inputs.Tag.TagDto[] = [];
    [...(style.drawLabels ? pairs : [])].sort((one, other) => one.distance - other.distance).forEach(pair => {
        const position = point.averagePoint({ points: [pair.point1, pair.point2] });
        if (labels.some(label => point.distance({ startPoint: label.position!, endPoint: position }) < linkLength * LABEL_GAP_SHARE)) {
            return;
        }
        const color = colorOf(pair, style);
        labels.push(new Inputs.Tag.TagDto(pair.label, position, contrastColor(color, 1), style.labelSize, false, undefined, undefined, color));
    });
    return labels;
};
