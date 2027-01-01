import type { Base } from "@bitbybit-dev/base";
import { isRecord } from "@bitbybit-dev/base";
import { AT_REST, gapOf, placeAfter, times, turnedBy } from "../kinematics/geometry";
import type { LinkPlace } from "../kinematics/kinematics-types";
import { ballValues, freeValues } from "./controls";
import { standardOf } from "./motors";
import { isDetached, middleOf } from "./physical-scene";
import { FASTEST } from "./physics.constants";
import { bodiesInside } from "./inside-at-start";
import { placeBack } from "./places";
import { spinTorque, spreadOf } from "./spins";
import type { EngineData, EngineHandle, EngineModel, EngineModule, EngineNumber, EngineNumbers, EnginePush, LooseSpin, MotorTargets, NodePair, PhysicsModel, RotorPlace, StartedScene } from "./physics-types";

const PLACE = 3;
const TURN = 4;
const WRENCH = 6;
const ENGINE_NAMES = ["MjModel", "MjData", "DoubleBuffer", "mj_step", "mjtObj", "mjtState"];

const numberOf = (given: EngineNumber): number => (typeof given === "number" ? given : given.value);

export const isEngineModule = (value: unknown): value is EngineModule => (isRecord(value) || typeof value === "function") && ENGINE_NAMES.every(name => name in (value as object));

const turnAt = (numbers: Float64Array, at: number): Base.Quaternion => {
    const [w, x, y, z] = numbers.subarray(at, at + TURN);
    return [x!, y!, z!, w!];
};

const vectorAt = (numbers: Float64Array, at: number): Base.Vector3 => [numbers[at]!, numbers[at + 1]!, numbers[at + 2]!];

export class EngineRun {
    private readonly made: EngineHandle[] = [];
    private readonly model: EngineModel;
    private readonly data: EngineData;
    private readonly bodies: readonly number[];
    private readonly middles: readonly Base.Point3[];
    private readonly positions: readonly (readonly number[])[];
    private readonly rotors: readonly RotorPlace[];
    private readonly spins: readonly LooseSpin[];
    private readonly stateParts: number;
    private readonly remembered: EngineNumbers;
    readonly inside: readonly NodePair[];

    constructor(private readonly engine: EngineModule, private readonly started: StartedScene, { text, names }: PhysicsModel) {
        try {
            this.model = this.kept(engine.MjModel.from_xml_string(text));
            this.data = this.kept(new engine.MjData(this.model));
            const [body, joint] = [numberOf(engine.mjtObj.mjOBJ_BODY), numberOf(engine.mjtObj.mjOBJ_JOINT)];
            this.bodies = names.nodes.map(name => engine.mj_name2id(this.model, body, name));
            this.middles = started.scene.nodes.map(middleOf);
            this.positions = names.joints.map(joints => joints.map(name => (name === "" ? -1 : this.model.jnt_qposadr[engine.mj_name2id(this.model, joint, name)]!)));
            this.rotors = started.motors.map(({ node, value }): RotorPlace => {
                const { piece: { own }, joint: carrying } = started.scene.nodes[node]!;
                const { step, axes: { type } } = carrying!;
                const along = step.values.findIndex((_, at) => own.model.follows[step.firstValue + at]!.source === value);
                const isBall = type === "ball";
                const first = this.model.jnt_dofadr[engine.mj_name2id(this.model, joint, names.joints[node]![isBall ? 0 : along]!)]!;
                return { first, along: isBall ? step.values[along]!.axis : [1] };
            });
            this.spins = started.scene.nodes.flatMap(({ joint: carrying }, at) => (isDetached(carrying) && started.scene.nodes.every(({ parent }) => parent !== at) ? [this.looseSpin(at, engine.mj_name2id(this.model, joint, names.joints[at]![0]!))] : []));
            this.stateParts = numberOf(engine.mjtState.mjSTATE_INTEGRATION);
            this.remembered = this.kept(new engine.DoubleBuffer(engine.mj_stateSize(this.model, this.stateParts)));
            this.inside = this.insideAtStart();
            this.restart();
        } catch (thrown) {
            this.dispose();
            throw thrown;
        }
    }

