import type { AnsweredObjects, Recipe } from "@bitbybit-dev/base";
import { LiveResult, LiveValue, isPromise, isRecord, reportUncaught } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { addToLoop, takeFromLoop } from "../render-loop";
import type { FrameFunction } from "../render-loop-types";
import { LiveFollower } from "./live-follower";
import { LiveItems, isAnyInputLive } from "./live-items";
import type { ListWork } from "./live-lists-types";
import type { CanBeDisposed, Following, Gathered, HoldingRecipe, Playable } from "./live-scene-types";
import { ListsWorkedOver } from "./lists-worked-over";
import { LONGEST_FRAME_MS } from "./live.constants";

const canBeDisposed = (made: unknown): made is CanBeDisposed => isRecord(made) && typeof made["dispose"] === "function";

/**
 * Everything in a scene that changes by itself: it moves the clocks on and does again what follows
 * a live value, each at most once a frame. It takes part in the frame loop only while something
 * plays or waits to be done, so a scene at rest costs nothing.
 * @beta Members may be added.
 */
export class LiveScene {
    private readonly playables = new Map<Playable, () => void>();
    private readonly playing = new Set<Playable>();
    private readonly followers = new Set<LiveFollower>();
    private readonly due = new Set<LiveFollower>();
    private readonly kernels: AnsweredObjects[] = [];
    private readonly lists = new Set<LiveItems>();
    private readonly disposables = new Set<CanBeDisposed>();
    private isFirstTurn = true;
    private started: (() => void)[] | undefined;
    private runsAgain = 0;

    constructor(private readonly loop: () => FrameFunction[]) { }

    /**
     * Whether anything here may still change by itself: a clock that was not stopped, or work that
     * follows a live value.
     */
    get isAtWork(): boolean {
        return this.playables.size > 0 || this.followers.size > 0;
    }

    /**
     * Whether something is being done again just now because a live value has changed, up to the end of
     * what it does in the background. For what is only to be done when a person asks for it.
     */
    get isWorkingAgain(): boolean {
        return this.runsAgain > 0;
    }

    /**
     * Moves something on with every frame, whenever it plays, until `stop` or `clear`.
     * @param playable - The clock, or anything else that moves on with time
     * @param steering - Work that steers it, such as setting its speed, done again whenever a live value it read has changed
     */
    play(playable: Playable, ...steering: readonly (() => void)[]): void {
        this.stop(playable);
        const startWhenPlaying = (): void => {
            if (playable.isPlaying && !this.playing.has(playable)) {
                this.playing.add(playable);
                this.join();
            }
        };
        const leaving = [playable.subscribe(startWhenPlaying)];
        this.playables.set(playable, () => { leaving.forEach(leave => { leave(); }); });
        try {
            steering.forEach(steer => {
                const following = this.follow(steer);
                leaving.push(() => { following.end(); });
            });
        } catch (error) {
            this.stop(playable);
            throw error;
        }
        LiveValue.withoutFollowing(startWhenPlaying);
        this.started?.push(() => { this.stop(playable); });
    }

    /**
     * Takes something `play` was given out of the scene: it stands still from now on, and nothing
     * steers it any more.
     * @param playable - The clock, or anything else that moves on with time
     */
    stop(playable: Playable): void {
        this.playables.get(playable)?.();
        this.playables.delete(playable);
        this.playing.delete(playable);
    }

    /**
     * Lets go of what a call made when that changes by itself: a clock is stopped, and any other live
     * value is disposed of where it can be. Everything else is left alone.
     * @param made - What the call made
     * @param isDisposable - Whether anything that can be disposed of is, such as an object of the scene
     */
    release(made: unknown, isDisposable = false): void {
        this.stop(made as Playable);
        if ((isDisposable || made instanceof LiveValue) && canBeDisposed(made)) {
            made.dispose();
        }
    }

    /**
     * Notes something that holds on to a clock, to memory or to the scene, such as a live mechanism, so that
     * it is disposed of with everything else that the recipe making it has started, or by `clear`.
     * @param made - What to dispose of
     * @returns A function that forgets it, for when something else has disposed of it
     */
    disposesOf(made: CanBeDisposed): () => void {
        this.disposables.add(made);
        this.started?.push(() => {
            if (this.disposables.delete(made)) {
                made.dispose();
            }
        });
        return () => { this.disposables.delete(made); };
    }

    /**
     * Does something, and notes the clocks and the following work it starts in the scene, and what
     * `disposesOf` is told of, all before its first `await` when it is asynchronous.
     * @param work - What to do
     * @returns What it gave, and what ends all that it started
     */
    gather<T>(work: () => T): Gathered<T> {
        const before = this.started;
        const started: (() => void)[] = [];
        this.started = started;
        const end = (): void => { started.splice(0).forEach(stop => { stop(); }); };
        try {
            const made = work();
            return { made, end, hasStarted: started.length > 0 };
        } catch (error) {
            end();
            throw error;
        } finally {
            this.started = before;
        }
    }

