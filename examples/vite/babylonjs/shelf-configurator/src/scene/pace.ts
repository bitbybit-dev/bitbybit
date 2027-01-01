import type { AbstractEngine } from "@babylonjs/core";

const FRAMES_WATCHED = 40;
const SLOW_FRAME = 24;
const INTERRUPTED_FRAME = 250;
const COARSER = 1.25;
const COARSEST = 1.5;
const WORTH_IT = 0.92;

export class Pace {
    private readonly engine: AbstractEngine;
    private times: number[] = [];
    private before: number | undefined;
    private decided = false;

    constructor(engine: AbstractEngine) {
        this.engine = engine;
    }

    follow(): void {
        const time = this.engine.getDeltaTime();
        if (this.decided || time > INTERRUPTED_FRAME || this.times.push(time) < FRAMES_WATCHED) {
            return;
        }
        const middle = this.times.sort((a, b) => a - b)[FRAMES_WATCHED / 2] ?? 0;
        this.times = [];
        const level = this.engine.getHardwareScalingLevel();
        if (this.before !== undefined && middle > this.before * WORTH_IT) {
            this.engine.setHardwareScalingLevel(level / COARSER);
            this.decided = true;
        } else if (middle > SLOW_FRAME && level * COARSER <= COARSEST) {
            this.before = middle;
            this.engine.setHardwareScalingLevel(level * COARSER);
        } else {
            this.before = undefined;
        }
    }
}
