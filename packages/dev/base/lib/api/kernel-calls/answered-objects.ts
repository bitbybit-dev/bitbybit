import type { CacheEpoch, GivenBackObject, GivenBackObjects, KernelObjectReference, NotedAnswer } from "./answered-objects-types";
import { referencesIn } from "./references-in";

const HELD_FOR_GOOD = Infinity;

/**
 * Lets the objects a kernel worker made for one caller be deleted once that caller has replaced
 * them, and never one that somebody else was handed too.
 *
 * The caller marks the moment before its calls, holds what came of them, and lets go of that when it
 * has something newer. An object answered to a call made before the mark was made by others and is
 * never deleted. Nothing is noted before the first mark.
 * @beta Methods may be added.
 */
export class AnsweredObjects {
    private callCount = 0;
    private isNoting = false;
    private isRefused = false;
    private epoch: number | undefined;
    private answers = new WeakMap<KernelObjectReference, NotedAnswer>();
    private readonly givenBack = new Map<string, number>();

    /**
     * @param type - What kind of object the references of this kernel name
     * @param giveBack - Asks the worker to delete the objects nobody else was handed
     */
    constructor(private readonly type: string, private readonly giveBack: (given: GivenBackObjects) => Promise<CacheEpoch>) { }

    /**
     * Counts a call sent to the worker.
     * @returns Its number, for `received`
     */
    sent(): number {
        this.callCount += 1;
        return this.callCount;
    }

    /**
     * Notes the objects an answer names.
     * @param answer - The answer
     * @param call - The number of its call
     */
    received(answer: unknown, call: number): void {
        if (this.isNoting) {
            const noted: NotedAnswer = { call, epoch: this.epoch, holders: new Map() };
            referencesIn(answer, this.type).forEach(reference => this.answers.set(reference, noted));
        }
    }

    /**
     * Marks the moment before a caller makes its calls.
     * @returns The mark, for `hold`
     */
    mark(): number {
        this.isNoting = !this.isRefused;
        return this.callCount;
    }

    /**
     * Holds the objects in a value until they are let go of. An object several hold is given back
     * once all of them have let go.
     * @param value - What came of the caller's calls
     * @param mark - The mark made before them
     * @returns Lets go of the objects; it is called once
     */
    hold(value: unknown, mark: number): () => void {
        const held = this.isNoting ? referencesIn(value, this.type).filter(reference => this.answers.has(reference)) : [];
        held.forEach(reference => { this.addHolder(reference, mark); });
        return () => { this.letGo(held); };
    }

    /** Forgets everything, as another worker takes over. */
    reset(): void {
        this.answers = new WeakMap();
        this.isRefused = false;
        this.learn(undefined);
    }

    private addHolder(reference: KernelObjectReference, mark: number): void {
        const answer = this.answers.get(reference);
        if (answer !== undefined) {
            const key = String(reference.hash);
            const holders = answer.holders.get(key) ?? (answer.call > mark ? 0 : HELD_FOR_GOOD);
            answer.holders.set(key, holders + 1);
        }
    }

    private letGo(held: readonly KernelObjectReference[]): void {
        const unheld = held.filter(reference => this.isLastHolder(reference));
        const objects = unheld.flatMap(reference => this.countedOf(reference));
        if (objects.length > 0 || (unheld.length > 0 && this.epoch === undefined)) {
            this.giveBack({ epoch: this.epoch, objects }).then(({ epoch }) => { this.learn(epoch); }, () => { this.refused(); });
        }
    }

    private isLastHolder(reference: KernelObjectReference): boolean {
        const holders = this.answers.get(reference)?.holders;
        const left = (holders?.get(String(reference.hash)) ?? HELD_FOR_GOOD) - 1;
        holders?.set(String(reference.hash), left);
        return left === 0;
    }

    private countedOf(reference: KernelObjectReference): GivenBackObject[] {
        if (this.epoch === undefined || this.answers.get(reference)?.epoch !== this.epoch) {
            return [];
        }
        const key = String(reference.hash);
        const answers = (this.givenBack.get(key) ?? 0) + 1;
        this.givenBack.set(key, answers);
        return [{ type: this.type, hash: reference.hash, answers }];
    }

    private learn(epoch: number | undefined): void {
        if (epoch !== this.epoch) {
            this.epoch = epoch;
            this.givenBack.clear();
        }
    }

    private refused(): void {
        this.isRefused = true;
        this.isNoting = false;
    }
}
