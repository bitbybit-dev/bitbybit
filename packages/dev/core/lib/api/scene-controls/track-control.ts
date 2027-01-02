import type { Base } from "@bitbybit-dev/base";
import { between3, distance2, dot3, length2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { clamped, interpolated, shortestAngle, smoothstep, wrapped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { MOOD } from "./control-mood.constants";
import { ControlBase } from "./scene-control-base";
import type { SceneControlMark } from "./scene-kinds-types";
import { onGrid, spanOf, strideOf, withoutEnd } from "./scene-numbers";
import { isNumberInfo, NO_SCALE, scaleOf } from "./scene-number-info";
import type { NumberInfo, NumberScale } from "./scene-numbers-types";
import { SceneSpring } from "./scene-spring";
import { FOLLOWING, POPPING } from "./scene-spring.constants";
import type { SceneCursor, StageTools } from "./scene-stage-types";
import { pixelsBetween } from "./scene-view";
import { trackCourseOf, trackPlaceOf, trackScaleOf } from "./track-course";
import { TrackLabels } from "./track-labels";
import { outlineOf } from "./track-options";
import { drawGhost, drawOutline, drawTrack, trackLookOf } from "./track-painter";
import { pixelsAside, pixelsToGrip, pixelsToPath, valueAt } from "./track-search";
import type { TrackCourse, TrackFrame, TrackLook, TrackMembership, TrackOptions, TrackOutline, TrackPlace, TrackReach, TrackSide } from "./track-types";
import { SETTLED_RIPPLE, TRACK } from "./track.constants";

const ONE_SIDE: readonly TrackSide[] = [1];
const BOTH_SIDES: readonly TrackSide[] = [1, -1];

export class TrackControl extends ControlBase {
    private readonly silent: boolean;
    private readonly outline: TrackOutline | undefined;
    private readonly shown = new SceneSpring(0, FOLLOWING);
    private readonly pop = new SceneSpring(1, POPPING);
    private readonly labels: TrackLabels;
    private marks: readonly SceneControlMark[] = [];
    private info: NumberInfo | undefined;
    private scale: NumberScale = NO_SCALE;
    private place: TrackPlace | undefined;
    private course: TrackCourse | undefined;
    private drawn = false;
    private side: TrackSide = 1;
    private hovering = false;
    private holding = false;
    private changed = false;
    private stepping = false;
    private visible = 1;
    private value = 0;
    private start = 0;
    private raw = 0;
    private last = 0;
    private offset = 0;
    private shift: Base.Vector2 = [0, 0];
    private pace = 1;
    private ripple = SETTLED_RIPPLE;
    private pressed: Base.Vector2 | undefined;
    private taken: TrackCourse | undefined;
    private born = 0;

    constructor(tools: StageTools, private readonly options: TrackOptions, membership?: TrackMembership) {
        super(tools, options.id ?? options.value, [options.value], options.update, membership?.group);
        this.silent = membership?.silent ?? false;
        this.outline = outlineOf(options);
        this.labels = new TrackLabels(tools, (value) => this.written(value));
    }

    override get typable(): boolean { return true; }

    get usable(): boolean {
        return this.present && this.course !== undefined && this.info !== undefined && !this.info.disabled;
    }

    refresh(): void {
        const { tools, options, holding } = this;
        const info = tools.limits.within(options.value);
        if (!isNumberInfo(info)) {
            this.info = undefined;
            return;
        }
        this.info = info;
        this.place = trackPlaceOf(options);
        this.course = trackCourseOf({ place: this.place }, info, tools.view);
        this.marks = (typeof options.marks === "function" ? options.marks() : options.marks) ?? [];
        this.scale = this.course?.scale ?? scaleOf(info);
        if (info.disabled && (holding || this.typing)) {
            this.isRefused();
        } else if (!holding) {
            const held = this.gate.held(options.value);
            this.value = typeof held === "number" ? held : info.value;
        } else if (this.outside(this.value)) {
            this.change(onGrid(this.value, this.scale));
        }
    }

    live(): boolean {
        return this.present && this.info !== undefined && this.course !== undefined && this.visible > MOOD.live;
    }

    near(x: number, y: number): number {
        const reach = this.reach();
        if (!reach || (this.silent && this.mood.opening.value < TRACK.awake)) {
            return Infinity;
        }
        if (this.overNumber(x, y)) {
            return this.labels.rankAt(x, y);
        }
        const { min, max } = this.scale;
        const { arc, bent, origin } = reach.course;
        return Math.min(...this.sides().map((side) => {
            const grip = pixelsToGrip(reach, this.shown.value, side, x, y);
            const toGrip = grip ? length2(grip) - TRACK.gripRoom : Infinity;
            const toLine = arc ? Infinity : pixelsToPath(reach, bent ? min : origin, bent ? max : this.shown.value, side, x, y) + TRACK.lineRoom;
            const toOpen = this.mood.opening.value > TRACK.awake ? pixelsToPath(reach, min, max, side, x, y) : Infinity;
            return Math.min(toGrip, toLine, toOpen);
        }));
    }

    hover(x: number, y: number): SceneCursor {
        const locked = this.info?.disabled === true;
        const inNumber = this.look.numberInGrip;
        if (this.overNumber(x, y)) {
            this.hovering = inNumber || this.dimension;
            return locked ? "not-allowed" : "text";
        }
        const side = this.gripAt(x, y);
        const before = this.hovering;
        this.hovering = side !== undefined;
        if (side === undefined) {
            return "";
        }
        this.side = side;
        if (!before) {
            this.tools.sound.play("hover");
        }
        if (locked) {
            return "not-allowed";
        }
        return this.stepping ? "pointer" : "grab";
    }

    leave(): void {
        this.hovering = false;
    }

    press(x: number, y: number): boolean {
        const overNumber = this.overNumber(x, y);
        const side = overNumber ? this.side : this.gripAt(x, y);
        if (side === undefined) {
            return false;
        }
        if (this.isRefused()) {
            return true;
        }
        if (overNumber) {
            this.pressed = [x, y];
        } else {
            this.take(x, y, side);
        }
        return true;
    }

    override tap(x: number, y: number): boolean {
        const reach = this.mood.opening.value > TRACK.awake ? this.reach() : undefined;
        const { min, max } = this.scale;
        return reach !== undefined && !this.tools.coarse && this.sides().some((side) => pixelsToPath(reach, min, max, side, x, y) <= TRACK.onLine);
    }

    drag(x: number, y: number): void {
        if (this.pressed) {
            const [startX, startY] = this.pressed;
            if (distance2([x, y], [startX, startY]) < TRACK.dragStart) {
                return;
            }
            this.pressed = undefined;
            if (!this.stepping) {
                this.take(startX, startY, this.side);
            }
        }
        const reach = this.reach(this.taken);
        if (!this.holding || !reach) {
            return;
        }
        const pointer: Base.Vector2 = [x + this.shift[0], y + this.shift[1]];
        const next = valueAt(reach, pointer[0], pointer[1], this.side, this.raw) + this.offset;
        const aside = this.look.steady || (reach.course.bent && !reach.course.arc) ? 0 : pixelsAside(reach, next, this.side, pointer[0], pointer[1]);
        this.pace = interpolated(1, TRACK.slowest, smoothstep((aside - TRACK.freeRange) / TRACK.slowRange));
        const { loops } = reach.course;
        const { min, max } = this.scale;
        this.raw += ((loops ? shortestAngle(this.last, next, this.span) : next) - this.last) * this.pace;
        this.raw = loops ? wrapped(this.raw, min, max) : this.raw;
        this.last = next;
        this.change(this.settled(reach, this.raw));
    }

    release(): void {
        if (this.pressed) {
            this.pressed = undefined;
            this.type();
            return;
        }
        if (!this.holding) {
            return;
        }
        this.holding = false;
        if (this.changed) {
            this.gate.commit(this.changes(this.value));
            this.ripple = 0;
            this.tools.sound.play("mark", TRACK.gripStartTick);
        }
        this.tools.stir();
    }

    cancel(): void {
        this.pressed = undefined;
        if (!this.holding) {
            return;
        }
        this.holding = false;
        this.value = this.start;
        this.gate.cancel(this.changes(this.start));
        if (this.changed) {
            this.moved(this.start);
        }
        this.tools.stir();
    }

    override type(first?: string): boolean {
        const { info } = this;
        if (!info || this.holding) {
            return false;
        }
        return this.openEntry({
            name: info.name ?? this.options.value, value: this.value,
            scale: () => ({ ...this.scaleNow(), loops: this.course?.loops }),
            apply: (value) => { this.applyTyped(value); },
        }, first);
    }

    draw(seconds: number, order: number): void {
        const { course, tools } = this;
        this.step(seconds);
        const presence = clamped(this.mood.presence.value, 0, 1);
        if (!course || !this.info || presence <= TRACK.gone) {
            this.visible = 0;
            this.born = tools.time;
            this.labels.hide();
            return;
        }
        const point = course.pointAt(this.shown.value, 1);
        const toEye = tools.view.towardsEye(point);
        this.visible = this.mood.seen(course.facing, point);
        this.stepping = !this.holding && !course.bent && Math.abs(dot3(course.wayAt(this.shown.value, 1), toEye)) > TRACK.pointingAtEye;
        const others = !this.dimension && this.mood.othersHeld(this) ? MOOD.others : 1;
        const frame = this.frame(course, this.visible * others * this.mood.lightOf(this.info.disabled === true), order);
        const { typing, look } = this;
        this.labels.draw(frame, look, {
            number: this.written(this.value), unit: this.scale.unit, note: this.noteNow(), notice: this.mood.refusal,
            value: this.value, marks: this.marks, holding: this.holding, lit: this.hovering, pop: this.pop.value,
            entry: typing ? tools.entry.picture(tools.time) : undefined,
        }, seconds);
        drawTrack(frame, look, tools.busy, this.labels.clearance);
        this.drawOutlines(frame);
        if (typing || this.ripple < TRACK.rippleTime || tools.time - this.born < TRACK.helloEnd || (tools.lively && presence > 0)) {
            tools.stir();
        }
    }

    hide(): void {
        this.labels.hide();
    }

    override dispose(): void {
        super.dispose();
        this.labels.dispose();
    }

    private changes(value: number): Record<string, number> {
        return { [this.options.value]: value };
    }

    private get look(): TrackLook {
        return trackLookOf(this.tools.theme.look, this.options.plain === true);
    }

    private get dimension(): boolean {
        return (this.options.resting ?? this.tools.resting) === "dimension";
    }

    private get span(): number {
        return spanOf(this.scale);
    }

    private get stride(): number {
        return strideOf(this.scale);
    }

    private sides(): readonly TrackSide[] {
        return this.course?.centered ? BOTH_SIDES : ONE_SIDE;
    }

    private reach(course: TrackCourse | undefined = this.course): TrackReach | undefined {
        return this.course && course && { course, scale: this.scale, span: this.span, view: this.tools.view, steady: this.look.steady };
    }

    private shareOf(value: number): number {
        return (value - this.scale.min) / this.span;
    }

    private written(value: number): string {
        return this.options.format?.(value) ?? this.tools.numbers.written(value, this.scale);
    }

    private overNumber(x: number, y: number): boolean {
        return (this.dimension || this.mood.opening.value > TRACK.touchable) && this.labels.covers(x, y);
    }

    private gripAt(x: number, y: number): TrackSide | undefined {
        const reach = this.reach();
        if (!reach) {
            return undefined;
        }
        const room = this.tools.coarse ? TRACK.reachCoarse : TRACK.reach;
        const inNumber = this.look.numberInGrip && this.mood.opening.value > TRACK.touchable;
        const wide = room + (this.stepping ? TRACK.reachStepper : inNumber ? TRACK.reachBeam : 0);
        return this.sides().find((side) => {
            const away = pixelsToGrip(reach, this.shown.value, side, x, y);
            return away !== undefined && Math.abs(away[0]) < wide && Math.abs(away[1]) < room;
        });
    }

    private take(x: number, y: number, side: TrackSide): void {
        const reach = this.reach();
        const grip = reach && pixelsToGrip(reach, this.value, side, x, y);
        if (!reach || !grip) {
            return;
        }
        this.raw = this.value;
        this.start = this.value;
        this.changed = false;
        this.tools.buzz(TRACK.tapBuzz);
        if (this.stepping) {
            const way = grip[0] > 0 ? -1 : 1;
            this.change(onGrid(this.value + way * this.stride * TRACK.stepperSteps, this.scale), true);
            return;
        }
        this.side = side;
        this.holding = true;
        this.taken = reach.course.arc && reach.course;
        this.shift = grip;
        this.pace = 1;
        this.last = this.value;
        this.offset = this.value - valueAt(reach, x + grip[0], y + grip[1], side, this.value);
    }

    private settled(reach: TrackReach, raw: number): number {
        const { min, max } = this.scale;
        const step = onGrid(raw, this.scale);
        const stops = this.marks.map(({ value }) => value).filter((value) => value >= min && value <= max);
        if (this.look.steady) {
            return this.kept(stops.reduce((nearest, stop) => (Math.abs(stop - raw) < Math.abs(nearest - raw) ? stop : nearest), step));
        }
        const { course, view } = reach;
        const perStep = pixelsBetween(view.project(course.pointAt(this.value, this.side)), view.project(course.pointAt(this.value + this.stride, this.side)));
        const reachOfPull = TRACK.pull / Math.max(TRACK.leastStepPixels, perStep) * this.stride;
        const pull = stops.find((value) => {
            const gap = Math.min(this.span, ...this.marks.filter((other) => other.value !== value).map((other) => Math.abs(other.value - value)));
            return Math.abs(raw - value) < Math.min(reachOfPull, gap * TRACK.pullGap) * this.pace;
        });
        return this.kept(pull ?? step);
    }

    private kept(value: number): number {
        return withoutEnd(value, { ...this.scale, loops: this.course?.loops });
    }

    private markAt(value: number): SceneControlMark | undefined {
        return this.marks.find((mark) => this.kept(mark.value) === value);
    }

    private change(next: number, final: boolean = false): void {
        if (next === this.value) {
            return;
        }
        const { min, max } = this.scale;
        const atEnd = this.course?.loops !== true && (next === min || next === max);
        const special = atEnd || this.markAt(next) !== undefined;
        this.value = next;
        this.changed = true;
        this.tools.sound.play(special ? "mark" : "step", this.shareOf(next));
        if (special) {
            this.ripple = 0;
            this.pop.speed = this.look.steady ? 0 : TRACK.popSpeed;
            this.tools.buzz(atEnd ? TRACK.endBuzz : TRACK.markBuzz);
        }
        if (final) {
            this.gate.commit(this.changes(next));
        } else {
            this.gate.move(this.changes(next));
        }
        this.moved(next);
    }

    private moved(value: number): void {
        this.tell(this.changes(value));
    }

    private scaleNow(): NumberScale {
        const info = this.tools.limits.within(this.options.value);
        return isNumberInfo(info) ? trackScaleOf(this.place, info) : this.scale;
    }

    private applyTyped(value: number): void {
        this.value = value;
        this.ripple = 0;
        this.tools.sound.play("mark", this.shareOf(value));
        this.settle(this.changes(value));
    }

    private step(seconds: number): void {
        const { tools } = this;
        const { playfulness } = tools.theme;
        const present = this.present && this.info !== undefined;
        const open = this.wanted || this.holding || this.typing || this.mood.refusing;
        this.mood.step(seconds, { present, open, hot: this.hovering || this.holding, held: this.holding });
        this.shown.target = this.holding ? this.heldTarget() : this.value;
        if (!this.drawn && this.info) {
            this.drawn = true;
            this.shown.jump(this.value);
        } else if (this.course?.loops) {
            this.shown.value = shortestAngle(this.shown.target, this.shown.value, this.span);
        }
        this.pop.step(seconds, playfulness);
        this.shown.step(seconds, this.look.steady ? 0 : playfulness, this.stride * TRACK.shownTolerance);
        this.ripple += seconds;
        if (this.info) {
            tools.showNumber(this.options.value, this.shown.value);
        }
        if (this.holding) {
            tools.sound.hum(this.shareOf(this.shown.value));
        }
        if (this.holding || !this.pop.resting || !this.shown.resting) {
            tools.stir();
        }
    }

    private heldTarget(): number {
        const { min, max } = this.scale;
        const kept = clamped(this.raw, min, max);
        const over = this.look.steady ? 0 : this.raw - kept;
        const give = this.span * TRACK.give * (1 - 1 / (1 + Math.abs(over) / (this.span * TRACK.giveSoftness)));
        const value = this.course?.loops ? shortestAngle(kept, this.value, this.span) : this.value;
        return interpolated(kept, value, TRACK.stick) + Math.sign(over) * give;
    }

    private frame(course: TrackCourse, visible: number, order: number): TrackFrame {
        const { theme, view, surface, front, coarse, calm, lively, time } = this.tools;
        const { opening, heat, grabbing } = this.mood;
        const grab = grabbing.value;
        return {
            course, scale: this.scale, span: this.span, value: this.shown.value, side: this.side, sides: this.sides(),
            open: clamped(opening.value, 0, 1 + TRACK.overshoot), hot: heat.value, grab, visible, ripple: this.ripple, stepping: this.stepping, dimension: this.dimension, silent: this.silent,
            coarse, calm, still: !lively, time, age: time - this.born, order, theme, view, surface, front,
            tone: theme.quiet ? between3(theme.ink, theme.accent, clamped(grab, 0, 1)) : theme.accent,
        };
    }

    private noteNow(): string {
        if (this.mood.refusing) {
            return this.mood.refusal;
        }
        const slow = this.holding && this.pace < TRACK.finePace;
        const mark = this.markAt(this.value)?.note;
        const change = this.holding ? this.options.note?.(this.start, this.value) : undefined;
        return [slow ? this.tools.words.fine : mark, change].filter(Boolean).join("  ");
    }

    private outside(value: number): boolean {
        return value > this.scale.max || value < this.scale.min;
    }

    private drawOutlines(frame: TrackFrame): void {
        const { outline } = this;
        if (!outline) {
            return;
        }
        const { min, max } = this.scale;
        const typed = this.typing ? this.tools.entry.typed : undefined;
        if (typed !== undefined) {
            drawOutline(frame, outline(clamped(typed, min, max)), frame.open, this.outside(typed));
        }
        if (!this.holding) {
            return;
        }
        if (this.gate.waits) {
            drawOutline(frame, outline(this.shown.value), frame.grab);
        }
        const ends: [value: number, alpha: number][] = frame.course.loops ? [] : [[max, TRACK.ghostEnd], [min, TRACK.ghostEnd]];
        const ghosts: [value: number, alpha: number][] = [[this.start, TRACK.ghostStart], ...ends];
        for (const [value, alpha] of ghosts) {
            if (Math.abs(value - this.shown.value) > this.span * TRACK.ghostNear) {
                drawGhost(frame, outline(value), alpha * frame.grab);
            }
        }
    }
}
