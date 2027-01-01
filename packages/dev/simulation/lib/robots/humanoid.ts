import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { ARM_MASSES, ASIDE, BODY_MASSES, FOOT, HEIGHTS, LEG_MASSES, MUSCLE_GIVE, MUSCLES, SHAPED_HEIGHT, SHAPED_MASS, SWINGS, TURNS } from "./humanoid.constants";
import { bodyOf, touchingOf } from "./humanoid-body";
import type { MassShare } from "./humanoid-types";
import { tidyNumber } from "../tools/bodies";
import { DOWN, frameAt, FRONT, LEFT, RIGHT, SIDES, UP } from "./robot-frames";

type Joint = Simulation.MechanismJoint;

const massesOf = (shares: Readonly<Record<string, MassShare>>, prefix: string, aside: number, scale: number, mass: number): Simulation.MechanismLink[] =>
    Object.entries(shares).map(([name, [share, height]]) => ({ name: `${prefix}${name}`, mass: mass * share, center: [0, aside * scale, height * scale] }));

const limbs = (side: string, sign: number, scale: number): Joint[] => {
    const at = (aside: number, height: number): Base.Point3 => [0, sign * aside * scale, height * scale];
    const { arm, leg } = ASIDE;
    const turning = (name: string, parent: string, child: string, frame: Base.Frame, limits: readonly [number, number]): Joint =>
        ({ name: `${side} ${name}`, type: "revolute", parent: `${side} ${parent}`, child: `${side} ${child}`, frame, limits: { angle: [...limits] } });
    return [
        { name: `${side} shoulder`, type: "ball", parent: "chest", child: `${side} upper arm`, frame: frameAt(at(arm, HEIGHTS.shoulder), DOWN, FRONT), limits: { swing: SWINGS.shoulder } },
        turning("elbow", "upper arm", "forearm", frameAt(at(arm, HEIGHTS.elbow), RIGHT, DOWN), TURNS.elbow),
        turning("forearm turn", "forearm", "cuff", frameAt(at(arm, HEIGHTS.cuff), DOWN, FRONT), TURNS.cuff),
        turning("wrist", "cuff", "hand", frameAt(at(arm, HEIGHTS.wrist), LEFT, DOWN), TURNS.wrist),
        { name: `${side} hip`, type: "ball", parent: "pelvis", child: `${side} thigh`, frame: frameAt(at(leg, HEIGHTS.thigh), DOWN, FRONT), limits: { swing: SWINGS.hip } },
        turning("knee", "thigh", "shin", frameAt(at(leg, HEIGHTS.knee), LEFT, DOWN), TURNS.knee),
        turning("ankle", "shin", "heel", frameAt(at(leg, HEIGHTS.ankle), LEFT, FRONT), TURNS.ankle),
        turning("foot tilt", "heel", "foot", frameAt(at(leg, HEIGHTS.ankle), FRONT, LEFT), TURNS.tilt),
    ];
};

const muscled = (joint: Joint, stronger: number): Joint => {
    const own = Object.entries<number>(MUSCLES).find(([name]) => joint.name === name || SIDES.some(([side]) => joint.name === `${side} ${name}`));
    return own === undefined ? joint : { ...joint, motor: { force: tidyNumber(own[1] * stronger), give: MUSCLE_GIVE } };
};

export const humanoid = (height: number, mass: number, perMeter: number, hasBody: boolean): Simulation.Mechanism => {
    const scale = height / SHAPED_HEIGHT;
    const stronger = scale / perMeter * mass / SHAPED_MASS;
    const up = (part: keyof typeof HEIGHTS): Base.Point3 => [0, 0, HEIGHTS[part] * scale];
    const outward = (name: string, link: string, front: number, aside: number, above: number, normal: Base.Vector3): Simulation.MechanismConnector =>
        ({ name, link, frame: frameAt([front * scale, aside * scale, above * scale], normal, FRONT) });
    return {
        joints: ([
            { name: "body", type: "free", child: "pelvis", frame: frameAt(up("hips"), UP, FRONT) },
            { name: "waist", type: "ball", parent: "pelvis", child: "chest", frame: frameAt(up("waist"), UP, FRONT), limits: { swing: SWINGS.waist } },
            { name: "neck", type: "revolute", parent: "chest", child: "neck", frame: frameAt(up("neck"), UP, FRONT), limits: { angle: [...TURNS.neck] } },
            { name: "nod", type: "revolute", parent: "neck", child: "head", frame: frameAt(up("nod"), LEFT, FRONT), limits: { angle: [...TURNS.nod] } },
            ...SIDES.flatMap(([side, sign]) => limbs(side, sign, scale)),
        ] satisfies Joint[]).map(joint => muscled(joint, stronger)),
        connectors: [
            outward("head", "head", 0, 0, HEIGHTS.crown, UP),
            outward("chest", "chest", 0, 0, HEIGHTS.chest, UP),
            outward("hips", "pelvis", 0, 0, HEIGHTS.hips, UP),
            ...SIDES.flatMap(([side, sign]) => [
                outward(`${side} hand`, `${side} hand`, 0, sign * ASIDE.arm, HEIGHTS.hand, DOWN),
                outward(`${side} sole`, `${side} foot`, 0, sign * ASIDE.leg, 0, UP),
                outward(`${side} heel`, `${side} foot`, FOOT.heel, sign * ASIDE.leg, 0, UP),
                outward(`${side} toe`, `${side} foot`, FOOT.toe, sign * ASIDE.leg, 0, UP),
            ]),
        ],
        links: [
            ...massesOf(BODY_MASSES, "", 0, scale, mass),
            ...SIDES.flatMap(([side, sign]) => [...massesOf(ARM_MASSES, `${side} `, sign * ASIDE.arm, scale, mass), ...massesOf(LEG_MASSES, `${side} `, sign * ASIDE.leg, scale, mass)]),
        ].map(link => ({ ...link, ...(hasBody ? bodyOf(link.name, scale) : touchingOf(link.name, scale)) })),
    };
};
