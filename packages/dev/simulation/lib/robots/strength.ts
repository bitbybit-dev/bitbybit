import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, distanceOf } from "../kinematics/geometry";
import { DRIVEN_TYPES } from "../mechanisms/mechanisms.constants";
import { tidyNumber } from "../tools/bodies";
import type { ArmFacts, RobotAxis, RobotModel } from "./model-types";
import type { ArmAsked, ArmStrength, ArmWeights } from "./strength-types";
import { DELTA_WEIGHTS, GRAVITY, HELD_OUT, MAKER_GIVE, STRONGER } from "./strength.constants";

type Link = Simulation.MechanismLink;

const weightsOf = (weights: ArmWeights): Pick<RobotAxis, "mass" | "center">[] => ("links" in weights
    ? weights.links.map(([mass, ...center]) => ({ mass, center }))
    : weights.shares.map(share => ({ mass: tidyNumber(weights.mass * share) })));

export const withStrength = ({ axes, sources, ...facts }: ArmFacts, strength: ArmStrength): RobotModel => {
    const { torques, unlimited = [] } = strength;
    const weights = weightsOf(strength);
    return {
        ...facts, ...(torques === undefined ? {} : { torques: [...torques] }), movingMass: tidyNumber(base.vector.sum({ vector: weights.map(({ mass }) => mass!) })),
        sources: [...sources, ...strength.sources.filter(source => !sources.includes(source))],
        axes: axes.map((axis, at) => ({ ...axis, ...weights[at]!, ...(torques === undefined || unlimited.includes(at) ? {} : { motorForce: torques[at]!, motorGive: MAKER_GIVE }) })),
    };
};

const sum = (numbers: readonly number[]): number => base.vector.sum({ vector: [...numbers] });

const heldBy = (lengths: readonly number[], masses: readonly number[], payload: number): number => {
    let out = 0;
    const own = lengths.map((length, at) => {
        const middle = out + length / 2;
        out += length;
        return masses[at]! * middle;
    });
    return sum(own) + payload * out;
};

export const strongEnough = (mechanism: Simulation.Mechanism, { mass, payload, shares, perMeter }: ArmAsked): Simulation.Mechanism => {
    const { joints, links = [], connectors = [] } = mechanism;
    const stops: Base.Point3[] = [...joints.map(({ frame }) => frame.origin), connectors.find(({ name }) => name === "tool")!.frame.origin];
    const lengths = joints.map((_, at) => distanceOf(stops[at]!, stops[at + 1]!) / perMeter);
    const masses = shares.map(share => tidyNumber(mass * share));
    const heldOut = HELD_OUT * sum(lengths);
    const forceOf = (at: number, isTurning: boolean): number => {
        const beyond = masses.slice(at);
        return tidyNumber(STRONGER * GRAVITY * (isTurning ? heldBy(lengths.slice(at), beyond, payload) + payload * heldOut : sum(beyond) + payload));
    };
    return {
        ...mechanism,
        joints: joints.map((joint, at) => (DRIVEN_TYPES.includes(joint.type) ? { ...joint, motor: { force: forceOf(at, joint.type === "revolute") } } : joint)),
        links: [...links, ...joints.map(({ child }, at): Link => ({ name: child, mass: masses[at]!, center: base.point.averagePoint({ points: [stops[at]!, stops[at + 1]!] }) }))],
    };
};

export const strongDelta = (mechanism: Simulation.Mechanism, { mass, payload, perMeter }: Omit<ArmAsked, "shares">): Simulation.Mechanism => {
    const { joints, links = [], connectors = [] } = mechanism;
    const { arm, pin, rod, platform, quick } = DELTA_WEIGHTS;
    const halfway = (first: Base.Frame, second: Base.Frame): Base.Point3 => base.point.averagePoint({ points: [first.origin, second.origin] });
    const beyond = (joint: Simulation.MechanismJoint): Simulation.MechanismJoint => joints.find(({ parent }) => parent === joint.child)!;
    const weighed = (child: string, share: number, center: Base.Point3): Link => ({ name: child, mass: tidyNumber(mass * share), center });
    const moved = mass * (arm / 2 + 2 * rod + platform) + payload;
    const arms = joints.filter(({ passive, closesLoop }) => passive !== true && closesLoop !== true);
    const turning = joints.filter(({ type, passive }) => type === "revolute" && passive === true);
    const rods = turning.filter(joint => beyond(joint).type === "ball");
    return {
        ...mechanism,
        joints: joints.map(joint => (arms.includes(joint) ? { ...joint, motor: { force: tidyNumber(STRONGER * quick * GRAVITY * moved * distanceOf(joint.frame.origin, beyond(joint).frame.origin) / perMeter) } } : joint)),
        links: [
            ...links, ...arms.map(joint => weighed(joint.child, arm, halfway(joint.frame, beyond(joint).frame))), ...turning.filter(joint => !rods.includes(joint)).map(joint => weighed(joint.child, pin, joint.frame.origin)), ...rods.map(joint => weighed(joint.child, rod, halfway(joint.frame, beyond(joint).frame))),
            weighed("platform", platform, connectors.find(({ name }) => name === "tool")!.frame.origin),
        ],
    };
};
