import type { Simulation } from "../api/inputs/simulation-inputs";
import type { OwnValue } from "../mechanisms/mechanism-types";
import { ANGLES } from "../mechanisms/mechanisms.constants";
import type { HurriedJoint } from "./motion-types";
import { SPEED_SLACK } from "./motion.constants";

export const hurriedJoints = (own: readonly OwnValue[], { times, values }: Pick<Simulation.MechanismMotion, "times" | "values">, time: number): HurriedJoint[] => {
    const next = times.findIndex(key => key > time);
    if (next <= 0) {
        return [];
    }
    const [start, end] = [values[next - 1]!, values[next]!];
    const seconds = times[next]! - times[next - 1]!;
    return own.flatMap(({ joint, kind, fastest }, at) => {
        const speed = Math.abs(end[at]! - start[at]!) / seconds;
        return speed > fastest * (1 + SPEED_SLACK) ? [{ joint, speed, fastest, isTurn: ANGLES.has(kind) }] : [];
    });
};

export const withHurried = <Pose extends Simulation.MechanismPose>(pose: Pose, hurried: readonly HurriedJoint[]): Pose =>
    (hurried.length === 0 ? pose : { ...pose, joints: pose.joints.map(joint => (hurried.some(({ joint: name }) => name === joint.name) ? { ...joint, tooFast: true } : joint)) });
