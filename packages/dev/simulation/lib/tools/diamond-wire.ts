import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { FULL_TURN, QUARTER_TURN } from "../kinematics/kinematics.constants";
import { crossed, inRadians, summed, times, turnAbout, turnedBy } from "../kinematics/geometry";
import { DOWN, frameAt, FRONT, LEFT, RIGHT, UP } from "../robots/robot-frames";
import { aroundUp, box, disc, facingFront, middleOf, raised, ring, standingAt, turned } from "./bodies";
import { bowOutline, wireTool } from "./bow";
import type { Body, ToolSizes, WheelPlaces, WireRun } from "./tools-types";
import { ACCENT, ALUMINIUM, ANODISED, BOW, DARK_STEEL, DIAMOND, DIAMOND_WIRE, RUBBER, STEEL } from "./tools.constants";

const wheelBodies = (size: number, { side, near, far }: WheelPlaces): Body[] => {
    const { wheel } = DIAMOND_WIRE;
    const { hub, axle, hole } = wheel;
    const [radius, width] = [wheel.radius * size, wheel.width * size];
    const placesAt = (front: number): Base.Frame[] => [far, near].flatMap(up => [side, -side].map(left => frameAt([front, left, up], FRONT, LEFT)));
    const lathe = { segments: wheel.segments, frames: placesAt(0) };
    const [rim, seat, half, edge] = [wheel.rim * radius, wheel.seat * radius, wheel.groove * width / 2, width / 2];
    const holes = Array.from({ length: wheel.holes }, (_, at) => aroundUp(wheel.around * radius, at * FULL_TURN / wheel.holes))
        .map(([x, y]) => box([x - hole * radius, x + hole * radius], [y - hole * radius, y + hole * radius]));
    return [
        turned(ALUMINIUM, [[rim, -edge], [radius, -edge], [seat, -half], [seat, half], [radius, edge], [rim, edge]], lathe),
        ring(RUBBER, [seat, seat + wheel.lining * radius], middleOf(2 * half), lathe),
        raised(ANODISED, box([-rim, rim], [-rim, rim]), wheel.web * width, { cornerRadius: rim, holes, segments: 16, frames: placesAt(-wheel.web * width / 2) }),
        disc(STEEL, hub.radius * radius, middleOf(2 * hub.half * width), { ...lathe, rounding: hub.rounding * radius }),
        disc(DARK_STEEL, axle.radius * radius, middleOf(2 * axle.half * width), { segments: 6, frames: placesAt(0) }),
    ];
};

const runsOf = ({ side, near, far }: WheelPlaces): [WireRun, WireRun, WireRun, WireRun] => [
    { from: [0, -side, far], out: UP, along: LEFT, length: 2 * side },
    { from: [0, side, far], out: LEFT, along: DOWN, length: far - near },
    { from: [0, side, near], out: DOWN, along: RIGHT, length: 2 * side },
    { from: [0, -side, near], out: RIGHT, along: UP, length: far - near },
];

const beadsAlong = (runs: readonly WireRun[], turn: number, spacing: number): Base.Frame[] => {
    const corner = turn * inRadians(QUARTER_TURN);
    const total = runs.reduce((sum, { length }) => sum + length + corner, 0);
    const count = Math.min(DIAMOND_WIRE.bead.most, Math.round(total / spacing));
    const starts = runs.map((_, at) => runs.slice(0, at).reduce((sum, { length }) => sum + length + corner, 0));
    return Array.from({ length: count }, (_, bead) => {
        const place = (runs[0]!.length / 2 + bead * total / count) % total;
        const at = starts.filter(start => start <= place).length - 1;
        const { from, out, along, length } = runs[at]!;
        const passed = place - starts[at]!;
        const bend = turnAbout(crossed(out, along), Math.max(0, passed - length) / corner * QUARTER_TURN);
        const outwards = turnedBy(bend, out);
        return frameAt(summed(summed(from, times(along, Math.min(passed, length))), times(outwards, turn)), turnedBy(bend, along), outwards);
    });
};

