import type { Base } from "@bitbybit-dev/base";
import { clamped, roundedToStep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, distance2, length3, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawArrow, seenArrow } from "./arrow-painter";
import { lengthOf, ofLength, onArrowGrids, pulledArrow, reachAlong, seemingOf } from "./arrow-pull";
import { arrowStandOf, isSameWay } from "./arrow-stand";
import type { ArrowFrame, ArrowSeeming, ArrowStand } from "./arrow-types";
import { ARROW } from "./arrow.constants";
import { drawWave } from "./control-knob";
import { MOOD } from "./control-mood.constants";
import { NumbersControl } from "./numbers-control";
import type { SceneArrowOptions } from "./scene-kinds-types";
import { numberRank } from "./scene-label";
import type { LabelText } from "./scene-label-types";
import { isNumberInfo, NO_SCALE, scaleOf } from "./scene-number-info";
import { spanOf } from "./scene-numbers";
import { DECIMAL_SLACK } from "./scene-numbers.constants";
import type { NumberInfo, NumberScale } from "./scene-numbers-types";
import { SceneSpring } from "./scene-spring";
import { FOLLOWING } from "./scene-spring.constants";
import type { StageTools } from "./scene-stage-types";
import type { ScreenPoint } from "./scene-view-types";

const NOTHING: Base.Vector3 = [0, 0, 0];
const NO_SEEMING: ArrowSeeming = { nothing: false, ways: [] };

export class ArrowControl extends NumbersControl<Base.Vector3> {
    protected numbers: Base.Vector3 = NOTHING;
    protected infos: readonly NumberInfo[] = [];
    private readonly shown = [new SceneSpring(0, FOLLOWING), new SceneSpring(0, FOLLOWING), new SceneSpring(0, FOLLOWING)] as const;
    private readonly growth = new SceneSpring(1, FOLLOWING);
    private stand: ArrowStand | undefined;
    private tip: Base.Point3 = NOTHING;
    private hold: Base.Point3 = NOTHING;
    private along: Base.Vector3 | undefined;
    private seeming = NO_SEEMING;
    private taken: ScreenPoint | undefined;
    private arrives = false;
    private drawn = false;

    constructor(tools: StageTools, private readonly options: SceneArrowOptions) {
        super(tools, options, [NO_SCALE, NO_SCALE, NO_SCALE], NOTHING, 1);
    }

    override get typable(): boolean { return true; }

    get usable(): boolean {
        return this.placed && !this.locked;
    }

    refresh(): void {
        const { tools, options, holding } = this;
        const [first, second, third] = options.values.map((key) => tools.limits.within(key));
        if (!isNumberInfo(first) || !isNumberInfo(second) || !isNumberInfo(third)) {
            this.infos = [];
            return;
        }
        this.infos = [first, second, third];
        this.scales = [scaleOf(first), scaleOf(second), scaleOf(third)];
        this.stand = arrowStandOf(typeof options.place === "function" ? options.place() : options.place);
        if (this.locked && (holding || this.typing)) {
            this.isRefused();
        } else if (!holding) {
            this.numbers = [this.numberOf(0, first), this.numberOf(1, second), this.numberOf(2, third)];
        } else if (!this.numbers.every((number, axis) => number >= this.scales[axis]!.min && number <= this.scales[axis]!.max)) {
            this.change(onArrowGrids(this.numbers, this.scales));
        }
    }

    live(): boolean {
        return !this.options.readOnly && this.placed && this.visible > MOOD.live;
    }

    near(x: number, y: number): number {
        const { stand, tip, tools } = this;
        if (this.labelAt(x, y) !== undefined) {
            return numberRank(this.sizes, x, y);
        }
        return stand ? Math.min(this.pixelsToTip(x, y) - ARROW.gripRoom, tools.view.pixelsToLine([stand.from, tip], x, y) + ARROW.lineDistance) : Infinity;
    }

