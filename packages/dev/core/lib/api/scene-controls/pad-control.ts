import type { Base } from "@bitbybit-dev/base";
import { isTriple } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { clamped, interpolated, shortestAngle } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add2, distance2, scale2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawWave } from "./control-knob";
import { MOOD } from "./control-mood.constants";
import { NumbersControl } from "./numbers-control";
import type { NumberSpot } from "./numbers-control-types";
import { drawPad, padSpan } from "./pad-painter";
import { isWithin, padAreaOf } from "./pad-area";
import type { PadArea, PadAxis, PadFrame, PadGrasp } from "./pad-types";
import { AXES, NO_GRASP, PAD } from "./pad.constants";
import type { ScenePadMark, ScenePadOptions } from "./scene-kinds-types";
import { numberRank } from "./scene-label";
import { isNumberInfo, NO_SCALES, scaleOf } from "./scene-number-info";
import { spanOf, withoutEnd } from "./scene-numbers";
import type { NumberInfo, NumberScale } from "./scene-numbers-types";
import { SceneSpring } from "./scene-spring";
import { FOLLOWING } from "./scene-spring.constants";
import type { StageTools } from "./scene-stage-types";
import { pixelsBetween } from "./scene-view";
import type { ScreenPoint } from "./scene-view-types";

export class PadControl extends NumbersControl {
    protected numbers: Base.Vector2 = [0, 0];
    protected infos: readonly NumberInfo[] = [];
    private readonly shown = [new SceneSpring(0, FOLLOWING), new SceneSpring(0, FOLLOWING)] as const;
    private readonly marks: readonly ScenePadMark[];
    private area: PadArea | undefined;
    private grasp: PadGrasp = NO_GRASP;
    private drawn = false;

    constructor(tools: StageTools, private readonly options: ScenePadOptions, group?: string) {
        super(tools, options, NO_SCALES, [0, 0], options.values.length, group);
        this.marks = options.marks ?? [];
    }

    override get typable(): boolean { return true; }

    get usable(): boolean {
        return this.placed && !this.locked;
    }

    refresh(): void {
        const { tools, options, holding } = this;
        const [first, second] = options.values.map((key) => tools.limits.within(key));
        if (!isNumberInfo(first) || !isNumberInfo(second)) {
            this.infos = [];
            return;
        }
        this.infos = [first, second];
        this.scales = [scaleOf(first), scaleOf(second)];
        this.area = padAreaOf(typeof options.place === "function" ? options.place() : options.place, this.scales);
        if (this.locked && (holding || this.typing)) {
            this.isRefused();
        } else if (!holding) {
            this.numbers = [this.numberOf(0, first), this.numberOf(1, second)];
        } else if (!isWithin(this.numbers, this.scales)) {
            this.change(this.onGrids(this.numbers));
        }
        if (this.area?.bent && !isTriple(this.area.pointAt(this.numbers))) {
            this.area = undefined;
        }
    }

    live(): boolean {
        return this.placed && this.visible > MOOD.live;
    }

    near(x: number, y: number): number {
        if (this.labelAt(x, y) !== undefined) {
            return numberRank(this.sizes, x, y);
        }
        const toGrip = this.pixelsToGrip(x, y) - PAD.gripRoom;
        return toGrip > PAD.insideDistance && this.mood.opening.value > PAD.awake && this.isOver(x, y) ? PAD.insideDistance : toGrip;
    }

    override type(first?: string): boolean {
        const info = this.infos[this.field];
        if (!info || this.holding) {
            return false;
        }
        const { field } = this;
        return this.openEntry({
            name: info.name ?? this.options.values[field], value: this.numbers[field],
            scale: () => ({ ...this.scaleNow(field), loops: this.area?.closed[field] }),
            apply: (value) => { this.applyTyped(field, value); },
        }, first);
    }

    override enter(backwards: boolean): boolean {
        this.field = backwards ? 1 : 0;
        return this.type();
    }

    override typeNext(backwards: boolean): boolean {
        const next = this.field + (backwards ? -1 : 1);
        this.field = next === 1 ? 1 : 0;
        return next === this.field && this.type();
    }

    draw(seconds: number): void {
        const { tools, area } = this;
        this.step(seconds);
        if (!area || !this.described || this.mood.presence.value <= MOOD.gone) {
            this.visible = 0;
            this.hide();
            return;
        }
        const numbers: Base.Vector2 = [this.shown[0].value, this.shown[1].value];
        this.visible = this.mood.seen(area.facing, area.pointAt(numbers));
        const { opening, heat, grabbing } = this.mood;
        const others = !this.dimension && this.mood.othersHeld(this) ? MOOD.others : 1;
        const frame: PadFrame = {
            area, scales: this.scales, numbers, start: this.start, open: opening.value, hot: heat.value, grab: grabbing.value,
            visible: this.visible * others * this.mood.lightOf(this.locked), dimension: this.dimension, marks: this.marks,
        };
        drawPad(tools, frame);
        this.drawLabels({
            at: area.pointAt(numbers), note: this.noteNow(), noteAlpha: frame.visible, alpha: this.dimension ? frame.visible : clamped(opening.value, 0, 1) * frame.visible,
            spotOf: (axis) => this.labelSpotOf(frame, axis),
        });
        this.drawOutline(frame);
        drawWave(tools, area.pointAt(numbers), this.ripple, frame.visible);
    }

