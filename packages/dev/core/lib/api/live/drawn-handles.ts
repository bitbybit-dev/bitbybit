import { LiveValue } from "@bitbybit-dev/base";
import type { SceneControlOptions } from "../scene-controls/scene-kinds-types";
import type { HeldByHand, LiveDrawer, ShownHandles } from "./live-drawings-types";
import { LiveItems } from "./live-items";
import { HANDLE_SIZE } from "./live.constants";

type Handle = HeldByHand["handles"][number];

const isHeldByHand = (value: LiveValue<unknown>): value is LiveValue<unknown> & HeldByHand => "handles" in value;

export const heldIn = (value: unknown): HeldByHand[] => {
    if (!(value instanceof LiveValue)) {
        return [];
    }
    if (isHeldByHand(value)) {
        return [value];
    }
    return value instanceof LiveItems ? value.value.flatMap(heldIn) : heldIn(value.value);
};

const controlFor = (held: HeldByHand, { kind, name, offset }: Handle): SceneControlOptions => {
    switch (kind) {
        case "turn": return { kind: "dial", value: `${name}.angle`, update: "live", resting: "dimension", plain: true, place: () => held.dialOf(name) };
        case "slide": return { kind: "rail", value: `${name}.offset`, update: "live", resting: "mark", place: () => held.railOf(name) };
        default: return { kind: "gizmo", values: { position: `${name}.position`, turn: kind === "moveAndTurn" ? `${name}.turn` : undefined }, update: "live", size: HANDLE_SIZE, place: { offset } };
    }
};

export class DrawnHandles<TRoot extends object> {
    private readonly shown = new Map<HeldByHand, ShownHandles<TRoot>>();

    constructor(private readonly drawer: Pick<LiveDrawer<TRoot>, "scene" | "live" | "controlsFor">) { }

    show(root: TRoot, all: readonly HeldByHand[]): void {
        const held = new Set(all.filter(({ handles }) => handles.length > 0));
        [...this.shown.keys()].filter(each => !held.has(each)).forEach(each => { this.take(each, root); });
        held.forEach(each => { this.put(each, root); });
    }

    private put(held: HeldByHand, root: TRoot): void {
        const known = this.shown.get(held);
        if (known !== undefined) {
            known.roots.add(root);
            return;
        }
        const roots = new Set([root]);
        const { scene, live } = this.drawer;
        LiveValue.withoutFollowing(() => {
            const controls = this.drawer.controlsFor?.({
                values: held,
                shownWhile: () => [...roots].some(each => scene.isShown(each)),
                requestRender: () => { live.askForFrame(); },
            });
            if (controls !== undefined) {
                this.shown.set(held, { controls, roots });
                held.handles.forEach(handle => { controls.add(controlFor(held, handle)); });
            }
        });
    }

    private take(held: HeldByHand, root: TRoot): void {
        const { controls, roots } = this.shown.get(held)!;
        if (roots.delete(root) && roots.size === 0) {
            this.shown.delete(held);
            controls.dispose();
        }
    }
}