    override type(first?: string): boolean {
        const { stand, options, infos: [info] } = this;
        if (!stand || !info || this.holding) {
            return false;
        }
        const direction = this.directionNow(stand);
        return this.openEntry({
            name: options.name ?? info.name ?? options.values.join(" "), value: this.lengthNow(stand),
            scale: () => this.lengthScale(direction),
            apply: (length) => { this.applyLength(direction, length); },
        }, first);
    }

    draw(seconds: number): void {
        const { tools, stand, mood } = this;
        this.step(seconds);
        if (!stand || this.infos.length === 0 || mood.presence.value <= MOOD.gone) {
            this.visible = 0;
            this.hide();
            return;
        }
        this.tip = this.tipOf(stand);
        this.visible = mood.seen(stand.facing, stand.from);
        const { opening } = mood;
        const isDimension = this.options.readOnly || (this.options.resting ?? tools.resting) === "dimension";
        const frame = this.frameOf(stand);
        drawArrow(tools, frame);
        this.drawLabels({
            at: this.tip, note: mood.refusal, noteAlpha: frame.visible, alpha: isDimension ? frame.visible : clamped(opening.value, 0, 1) * frame.visible,
            spotOf: () => ({ center: this.tip, way: seenArrow(tools.view, stand.from, this.tip).way, out: ARROW.labelOut }),
        });
        drawWave(tools, this.tip, this.ripple, frame.visible);
    }

    protected gripUnder(x: number, y: number): number | undefined {
        return this.pixelsToTip(x, y) < (this.tools.coarse ? ARROW.reachCoarse : ARROW.reach) ? 0 : undefined;
    }

    protected grasped(): ScreenPoint | undefined {
        const { stand, tip, numbers, growth, tools } = this;
        if (!stand) {
            return undefined;
        }
        this.hold = lengthOf(stand, numbers) > 0 ? this.placeOf(stand, numbers, growth.target) : tip;
        this.along = undefined;
        this.seeming = seemingOf(tools.view, stand, numbers, growth.target);
        this.taken = tools.view.project(this.hold);
        return this.taken;
    }

    protected numbersUnder(x: number, y: number): Base.Vector3 | undefined {
        const { stand, hold, taken, tools } = this;
        if (taken && distance2([taken.x, taken.y], [x, y]) < ARROW.still) {
            return undefined;
        }
        this.taken = undefined;
        const point = tools.view.onPlane(x, y, hold, tools.view.pose.forward);
        return point && stand?.numbersOf(scale3(add3(point, scale3(stand.from, -1)), 1 / this.growth.target));
    }

    protected override settled(): Base.Vector3 {
        const { stand, raw, scales, seeming, tools } = this;
        if (!stand) {
            return this.numbers;
        }
        const unitsPerNumber = this.growth.target;
        const { x, y } = tools.view.project(this.placeOf(stand, raw, unitsPerNumber));
        const { numbers, way, seeming: stillSeeming } = pulledArrow(tools.view, stand, { x, y, free: raw, unitsPerNumber, scales, seeming });
        this.seeming = stillSeeming;
        this.arrives = way !== undefined && !(this.along && isSameWay(way, this.along));
        this.along = way;
        return numbers;
    }

    protected override isSpecial(_numbers: Base.Vector3): boolean {
        return this.arrives;
    }

    protected changes(): Record<string, number> {
        return Object.fromEntries(this.options.values.map((key, axis) => [key, this.numbers[axis]!]));
    }

    protected override textOf(): LabelText {
        const { stand, options, scales: [scale], tools } = this;
        const length = stand ? this.lengthNow(stand) : 0;
        return options.format ? { main: options.format(length) } : { main: tools.numbers.written(length, { ...scale, min: 0 }), unit: scale.unit };
    }

    protected override share(): number {
        const { stand, tip, tools } = this;
        return stand ? clamped(seenArrow(tools.view, stand.from, tip).pixels / ARROW.hum, 0, 1) : 0;
    }

