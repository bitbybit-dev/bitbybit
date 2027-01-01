import { LiveValue, isPromise } from "@bitbybit-dev/base";
import { isCollisionReport } from "../draw-markers";
import type { DrawnHandles } from "./drawn-handles";
import { heldIn } from "./drawn-handles";
import { DrawnSlot } from "./drawn-slot";
import type { LiveDrawer } from "./live-drawings-types";
import { LiveItems, itemsNow, valueNow } from "./live-items";
import type { Following } from "./live-scene-types";

const isStillReport = (entity: unknown, options: object | undefined): boolean => isCollisionReport(entity) && !(options instanceof LiveValue);

const DRAWN_AS_ONE: Readonly<Record<string, string>> = { point: "points", line: "lines", polyline: "polylines" };

export class DrawnLiveValue<TRoot extends object> {
    private readonly slots: DrawnSlot<TRoot>[] = [];
    private following: Following | undefined;
    private isAtRest = true;
    private isEnded = false;
    private keepsHandles = false;

    constructor(
        private readonly drawer: LiveDrawer<TRoot>, private readonly handles: DrawnHandles<TRoot>,
        private shown: unknown, private look: object | undefined, private readonly root: TRoot,
    ) { }

    get entity(): unknown {
        return this.shown;
    }

    get options(): object | undefined {
        return this.look;
    }

    get goesOn(): boolean {
        return this.following?.isEnded !== true;
    }

    turnsInto(entity: unknown, options: object | undefined): boolean {
        if (this.isEnded || !isStillReport(this.shown, this.look) || !isStillReport(entity, options)) {
            return false;
        }
        const [shown, look] = [this.shown, this.look];
        [this.shown, this.look] = [entity, options];
        try {
            void this.redraw();
        } catch (error) {
            [this.shown, this.look] = [shown, look];
            throw error;
        }
        return true;
    }

    begin(): void {
        if (this.isStill) {
            void this.redraw();
        } else if (this.following === undefined && !this.isEnded) {
            const isTold = !(this.entity instanceof LiveItems);
            this.isAtRest = false;
            this.following = this.drawer.live.follow(this.redraw, isTold, () => {
                this.isAtRest = true;
                if (!this.keepsHandles) {
                    this.handles.show(this.root, []);
                }
            });
        }
    }

    private get isStill(): boolean {
        return !(this.entity instanceof LiveValue || this.options instanceof LiveValue);
    }

    pause(): void {
        this.following?.end();
        this.following = undefined;
        this.slots.forEach(slot => { slot.rest(); });
    }

    async firstDrawn(): Promise<void> {
        await this.following?.firstDone();
    }

    end(): void {
        this.pause();
        this.isEnded = true;
        this.slots.forEach(slot => { slot.end(); });
    }

    makeWayFor(entity: unknown): void {
        this.keepsHandles = entity === this.entity;
        this.end();
    }

    private readonly redraw = (): void | Promise<void> => {
        const options = valueNow(this.options) as object | undefined;
        const entities = this.withLabels(this.entitiesNow(), options);
        const held = heldIn(this.entity);
        const drawing = entities.map((entity, at) => this.slotAt(at).show(entity, options)).filter(isPromise);
        const finish = (): void => {
            this.slots.slice(entities.length).forEach(slot => { slot.clear(); });
            if (!this.isAtRest) {
                this.handles.show(this.root, held);
            }
        };
        return drawing.length === 0 ? finish() : Promise.all(drawing).then(finish);
    };

    private withLabels(entities: unknown[], options: object | undefined): unknown[] {
        const { tag, labelsOf } = this.drawer;
        const labels = labelsOf === undefined ? [] : entities.flatMap(entity => labelsOf(entity, options));
        return labels.length === 0 || !tag.hasPlace() ? entities : [...entities, labels];
    }

    private entitiesNow(): unknown[] {
        const { entity } = this;
        if (!(entity instanceof LiveItems)) {
            return entity instanceof LiveValue ? [valueNow(entity)] : [entity];
        }
        const items = itemsNow([entity]).filter(item => item !== undefined && item !== null);
        return this.areDrawnAsOne(items) ? [items] : items;
    }

    private areDrawnAsOne(items: readonly unknown[]): boolean {
        const [kind, ...others] = new Set(items.map(item => this.drawer.kindOf(item)));
        const kindOfAll = kind === undefined || others.length > 0 ? undefined : DRAWN_AS_ONE[kind];
        return kindOfAll !== undefined && items.length > 1 && this.drawer.kindOf(items) === kindOfAll;
    }

    private slotAt(at: number): DrawnSlot<TRoot> {
        const slot = this.slots[at] ?? new DrawnSlot(this.drawer, this.root);
        this.slots[at] = slot;
        return slot;
    }
}
