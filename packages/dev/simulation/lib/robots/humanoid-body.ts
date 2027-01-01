import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";
import { box, disc, facingFront, middleOf, raised, ring, standingAt, turned } from "../tools/bodies";
import type { Body, Look, Raising, Span } from "../tools/tools-types";
import { ACCENTED, CHEST, CUFF, FOREARM, HAND, HEAD, HUB, HUBS, JOINTED, NECK, PELVIS, ROUND, SHELL, SHIN, SHOE, SOFT, THIGH, UPPER_ARM, VISOR } from "./humanoid-body.constants";
import type { Block, Limb } from "./humanoid-types";
import { ASIDE } from "./humanoid.constants";
import { ENDS, frameAt, FRONT, LEFT, SIDES, UP } from "./robot-frames";

type Point2 = Base.Point2;
type Shapes = Pick<Simulation.MechanismLink, "shape" | "contact">;

const pairs = (points: readonly (readonly [number, number])[]): Point2[] => points.map(([first, second]) => [first, second]);

const block = (look: Look, { outline: [depth, width], corner, from, to, rounding, scales }: Block, ahead = 0): Body => raised(look, box(middleOf(depth), middleOf(width)), to - from, {
    ...(corner === undefined ? {} : { cornerRadius: corner }), ...(rounding === undefined ? {} : { rounding }), ...(scales === undefined ? {} : { scales: pairs(scales) }),
    segments: ROUND.corner, frames: [frameAt([ahead, 0, from], UP, FRONT)],
} satisfies Raising);

const limb = (look: Look, { profile, rounding }: Limb): Body => {
    const [low, high] = [profile[0]![1], profile.at(-1)![1]];
    return turned(look, [[0, low], ...pairs(profile), [0, high]], { rounding, segments: ROUND.segments });
};

const across = (height: number): Base.Frame => frameAt([0, 0, height], LEFT, UP);

const hub = ([height, radius, wide]: readonly [number, number, number]): Body[] => {
    const half = wide / 2;
    return [
        disc(JOINTED, radius, middleOf(wide), { rounding: HUB.rounding, frames: [across(height)] }),
        disc(ACCENTED, radius * HUB.ring, [-half - HUB.out, half + HUB.out], { rounding: HUB.out, frames: [across(height)] }),
    ];
};

const torso = (): Body[] => {
    const { outline: [depth, width], band, badge, core, shoulder } = CHEST;
    const shoulders: Span = [shoulder.from, shoulder.to];
    return [
        block(SHELL, CHEST), block(ACCENTED, { outline: [depth * band.share * band.out, width * band.share * band.out], corner: CHEST.corner * band.share, from: band.from, to: band.to }),
        ring(JOINTED, badge.radii, [badge.from, badge.to], { frames: [{ ...facingFront(0), origin: [0, 0, badge.at] }] }),
        disc(ACCENTED, core, [badge.from, badge.to], { frames: [{ ...facingFront(0), origin: [0, 0, badge.at] }] }),
        ...ENDS.map(way => disc(JOINTED, shoulder.radius, way > 0 ? shoulders : [-shoulder.to, -shoulder.from], { rounding: HUB.rounding, frames: [across(UPPER_ARM.profile[2][1])] })),
    ];
};

const hips = (): Body[] => [block(SHELL, PELVIS), block(SOFT, PELVIS.belly)];

const head = (): Body[] => [block(SHELL, HEAD), block(VISOR, HEAD.visor, HEAD.visor.ahead)];

const finger = (radius: number, length: number, frame: Base.Frame): Body => disc(JOINTED, radius, [-radius, length], { rounding: radius, segments: ROUND.segments / 2, frames: [frame] });

const hand = (): Body[] => {
    const { palm, fingers, thumb } = HAND;
    const [out, down] = thumb.lean;
    const [x, height] = thumb.at;
    const lean = base.vector.normalized({ vector: [out, 0, down] }) as Base.Vector3;
    return [
        block(SHELL, palm), ...fingers.across.map((along, at) => finger(fingers.radius, fingers.lengths[at]!, frameAt([along, 0, palm.from], [0, 0, -1], FRONT))),
        finger(thumb.radius, thumb.length, frameAt([x, 0, height], lean, LEFT)),
    ];
};

const shoe = (): Body[] => {
    const { sole, upper } = SHOE;
    return [
        raised(SOFT, pairs(sole.outline), sole.to, { cornerRadius: sole.corner, rounding: sole.rounding, segments: ROUND.corner }),
        raised(SHELL, pairs(upper.outline), upper.to - upper.from, { cornerRadius: upper.corner, rounding: upper.rounding, scales: pairs(upper.scales), segments: ROUND.corner, frames: [standingAt(upper.from)] }),
    ];
};

const MIDDLE: Readonly<Record<string, () => Body[]>> = { pelvis: hips, chest: torso, neck: () => [disc(JOINTED, NECK.radius, [NECK.from, NECK.to], { rounding: NECK.rounding })], head };

const LIMBS: Readonly<Record<keyof typeof HUBS | "foot", () => Body[]>> = {
    "upper arm": () => [limb(SHELL, UPPER_ARM)], forearm: () => [limb(SHELL, FOREARM)], cuff: () => [limb(SHELL, CUFF)], hand, thigh: () => [limb(SHELL, THIGH)], shin: () => [limb(SHELL, SHIN)], heel: () => [], foot: shoe,
};

const isLimb = (name: string): name is keyof typeof LIMBS => name in LIMBS;

const TOUCHING: Readonly<Partial<Record<string, () => Body[]>>> = {
    hand: () => [block(SOFT, HAND.touching)],
    foot: () => [raised(SOFT, box(SHOE.touching.length, middleOf(SHOE.touching.width)), SHOE.touching.to)],
};

const LEGS: ReadonlySet<string> = new Set(["thigh", "shin", "heel", "foot"]);

const standingBeside = (bodies: Body[], aside: number, scale: number): Simulation.LinkShape => ({ bodies, frame: { ...OWN_FRAME, origin: [0, aside * scale, 0] }, ...(scale === 1 ? {} : { scale }) });

export const bodyOf = (link: string, scale: number): Shapes => {
    const middle = MIDDLE[link];
    if (middle !== undefined) {
        return { shape: standingBeside(middle(), 0, scale) };
    }
    const [side, sign] = SIDES.find(([name]) => link.startsWith(`${name} `))!;
    const name = link.slice(side.length + 1);
    if (!isLimb(name)) {
        return {};
    }
    const aside = sign * (LEGS.has(name) ? ASIDE.leg : ASIDE.arm);
    const touching = TOUCHING[name];
    return {
        shape: standingBeside([...LIMBS[name](), ...(name === "foot" ? [] : HUBS[name].flatMap(hub))], aside, scale),
        ...(touching === undefined ? {} : { contact: [standingBeside(touching(), aside, scale)] }),
    };
};

export const touchingOf = (link: string, scale: number): Shapes => {
    const { shape, contact } = bodyOf(link, scale);
    return contact !== undefined ? { contact } : shape === undefined ? {} : { contact: [shape] };
};
