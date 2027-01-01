import { reportUncaught } from "../kernel-calls/report-uncaught";
import type { LiveReader, ReadSource, Telling, Told } from "./live-types";
import { currentReader, readBy } from "./reading";

/**
 * Tells everyone who asked that something changed. For anything that holds a state of its own and
 * is to be followed: call `read` wherever the state is read and `tell` after every change of it,
 * and a live value that reads it is worked out again by itself.
 * @beta Methods may be added.
 */
export class Changes<T extends readonly unknown[] = []> implements ReadSource {
    private readonly listeners = new Set<Told<T>>();
    private readonly readers = new Set<LiveReader>();

    /**
     * Notes that the state is being read, so that the live value whose recipe reads it follows it.
     * Outside a recipe it does nothing.
     */
    read(): void {
        const reader = currentReader();
        if (reader !== undefined) {
            this.readers.add(reader);
            reader.reads(this);
        }
    }

    /**
     * Asks to be told after every change.
     * @param changed - Called after a change, with what `tell` was given
     * @returns A function that ends the telling
     */
    subscribe(changed: Told<T>): () => void {
        const told: Told<T> = (...what) => { changed(...what); };
        this.listeners.add(told);
        return () => { this.listeners.delete(told); };
    }

    /**
     * Tells everyone. Every live value that read the state is outdated before anyone is told, so
     * whoever reads one from here on gets the new answer. Where one who is told fails, that is
     * reported as an uncaught error and the others are told all the same.
     * @param what - What to tell them
     */
    tell(...what: T): void {
        const others = this.outdateReaders();
        this.tellListeners(...what);
        others.forEach(tell => { tell(); });
    }

    /**
     * Stops telling everyone who asked.
     */
    clear(): void {
        this.listeners.clear();
    }

    /**
     * @ignore true
     */
    leave(reader: LiveReader): void {
        this.readers.delete(reader);
    }

    /**
     * @ignore true
     */
    outdateReaders(): Telling[] {
        const readers = [...this.readers];
        this.readers.clear();
        return readers.flatMap(reader => reader.outdate());
    }

    /**
     * @ignore true
     */
    tellListeners(...what: T): void {
        [...this.listeners].forEach(told => {
            if (this.listeners.has(told)) {
                try {
                    readBy(undefined, () => { told(...what); });
                } catch (error) {
                    reportUncaught(error);
                }
            }
        });
    }
}
