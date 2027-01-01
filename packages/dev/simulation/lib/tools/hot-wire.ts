import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { summed, times } from "../kinematics/geometry";
import { frameAt, SIDEWAYS, UP } from "../robots/robot-frames";
import { disc, facingFront, middleOf, raised, ring } from "./bodies";
import { alongWire, bowOutline, wireTool } from "./bow";
import type { ToolSizes, Turning } from "./tools-types";
import { ACCENT, ALUMINIUM, ANODISED, BOW, CERAMIC, GLOWING, HOT_WIRE, STEEL } from "./tools.constants";

export const hotWire = ({ width, depth, wireDiameter, mass }: ToolSizes<"width" | "depth" | "wireDiameter">): Simulation.Mechanism => {
    const { beam: share, tip, corner, rounding, flange, gusset, gussetThickness, collar, post, clamp, terminal, coil, spot } = HOT_WIRE;
    const size = Math.min(width, BOW.deepest * depth);
    const beam = share * size;
    const [low, inner] = [flange.thickness * size, width / 2];
    const high = low + beam;
    const brace = Math.min(gusset * size, (depth - high) / 2);
    const rounded = { rounding: rounding * beam };
    const onSides = (from: number, way: 1 | -1): Base.Frame[] => SIDEWAYS.map(side => frameAt(summed([0, 0, depth], times(side, from)), times(side, way), UP));
    const inwards: Turning = { segments: 24, frames: onSides(inner, -1) };
    const gussets = [1, -1].map((side): Base.Point2[] => [[side * (inner - brace), high], [side * inner, high], [side * inner, high + brace]]);
    const rings = Array.from({ length: coil.rings }, (_, at) => alongWire(depth, inner - (coil.from + at * coil.pitch) * beam));
    return wireTool([
        disc(ALUMINIUM, flange.radius * size, [0, low], rounded),
        raised(ANODISED, bowOutline([inner, inner + beam], [low, high], depth + tip * beam), beam, { cornerRadius: corner * beam, ...rounded, frames: [facingFront(-beam / 2)] }),
        ...gussets.map(outline => raised(ALUMINIUM, outline, gussetThickness * beam, { frames: [facingFront(-gussetThickness * beam / 2)] })),
        disc(ALUMINIUM, collar.radius * beam, [0, collar.height * beam], { ...inwards, ...rounded }),
        disc(CERAMIC, post.radius * beam, [collar.height * beam, post.height * beam], { ...inwards, ...rounded }),
        disc(STEEL, clamp.radius * beam, [clamp.from * beam, clamp.to * beam], inwards),
        disc(ACCENT, terminal.radius * beam, [0, terminal.length * beam], { segments: 24, ...rounded, frames: onSides(inner + beam, 1) }),
        ring(STEEL, [(coil.radius - coil.thickness) * beam, coil.radius * beam], middleOf(coil.thickness * beam), { segments: 24, frames: rings }),
        disc(GLOWING, wireDiameter / 2, middleOf(width - clamp.from * beam), { segments: 12, frames: [alongWire(depth)] }),
    ], { depth, mass, reach: inner - (coil.from + coil.rings * coil.pitch) * beam, spot: { look: GLOWING, radius: spot.thicker * wireDiameter / 2, length: spot.length * wireDiameter } });
};
