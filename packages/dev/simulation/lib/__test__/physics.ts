import type { Base } from "@bitbybit-dev/base";
import loadMujoco from "@mujoco/mujoco";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { SimulationService } from "../api/simulation-service";
import { distanceOf, placedPoint } from "../kinematics/geometry";
import { GROUND } from "../kinematics/kinematics.constants";
import { Drive } from "../physics/drive";
import { EngineRun, isEngineModule } from "../physics/engine-run";
import { givenScene, momentOf } from "../physics/given-scene";
import { physicsModel } from "../physics/mjcf";
import { physicalScene } from "../physics/physical-scene";
import type { EngineHandle, EngineModel, EngineModule, SceneFloor, StartedScene } from "../physics/physics-types";
import { STANDARD_DENSITY, STEP } from "../physics/physics.constants";
import { KnownShapes } from "../physics/shape-facts";
import { startedScene } from "../physics/started-scene";

export const EARTH: Base.Vector3 = [0, -9.81, 0];
export const FLOOR: SceneFloor = { up: [0, 1, 0], height: 0 };

export const loadedEngine = async (): Promise<EngineModule> => {
    const loaded: unknown = await loadMujoco();
    if (!isEngineModule(loaded)) {
        throw new Error("The physics engine did not load.");
    }
    return loaded;
};

export interface WatchedEngine {
    readonly engine: EngineModule;
    readonly alive: () => number;
}

export const watchedEngine = (real: EngineModule, broken: Partial<EngineModule>): WatchedEngine => {
    let alive = 0;
    const watched = <Handle extends EngineHandle>(handle: Handle): Handle => {
        const free = handle.delete.bind(handle);
        alive += 1;
        return Object.defineProperty(handle, "delete", { value: () => {
            alive -= 1;
            free();
        } });
    };
    const changed: Partial<EngineModule> = {
        MjModel: { from_xml_string: text => watched(real.MjModel.from_xml_string(text)) },
        MjData: new Proxy(real.MjData, { construct: (Data, [model]: [EngineModel]) => watched(new Data(model)) }),
        DoubleBuffer: new Proxy(real.DoubleBuffer, { construct: (Numbers, [count]: [number]) => watched(new Numbers(count)) }),
        ...broken,
    };
    const engine = new Proxy(real, { get: (target, name): unknown => Reflect.get(name in changed ? changed : target, name) });
    return { engine, alive: () => alive };
};

export interface Trial {
    readonly started: StartedScene;
    readonly run: EngineRun;
    readonly text: string;
    readonly until: (seconds: number, seen?: (run: EngineRun) => void) => EngineRun;
}

export interface TrialAsked {
    readonly values?: number[];
    readonly motion?: Simulation.MechanismMotion | Simulation.CellMotion;
    readonly gravity?: Base.Vector3;
    readonly floor?: SceneFloor;
    readonly edit?: (text: string) => string;
}

export const trial = (engine: EngineModule, scene: Simulation.Mechanism | Simulation.Cell, { values, motion, gravity = EARTH, floor, edit = text => text }: TrialAsked = {}): Trial => {
    const shapes = new KnownShapes();
    const given = givenScene(scene);
    const physical = physicalScene(given, shape => shapes.of(shape), STANDARD_DENSITY);
    const start = momentOf(given, values);
    const started = startedScene(physical, start, motion, { gravity, floor });
    const model = physicsModel(started);
    const run = new EngineRun(engine, started, { ...model, text: edit(model.text) });
    const drive = new Drive(started, start, motion);
    return {
        started, run, text: model.text,
        until: (seconds, seen) => {
            for (let step = Math.round(run.time / STEP); step < Math.round(seconds / STEP); step++) {
                run.step(drive.at(step));
                seen?.(run);
            }
            return run;
        },
    };
};

const SHAKING = { reach: 0.05, rate: 1.5, seconds: 10, steps: 100 } as const;

const service = new SimulationService();

export const heldPart = (mass: number, force: number): { readonly cell: Simulation.Cell; readonly motion: Simulation.CellMotion } => {
    const { cells, tools } = service;
    const hand = tools.gripper({});
    const shaker: Simulation.MechanismJoint = { name: "shaker", type: "slider", child: "palm", frame: { origin: [0, 0, 0], normal: [1, 0, 0], direction: [0, 1, 0] } };
    const gripper = { ...hand, joints: [shaker, ...hand.joints.map(joint => (joint.follows === undefined && joint.type === "slider" ? { ...joint, motor: { force } } : joint))] };
    const cell = cells.create({
        objects: [
            cells.object({ name: "gripper", mechanism: gripper }),
            cells.object({ name: "part", mechanism: cells.part({ length: 0.06, width: 0.05, height: 0.06, mass }), on: "gripper", place: "tcp", loose: true }),
        ],
    });
    const times = Array.from({ length: SHAKING.seconds * SHAKING.steps + 1 }, (_, at) => at / SHAKING.steps);
    const values = times.map(time => [SHAKING.reach * Math.min(1, time) * Math.sin(2 * Math.PI * SHAKING.rate * time), Math.max(0, 0.0251 * (1 - time * 10))]);
    return { cell, motion: { schemaVersion: 1, seconds: SHAKING.seconds, moves: [{ object: "gripper", motion: { schemaVersion: 1, times, values } }], handovers: [] } };
};

export const gapsOf = ({ started: { scene: { pieces, nodeOf, groundOf } }, run }: Trial): number[] => {
    const places = run.places();
    return [...pieces.values()].flatMap(({ name, own }) => own.joints.filter(({ closesLoop }) => closesLoop).map(({ link, child, axes, childAxes }) => {
        const at = (on: number, place: Base.Point3): Base.Point3 => placedPoint(places[on === GROUND ? groundOf.get(name)! : nodeOf.get(name)![on]!]!, place);
        return distanceOf(at(link, axes.origin), at(child, childAxes.origin));
    }));
};
