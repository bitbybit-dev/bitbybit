import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { FULL_TURN } from "../kinematics/kinematics.constants";
import { frameAt, FRONT, LEFT } from "../robots/robot-frames";
import { aroundUp, disc, fitting, middle, mountOn, pointOn, raised, shapeOf, standingAt } from "./bodies";
import { collarBody, collarHeight, collarSeat } from "./holder";
import type { ToolSizes } from "./tools-types";
import { CUTTER, DARK_STEEL, DIAMOND, SAW, STEEL } from "./tools.constants";

const bladeOutline = (radius: number): Base.Point2[] => {
    const { segments, slot, arc } = SAW;
    const step = FULL_TURN / segments;
    const bottom = (1 - slot.deep) * radius;
    return Array.from({ length: segments }, (_, at): Base.Point2[] => {
        const [from, to] = [at * step + slot.half, (at + 1) * step - slot.half];
        const rim = Array.from({ length: arc + 1 }, (_step, along) => aroundUp(radius, from + (to - from) * along / arc));
        return [...rim, aroundUp(bottom, to + slot.half * slot.share), aroundUp(bottom, to + slot.half * (2 - slot.share))];
    }).flat();
};

const diamondOutline = (inner: number, outer: number): Base.Point2[] => {
    const { segments, slot, arc } = SAW;
    const half = FULL_TURN / segments / 2 - slot.half;
    const along = (radius: number): Base.Point2[] => Array.from({ length: arc + 1 }, (_, at) => aroundUp(radius, half * (2 * at / arc - 1)));
    return [...along(outer), ...along(inner).reverse()];
};

export const sawBlade = ({ diameter, thickness, collar: wide, mass }: ToolSizes<"diameter" | "thickness" | "collar">, fits: string): Simulation.Mechanism => {
    const { arbor, leastArbor, hub, clamp, nut, segments, diamond, rounding } = SAW;
    const height = Math.max(arbor * diameter, leastArbor * thickness);
    const radius = diameter / 2;
    const steel = radius - diamond.height * diameter;
    const [low, high] = [height - thickness / 2, height + thickness / 2];
    const [washer, flat] = [clamp.radius * diameter, clamp.thickness * diameter];
    const collar = Math.min(wide / 2, radius * hub.widest);
    const collarHigh = collarHeight(collar, low - flat);
    const blocks = base.frame.polar({ frame: standingAt(height - thickness * diamond.wider / 2), radius: 0, count: segments, startAngle: FULL_TURN / segments / 2 });
    return {
        joints: [],
        links: [{
            name: CUTTER, ...middle(mass, 2 * height),
            ...shapeOf([
                collarBody(collar, collarHigh),
                disc(DARK_STEEL, Math.min(hub.top * diameter, collar * hub.neck), [collarHigh, low - flat]),
                disc(STEEL, washer, [low - flat, low], { rounding: rounding * diameter }),
                raised(STEEL, bladeOutline(steel), thickness, { frames: [standingAt(low)] }),
                raised(DIAMOND, diamondOutline(steel, radius), thickness * diamond.wider, { frames: blocks }),
                disc(STEEL, washer, [high, high + flat], { rounding: rounding * diameter }),
                disc(DARK_STEEL, nut.radius * diameter, [high + flat, high + flat + nut.height * diameter], { segments: 6, rounding: rounding * diameter / 2 }),
            ]),
        }],
        connectors: [{ ...mountOn(CUTTER), ...fitting(fits) }, collarSeat(CUTTER, collarHigh, fits), pointOn(CUTTER, frameAt([radius, 0, height], FRONT, LEFT))],
    };
};
