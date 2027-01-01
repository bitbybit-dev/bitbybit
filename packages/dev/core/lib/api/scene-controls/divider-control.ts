import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { distance2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { MOOD } from "./control-mood.constants";
import {
    bayLimits, canLose, canSplit, cutsOf, dividerScaleOf, edgesOf, evenCuts, isDivided, isThrown, movedCut, placeInBay, resizedBay, withCut, withoutCut,
} from "./divider-cuts";
import { dividerFrontOf } from "./divider-front";
import { drawDividers } from "./divider-painter";
import type { DividerAim, DividerFront, DividerFrame } from "./divider-types";
import { DIVIDER, ONE_BAY } from "./divider.constants";
import { ControlBase } from "./scene-control-base";
import type { SceneDividerOptions } from "./scene-kinds-types";
import { numberRank, type SceneLabel } from "./scene-label";
import { SceneSpring } from "./scene-spring";
import { FOLLOWING } from "./scene-spring.constants";
import type { SceneCursor, StageTools } from "./scene-stage-types";
import type { SceneValue, SceneValueInfo } from "./scene-values-types";

const NOTHING: DividerAim = { cut: undefined, bay: undefined, across: 0, along: 0 };

export class DividerControl extends ControlBase {
    private readonly tip: SceneLabel;
    private readonly sizes: SceneLabel[] = [];
    private shown: SceneSpring[] = [];
    private info: SceneValueInfo | undefined;
    private scale = ONE_BAY;
    private front: DividerFront | undefined;
    private cuts: number[] = [];
    private start: number[] = [];
    private aim = NOTHING;
    private held: number | undefined;
    private from: Base.Vector2 = [0, 0];
    private moved = false;
    private thrown = false;
    private room: number | undefined;
    private pressedRoom = false;
    private lastPress: [cut: number, time: number] = [-1, 0];
    private flash: [share: number, time: number] = [0, 1];
    private visible = 1;

    constructor(tools: StageTools, private readonly options: SceneDividerOptions) {
        super(tools, options.id ?? options.value, [options.value], options.update);
        this.tip = tools.label("plate");
    }

    override get typable(): boolean { return !this.counted && this.cuts.length > 0; }

    get usable(): boolean {
        return this.present && this.front !== undefined && this.info !== undefined && !this.info.disabled;
    }

    refresh(): void {
        const { tools, options } = this;
        const info = tools.limits.within(options.value);
        if (!info || !isDivided(info)) {
            this.info = undefined;
            return;
        }
        const { typing } = this;
        this.info = info;
        this.scale = dividerScaleOf(info);
        this.front = dividerFrontOf(typeof options.place === "function" ? options.place() : options.place);
        if (info.disabled && (this.held !== undefined || typing)) {
            this.isRefused();
        }
        if (this.held === undefined) {
            this.cuts = cutsOf({ value: this.gate.held(options.value) ?? info.value });
        }
        if (typing && (!this.typable || (this.room ?? 0) > this.cuts.length)) {
            tools.entry.finish(false);
        }
    }

    live(): boolean {
        return this.present && this.info !== undefined && this.front !== undefined && this.visible > MOOD.live;
    }

    near(x: number, y: number): number {
        const { front } = this;
        if (this.roomAt(x, y) !== undefined) {
            return numberRank(this.sizes, x, y);
        }
        const shares = this.sharesUnder(x, y);
        if (!front || !shares) {
            return Infinity;
        }
        const nearest = this.tools.view.project(front.pointAt(clamped(shares[0], 0, 1), clamped(shares[1], 0, 1)));
        return nearest.ahead ? distance2([nearest.x, nearest.y], [x, y]) + DIVIDER.bayDistance : Infinity;
    }

    hover(x: number, y: number): SceneCursor {
        this.room = this.roomAt(x, y);
        if (this.room !== undefined) {
            this.aim = NOTHING;
            return this.info?.disabled ? "not-allowed" : "text";
        }
        const before = this.aim.cut;
        this.aim = this.aimAt(x, y);
        const { cut, bay } = this.aim;
        if (cut !== undefined && cut !== before) {
            this.tools.sound.play("hover");
        }
        if (cut === undefined && bay === undefined) {
            return "";
        }
        if (this.info?.disabled) {
            return "not-allowed";
        }
        return cut === undefined ? "copy" : "grab";
    }

    leave(): void {
        this.aim = NOTHING;
        this.room = undefined;
    }

    press(x: number, y: number): boolean {
        if (this.mood.opening.value < DIVIDER.awake) {
            return false;
        }
        this.room = this.roomAt(x, y);
        this.aim = this.room === undefined ? this.aimAt(x, y) : NOTHING;
        const { cut } = this.aim;
        if (cut === undefined && this.room === undefined) {
            return false;
        }
        if (this.isRefused()) {
            return true;
        }
        this.pressedRoom = this.room !== undefined;
        this.held = cut;
        this.start = this.cuts;
        this.from = [x, y];
        this.moved = false;
        this.thrown = false;
        this.tools.buzz(DIVIDER.tapBuzz);
        return true;
    }

    drag(x: number, y: number): void {
        const { held, scale, start } = this;
        const shares = held === undefined ? undefined : this.sharesUnder(x, y);
        if (held === undefined || !shares || (!this.moved && distance2(this.from, [x, y]) < DIVIDER.dragStart)) {
            return;
        }
        this.moved = true;
        const place = this.numberAt(shares[1]);
        this.thrown = isThrown(start, held, place, scale);
        if (this.counted) {
            return;
        }
        const next = movedCut(start, held, place, scale);
        if (next[held] !== this.cuts[held]) {
            this.cuts = next;
            this.tools.sound.play("step", this.shareOf(next[held]!));
            this.gate.move(this.changes());
            this.tell(this.changes());
        }
    }

    release(): void {
        const { held, start } = this;
        if (this.pressedRoom) {
            this.pressedRoom = false;
            this.type();
            return;
        }
        if (held === undefined) {
            return;
        }
        this.held = undefined;
        const now = performance.now();
        const twice = !this.moved && this.lastPress[0] === held && now - this.lastPress[1] < DIVIDER.twice;
        this.lastPress = this.moved || twice ? [-1, 0] : [held, now];
        if (this.thrown || twice) {
            this.remove(held);
        } else if (this.moved && !this.counted && start !== this.cuts) {
            this.gate.commit(this.changes());
            this.tools.sound.play("mark", this.shareOf(this.cuts[held]!));
        }
        this.thrown = false;
        this.aim = NOTHING;
        this.tools.stir();
    }

    cancel(): void {
        this.pressedRoom = false;
        if (this.held === undefined) {
            return;
        }
        const changed = this.cuts !== this.start;
        this.held = undefined;
        this.thrown = false;
        this.cuts = this.start;
        this.gate.cancel(this.changes());
        if (changed) {
            this.tell(this.changes());
        }
        this.tools.stir();
    }

    override tap(x: number, y: number): boolean {
        const { bay, along } = this.mood.opening.value < DIVIDER.awake ? NOTHING : this.aimAt(x, y);
        if (bay === undefined) {
            return false;
        }
        if (this.isRefused()) {
            return true;
        }
        this.cuts = this.counted ? evenCuts(this.cuts.length + this.scale.stride) : withCut(this.cuts, along);
        this.flash = [this.shareOf(this.counted ? this.cuts[bay]! : along), 0];
        this.aim = NOTHING;
        this.tools.sound.play("snap");
        this.tools.buzz(DIVIDER.splitBuzz);
        this.settle(this.changes());
        return true;
    }

    override type(first?: string): boolean {
        const bay = this.room ?? this.aim.bay ?? 0;
        const { info } = this;
        if (!info || !this.typable || this.held !== undefined) {
            return false;
        }
        this.room = bay;
        return this.openEntry({
            name: `${info.name ?? this.options.value} ${String(bay + 1)}`, value: this.sizeOf(bay),
            scale: () => bayLimits(this.cuts, Math.min(bay, this.cuts.length), this.scale),
            apply: (size) => { this.applyTyped(bay, size); },
        }, first);
    }

    override enter(backwards: boolean): boolean {
        this.room = backwards ? this.cuts.length : 0;
        return this.type();
    }

    override typeNext(backwards: boolean): boolean {
        const next = (this.room ?? 0) + (backwards ? -1 : 1);
        if (next < 0 || next > this.cuts.length) {
            this.room = undefined;
            return false;
        }
        this.room = next;
        return this.type();
    }

    draw(seconds: number): void {
        const { tools, front } = this;
        this.step(seconds);
        if (!front || !this.info || this.mood.presence.value <= MOOD.gone) {
            this.visible = 0;
            this.hide();
            return;
        }
        this.visible = this.mood.seen(front.facing, front.pointAt(1 / 2, 1 / 2));
        const { opening, grabbing } = this.mood;
        const visible = this.visible * (this.mood.othersHeld(this) ? MOOD.others : 1) * this.mood.lightOf(this.info.disabled === true);
        const open = clamped(opening.value, 0, 1);
        const splits = this.cuts.length === this.shown.length ? edgesOf(this.cuts, this.scale).slice(1).map((_, bay) => bay).filter((bay) => canSplit(this.cuts, bay, this.scale)) : [];
        const { bay, across, along } = this.aim;
        const frame: DividerFrame = {
            front, shares: this.shown.map(({ value }) => value), open, grab: grabbing.value, visible, hot: this.held ?? this.aim.cut, leaving: this.thrown ? this.held : undefined,
            openBays: this.held === undefined ? splits.filter((each) => each !== bay) : [],
            aim: bay === undefined || this.held !== undefined ? undefined : [clamped(across, DIVIDER.tipEdge, 1 - DIVIDER.tipEdge), this.shareOf(along)], flash: this.flash,
        };
        drawDividers(tools, frame, (1 - open) * visible);
        this.drawSizes(frame);
        this.drawTip(frame);
    }

    hide(): void {
        this.tip.hide();
        this.sizes.forEach((label) => { label.hide(); });
    }

    override dispose(): void {
        super.dispose();
        this.tip.dispose();
        this.sizes.forEach((label) => { label.dispose(); });
    }

    private get counted(): boolean { return typeof this.info?.value === "number"; }

    private shareOf(place: number): number {
        const { min, max } = this.scale;
        return (place - min) / (max - min || 1);
    }

    private numberAt(share: number): number {
        const { min, max } = this.scale;
        return min + share * (max - min);
    }

    private sizeOf(bay: number): number {
        const edges = edgesOf(this.cuts, this.scale);
        return edges[bay + 1]! - edges[bay]!;
    }

    private changes(): Record<string, SceneValue> {
        return { [this.options.value]: this.counted ? this.cuts.length : this.cuts };
    }

    private applyTyped(bay: number, size: number): void {
        if (bay > this.cuts.length) {
            return;
        }
        this.cuts = resizedBay(this.cuts, bay, size, this.scale);
        this.tools.sound.play("mark", this.shareOf(this.cuts[Math.min(bay, this.cuts.length - 1)]!));
        this.settle(this.changes());
    }

    private remove(index: number): void {
        const { scale, start, tools } = this;
        if (!canLose(start, scale)) {
            this.mood.refuse(`${tools.words.min} ${String(scale.least)}`);
            return;
        }
        this.cuts = this.counted ? evenCuts(start.length - scale.stride) : withoutCut(start, index);
        tools.sound.play("throw");
        tools.buzz(DIVIDER.removeBuzz);
        this.settle(this.changes());
    }

    private sharesUnder(x: number, y: number): Base.Vector2 | undefined {
        const { front } = this;
        const point = front && this.tools.view.onPlane(x, y, front.pointAt(0, 0), front.normal);
        return point && front.sharesAt(point);
    }

    private aimAt(x: number, y: number): DividerAim {
        const { front, cuts, scale, tools } = this;
        const shares = this.sharesUnder(x, y);
        if (!front || !shares) {
            return NOTHING;
        }
        const [across, share] = shares;
        const { sideRoom, endRoom } = DIVIDER;
        if (across < -sideRoom || across > 1 + sideRoom || share < -endRoom || share > 1 + endRoom) {
            return NOTHING;
        }
        const reach = tools.coarse ? DIVIDER.cutReachCoarse : DIVIDER.cutReach;
        const away = cuts.map((cut) => {
            const at = tools.view.project(front.pointAt(clamped(across, 0, 1), this.shareOf(cut)));
            return distance2([at.x, at.y], [x, y]);
        });
        const nearest = away.indexOf(Math.min(...away));
        if (nearest >= 0 && away[nearest]! < reach) {
            return { cut: nearest, bay: undefined, across, along: cuts[nearest]! };
        }
        const place = this.numberAt(clamped(share, 0, 1));
        const bay = edgesOf(cuts, scale).slice(1).findIndex((edge) => place <= edge);
        if (bay < 0 || !canSplit(cuts, bay, scale)) {
            return NOTHING;
        }
        return { cut: undefined, bay, across, along: this.counted ? evenCuts(cuts.length + scale.stride)[bay]! : placeInBay(cuts, bay, place, scale) };
    }

    private roomAt(x: number, y: number): number | undefined {
        if (this.counted || this.cuts.length === 0 || this.mood.opening.value < DIVIDER.awake) {
            return undefined;
        }
        const room = this.tools.coarse ? DIVIDER.numberRoomCoarse : DIVIDER.numberRoom;
        const found = this.sizes.findIndex((label) => label.covers(x, y, room));
        return found < 0 ? undefined : found;
    }

    private step(seconds: number): void {
        const { tools, mood } = this;
        mood.step(seconds, { present: this.present && this.info !== undefined, open: this.wanted || this.held !== undefined || this.typing || mood.refusing, hot: this.aim.cut !== undefined, held: this.held !== undefined });
        const shares = this.cuts.map((cut) => this.shareOf(cut));
        if (shares.length !== this.shown.length) {
            this.shown = shares.map((share) => new SceneSpring(share, FOLLOWING));
        }
        this.shown.forEach((spring, index) => {
            spring.target = shares[index]!;
            spring.step(seconds, tools.theme.playfulness, DIVIDER.shownTolerance);
        });
        if (this.flash[1] < 1) {
            this.flash = [this.flash[0], Math.min(1, this.flash[1] + seconds / DIVIDER.flashTime)];
            tools.stir();
        }
        if (this.held !== undefined) {
            tools.sound.hum(this.shown[this.held]?.value ?? 0);
        }
        if (this.shown.some((spring) => !spring.resting) || (this.aim.bay !== undefined && tools.lively) || this.typing) {
            tools.stir();
        }
    }

    private written(size: number): string {
        return this.options.format?.(size) ?? this.tools.numbers.written(size, { ...this.scale, min: 0 });
    }

    private drawSizes({ front, shares, open, visible }: DividerFrame): void {
        const { tools, scale } = this;
        const edges = [0, ...shares, 1];
        const bays = this.counted ? 0 : edges.length - 1;
        while (this.sizes.length < bays) {
            this.sizes.push(tools.label("size"));
        }
        this.sizes.forEach((label, bay) => {
            if (bay >= bays) {
                label.hide();
                return;
            }
            const at = front.pointAt(1, (edges[bay]! + edges[bay + 1]!) / 2);
            const typing = this.typing && this.room === bay;
            if (typing) {
                label.writeEntry(tools.theme, tools.print, tools.entry.picture(tools.time));
            } else {
                label.write(tools.theme, tools.print, { main: this.written(this.sizeOf(bay)), unit: scale.unit, lit: this.room === bay || this.held === bay || this.held === bay - 1 });
            }
            const [bottom, top] = [front.pointAt(1, edges[bay]!), front.pointAt(1, edges[bay + 1]!)].map((point) => tools.view.project(point));
            const roomy = distance2([bottom!.x, bottom!.y], [top!.x, top!.y]) > DIVIDER.leastLabel;
            label.draw(at, { x: label.width / 2 + DIVIDER.labelGap, y: 0, alpha: typing ? 1 : roomy ? open * visible : 0, scale: 1, order: typing ? DIVIDER.tipOrder : DIVIDER.sizeOrder });
            if (typing) {
                tools.entry.place(label.spot.x, label.spot.y);
            }
        });
    }

    private drawTip({ front, shares, aim, visible, open }: DividerFrame): void {
        const { tools, tip, mood } = this;
        const { bay, along } = this.aim;
        const lift = tools.coarse ? DIVIDER.tipLiftCoarse : DIVIDER.tipLift;
        const place = { x: 0, y: lift, alpha: open * visible, scale: 1, order: DIVIDER.tipOrder };
        if (mood.refusing) {
            tip.write(tools.theme, tools.print, { main: mood.refusal });
            tip.draw(front.pointAt(1 / 2, 1 / 2), { ...place, alpha: visible });
        } else if (this.thrown && this.held !== undefined) {
            tip.write(tools.theme, tools.print, { main: tools.words.remove });
            tip.draw(front.pointAt(1 / 2, shares[this.held] ?? 0), place);
        } else if (aim && bay !== undefined && !this.counted) {
            const edges = edgesOf(this.cuts, this.scale);
            tip.write(tools.theme, tools.print, { main: `${this.written(along - edges[bay]!)} | ${this.written(edges[bay + 1]! - along)}`, unit: this.scale.unit });
            tip.draw(front.pointAt(aim[0], aim[1]), place);
        } else {
            tip.hide();
        }
    }
}