const wireBodies = (diameter: number, turn: number, places: WheelPlaces): Body[] => {
    const { cable, bead } = DIAMOND_WIRE;
    const radius = cable.share * diameter / 2;
    const runs = runsOf(places);
    const [across, down] = runs;
    const straight = (length: number): Body => disc(DARK_STEEL, radius, [0, length], {
        segments: bead.segments, frames: runs.filter(run => run.length === length).map(({ from, out, along }) => frameAt(summed(from, times(out, turn)), along, out)),
    });
    const round = Array.from({ length: cable.around }, (_, at) => aroundUp(radius, at * FULL_TURN / cable.around)).map(([x, y]): Base.Point2 => [turn + x, y]);
    return [
        ...(across.length === down.length ? [across] : [across, down]).map(({ length }) => straight(length)),
        turned(DARK_STEEL, round, { frames: runs.map(({ from }) => frameAt(from, FRONT, LEFT)) }),
        disc(DIAMOND, diameter / 2, middleOf(bead.length * diameter), { segments: bead.segments, frames: beadsAlong(runs, turn, bead.every * diameter) }),
    ];
};

const motorBodies = (size: number, at: Base.Point3): Body[] => {
    const { motor, rounding } = DIAMOND_WIRE;
    const [radius, length, cap] = [motor.radius * size, motor.length * size, motor.cap * size];
    const backwards = (from: number): Base.Frame => frameAt(summed(at, [-from * size, 0, 0]), FRONT, LEFT);
    const ribs = Array.from({ length: motor.ribs }, (_, rib) => backwards(motor.length * (rib + 1) / (motor.ribs + 1)));
    const { box: terminal } = motor;
    return [
        disc(ANODISED, radius, [-length, 0], { frames: [backwards(0)], rounding: rounding * size }),
        disc(ANODISED, radius + motor.out * size, middleOf(motor.rib * size), { frames: ribs }),
        disc(ACCENT, motor.lid * radius, [-cap, 0], { frames: [backwards(motor.length)], rounding: rounding * size }),
        raised(DARK_STEEL, box(middleOf(terminal.width * size), middleOf(terminal.length * size)), terminal.height * size, {
            cornerRadius: rounding * size, rounding: rounding * size, frames: [frameAt(summed(at, [-terminal.at * size, radius, 0]), LEFT, UP)],
        }),
    ];
};

export const diamondWire = ({ width, depth, wireDiameter, mass }: ToolSizes<"width" | "depth" | "wireDiameter">): Simulation.Mechanism => {
    const { wheel, flange, block, beam, arm, plate, gap, corner, rounding, near, clear, cable, spot } = DIAMOND_WIRE;
    const size = Math.min(width, BOW.deepest * depth);
    const turn = (wheel.seat + wheel.lining) * wheel.radius * size + cable.share * wireDiameter / 2;
    const places: WheelPlaces = { side: width / 2, near: near * size, far: depth - turn };
    const low = flange.thickness * size;
    const front = -(wheel.width / 2 + gap) * size;
    const back = front - plate * size;
    const rounded = { cornerRadius: corner * size, rounding: rounding * size };
    const half = arm * size / 2;
    return wireTool([
        disc(ALUMINIUM, flange.radius * size, [0, low], { rounding: rounding * size }),
        raised(ALUMINIUM, box([back + plate * size / 2, block.front * size], middleOf(2 * block.half * size)), block.height * size, { ...rounded, frames: [standingAt(low)] }),
        raised(ANODISED, bowOutline([places.side - half, places.side + half], [low + rounding * size, low + beam * size], places.far + half), plate * size, { ...rounded, frames: [facingFront(back)] }),
        ...wheelBodies(size, places),
        ...wireBodies(wireDiameter, turn, places),
        ...motorBodies(size, [back, places.side, places.near]),
    ], { depth, mass, reach: places.side - clear * size, spot: { look: DIAMOND, radius: spot.thicker * wireDiameter / 2, length: spot.length * wireDiameter } });
};