    private kept<Made extends EngineHandle>(made: Made): Made {
        this.made.push(made);
        return made;
    }

    private insideAtStart(): NodePair[] {
        this.restart();
        this.engine.mj_forward(this.model, this.data);
        return bodiesInside(this.model, this.data).map(([first, second]) => [first === 0 ? undefined : this.bodies.indexOf(first), this.bodies.indexOf(second)]);
    }

    private looseSpin(node: number, joint: number): LooseSpin {
        const { body_inertia: spreads, body_iquat: turns, jnt_dofadr: firsts } = this.model;
        const body = this.bodies[node]!;
        return { first: firsts[joint]! + PLACE, spread: spreadOf(vectorAt(spreads, body * PLACE)), turn: turnAt(turns, body * TURN) };
    }

    get time(): number {
        return this.data.time;
    }

    get forces(): number[] {
        return [...this.data.actuator_force];
    }

    get isSound(): boolean {
        return this.data.qvel.every(speed => Math.abs(speed) < FASTEST);
    }

    restart(): void {
        this.engine.mj_resetDataKeyframe(this.model, this.data, 0);
    }

    step({ controls, rotors }: MotorTargets, pushes: readonly EnginePush[] = []): void {
        this.data.ctrl.set(controls);
        const { xfrc_applied: applied, qfrc_applied: turned, qvel: speeds } = this.data;
        turned.fill(0);
        this.spins.forEach(loose => { turned.set(spinTorque(loose, vectorAt(speeds, loose.first)), loose.first); });
        this.rotors.forEach(({ first, along }, at) => { along.forEach((share, part) => { turned[first + part]! += share * rotors[at]!; }); });
        applied.fill(0);
        pushes.forEach(({ node, force }) => { force.forEach((part, at) => { applied[this.bodies[node]! * WRENCH + at]! += part; }); });
        this.engine.mj_step(this.model, this.data);
    }

    state(): Float64Array {
        this.engine.mj_getState(this.model, this.data, this.remembered, this.stateParts);
        return this.remembered.GetView().slice();
    }

    restore(state: Float64Array): void {
        this.engine.mj_setState(this.model, this.data, state, this.stateParts);
    }

    places(): LinkPlace[] {
        this.engine.mj_kinematics(this.model, this.data);
        const { xpos, xquat } = this.data;
        const { perMeter } = this.started.scene;
        return this.bodies.map((body, at) => {
            const [turn, middle] = [turnAt(xquat, body * TURN), this.middles[at]!];
            return { turn, move: gapOf(times(vectorAt(xpos, body * PLACE), perMeter), turnedBy(turn, middle)) };
        });
    }

    values(): Map<string, number[]> {
        const { scene: { nodes, pieces, perMeter } } = this.started;
        const { qpos } = this.data;
        const values = new Map([...pieces.values()].map(({ name, own }) => [name, own.values.map(({ modelled }) => modelled)]));
        const places = nodes.some(({ joint }) => joint?.axes.type === "free") ? this.places() : [];
        nodes.forEach(({ piece, joint, relative }, at) => {
            if (joint === undefined) {
                return;
            }
            const { step, axes: { type, name } } = joint;
            const own = values.get(piece.name)!;
            const first = piece.own.values.findIndex(({ joint: owner }) => owner === name);
            if (first < 0) {
                return;
            }
            const from = this.positions[at]!;
            const found = type === "free" ? freeValues(step, placeAfter(placeBack(relative === undefined ? AT_REST : places[relative]!), places[at]!))
                : type === "ball" ? ballValues(step, turnAt(qpos, from[0]!))
                : step.values.map(({ part }, along) => qpos[from[along]!]! / standardOf(part === "slide" ? "offset" : "angle", perMeter));
            own.splice(first, found.length, ...found);
        });
        return values;
    }

    dispose(): void {
        this.made.splice(0).reverse().forEach(made => { made.delete(); });
    }
}
