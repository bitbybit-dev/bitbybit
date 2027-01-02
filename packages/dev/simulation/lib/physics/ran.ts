import type { Simulation } from "../api/inputs/simulation-inputs";
import { nextTask } from "../motion/next-task";
import { Drive } from "./drive";
import { EngineRun } from "./engine-run";
import { objectsInside } from "./inside-at-start";
import { estimatedLinks, greater, lostLinks, motorLoads } from "./motor-loads";
import type { BuiltScene, EngineModule, MotorNeed, PhysicsSetup } from "./physics-types";
import { FORMAT, JUMP_BUDGET, SETTLING_SECONDS, STEP, STEPS_IN_A_ROW } from "./physics.constants";
import { pushesAt, timedPush } from "./pushes";
import { ranMessage } from "./wording";

const motionOf = (times: readonly number[], values: readonly number[][]): Simulation.MechanismMotion => ({ schemaVersion: FORMAT, times: [...times], values: [...values] });

export const physicsRun = async (engine: EngineModule, { started, model }: BuiltScene, { given, start, motion, pushes }: PhysicsSetup, seconds: number): Promise<Simulation.PhysicsRun> => {
    const run = new EngineRun(engine, started, model);
    try {
        const { scene, motors } = started;
        const drive = new Drive(started, start, motion);
        const timed = pushes.map(push => timedPush(scene, push));
        const times = [0];
        const rows = new Map([...run.values()].map(([name, values]) => [name, [values]]));
        const last = Math.max(1, Math.ceil(seconds / STEP - STEP));
        let needs: readonly MotorNeed[] = motors.map(() => ({ force: 0, time: 0 }));
        let [step, rests] = [0, performance.now() + JUMP_BUDGET];
        for (; step < last; step++) {
            const time = step * STEP;
            run.step(drive.at(step), pushesAt(timed, time));
            if (!run.isSound) {
                break;
            }
            if (time >= Math.min(SETTLING_SECONDS, seconds / 2)) {
                const { forces } = run;
                needs = needs.map((most, at) => greater(most, forces[at]!, time));
            }
            if ((step + 1) % STEPS_IN_A_ROW === 0 || step + 1 === last) {
                times.push((step + 1) * STEP);
                run.values().forEach((values, name) => { rows.get(name)!.push(values); });
            }
            if (performance.now() > rests) {
                await nextTask();
                rests = performance.now() + JUMP_BUDGET;
            }
        }
        const ok = step >= last;
        const loads = motorLoads(scene, motors, needs);
        const estimated = estimatedLinks(scene);
        const moved = [...rows].filter(([, values]) => values[0]!.length > 0);
        const moves: Pick<Simulation.PhysicsRun, "motion" | "cellMotion"> = given.isAlone ? { motion: motionOf(times, moved[0]?.[1] ?? times.map(() => [])) }
            : { cellMotion: { schemaVersion: FORMAT, seconds: times.at(-1)!, moves: moved.map(([object, values]) => ({ object, motion: motionOf(times, values) })), handovers: [] } };
        return { ok, message: ranMessage({ ok, seconds: step * STEP, loads, estimated, lost: lostLinks(scene), inside: objectsInside(scene, run.inside) }), ...moves, loads, estimated };
    } finally {
        run.dispose();
    }
};
