import type { Clock } from "@bitbybit-dev/base";
import { LiveValue } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { playedAt } from "./cell-pose";
import type { CellPieces, PoseAtTime } from "./cell-types";

export class PlayedCell extends LiveValue<Simulation.CellPose> implements Simulation.LiveCell {
    private last: PoseAtTime | undefined;

    constructor(private readonly pieces: CellPieces, private readonly motion: Simulation.CellMotion | undefined, readonly clock: Clock, private readonly loops: boolean) {
        super();
    }

    override get value(): Simulation.CellPose {
        return this.played.pose;
    }

    get message(): string {
        return this.played.message;
    }

    get pose(): Simulation.CellPose {
        return this.value;
    }

    private get played(): PoseAtTime {
        const { time } = this.clock;
        if (this.last?.time !== time) {
            this.last = { time, ...playedAt(this.pieces, this.motion, time, this.loops) };
        }
        return this.last;
    }

    override subscribe(changed: () => void): () => void {
        return this.clock.subscribe(() => { changed(); });
    }
}
