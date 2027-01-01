import { InputError } from "../kernel-calls/errors";
import { isFiniteNumber } from "../kernel-calls/unknown-values";
import { clamped, wrapped } from "../services/helpers/geometry/scalars";
import { Changes } from "./changes";
import type { ClockOptions } from "./live-types";
import { LiveValue } from "./live-value";
import { MILLISECONDS } from "./live.constants";

const checked = (number: number, property: string): number => {
    if (!isFiniteNumber(number)) {
        throw new InputError(`\`${property}\` must be a finite number.`, property);
    }
    return number;
};

const checkedEnd = (seconds: number | undefined): number | undefined => {
    if (seconds !== undefined && !(checked(seconds, "seconds") > 0)) {
        throw new InputError("`seconds` must be above 0; leave it out for a clock that runs on.", "seconds");
    }
    return seconds;
};

/**
 * A clock that everything moving runs by; its value is its time in seconds. It does not run by
 * itself: something that knows how much time has passed, such as a frame loop, calls `advance`.
 * Several things can follow one clock, and then they start, stop and jump together.
 * @beta Members may be added.
 */
export class Clock extends LiveValue<number> {
    private now = 0;
    private endsAt: number | undefined;
    private startsOver: boolean;
    private pace: number;
    private isRunning = false;
    private readonly changes = new Changes<[milliseconds: number]>();
    private readonly settings = new Changes();

    /**
     * Makes a clock, standing at 0; one that runs back from the start stands at its end.
     * @param options - How long it runs, whether it starts over, how fast it goes and whether it plays from the start
     */
    constructor({ seconds, loops = false, speed = 1, playing = false }: ClockOptions = {}) {
        super();
        this.pace = checked(speed, "speed");
        this.endsAt = checkedEnd(seconds);
        this.startsOver = loops;
        if (playing) {
            this.play();
        }
    }

    /**
     * The time now, in seconds.
     */
    get time(): number {
        this.changes.read();
        return this.now;
    }

    /**
     * The time now, in seconds, as `time` gives it.
     */
    override get value(): number {
        return this.time;
    }

    /**
     * Whether it runs.
     */
    get isPlaying(): boolean {
        this.changes.read();
        return this.isRunning;
    }

    /**
     * When it ends, in seconds. Without an end it runs on. A clock that is past an earlier end moves
     * back to it.
     */
    get seconds(): number | undefined {
        this.settings.read();
        return this.endsAt;
    }

    set seconds(seconds: number | undefined) {
        const isOther = this.endsAt !== checkedEnd(seconds);
        this.endsAt = seconds;
        const tellings = isOther ? this.settings.outdateReaders() : [];
        if (this.now > this.last) {
            this.seek(this.last);
        }
        tellings.forEach(tell => { tell(); });
    }

    /**
     * Whether it starts over at its end instead of stopping there.
     */
    get loops(): boolean {
        this.settings.read();
        return this.startsOver;
    }

    set loops(loops: boolean) {
        const isOther = this.startsOver !== loops;
        this.startsOver = loops;
        if (isOther) {
            this.settings.tell();
        }
    }

    /**
     * How fast it runs: 1 is real time, 2 twice as fast, and a negative speed runs back.
     */
    get speed(): number {
        this.settings.read();
        return this.pace;
    }

    set speed(speed: number) {
        const isOther = this.pace !== checked(speed, "speed");
        this.pace = speed;
        if (isOther) {
            this.settings.tell();
        }
    }

    /**
     * Lets it run. At its end it starts over.
     */
    play(): void {
        if (this.isRunning) {
            return;
        }
        if (this.endsAt !== undefined && this.isAtItsEnd()) {
            this.now = this.pace < 0 ? this.endsAt : 0;
        }
        this.isRunning = true;
        this.changes.tell(0);
    }

    /**
     * Stops it where it is.
     */
    pause(): void {
        if (this.isRunning) {
            this.isRunning = false;
            this.changes.tell(0);
        }
    }

    /**
     * Jumps to a time, no further than its start and its end.
     * @param time - The time in seconds
     */
    seek(time: number): void {
        this.now = this.held(checked(time, "time"));
        this.changes.tell(0);
    }

    /**
     * Moves it on, when it runs.
     * @param milliseconds - The time that has passed, as a frame loop gives it
     */
    advance(milliseconds: number): void {
        const passed = checked(milliseconds, "milliseconds") * this.pace / MILLISECONDS;
        if (!this.isRunning || passed === 0) {
            return;
        }
        const next = this.now + passed;
        this.now = this.startsOver && this.endsAt !== undefined ? wrapped(next, 0, this.endsAt) : this.held(next);
        this.isRunning = this.startsOver || !this.isAtItsEnd();
        this.changes.tell(milliseconds);
    }

    /**
     * Asks to be told whenever its time changes, and when it starts or stops.
     * @param changed - Called after a change, with the milliseconds that `advance` was given; 0 when
     * the clock was started, stopped or moved by hand
     * @returns A function that ends the telling
     */
    override subscribe(changed: (milliseconds: number) => void): () => void {
        return this.changes.subscribe(changed);
    }

    private get last(): number {
        return this.endsAt ?? Infinity;
    }

    private held(time: number): number {
        return clamped(time, 0, this.last);
    }

    private isAtItsEnd(): boolean {
        return this.now === (this.pace < 0 ? 0 : this.last);
    }
}
