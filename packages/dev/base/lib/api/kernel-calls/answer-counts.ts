/**
 * Counts, in a kernel worker, how many answers named each object the worker keeps. An identical call
 * is answered with the same object, so an object may be deleted for one caller only when every
 * answer that named it was that caller's.
 *
 * The counts hold for one epoch: the time from one emptying of the cache to the next.
 * @beta
 */
export class AnswerCounts {
    private static epochsBegun = 0;

    private readonly counts = new Map<string, number>();
    private currentEpoch = AnswerCounts.beginEpoch();

    /** The epoch now: a number no other cache in this worker had. */
    get epoch(): number {
        return this.currentEpoch;
    }

    /**
     * Counts one answer that named each of the objects, each counted once.
     * @param hashes - The keys the objects are kept under
     */
    count(hashes: Iterable<string | number>): void {
        new Set(Array.from(hashes, String)).forEach(hash => this.counts.set(hash, this.of(hash) + 1));
    }

    /**
     * How many answers in this epoch have named an object kept under a key. Objects deleted from under
     * it before count too, so a count taken before a delete never matches again.
     * @param hash - The key
     * @returns The count, 0 for a key never handed out
     */
    of(hash: string | number): number {
        return this.counts.get(String(hash)) ?? 0;
    }

    /** Forgets every count and begins a new epoch, as the cache is emptied. */
    clear(): void {
        this.counts.clear();
        this.currentEpoch = AnswerCounts.beginEpoch();
    }

    private static beginEpoch(): number {
        AnswerCounts.epochsBegun += 1;
        return AnswerCounts.epochsBegun;
    }
}
