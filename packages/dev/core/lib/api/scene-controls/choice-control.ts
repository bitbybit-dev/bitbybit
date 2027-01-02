import type { Base } from "@bitbybit-dev/base";
import { clamped, interpolated, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { distance2, dot2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { choiceFormOf, choiceLayoutOf } from "./choice-layout";
import { drawRestSwatch, drawStepButton, drawSwatch, drawSwatchRing, drawSwitch } from "./choice-painter";
import type { ChoiceForm, ChoiceLayout, ChoiceSpotState } from "./choice-types";
import { CHOICE } from "./choice.constants";
import { drawRestDot } from "./control-knob";
import { MOOD } from "./control-mood.constants";
import { ControlBase } from "./scene-control-base";
import type { SceneChoiceOptions } from "./scene-kinds-types";
import type { SceneLabel } from "./scene-label";
import type { LabelBox, LabelText } from "./scene-label-types";
import { isNumberInfo, LOST, pointOrNone, scaleOf } from "./scene-number-info";
import { onGrid, strideOf } from "./scene-numbers";
import type { NumberScale } from "./scene-numbers-types";
import { SceneSpring } from "./scene-spring";
import { FOLLOWING, HEATING, OPENING } from "./scene-spring.constants";
import type { SceneCursor, StageTools } from "./scene-stage-types";
import type { SceneValue, SceneValueInfo, SceneValueOption } from "./scene-values-types";

const NONE = -1;
const NO_OPTIONS: readonly SceneValueOption[] = [];

export class ChoiceControl extends ControlBase {
    private readonly title: SceneLabel;
    private readonly names: SceneLabel[] = [];
    private more: SceneLabel | undefined;
    private page = 0;
    private readonly flip = new SceneSpring(0, OPENING);
    private heats: SceneSpring[] = [];
    private info: SceneValueInfo | undefined;
    private form: ChoiceForm | undefined;
    private layout: ChoiceLayout | undefined;
    private value: SceneValue = 0;
    private anchor: Base.Point3 | undefined;
    private center: Base.Vector2 | undefined;
    private mark: Base.Vector2 = [0, 0];
    private readonly aside = [new SceneSpring(0, FOLLOWING), new SceneSpring(0, FOLLOWING)] as const;
    private hot = NONE;
    private pressed = NONE;
    private pressedNumber = false;
    private heldFor = 0;
    private stepped = false;
    private start: SceneValue = 0;
    private wave = 1;
    private visible = 1;

    constructor(tools: StageTools, private readonly options: SceneChoiceOptions) {
        super(tools, options.id ?? options.value, [options.value]);
        this.title = tools.label("plate");
    }

    override get typable(): boolean { return this.form === "steps"; }

    override get closeSpot(): Base.Vector2 | undefined {
        const { center, layout } = this;
        return center && layout && [center[0] + layout.closeSpot[0], center[1] - layout.closeSpot[1]];
    }

    get usable(): boolean {
        return this.live() && !this.info?.disabled;
    }

    refresh(): void {
        const { tools, options } = this;
        const described = tools.describe(options.value);
        const info = described && choiceFormOf(described) === "steps" ? tools.limits.within(options.value) : described;
        this.info = info;
        this.form = info?.options?.length === 0 ? undefined : info && choiceFormOf(info);
        if (!info || !this.form) {
            tools.openRoom.leave(this);
            return;
        }
        if (!this.stepped) {
            this.value = this.gate.held(options.value) ?? info.value;
        }
        if (info.disabled && (this.pressed !== NONE || this.typing)) {
            this.isRefused();
        }
        this.layout = choiceLayoutOf(this.form, info, options.layout ?? "ring", tools.view.pose, tools.theme.quiet);
        this.turnToAPage(this.layout);
        this.forget(this.layout.spots.length);
        const place = typeof options.place === "function" ? options.place() : options.place;
        this.anchor = place ? pointOrNone(place) : tools.touched(this.group) ?? this.anchor;
        this.stand(this.layout);
        if (this.stepped && typeof this.value === "number") {
            this.stepTo(clamped(this.value, this.scale.min, this.scale.max));
        }
    }

    live(): boolean {
        return this.present && this.form !== undefined && this.center !== undefined && this.visible > MOOD.live;
    }

    near(x: number, y: number): number {
        const { center, layout, mark } = this;
        if (!center || !layout) {
            return Infinity;
        }
        const toMark = distance2(mark, [x, y]) - CHOICE.restRoom;
        if (!this.unfolded) {
            return toMark;
        }
        if (this.itemAt(x, y) !== NONE) {
            return 0;
        }
        const inside = Math.abs(x - center[0]) < layout.reach[0] && Math.abs(y - center[1]) < layout.reach[1];
        return Math.min(toMark, inside ? CHOICE.insideDistance : Math.min(...layout.spots.map((_, index) => distance2(this.spotOf(index), [x, y]))));
    }

    hover(x: number, y: number): SceneCursor {
        const before = this.hot;
        this.hot = this.itemAt(x, y);
        if (this.overNumber(x, y)) {
            return this.info?.disabled ? "not-allowed" : "text";
        }
        if (this.hot === NONE) {
            return "";
        }
        if (this.hot !== before) {
            this.tools.sound.play("hover");
        }
        return this.lockOf(this.hot) ? "not-allowed" : "pointer";
    }

    leave(): void {
        this.hot = NONE;
    }

    press(x: number, y: number): boolean {
        if (this.overNumber(x, y)) {
            this.pressedNumber = !this.isRefused();
            return true;
        }
        const index = this.itemAt(x, y);
        if (index === NONE) {
            return false;
        }
        this.hot = index;
        if (this.isRefused()) {
            return true;
        }
        this.pressed = index;
        this.heldFor = 0;
        this.start = this.value;
        this.tools.buzz(CHOICE.tapBuzz);
        return true;
    }

    drag(x: number, y: number): void {
        this.hot = this.itemAt(x, y);
    }

    release(): void {
        const { pressed, pressedNumber, hot, stepped, tools } = this;
        this.pressed = NONE;
        this.pressedNumber = false;
        this.stepped = false;
        if (pressedNumber) {
            this.type();
        }
        if (pressed === NONE) {
            return;
        }
        if (stepped) {
            this.gate.commit(this.changes());
        } else if (hot !== NONE) {
            this.choose(hot);
        }
        if (tools.coarse) {
            this.hot = NONE;
        }
        tools.stir();
    }

    cancel(): void {
        const { stepped } = this;
        this.pressed = NONE;
        this.pressedNumber = false;
        this.stepped = false;
        if (stepped) {
            this.value = this.start;
            this.gate.cancel(this.changes());
            this.tell(this.changes());
        }
        this.tools.stir();
    }

    override type(first?: string): boolean {
        const { info } = this;
        if (this.form !== "steps" || !isNumberInfo(info) || typeof this.value !== "number") {
            return false;
        }
        return this.openEntry({ name: info.name ?? this.options.value, value: this.value, scale: () => this.scale, apply: (value) => { this.take(value); } }, first);
    }

    draw(seconds: number): void {
        const { tools, center, layout, info, form, mood } = this;
        const unfolded = this.unfolded;
        mood.step(seconds, { present: this.present && form !== undefined && center !== undefined, open: unfolded, hot: this.hot !== NONE, held: this.pressed !== NONE });
        this.visible = clamped(mood.presence.value, 0, 1);
        if (!center || !layout || !info || !form || this.visible <= MOOD.gone) {
            this.hide();
            return;
        }
        this.step(seconds, layout);
        const open = clamped(mood.opening.value, 0, 1) * this.visible;
        const alpha = this.visible * mood.lightOf(info.disabled === true);
        this.drawRest((1 - open) * alpha * (mood.othersHeld(this) ? MOOD.others : 1));
        if (open <= CHOICE.faintest) {
            this.hide();
            return;
        }
        const at = tools.view.inFront(center[0], center[1]);
        if (form === "swatches" && layout.radius > 0) {
            drawSwatchRing(tools, at, layout.radius, smoothstep(open) * alpha, tools.opened(this.group));
        }
        this.drawWave(at);
        layout.spots.forEach((_, index) => { this.drawItem(index, layout, open, alpha); });
        this.drawTitle(at, layout, smoothstep(open) * alpha);
        if (this.pressed !== NONE || this.typing) {
            tools.stir();
        }
        this.repeat(seconds);
    }

    hide(): void {
        this.labels.forEach((label) => { label.hide(); });
    }

    override dispose(): void {
        super.dispose();
        this.tools.openRoom.leave(this);
        this.labels.forEach((label) => { label.dispose(); });
    }

    private get unfolded(): boolean {
        return this.wanted || this.pressed !== NONE || this.tools.opened(this.group) || this.typing || this.mood.refusing;
    }

    private get items(): readonly SceneValueOption[] {
        return this.info?.options ?? NO_OPTIONS;
    }

    private get labels(): SceneLabel[] {
        return [this.title, ...this.names, ...this.more ? [this.more] : []];
    }

    private get pages(): number {
        return Math.max(1, Math.ceil(this.items.length / (this.layout?.perPage ?? 1)));
    }

    private get scale(): NumberScale {
        return scaleOf(this.tools.limits.within(this.options.value) ?? LOST);
    }

    private changes(value: SceneValue = this.value): Record<string, SceneValue> {
        return { [this.options.value]: value };
    }

    private turnToAPage({ perPage }: ChoiceLayout): void {
        if (this.mood.opening.value <= CHOICE.faintest) {
            this.page = Math.floor(Math.max(0, this.items.findIndex(({ value }) => value === this.value)) / perPage);
        }
        this.page = Math.min(this.page, this.pages - 1);
    }

    private forget(count: number): void {
        this.names.splice(this.form === "names" ? count : 0).forEach((label) => { label.dispose(); });
        if (this.pages === 1) {
            this.more?.dispose();
            this.more = undefined;
        }
        this.hot = this.hot < count && !this.isBlank(this.hot) ? this.hot : NONE;
    }

    private optionAt(index: number): SceneValueOption | undefined {
        const { layout, page, items } = this;
        return layout && index !== NONE && index < layout.perPage ? items[page * layout.perPage + index] : undefined;
    }

    private turnsPage(index: number): boolean {
        return this.pages > 1 && index === this.layout?.perPage;
    }

    private isBlank(index: number): boolean {
        return this.items.length > 0 && !this.optionAt(index) && !this.turnsPage(index);
    }

    private stand({ reach }: ChoiceLayout): void {
        const { view } = this.tools;
        const at = this.anchor && view.project(this.anchor);
        const { width, height } = view.pose;
        this.mark = at ? [at.x, at.y] : this.mark;
        if (!at?.ahead) {
            this.center = undefined;
            this.tools.openRoom.leave(this);
            return;
        }
        const side = reach[0] + CHOICE.edge;
        const x = clamped(at.x, side, width - side);
        const y = clamped(at.y, reach[1] + CHOICE.labelRoom, height - reach[1] - CHOICE.edge);
        this.keepClear({ x, y: y - CHOICE.labelRoom / 2, width: 2 * reach[0], height: 2 * reach[1] + CHOICE.labelRoom }, [width, height]);
        this.center = [x + this.aside[0].value, y + this.aside[1].value];
    }

    private keepClear(box: LabelBox, picture: Base.Vector2): void {
        const { aside: [right, down], mood, tools } = this;
        const folded = mood.opening.value <= CHOICE.faintest;
        const isOut = this.present && this.unfolded;
        const { x, y } = isOut ? tools.openRoom.placeFor(this, box, picture) : box;
        if (!isOut) {
            tools.openRoom.leave(this);
        }
        if (folded) {
            right.jump(x - box.x);
            down.jump(y - box.y);
        } else if (isOut) {
            right.target = x - box.x;
            down.target = y - box.y;
        }
    }

    private spotOf(index: number): Base.Vector2 {
        const [x, y] = this.center ?? [0, 0];
        const [aside, above] = this.layout?.spots[index] ?? [0, 0];
        return [x + aside, y - above];
    }

    private itemAt(x: number, y: number): number {
        const { layout, form, tools } = this;
        if (!layout || !this.unfolded || this.mood.opening.value < CHOICE.awake) {
            return NONE;
        }
        if (this.more?.covers(x, y, CHOICE.nameRoom)) {
            return layout.perPage;
        }
        if (form === "names") {
            return this.names.findIndex((label) => label.covers(x, y, CHOICE.nameRoom));
        }
        const reach = form === "switch" ? CHOICE.switchReach : tools.coarse ? CHOICE.itemReachCoarse : CHOICE.itemReach;
        const away = layout.spots.map((_, index) => (this.isBlank(index) ? Infinity : distance2(this.spotOf(index), [x, y])));
        const nearest = away.indexOf(Math.min(...away));
        return nearest !== NONE && away[nearest]! < reach ? nearest : NONE;
    }

    private overNumber(x: number, y: number): boolean {
        return this.form === "steps" && this.unfolded && this.title.covers(x, y, CHOICE.nameRoom);
    }

    private lockOf(index: number): SceneValueOption | SceneValueInfo | undefined {
        const { info, form } = this;
        const option = this.optionAt(index);
        if (info?.disabled) {
            return info;
        }
        if (form === "steps" && typeof this.value === "number") {
            const { min, max } = this.scale;
            return index === 0 ? (this.value <= min ? LOST : undefined) : this.value >= max ? LOST : undefined;
        }
        return option?.disabled ? option : undefined;
    }

    private choose(index: number): void {
        const { tools, form } = this;
        if (this.turnsPage(index)) {
            this.page = (this.page + 1) % this.pages;
            tools.sound.play("snap");
            return;
        }
        const lock = this.lockOf(index);
        if (lock) {
            if (form !== "steps" || lock.hint) {
                this.mood.refuse(lock.hint ?? "");
            }
            return;
        }
        if (form === "steps") {
            this.take(this.stepFrom(index));
            return;
        }
        this.wave = 0;
        this.heats[index]?.jump(1);
        const next = form === "switch" ? this.value !== true : this.optionAt(index)!.value;
        if (next !== this.value) {
            tools.sound.play("snap");
            tools.buzz(CHOICE.chooseBuzz);
            this.take(next, false);
        }
    }

    private stepFrom(index: number): number {
        const { scale } = this;
        return onGrid(Number(this.value) + (index === 0 ? -1 : 1) * strideOf(scale), scale);
    }

    private take(value: SceneValue, sounds: boolean = true): void {
        if (value === this.value || this.isRefused()) {
            return;
        }
        this.value = value;
        if (sounds) {
            this.tools.sound.play("mark", this.shareOf(Number(value)));
        }
        this.settle(this.changes());
    }

    private shareOf(value: number): number {
        const { min, max } = this.scale;
        return (value - min) / (max - min || 1);
    }

    private repeat(seconds: number): void {
        const { form, pressed, hot, tools } = this;
        if (form !== "steps" || pressed === NONE || pressed !== hot) {
            return;
        }
        this.heldFor += seconds;
        if (this.heldFor < CHOICE.repeatAfter || this.lockOf(pressed)) {
            return;
        }
        this.heldFor -= CHOICE.repeatEvery;
        this.stepped = true;
        const next = this.stepFrom(pressed);
        tools.sound.play("step", this.shareOf(next));
        this.stepTo(next);
    }

    private stepTo(value: number): void {
        if (value !== this.value) {
            this.value = value;
            this.gate.move(this.changes());
            this.tell(this.changes());
        }
    }

    private step(seconds: number, { spots }: ChoiceLayout): void {
        const { tools } = this;
        while (this.heats.length < spots.length) {
            this.heats.push(new SceneSpring(0, HEATING));
        }
        this.flip.target = this.value === true ? 1 : 0;
        this.wave = Math.min(1, this.wave + seconds / CHOICE.waveTime);
        const springs = [this.flip, ...this.aside, ...this.heats];
        this.heats.forEach((heat, index) => { heat.target = index === this.hot ? 1 : 0; });
        springs.forEach((spring) => { spring.step(seconds, tools.theme.playfulness); });
        if (this.wave < 1 || springs.some((spring) => !spring.resting)) {
            tools.stir();
        }
    }

    private drawRest(alpha: number): void {
        const { tools, anchor, form, items } = this;
        if (!anchor || alpha <= CHOICE.faintest || tools.opened(this.group)) {
            return;
        }
        const chosen = form === "swatches" ? items.find(({ value }) => value === this.value)?.color : undefined;
        if (chosen === undefined) {
            drawRestDot(tools, anchor, alpha);
        } else {
            drawRestSwatch(tools, anchor, tools.color(chosen), alpha);
        }
    }

    private drawWave(at: Base.Point3): void {
        const { overlay, theme } = this.tools;
        if (this.wave < 1) {
            const left = 1 - this.wave;
            overlay.ring(at, CHOICE.wave + CHOICE.waveGrowth * Math.sqrt(this.wave), 1 + CHOICE.waveWidth * left * theme.playfulness, theme.accent, left * interpolated(CHOICE.waveAlpha, 1, theme.playfulness));
        }
    }

    private drawItem(index: number, layout: ChoiceLayout, open: number, alpha: number): void {
        const { tools, form } = this;
        const { stagger, flyOut, start } = CHOICE;
        if (this.isBlank(index)) {
            this.names[index]?.hide();
            return;
        }
        const share = clamped((open * (1 + stagger) - index / layout.spots.length * stagger), 0, 1);
        const [x, y] = this.spotOf(index);
        const [centerX, centerY] = this.center!;
        const way = form === "swatches" ? interpolated(interpolated(start, flyOut, tools.theme.playfulness), 1, smoothstep(share)) : 1;
        const option = this.optionAt(index);
        const state: ChoiceSpotState = {
            at: tools.view.inFront(interpolated(centerX, x, way), interpolated(centerY, y, way)), out: smoothstep(share) * alpha, hot: Math.max(0, this.heats[index]?.value ?? 0),
            chosen: option !== undefined && option.value === this.value, locked: this.lockOf(index) !== undefined && !this.info?.disabled,
        };
        if (this.turnsPage(index)) {
            this.drawPlate(this.more ??= tools.label("plate"), { main: `${String(this.page + 1)}/${String(this.pages)} ›` }, state);
        } else if (form === "swatches") {
            drawSwatch(tools, option?.color === undefined ? tools.theme.paper : tools.color(option.color), state);
        } else if (form === "names" && option) {
            this.drawPlate(this.names[index] ??= tools.label("plate"), { main: option.title, note: option.note, lit: state.chosen }, state);
        } else if (form === "switch") {
            drawSwitch(tools, clamped(this.flip.value, 0, 1), state);
        } else {
            drawStepButton(tools, index > 0, state);
        }
    }

    private drawPlate(label: SceneLabel, text: LabelText, { at, out, hot, chosen, locked }: ChoiceSpotState): void {
        const { tools } = this;
        label.write(tools.theme, tools.print, text);
        label.draw(at, { x: 0, y: 0, alpha: out * (locked ? MOOD.disabled : chosen ? 1 : interpolated(CHOICE.nameQuiet, 1, clamped(hot, 0, 1))), scale: 1, order: CHOICE.labelOrder });
    }

    private titleNow(): LabelText | undefined {
        const { info, form, items, mood } = this;
        if (mood.refusal) {
            return { main: mood.refusal };
        }
        if (form !== "swatches") {
            return info?.name === undefined ? undefined : { main: info.name };
        }
        const option = this.optionAt(this.hot) ?? items.find(({ value }) => value === this.value);
        return option && { main: option.title, note: option.note };
    }

    private drawTitle(at: Base.Point3, { reach, radius, spots }: ChoiceLayout, alpha: number): void {
        const { tools, title, form } = this;
        if (form === "steps") {
            this.drawNumber(at, alpha);
            return;
        }
        const text = this.titleNow();
        if (!text) {
            title.hide();
            return;
        }
        const top = radius > 0 ? dot2(spots[0]!, [0, 1]) + CHOICE.itemReach : reach[1];
        title.write(tools.theme, tools.print, text);
        title.draw(at, { x: 0, y: top + CHOICE.labelLift, alpha, scale: 1, order: CHOICE.labelOrder });
    }

    private drawNumber(at: Base.Point3, alpha: number): void {
        const { tools, title, scale, mood } = this;
        const typing = this.typing;
        if (typing) {
            title.writeEntry(tools.theme, tools.print, tools.entry.picture(tools.time));
        } else {
            title.write(tools.theme, tools.print, { main: tools.numbers.written(Number(this.value), scale), unit: scale.unit, note: mood.refusal || this.info?.name, lit: this.pressed !== NONE });
        }
        title.draw(at, { x: 0, y: 0, alpha, scale: 1, order: CHOICE.labelOrder });
        if (typing) {
            tools.entry.place(title.spot.x, title.spot.y);
        }
    }
}
