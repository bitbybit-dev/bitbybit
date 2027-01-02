import { SceneGuard } from "./scene-guard";
import type { StageControl } from "./scene-stage-types";
import type { SceneStrokes } from "./scene-strokes";

export const isCalled = ({ id, group }: StageControl, name: string | undefined): boolean => id === name || group === name;

export class StageControls {
    private readonly list: StageControl[] = [];
    private readonly told = new Map<unknown, string>();
    private readonly refreshing = new SceneGuard(this.told);
    private readonly pointing = new SceneGuard(this.told);
    private readonly painting = new SceneGuard(this.told);
    private readonly guards = [this.refreshing, this.pointing, this.painting];

    constructor(private readonly strokes: readonly SceneStrokes[], private readonly shows: (group: string) => boolean) { }

    get all(): readonly StageControl[] { return this.list; }

    get keys(): string[] { return [...new Set(this.list.flatMap(({ keys }) => keys))]; }

    add(added: readonly StageControl[]): void {
        const taken = added.find((control) => this.list.some((each) => isCalled(each, control.id) || isCalled(each, control.group)));
        if (taken) {
            added.forEach((control) => { control.dispose(); });
            throw new Error(`There is already a control called "${taken.group}". Give this one an id of its own.`);
        }
        for (const control of added) {
            control.present = this.shows(control.group);
            this.list.push(control);
        }
    }

    called(name: string): StageControl[] {
        return this.list.filter((control) => isCalled(control, name));
    }

    take(name: string): StageControl[] {
        const taken = this.called(name);
        for (const control of taken) {
            this.list.splice(this.list.indexOf(control), 1);
            this.guards.forEach((guard) => { guard.forget(control); });
        }
        return taken;
    }

    isLive(control: StageControl): boolean {
        return !this.isFailing(control) && control.live();
    }

    isUsable(control: StageControl): boolean {
        return !this.isFailing(control) && control.usable;
    }

    each(work: (control: StageControl, order: number) => void): void {
        [...this.list].forEach((control, order) => {
            if (this.list.includes(control)) {
                work(control, order);
            }
        });
    }

    refresh(): void {
        this.each((control) => {
            control.present = this.shows(control.group);
            if (this.refreshing.works(control, () => { control.refresh(); })) {
                this.pointing.tryAgain(control);
            } else {
                this.putAway(control);
            }
        });
    }

    ask<T>(control: StageControl | undefined, call: (control: StageControl) => T): T | undefined {
        const answer = control && this.pointing.ask(() => call(control), control);
        if (control && this.pointing.isFailing(control)) {
            this.putAway(control);
        }
        return answer;
    }

    draw(control: StageControl, seconds: number, order: number): void {
        if (this.refreshing.isFailing(control) || this.pointing.isFailing(control)) {
            return;
        }
        this.strokes.forEach((strokes) => { strokes.keep(); });
        if (!this.painting.works(control, () => { control.draw(seconds, order); })) {
            this.strokes.forEach((strokes) => { strokes.backToKept(); });
            this.putAway(control);
        }
    }

    dispose(): void {
        this.list.splice(0).forEach((control) => { control.dispose(); });
    }

    private isFailing(control: StageControl): boolean {
        return this.guards.some((guard) => guard.isFailing(control));
    }

    private putAway(control: StageControl): void {
        if (this.list.includes(control)) {
            control.hide();
        }
    }
}