    private get placed(): boolean { return this.present && this.infos.length > 0 && this.stand !== undefined; }

    private pixelsToTip(x: number, y: number): number {
        const at = this.tools.view.project(this.tip);
        return at.ahead ? distance2([at.x, at.y], [x, y]) : Infinity;
    }

    private placeOf(stand: ArrowStand, numbers: Base.Vector3, unitsPerNumber: number): Base.Point3 {
        return add3(stand.from, scale3(stand.vectorOf(numbers), unitsPerNumber));
    }

    private tipOf(stand: ArrowStand): Base.Point3 {
        const [along, across, up] = this.shown;
        const away = scale3(stand.vectorOf([along.value, across.value, up.value]), this.growth.value);
        const length = length3(away);
        const isAtStart = this.holding && !this.taken && lengthOf(stand, this.numbers) === 0;
        const least = isAtStart || this.options.readOnly ? 0 : ARROW.least * this.tools.view.unitsPerPixel(stand.from);
        const longer = length > 0 ? scale3(away, Math.max(1, least / length)) : scale3(stand.rest, least);
        return add3(stand.from, longer);
    }

    private frameOf(stand: ArrowStand): ArrowFrame {
        const { holding, mood, options, tools, tip, along, start } = this;
        return {
            from: stand.from, tip, ways: stand.ways, along, hot: mood.heat.value, grab: mood.grabbing.value,
            visible: this.visible * (mood.othersHeld(this) ? MOOD.others : 1) * mood.lightOf(this.locked),
            tone: options.color === undefined ? tools.theme.accent : tools.color(options.color),
            start: holding && lengthOf(stand, start) > 0 ? this.placeOf(stand, start, this.growth.target) : undefined,
        };
    }

    private lengthNow(stand: ArrowStand): number {
        const { step } = this.scales[0];
        return roundedToStep(lengthOf(stand, this.numbers), step / ARROW.writtenParts, 0);
    }

    private directionNow(stand: ArrowStand): Base.Vector3 {
        const length = lengthOf(stand, this.numbers);
        return length > 0 ? scale3(this.numbers, 1 / length) : stand.numbersOf(stand.rest);
    }

    private lengthScale(direction: Base.Vector3): NumberScale {
        const { step, unit } = this.scales[0];
        const { back, most } = reachAlong(direction, this.scales);
        const isStepped = step > 0;
        return {
            min: isStepped ? roundedToStep(Math.ceil(back / step - DECIMAL_SLACK) * step, step, 0) : back,
            max: isStepped ? roundedToStep(Math.floor(most / step + DECIMAL_SLACK) * step, step, 0) : most,
            step, unit,
        };
    }

    private applyLength(direction: Base.Vector3, length: number): void {
        this.numbers = ofLength(direction, length, this.scales);
        this.ripple = 0;
        this.tools.sound.play("mark", this.share());
        this.settle(this.changes());
    }

    private step(seconds: number): void {
        const { tools, shown, growth, numbers, stand } = this;
        const isDescribed = this.infos.length > 0;
        this.stepHeld(seconds, this.present && isDescribed);
        if (stand && !this.holding) {
            growth.target = stand.unitsPerNumber;
        }
        const springs = [...shown, growth];
        shown.forEach((spring, axis) => { spring.target = numbers[axis]!; });
        if (!this.drawn && isDescribed && stand) {
            springs.forEach((spring) => { spring.jump(spring.target); });
            this.drawn = true;
        }
        const size = Math.max(...numbers.map(Math.abs), this.scales[0].step) || spanOf(this.scales[0]);
        shown.forEach((spring) => { spring.step(seconds, tools.theme.playfulness, size * ARROW.shownTolerance); });
        growth.step(seconds, 0, growth.target * ARROW.shownTolerance);
        if (springs.some(({ resting }) => !resting)) {
            tools.stir();
        }
    }
}
