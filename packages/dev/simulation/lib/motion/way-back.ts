import type { Clock } from "@bitbybit-dev/base";
import { base } from "../kinematics/geometry";
import type { OwnValue } from "../mechanisms/mechanism-types";
import { valuesAt } from "./motion-at";
import type { GlideBack } from "./motion-types";
import { MILLISECONDS, RETURN_SECONDS } from "./motion.constants";

const { math } = base;

const secondsLeft = ({ time, seconds = Infinity, speed, loops }: Clock): number =>
    (loops && seconds !== Infinity ? Infinity : (speed < 0 ? time : seconds - time) / Math.abs(speed));

export class WayBack {
    private glide: GlideBack | undefined;
    private isJump = false;
    private time: number;
    private wasPlaying: boolean;

    constructor(private readonly own: readonly OwnValue[], private readonly clock: Clock, private isAway: boolean) {
        this.time = clock.time;
        this.wasPlaying = clock.isPlaying;
    }

    leave(): void {
        this.isAway = true;
        this.glide = undefined;
    }

    arrive(aim: number[]): number[] {
        this.isAway = false;
        this.glide = undefined;
        return aim;
    }

    notice(milliseconds: number): boolean {
        const { time, isPlaying } = this.clock;
        const hasMoved = time !== this.time;
        const isStarted = isPlaying && !this.wasPlaying;
        this.isJump = hasMoved && milliseconds === 0 && !isStarted;
        this.time = time;
        this.wasPlaying = isPlaying;
        return hasMoved;
    }

    valuesFor(aim: number[], standing: number[], milliseconds: number): number[] {
        if (!this.isAway) {
            return aim;
        }
        const passed = milliseconds / MILLISECONDS;
        if (this.clock.isPlaying && !this.isJump) {
            this.glide ??= { from: standing, seconds: Math.min(RETURN_SECONDS, passed + secondsLeft(this.clock)), passed: 0 };
        }
        const { glide } = this;
        const hasEnded = passed > 0 && !this.clock.isPlaying;
        if (this.isJump || hasEnded) {
            return this.arrive(aim);
        }
        if (glide === undefined) {
            return standing;
        }
        glide.passed += passed;
        if (glide.passed >= glide.seconds) {
            return this.arrive(aim);
        }
        return valuesAt(this.own, { times: [0, 1], values: [glide.from, aim] }, math.smoothstep({ number: glide.passed / glide.seconds }));
    }
}
