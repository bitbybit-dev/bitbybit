import { LiveValue } from "@bitbybit-dev/base";
import { isCollisionReport } from "../draw-markers";
import { DrawnHandles } from "./drawn-handles";
import { DrawnLiveValue } from "./drawn-live-value";
import type { LiveDrawer, LiveDrawing, RootedDrawing } from "./live-drawings-types";
import { removeDrawn } from "./remove-drawn";

/**
 * Draws live values and keeps the drawings up to date. Each is one object of the scene that stays,
 * with what is drawn now under it: a redraw changes that in place where its kind can be changed in
 * place, and otherwise the last drawing stays until the new one is there. The items of a list that
 * changes are drawn each by itself, but simple ones of one kind as one drawing. A collision report handed
 * the drawing of another changes that in place as well, and keeps its look when it is given none.
 * @beta Methods may be added.
 */
export class LiveDrawings<TRoot extends object> {
    private readonly drawings = new WeakMap<TRoot, DrawnLiveValue<TRoot>>();

    private readonly handles: DrawnHandles<TRoot>;

    constructor(private readonly drawer: LiveDrawer<TRoot>) {
        this.handles = new DrawnHandles(drawer);
    }

    /**
     * Whether something is to be drawn here: it is a live value, it is drawn in a look that is one, or
     * labels stand beside it that go with it, as with what a collision check found.
     */
    isLive(entity: unknown, options: object | undefined): boolean {
        return entity instanceof LiveValue || options instanceof LiveValue || isCollisionReport(entity);
    }

    /**
     * Draws a live value now, or once its first answer is there.
     * @returns The object that stays
     */
    draw(drawing: LiveDrawing<TRoot>): TRoot {
        return this.begin(drawing).root;
    }

    /**
     * Draws a live value and waits until it is drawn for the first time.
     * @returns The object that stays
     */
    async drawAsync(drawing: LiveDrawing<TRoot>): Promise<TRoot> {
        const { root, drawn } = this.begin(drawing);
        try {
            await drawn.firstDrawn();
        } catch (error) {
            this.remove(root, drawn);
            throw error;
        }
        return root;
    }

    /**
     * Takes the drawing of a live value out of the scene, for something else to be drawn instead.
     * @returns Whether it was one
     */
    replace(root: TRoot | undefined): boolean {
        const drawn = root === undefined ? undefined : this.drawings.get(root);
        if (root === undefined || drawn === undefined) {
            return false;
        }
        this.remove(root, drawn);
        return true;
    }

    private begin({ entity, options, earlier }: LiveDrawing<TRoot>): RootedDrawing<TRoot> {
        const known = earlier === undefined ? undefined : this.drawings.get(earlier);
        if (earlier !== undefined && known?.goesOn === true && known.entity === entity && options === undefined) {
            return { root: earlier, drawn: known };
        }
        const look = options ?? (isCollisionReport(entity) && isCollisionReport(known?.entity) ? known?.options : undefined);
        if (earlier !== undefined && known?.turnsInto(entity, look) === true) {
            return { root: earlier, drawn: known };
        }
        if (known === undefined) {
            removeDrawn(this.drawer, earlier);
        }
        known?.makeWayFor(entity);
        const root = earlier === undefined || known === undefined ? this.watchedRoot() : earlier;
        const drawn = new DrawnLiveValue(this.drawer, this.handles, entity, look, root);
        this.drawings.set(root, drawn);
        try {
            drawn.begin();
        } catch (error) {
            this.remove(root, drawn);
            throw error;
        }
        return { root, drawn };
    }

    private watchedRoot(): TRoot {
        const root = this.drawer.scene.newRoot();
        this.drawer.scene.watch(root, {
            taken: () => { this.drawings.get(root)?.pause(); },
            back: () => { this.drawings.get(root)?.begin(); },
            gone: () => { this.drawings.get(root)?.end(); },
        });
        return root;
    }

    private remove(root: TRoot, drawn: DrawnLiveValue<TRoot>): void {
        this.drawings.delete(root);
        drawn.end();
        this.drawer.scene.remove(root);
    }
}