    protected override settled(): Base.Vector2 {
        const { area, raw, scales } = this;
        const { view } = this.tools;
        const at = area && view.project(area.pointAt(raw));
        const mark = at && this.marks.find(({ value: [first, second] }) => pixelsBetween(at, view.project(area.pointAt([first, second]))) < PAD.pull && isWithin([first, second], scales));
        return mark ? this.kept([mark.value[0], mark.value[1]]) : this.onGrids(raw);
    }

    protected override isSpecial(numbers: Base.Vector2): boolean {
        return this.markAt(numbers) !== undefined;
    }

    protected override onGrids(numbers: Base.Vector2): Base.Vector2 {
        return this.kept(super.onGrids(numbers));
    }

    protected gripUnder(x: number, y: number): number | undefined {
        return this.pixelsToGrip(x, y) < (this.tools.coarse ? PAD.reachCoarse : PAD.reach) ? 0 : undefined;
    }

    protected grasped(): ScreenPoint | undefined {
        const { area, numbers, tools } = this;
        this.grasp = area?.graspAt(tools.view, numbers) ?? NO_GRASP;
        return area && tools.view.project(area.pointAt(numbers));
    }

    protected numbersUnder(x: number, y: number): Base.Vector2 | undefined {
        const { area, grasp, raw, start, tools } = this;
        return area?.under(tools.view, x, y, grasp.slide === undefined ? raw : start, grasp)?.numbers;
    }

    protected changes(): Record<string, number> {
        const [first, second] = this.options.values;
        return { [first]: this.numbers[0], [second]: this.numbers[1] };
    }

    private get described(): boolean { return this.infos.length > 0; }

    private get placed(): boolean { return this.present && this.described && this.area !== undefined; }

    private get dimension(): boolean {
        return (this.options.resting ?? this.tools.resting) === "dimension";
    }

    private scaleNow(axis: PadAxis): NumberScale {
        const info = this.tools.limits.within(this.options.values[axis]);
        return isNumberInfo(info) ? scaleOf(info) : this.scales[axis];
    }

    private kept(numbers: Base.Vector2): Base.Vector2 {
        return AXES.map((axis) => withoutEnd(numbers[axis], { ...this.scales[axis], loops: this.area?.closed[axis] })) as Base.Vector2;
    }

    private grip(): ScreenPoint | undefined {
        const at = this.area && this.tools.view.project(this.area.pointAt([this.shown[0].value, this.shown[1].value]));
        return at?.ahead ? at : undefined;
    }

    private pixelsToGrip(x: number, y: number): number {
        const at = this.grip();
        return at ? distance2([at.x, at.y], [x, y]) : Infinity;
    }

    private isOver(x: number, y: number): boolean {
        return this.area?.under(this.tools.view, x, y, this.numbers, NO_GRASP)?.inside === true;
    }

    private markAt(numbers: Base.Vector2): ScenePadMark | undefined {
        return this.marks.find(({ value: [first, second] }) => this.kept([first, second]).every((number, axis) => number === numbers[axis]));
    }

    private step(seconds: number): void {
        const { tools, shown, scales } = this;
        this.stepHeld(seconds, this.present && this.described);
        for (const axis of AXES) {
            const { min, max, step } = scales[axis];
            const span = spanOf(scales[axis]);
            const spring = shown[axis];
            const kept = clamped(this.raw[axis], min, max);
            const loops = this.area?.closed[axis] === true;
            const number = loops && this.holding ? shortestAngle(kept, this.numbers[axis], span) : this.numbers[axis];
            spring.target = this.holding ? interpolated(kept, number, PAD.stick) : number;
            if (!this.drawn && this.described) {
                spring.jump(number);
            } else if (loops) {
                spring.value = shortestAngle(spring.target, spring.value, span);
            }
            spring.step(seconds, tools.theme.playfulness, (step > 0 ? step : span) * PAD.shownTolerance);
            if (this.described) {
                tools.showNumber(this.options.values[axis], spring.value);
            }
            if (!spring.resting) {
                tools.stir();
            }
        }
        this.drawn ||= this.described;
    }

    private noteNow(): string | undefined {
        return this.mood.refusal || (this.mood.opening.value > PAD.awake ? this.markAt(this.numbers)?.note : undefined);
    }

    private labelSpotOf(frame: PadFrame, axis: PadAxis): NumberSpot {
        const { area } = frame;
        const [start, end] = padSpan(frame, axis);
        const numbers = area.bent ? end : scale2(add2(start, end), 1 / 2);
        const center = area.pointAt(numbers);
        const way = this.tools.view.wayOf(center, area.waysAt(numbers)[axis === 0 ? 1 : 0]) ?? [0, 1];
        return { center, way: scale2(way, -1), out: PAD.labelOut };
    }

    private drawOutline(frame: PadFrame): void {
        const { outline } = this.options;
        if (!outline || !this.holding || !this.gate.waits) {
            return;
        }
        const { surface, theme } = this.tools;
        for (const path of outline(frame.numbers[0], frame.numbers[1])) {
            surface.line(path, PAD.outline, { color: theme.accent, alpha: frame.grab });
        }
    }
}