    /**
     * Does work now, and again in the next frame after a live value it read has changed. Work that
     * returns a promise is done one at a time.
     *
     * An error of the first time ends it and is thrown, or given by `firstDone` to whoever waits for
     * work that takes a while. Any other is reported as an uncaught error, once until the work succeeds
     * again, and the work is tried again after the next change.
     * @param work - The work, reading the live values it depends on
     * @param isEndedByFirstError - False for work whose first error is to be treated like a later one
     * @param over - Called once when it is ended, by whatever ends it
     * @returns What ends it and tells of its first time
     */
    follow(work: () => void | Promise<void>, isEndedByFirstError = true, over?: () => void): Following {
        const follower = new LiveFollower(this.countingRepeats(work), isEndedByFirstError, {
            again: asked => {
                this.due.add(asked);
                this.join();
            },
            ended: ended => {
                this.due.delete(ended);
                this.followers.delete(ended);
                over?.();
            },
        });
        this.followers.add(follower);
        LiveValue.withoutFollowing(() => { follower.begin(); });
        this.started?.push(() => { follower.end(); });
        return follower;
    }

    /**
     * Makes a live value out of a recipe. What a kernel made for an answer of it, such as a shape, is
     * deleted once a newer answer has replaced it and nothing works with it any more.
     *
     * Only what the answer itself holds is deleted, and only when the kernel handed it to nobody else.
     * A clock or a live mechanism that the recipe made ends with the answer too. A recipe that reads a
     * live value after an `await` does so with the `read` it is given.
     * @param recipe - Works the value out, reading the live values it depends on
     * @returns The live value
     */
    value<T>(recipe: Recipe<T>): LiveResult<T> {
        const holding = this.holding(recipe);
        return new LiveResult(holding.recipe, holding.hold);
    }

    /**
     * Does what one step of a script does with the items it was given. When some of them
     * change, the results are a list that changes with them: the step is done again after every change,
     * for as long as somebody reads or follows the list. Otherwise it is done once, here and now.
     *
     * A step that fails gives no results until it succeeds again, so what follows it goes on by itself
     * afterwards; why it failed is told, not thrown. What a kernel made for a result is let go of as in `value`.
     * @param asked - The items and the work
     * @returns What the work gives, or a `LiveItems` when it is to be done again
     */
    overLists(asked: ListWork): unknown {
        const { lists, follows, work } = asked;
        if (!isAnyInputLive(lists, follows)) {
            return work(Object.fromEntries(Object.entries(lists).map(([name, items]) => [name, [...items]])));
        }
        const over = new ListsWorkedOver(asked);
        const { recipe, hold } = this.holding(over.recipe);
        const items = new LiveItems(recipe, results => {
            const letGo = hold(results);
            return () => {
                letGo();
                over.letGoOf(results);
            };
        }, ended => { this.lists.delete(ended); });
        this.lists.add(items);
        return items;
    }

    /**
     * Has the scene go on for one more frame, for something drawn in it that still moves.
     */
    askForFrame(): void {
        this.join();
    }

    /**
     * Has the live values made from now on let go of what a kernel made for them.
     * @param answered - What the kernel's worker answered with
     */
    letsGoOf(answered: AnsweredObjects): void {
        this.kernels.push(answered);
    }

    /**
     * Ends everything, and disposes of what `disposesOf` was told of, as a new run of a script needs it. What is
     * drawn stays.
     */
    clear(): void {
        [...this.playables.keys()].forEach(playable => { this.stop(playable); });
        [...this.followers].forEach(follower => { follower.end(); });
        [...this.lists].forEach(items => { items.end(); });
        [...this.disposables].forEach(made => {
            try {
                made.dispose();
            } catch (error) {
                reportUncaught(error);
            }
        });
        this.disposables.clear();
        this.leave();
    }

    private readonly turn = (milliseconds: number): void => {
        const passed = this.isFirstTurn ? 0 : clamped(milliseconds, 0, LONGEST_FRAME_MS);
        this.isFirstTurn = false;
        this.playing.forEach(playable => {
            if (playable.isPlaying) {
                playable.advance(passed);
            }
            if (!playable.isPlaying) {
                this.playing.delete(playable);
            }
        });
        const due = [...this.due];
        this.due.clear();
        due.forEach(follower => { follower.doAgain(); });
        if (this.playing.size === 0 && this.due.size === 0) {
            this.leave();
        }
    };

    private holding<T>(given: Recipe<T>): HoldingRecipe<T> {
        const recipe = this.countingRepeats(given);
        let marks: readonly number[] = [];
        let endStarted = (): void => undefined;
        return {
            recipe: read => {
                const marked = this.kernels.map(kernel => kernel.mark());
                const { made, end } = this.gather(() => recipe(read));
                marks = isPromise(made) ? marked : [];
                endStarted = end;
                if (isPromise(made)) {
                    made.then(undefined, end);
                }
                return made;
            },
            hold: answer => {
                const end = endStarted;
                const lettingGo = marks.map((mark, index) => this.kernels[index]!.hold(answer, mark));
                return () => {
                    end();
                    lettingGo.forEach(letGo => { letGo(); });
                };
            },
        };
    }

    private countingRepeats<TGiven extends readonly unknown[], T>(work: (...given: TGiven) => T): (...given: TGiven) => T {
        let isFirst = true;
        const over = (): void => { this.runsAgain -= 1; };
        return (...given) => {
            if (isFirst) {
                const made = work(...given);
                isFirst = false;
                return made;
            }
            this.runsAgain += 1;
            let made: T | undefined;
            try {
                made = work(...given);
                return made;
            } finally {
                if (isPromise(made)) {
                    made.then(over, over);
                } else {
                    over();
                }
            }
        };
    }

    private join(): void {
        const loop = this.loop();
        if (!loop.includes(this.turn)) {
            this.isFirstTurn = true;
            addToLoop(loop, this.turn);
        }
    }

    private leave(): void {
        takeFromLoop(this.loop(), this.turn);
    }
}
