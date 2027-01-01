/* eslint-disable @typescript-eslint/no-namespace */
import type { LiveValue } from "@bitbybit-dev/base";

/**
 * Parameters for time and animation: how a clock runs and what a live variable starts with.
 */
export namespace Time {
    /**
     * When a clock ends, how fast it goes and whether it plays, for `time.clock`.
     * @beta
     */
    export class ClockDto {
        constructor(seconds?: number | LiveValue<number>, loops?: boolean | LiveValue<boolean>, speed?: number | LiveValue<number>, playing?: boolean | LiveValue<boolean>) {
            if (seconds !== undefined) { this.seconds = seconds; }
            if (loops !== undefined) { this.loops = loops; }
            if (speed !== undefined) { this.speed = speed; }
            if (playing !== undefined) { this.playing = playing; }
        }
        /**
         * When it ends, in seconds. Left out, it runs on. A live value moves the end while it runs.
         * @default undefined
         * @optional true
         * @minimum 0
         * @exclusiveMinimum true
         * @maximum Infinity
         * @step 1
         */
        seconds?: number | LiveValue<number> | undefined;
        /**
         * Whether it starts over at its end instead of stopping there. A live value changes it while it
         * runs.
         * @default false
         */
        loops?: boolean | LiveValue<boolean> | undefined = false;
        /**
         * How fast it runs: 1 is real time, 2 twice as fast, and a negative speed runs back. A live
         * value changes it while it runs.
         * @default 1
         * @minimum -Infinity
         * @maximum Infinity
         * @step 0.1
         */
        speed?: number | LiveValue<number> | undefined = 1;
        /**
         * Whether it plays from the start; one that does not waits for its `play`. A live value starts
         * and stops it.
         * @default true
         */
        playing?: boolean | LiveValue<boolean> | undefined = true;
    }
    /**
     * What a live variable starts with, for `time.variable`.
     * @beta
     */
    export class VariableDto<T> {
        constructor(value?: T) {
            if (value !== undefined) { this.value = value; }
        }
        /**
         * The value to start with.
         * @default undefined
         */
        value!: T;
    }
    /**
     * A message to send from a page embedded in an iframe to the page that embeds it, using the
     * browser's `postMessage`: the data and the origin allowed to receive it.
     */
    export class PostFromIframe {
        constructor(data?: any, targetOrigin?: string) {
            if (data !== undefined) { this.data = data; }
            if (targetOrigin !== undefined) { this.targetOrigin = targetOrigin; }
        }
        /**
         * The value to send; it is copied across, so it must be serializable
         */
        data!: any;
        /**
         * Origin of the page allowed to receive the message, such as `https://example.com`; only a
         * page from that origin gets it
         */
        targetOrigin!: string;
    }
}
