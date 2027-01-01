import { NotReadyError, isPromise } from "@bitbybit-dev/base";
import { itemsNow } from "./live-items";
import type { ListWork } from "./live-lists-types";
import { UncaughtErrors } from "./uncaught-errors";

export class ListsWorkedOver {
    private hasFailed = false;
    private latest: readonly unknown[] = [];
    private readonly given = new WeakMap<readonly unknown[], ReadonlySet<unknown>>();

    private readonly tell: (error: unknown) => void;

    constructor(private readonly asked: ListWork) {
        const reportOnce = new UncaughtErrors();
        this.tell = asked.tell ?? (error => { reportOnce.report(error); });
    }

    readonly recipe = (): readonly unknown[] | Promise<readonly unknown[]> => {
        const { lists, follows = [], work } = this.asked;
        const now = Object.fromEntries(Object.entries(lists).map(([name, items]) => [name, follows.includes(name) ? [...items] : itemsNow(items)]));
        const given = new Set(Object.values(now).flat());
        try {
            const made = work(now);
            return isPromise(made) ? made.then(results => this.succeed(results, given), this.fail) : this.succeed(made, given);
        } catch (error) {
            return this.fail(error);
        }
    };

    letGoOf(results: readonly unknown[]): void {
        const { free } = this.asked;
        const given = this.given.get(results);
        const stillHere = this.latest === results ? [] : this.latest;
        if (free !== undefined) {
            results.filter(result => given?.has(result) !== true && !stillHere.includes(result)).forEach(free);
        }
    }

    private succeed(made: unknown, given: ReadonlySet<unknown>): readonly unknown[] {
        if (this.hasFailed) {
            this.hasFailed = false;
            this.tell(undefined);
        }
        this.latest = Array.isArray(made) ? [...made as readonly unknown[]] : [];
        this.given.set(this.latest, given);
        return this.latest;
    }

    private readonly fail = (error: unknown): readonly unknown[] => {
        if (error instanceof NotReadyError) {
            throw error;
        }
        this.hasFailed = true;
        this.tell(error);
        this.latest = [];
        return this.latest;
    };
}
