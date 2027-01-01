import type { Simulation } from "../api/inputs/simulation-inputs";
import { ENDS, frameAt, LEFT, RIGHT, UP } from "../robots/robot-frames";
import { box, disc, facingFront, facingLeft, middle, middleOf, mountOn, pointOn, raised, shapeOf, standingAt, turned } from "./bodies";
import { fingersWeighed, pressing, slidingFingers } from "./fingers";
import type { Body, Raising, ToolSizes } from "./tools-types";
import { ACCENT, ALUMINIUM, ANODISED, DARK_STEEL, GRIPPER, PALM, RUBBER, SILICONE, STEEL, SUCTION } from "./tools.constants";

const palmBodies = (length: number, opening: number): Body[] => {
    const { flange, housing, stripe, rail } = GRIPPER;
    const [width, depth] = [opening + housing.more * length, housing.depth * length];
    const corners = { cornerRadius: housing.corner * length };
    const wider = 2 * stripe.out * length;
    return [
        disc(ALUMINIUM, flange.radius * length, [0, flange.to * length], { rounding: housing.rounding * length }),
        raised(ANODISED, box(middleOf(depth), middleOf(width)), (housing.to - housing.from) * length, { ...corners, rounding: housing.rounding * length, frames: [standingAt(housing.from * length)] }),
        raised(ACCENT, box(middleOf(depth + wider), middleOf(width + wider)), (stripe.to - stripe.from) * length, { ...corners, frames: [standingAt(stripe.from * length)] }),
        raised(STEEL, box(middleOf(rail.depth * length), middleOf(width * rail.share)), (rail.to - housing.to) * length, { frames: [standingAt(housing.to * length)] }),
    ];
};

const fingerBodies = (length: number, gap: number, side: 1 | -1): Body[] => {
    const { carriage, finger, pad, rounding, bolt } = GRIPPER;
    const at = (out: number, up: number): [number, number] => [side * (gap + out * length), up * length];
    const across = (depth: number): Pick<Raising, "frames"> => ({ frames: [facingFront(-depth * length / 2)] });
    const back = pad.thickness + finger.thickness;
    const root = pad.thickness + finger.root;
    const boltSides = ENDS.map(way => frameAt([way * bolt.across * length, side * (gap + carriage.thickness * length), (carriage.from + carriage.to) / 2 * length], side > 0 ? LEFT : RIGHT, UP));
    return [
        raised(ANODISED, [at(pad.thickness, carriage.from), at(carriage.thickness, carriage.from), at(carriage.thickness, carriage.to), at(pad.thickness, carriage.to)], carriage.depth * length, { cornerRadius: rounding * length, rounding: rounding * length, ...across(carriage.depth) }),
        raised(ALUMINIUM, [at(pad.thickness, carriage.to), at(root, carriage.to), at(back, finger.slopeTo), at(back, 1), at(pad.thickness, 1)], finger.depth * length, { rounding: rounding * length, ...across(finger.depth) }),
        raised(RUBBER, [at(0, pad.from), at(pad.thickness, pad.from), at(pad.thickness, 1), at(0, 1)], pad.depth * length, { rounding: rounding * length / 2, ...across(pad.depth) }),
        disc(DARK_STEEL, bolt.radius * length, [0, bolt.height * length], { segments: 24, frames: boltSides }),
    ];
};

export const gripper = ({ length, opening, mass, force }: ToolSizes<"length" | "opening" | "force">): Simulation.Mechanism => {
    const half = opening / 2;
    const sliding = slidingFingers({ half, height: length * GRIPPER.fingersFrom });
    const { fingers } = sliding;
    return fingersWeighed({
        joints: pressing(sliding, force),
        links: [
            { name: PALM, ...shapeOf(palmBodies(length, opening)) },
            { name: "left finger", ...shapeOf(fingerBodies(length, half, 1)) },
            { name: "right finger", ...shapeOf(fingerBodies(length, half, -1)) },
        ],
        connectors: [mountOn(PALM), { ...pointOn(PALM, standingAt(length)), fingers }],
    }, middle(mass, length));
};

const suctionBodies = (length: number, diameter: number): Body[] => {
    const { longest, plate, neck, stem, fitting, cup, rounding, bellows } = SUCTION;
    const size = Math.min(length, longest * diameter);
    const height = Math.min(cup.height * diameter, cup.most * length);
    const top = length - height;
    const nut = Math.min(cup.nutHeight * diameter, (top - neck.to * size) / 2);
    const outwards = facingLeft(0);
    const hose = { segments: 24, frames: [{ ...outwards, origin: [0, 0, fitting.at * size] as [number, number, number] }] };
    return [
        disc(ALUMINIUM, plate.radius * size, [0, plate.to * size], { rounding: rounding * size / 2 }),
        disc(ANODISED, neck.radius * size, [plate.to * size, neck.to * size], { rounding: rounding * size / 2 }),
        disc(STEEL, stem * size, [neck.to * size, top - nut / 2]),
        disc(ANODISED, fitting.radius * size, [0, fitting.length * size], hose),
        disc(ACCENT, fitting.collar * size, [fitting.length * size, (fitting.length + rounding) * size], { ...hose, rounding: fitting.rounding * size }),
        disc(DARK_STEEL, cup.nut * diameter, [top - nut, top], { segments: 6, rounding: rounding * diameter / 2 }),
        turned(SILICONE, bellows.map(([out, down]): [number, number] => [out * diameter, top + down * height]), { rounding: rounding * diameter }),
    ];
};

export const suctionCup = ({ diameter, length, mass }: ToolSizes<"diameter" | "length">): Simulation.Mechanism => ({
    joints: [],
    links: [{ name: "suction cup", ...middle(mass, length), ...shapeOf(suctionBodies(length, diameter)) }],
    connectors: [mountOn("suction cup"), { ...pointOn("suction cup", standingAt(length)), holds: true }],
});
