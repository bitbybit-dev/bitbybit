import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { placedPieces } from "../cells/cell-pose";
import type { CellMoment } from "../cells/cell-types";
import { along, crossed, gapOf, summed, times, turnFrom, turnVectorOf } from "../kinematics/geometry";
import type { LinkPlace } from "../kinematics/kinematics-types";
import { nextTask } from "../motion/next-task";
import { momentIn, secondsOf } from "./given-scene";
import { estimatedLinks, greater, lostToWeight, motorLoads } from "./motor-loads";
import { drivenParts, motorsOf, standardOf } from "./motors";
import { placesOf } from "./physical-scene";
import { centerAt } from "./places";
import type { LinkBody, LoadsAsked, Motor, MotorNeed, NodeForce, PhysicalScene, Resistance, ScenePose, SceneValue, ValueField } from "./physics-types";
import { JUMP_BUDGET, MOST_MOMENTS, STEADY_SPEED } from "./physics.constants";
import { fieldsOf, inertiaAgainst } from "./value-fields";
import { loadsMessage, tooLongMessage } from "./wording";

type Vec3 = Base.Vector3;

const refuseStanding = ({ pieces }: PhysicalScene): void => {
    for (const { own: { joints, values }, name } of pieces.values()) {
        if (joints.some(({ type, link, closesLoop }) => type === "free" && link < 0 && !closesLoop) && values.some(({ joint, isPassive }) => !isPassive && joints.find(known => known.name === joint)!.type !== "free")) {
            throw new InputError(`\`scene\` has \`${name}\`, which stands on its own feet: what its motors give depends on how it touches the ground. \`physics.run\` works that out.`, "scene");
        }
    }
};

const forceOn = (body: LinkBody, [before, now, next]: readonly [LinkPlace, LinkPlace, LinkPlace], apart: number, pull: Vec3): NodeForce => {
    const [was, center, goes] = [before, now, next].map(place => centerAt(place, body.center)) as [Vec3, Vec3, Vec3];
    const speeding = times(gapOf(summed(was, goes), times(center, 2)), 1 / apart ** 2);
    const [first, second] = [turnVectorOf(turnFrom(before.turn, now.turn)), turnVectorOf(turnFrom(now.turn, next.turn))];
    const turning = times(summed(first, second), 1 / (2 * apart));
    const momentum = inertiaAgainst(now, body, turning);
    return {
        center,
        force: times(gapOf(speeding, pull), body.mass),
        moment: summed(inertiaAgainst(now, body, times(gapOf(second, first), 1 / apart ** 2)), crossed(turning, momentum)),
    };
};

const neededFor = (forces: readonly (NodeForce | undefined)[], fields: readonly (readonly ValueField[])[], { object, value }: SceneValue): number => forces.reduce((sum, force, at) => {
    const field = fields[at]!.find(known => known.object === object && known.value === value);
    return force === undefined || field === undefined ? sum : sum + along(force.force, summed(field.moving, crossed(field.turning, force.center))) + along(force.moment, field.turning);
}, 0);

const resistancesOf = (scene: PhysicalScene, motor: Motor): Resistance[] => {
    const { joints } = scene.pieces.get(motor.object)!.mechanism;
    return drivenParts(scene, motor, motor.kind).map(({ node, pace }) => {
        const { damping = 0, friction = 0 } = joints.find(({ name }) => name === scene.nodes[node]!.joint!.axes.name)!;
        return { pace, damping, friction };
    });
};

const resisted = (resistances: readonly Resistance[], speed: number): number =>
    resistances.reduce((sum, { pace, damping, friction }) => sum + pace * (damping * pace * speed + (Math.abs(speed) > STEADY_SPEED ? friction * Math.sign(pace * speed) : 0)), 0);

const refuseLong = (seconds: number, cornerSeconds: number): void => {
    const longest = MOST_MOMENTS * cornerSeconds / 2;
    if (seconds > longest) {
        throw new InputError(tooLongMessage(seconds, longest, cornerSeconds), "motion");
    }
};

class MovedScene {
    private readonly between: number;
    private readonly pull: Vec3;
    private readonly resistances: readonly (readonly Resistance[])[];
    private readonly poses: ScenePose[];
    private row = 0;
    readonly motors: readonly Motor[];

    constructor(private readonly scene: PhysicalScene, private readonly start: CellMoment, private readonly asked: LoadsAsked) {
        this.between = asked.cornerSeconds / 2;
        this.pull = times(asked.gravity, scene.perMeter);
        this.poses = [-1, 0, 1, 2].map(row => this.poseOf(row - 1));
        const { placed, places } = this.poseOf(0);
        this.motors = motorsOf(scene, places, fieldsOf(scene, placed));
        this.resistances = this.motors.map(motor => resistancesOf(scene, motor));
    }

    nextForces(): number[] {
        const { scene, asked: { cornerSeconds } } = this;
        this.poses.push(this.poseOf(this.row + 2));
        this.row += 1;
        const [before, , now, , next] = this.poses as [ScenePose, ScenePose, ScenePose, ScenePose, ScenePose];
        this.poses.shift();
        const fields = fieldsOf(scene, now.placed, true);
        const forces = scene.nodes.map(({ body }, at) => (body === undefined ? undefined : forceOn(body, [before.places[at]!, now.places[at]!, next.places[at]!], cornerSeconds, this.pull)));
        return this.motors.map((motor, at) => {
            const standard = standardOf(motor.kind, scene.perMeter);
            const [was, goes] = [before, next].map(({ placed }) => placed.get(motor.object)!.placement.values[motor.value]!) as [number, number];
            return neededFor(forces, fields, motor) / (scene.perMeter ** 2 * standard) + resisted(this.resistances[at]!, (goes - was) * standard / (2 * cornerSeconds));
        });
    }

    private poseOf(row: number): ScenePose {
        const placed = placedPieces(this.scene.pieces, momentIn(this.scene, this.start, this.asked.motion, Math.max(0, row * this.between)));
        return { placed, places: placesOf(this.scene, placed) };
    }
}

const neededIn = async (moved: MovedScene, count: number, between: number): Promise<readonly MotorNeed[]> => {
    let needs: readonly MotorNeed[] = moved.motors.map(() => ({ force: 0, time: 0 }));
    let rests = performance.now() + JUMP_BUDGET;
    for (let row = 0; row <= count; row++) {
        const forces = moved.nextForces();
        needs = needs.map((most, at) => greater(most, forces[at]!, row * between));
        if (performance.now() > rests) {
            await nextTask();
            rests = performance.now() + JUMP_BUDGET;
        }
    }
    return needs;
};

export const loadsOf = async (scene: PhysicalScene, start: CellMoment, given: LoadsAsked): Promise<Simulation.MotorLoads> => {
    const { motion, cornerSeconds } = given;
    refuseStanding(scene);
    const seconds = motion === undefined ? 0 : secondsOf(motion);
    refuseLong(seconds, cornerSeconds);
    const moved = new MovedScene(scene, start, given);
    const between = cornerSeconds / 2;
    const loads = motorLoads(scene, moved.motors, await neededIn(moved, Math.ceil(seconds / between), between));
    const estimated = estimatedLinks(scene);
    return { ok: loads.every(({ share = 0 }) => share <= 1), message: loadsMessage(loads, estimated, lostToWeight(scene)), loads, estimated };
};
