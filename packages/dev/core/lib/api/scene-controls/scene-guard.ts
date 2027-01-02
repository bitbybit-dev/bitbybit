import { reportLater } from "./scene-app-call";

export class SceneGuard {
    private readonly failing = new Set<unknown>();

    constructor(private readonly told: Map<unknown, string> = new Map()) { }

    isFailing(owner: unknown): boolean {
        return this.failing.has(owner);
    }

    ask<T>(call: () => T, owner: unknown = call): T | undefined {
        try {
            const answer = call();
            this.failing.delete(owner);
            return answer;
        } catch (mistake) {
            this.note(owner, mistake);
            return undefined;
        }
    }

    works(owner: unknown, work: () => void): boolean {
        this.ask(work, owner);
        return !this.isFailing(owner);
    }

    tryAgain(owner: unknown): void {
        this.failing.delete(owner);
    }

    forget(owner: unknown): void {
        this.failing.delete(owner);
        this.told.delete(owner);
    }

    private note(owner: unknown, mistake: unknown): void {
        const text = String(mistake);
        if (!this.failing.has(owner) && this.told.get(owner) !== text) {
            this.told.set(owner, text);
            reportLater(mistake);
        }
        this.failing.add(owner);
    }
}
