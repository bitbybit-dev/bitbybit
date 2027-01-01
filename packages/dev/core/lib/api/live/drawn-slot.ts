import { isPromise, isRecord } from "@bitbybit-dev/base";
import type { LiveDrawer } from "./live-drawings-types";
import { isLabel, removeDrawn } from "./remove-drawn";

const NOTHING = Symbol("nothing drawn yet");

const isUpdatable = (options: object | undefined): boolean => isRecord(options) && options["updatable"] === true;

const ignore = (): void => undefined;

const isGivenBack = (made: unknown, entity: unknown): boolean => made === entity;

export class DrawnSlot<TRoot extends object> {
    private shown: unknown = NOTHING;
    private look: object | undefined;
    private drawn: unknown;
    private kind: string | undefined;
    private isEnded = false;
    private underWay: Promise<void> | undefined;

    constructor(private readonly drawer: LiveDrawer<TRoot>, private readonly root: TRoot) { }

    show(entity: unknown, options: object | undefined): void | Promise<void> {
        return this.inTurn(() => this.draw(entity, options));
    }

    clear(): void {
        void this.inTurn(() => { this.empty(); });
    }

    rest(): void {
        if (isLabel(this.drawn)) {
            this.empty();
        }
    }

    end(): void {
        this.isEnded = true;
        this.empty();
    }

    private inTurn(work: () => void | Promise<void>): void | Promise<void> {
        const made = this.underWay === undefined ? work() : this.underWay.then(work);
        if (!isPromise(made)) {
            return undefined;
        }
        const isOver = made.then(ignore, ignore).then(() => {
            if (this.underWay === isOver) {
                this.underWay = undefined;
            }
        });
        this.underWay = isOver;
        return made;
    }

    private draw(entity: unknown, options: object | undefined): void | Promise<void> {
        const hasSameLook = options === this.look;
        if (this.isEnded || (entity === this.shown && hasSameLook)) {
            return undefined;
        }
        const kind = this.drawer.kindOf(entity);
        const last = this.drawn !== undefined && hasSameLook && kind === this.kind ? this.drawer.scene.optionsOf(this.drawn) : undefined;
        const made = this.drawer.draw({
            entity, kind,
            options: last === undefined ? options : { ...last, updatable: true },
            earlier: isUpdatable(last) && kind !== undefined ? this.drawn : undefined,
        });
        const put = (drawn: unknown): void => {
            this.put(isGivenBack(drawn, entity) ? undefined : drawn);
            [this.shown, this.look, this.kind] = [entity, options, kind];
        };
        return isPromise(made) ? made.then(put) : put(made);
    }

    private empty(): void {
        removeDrawn(this.drawer, this.drawn);
        [this.drawn, this.shown] = [undefined, NOTHING];
    }

    private put(drawn: unknown): void {
        if (this.isEnded) {
            removeDrawn(this.drawer, drawn);
            return;
        }
        const earlier = this.drawn;
        this.drawn = drawn;
        if (drawn !== earlier) {
            this.drawer.scene.attach(drawn, this.root);
            removeDrawn(this.drawer, earlier);
        }
    }
}
