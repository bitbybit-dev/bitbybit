
import type { LiveResult, LiveValue, Recipe } from "@bitbybit-dev/base";
import { Clock, LiveVariable, resolveDto } from "@bitbybit-dev/base";
import type { ContextBase } from "../context";
import * as Inputs from "../inputs";
import { valueNow } from "../live/live-items";
import { addToLoop, takeFromLoop } from "../render-loop";
import type * as Resolved from "../resolved-inputs";

const steering = <T>(given: T | LiveValue<T>, set: (now: T) => void): (() => void) => () => {
    const now = valueNow(given) as T | undefined;
    if (now !== undefined) {
        set(now);
    }
};

const setPlaying = (clock: Clock, isPlaying: boolean): void => {
    if (isPlaying) {
        clock.play();
    } else {
        clock.pause();
    }
};

/**
 * Things that change over time. A clock runs with the scene, a live value is worked out anew
 * whenever something it reads has changed, and a live value that is drawn keeps its drawing up to
 * date by itself. For everything else, a function registered here runs once per rendered frame and
 * receives the milliseconds elapsed since the previous one.
 */

export class Time {

    private context: ContextBase;
    constructor(context: ContextBase) {
        this.context = context;
    }

    /**
     * Registers a function to run on every rendered frame, for animation; it receives the
     * milliseconds elapsed since the previous frame, so movement can be scaled by it.
     *
     * The function stays registered until the scene is reset, or until `unregisterRenderFunction` is
     * called with the same function.
     * @param update - The function to call each frame with the milliseconds since the previous one
     * @example
     * ```typescript
     * let angle = 0;
     * bitbybit.time.registerRenderFunction((timePassedMs) => {
     *     angle += timePassedMs * 0.001;
     *     mesh.rotation.y = angle;
     * });
     * ```
     */
    registerRenderFunction(update: (timePassedMs: number) => void): void {
        addToLoop(this.context.renderLoopBag, update);
    }

    /**
     * Stops a function that `registerRenderFunction` registered from running on every frame, such as
     * an animation that has ended.
     *
     * Pass the very function that was registered; any other is ignored. One that was registered twice
     * runs once more until it is unregistered twice. It may unregister itself while it runs.
     * @param update - The function that is to run no longer
     * @example
     * ```typescript
     * const spin = (timePassedMs: number) => { mesh.rotation.y += timePassedMs * 0.001; };
     * bitbybit.time.registerRenderFunction(spin);
     * // Later
     * bitbybit.time.unregisterRenderFunction(spin);
     * ```
     */
    unregisterRenderFunction(update: (timePassedMs: number) => void): void {
        takeFromLoop(this.context.renderLoopBag, update);
    }

    /**
     * Makes a clock that runs with the scene: its time in seconds is a live value, and it can be
     * played, paused and moved.
     *
     * Everything that reads one clock starts, stops and jumps together; its settings may be live. An app
     * of your own calls the functions in `context.renderLoopBag` on every frame, or the clock stands still.
     * @param inputs - How long it runs, whether it starts over, how fast it goes and whether it plays from the start
     * @returns The clock
     * @group live
     * @shortname clock
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const clock = bitbybit.time.clock({ seconds: 4, loops: true });
     * const height = bitbybit.time.live(() => Math.sin(clock.value * Math.PI / 2) * 5);
     * bitbybit.draw.drawAny({ entity: bitbybit.time.live((): Bit.Inputs.Base.Point3 => [0, height.value, 0]) });
     * ```
     */
    clock(inputs: Inputs.Time.ClockDto): Clock {
        const resolved = resolveDto(Inputs.Time.ClockDto, inputs) as Resolved.Time.ClockDto;
        const { seconds, loops, speed, playing } = resolved;
        const clock = new Clock();
        this.context.live.play(
            clock,
            steering(seconds, now => { clock.seconds = now; }),
            steering(loops, now => { clock.loops = now; }),
            steering(speed, now => { clock.speed = now; }),
            steering(playing, now => { setPlaying(clock, now); }),
        );
        return clock;
    }

    /**
     * Makes a live value out of a recipe: the recipe runs again whenever a live value it read has
     * changed, at most once a frame. Draw it, and the drawing keeps up by itself.
     *
     * Read what it depends on through `value`: a clock, a variable, or another live value. A recipe may
     * be asynchronous, as kernel calls are: the last answer then stays until the next one is there.
     * Read the live values before its first `await`, or later with the `read` it is given, as in
     * `read(width)`. Give each slow step a live value of its own, and only the steps a change reaches
     * are done again.
     *
     * Return something new each time rather than changing what was returned before. A shape or a manifold
     * a recipe returned is deleted once a newer one has taken its place, so do not keep it for later
     * use: read it through the live value. One made on the way and not returned stays in memory,
     * which is one more reason to give each step a live value of its own.
     * @param recipe - Works the value out
     * @returns The live value
     * @group live
     * @shortname live value
     * @drawable false
     * @ignore true
     * @beta
     * @example
     * ```typescript
     * const width = bitbybit.time.variable({ value: 10 });
     * const box = bitbybit.time.live(async () => await bitbybit.occt.shapes.solid.createBox({ width: width.value, length: 10, height: 10, center: [0, 0, 0] }));
     * await bitbybit.draw.drawAnyAsync({ entity: box });
     * width.value = 20;
     * ```
     */
    live<T>(recipe: Recipe<T>): LiveResult<T> {
        return this.context.live.value(recipe);
    }

    /**
     * Makes a live value that a script sets, such as from a slider of the page or a reading that
     * arrives.
     *
     * Set its `value`, and everything that reads it follows.
     * @param inputs - The value to start with
     * @returns The live value
     * @group live
     * @shortname live variable
     * @drawable false
     * @ignore true
     * @beta
     * @example
     * ```typescript
     * const radius = bitbybit.time.variable({ value: 2 });
     * document.querySelector("input")!.addEventListener("input", event => {
     *     radius.value = Number((event.target as HTMLInputElement).value);
     * });
     * ```
     */
    variable<T>(inputs: Inputs.Time.VariableDto<T>): LiveVariable<T> {
        return new LiveVariable(inputs.value);
    }

}
