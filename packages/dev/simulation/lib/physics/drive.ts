import type { Simulation } from "../api/inputs/simulation-inputs";
import type { CellMoment, ValuesNow } from "../cells/cell-types";
import { closedAt } from "../mechanisms/posed";
import { controlsOf } from "./controls";
import { momentIn, movedObjects } from "./given-scene";
import type { MotorPath, MotorTargets, StartedScene } from "./physics-types";
import { CORNER_STEPS, FADE, START_SECONDS, STEP } from "./physics.constants";

type Motion = Simulation.MechanismMotion | Simulation.CellMotion;

const KEPT_ROWS = 2 * (CORNER_STEPS + 2);
const WINDOW = 2 * CORNER_STEPS * STEP;
const AT_REST: MotorPath = { place: 0, speed: 0, pace: 0 };

const faded = (time: number, place: number, speed: number): MotorPath => {
    const share = Math.min(1, time / START_SECONDS);
    if (share === 1) {
        return AT_REST;
    }
    const left = 1 - share;
    const [bent, steep] = [2 * (share * left), 2 * share - 1];
    return {
        place: left ** 2 * ((1 + 2 * share) * place + time * speed), speed: (left ** 2 - bent) * speed - FADE * share * left * place / START_SECONDS,
        pace: (FADE * steep * place / START_SECONDS + (2 * (share - left) - 2 * left) * speed) / START_SECONDS,
    };
};

export class Drive {
    private readonly still: MotorTargets;
    private readonly moved: readonly string[];
    private readonly rows = new Map<number, readonly number[]>();
    private readonly begins: readonly MotorPath[];

    constructor(private readonly started: StartedScene, private readonly start: CellMoment, private readonly motion: Motion | undefined) {
        this.still = { controls: started.controls, rotors: started.motors.map(() => 0) };
        this.moved = motion === undefined ? [] : movedObjects(started.scene, motion);
        this.begins = motion === undefined ? [] : this.rounded(0).map(({ place, ...path }, at) => ({ ...path, place: place - started.controls[at]! }));
    }

    at(step: number): MotorTargets {
        const { motors } = this.started;
        if (this.motion === undefined || motors.length === 0) {
            return this.still;
        }
        const path = this.rounded(step).map((rounded, at) => {
            const { place, speed, pace } = faded(step * STEP, this.begins[at]!.place, this.begins[at]!.speed);
            return { place: rounded.place - place, speed: rounded.speed - speed, pace: rounded.pace - pace };
        });
        return {
            controls: motors.map(({ stiffness, damping }, at) => path[at]!.place + damping / stiffness * path[at]!.speed),
            rotors: motors.map(({ armature }, at) => armature * path[at]!.pace),
        };
    }

    private rounded(step: number): MotorPath[] {
        const [first, last] = [step - CORNER_STEPS, step + CORNER_STEPS];
        const [before, start, afterStart] = [this.row(first - 1), this.row(first), this.row(first + 1)];
        const sums = [...start].map(value => value / 2);
        for (let between = first + 1; between < last; between++) {
            this.row(between).forEach((value, at) => { sums[at]! += value; });
        }
        const [beforeEnd, end, next] = [this.row(last - 1), this.row(last), this.row(last + 1)];
        return sums.map((sum, at): MotorPath => ({
            place: (sum + end[at]! / 2) / (2 * CORNER_STEPS), speed: (end[at]! - start[at]!) / WINDOW,
            pace: (next[at]! - beforeEnd[at]! - afterStart[at]! + before[at]!) / (2 * STEP * WINDOW),
        }));
    }

    private row(step: number): readonly number[] {
        const known = this.rows.get(step);
        if (known !== undefined) {
            return known;
        }
        const { scene, motors } = this.started;
        const { values } = momentIn(scene, this.start, this.motion, Math.max(0, step * STEP));
        const closed: ValuesNow = new Map([...values, ...this.moved.map((name): [string, readonly number[]] => [name, closedAt(scene.pieces.get(name)!.own, values.get(name)!).placement.values])]);
        const row = controlsOf(scene, motors, closed);
        this.rows.set(step, row);
        if (this.rows.size > KEPT_ROWS) {
            this.rows.delete(this.rows.keys().next().value!);
        }
        return row;
    }
}
