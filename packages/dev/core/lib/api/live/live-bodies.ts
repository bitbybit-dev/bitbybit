import { LiveValue } from "@bitbybit-dev/base";
import type { LiveMotion, WatchObject } from "./live-bodies-types";
import { valueNow } from "./live-items";
import type { LiveScene } from "./live-scene";

/**
 * Moves drawn objects along with something that changes, such as the pose of a robot that is
 * pulled: an object placed by a live value is placed again whenever that has changed, for as long
 * as it is in the scene or until it is placed anew.
 * @beta Methods may be added.
 */
export class LiveBodies<TBody extends object> {
    private readonly motions = new WeakMap<TBody, LiveMotion>();

    constructor(private readonly live: LiveScene, private readonly watch: WatchObject<TBody>) { }

    /**
     * Places an object by a value, and again after every change of it when it is a live value.
     * @param body - The drawn object
     * @param value - What it is placed by, in place of what placed it before
     * @param place - Places it
     */
    move<T>(body: TBody, value: T | LiveValue<T>, place: (value: T) => void): void {
        const motion = this.motionBy(value, place);
        const earlier = this.motions.get(body);
        this.rest(earlier);
        if (earlier !== undefined) {
            Object.assign(earlier, motion);
        } else if (motion.work !== undefined) {
            this.begin(body, motion);
        }
    }

    private motionBy<T>(value: T | LiveValue<T>, place: (value: T) => void): LiveMotion {
        if (!(value instanceof LiveValue)) {
            place(value);
            return { work: undefined, following: undefined };
        }
        const work = (): void => {
            const now = valueNow(value) as T | undefined;
            if (now !== undefined) {
                place(now);
            }
        };
        return { work, following: this.live.follow(work) };
    }

    private begin(body: TBody, motion: LiveMotion): void {
        this.motions.set(body, motion);
        this.watch(body, {
            taken: () => { this.rest(motion); },
            back: () => {
                if (motion.following === undefined && motion.work !== undefined) {
                    motion.following = this.live.follow(motion.work);
                }
            },
            gone: () => { this.rest(motion); },
        });
    }

    private rest(motion: LiveMotion | undefined): void {
        motion?.following?.end();
        if (motion !== undefined) {
            motion.following = undefined;
        }
    }
}
