import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { distance2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { HELD } from "./numbers-control.constants";
import type { NumberLabels, NumberScales, NumberSet, NumbersOptions } from "./numbers-control-types";
import type { PadAxis } from "./pad-types";
import { AXES } from "./pad.constants";
import { ControlBase } from "./scene-control-base";
import type { SceneLabel } from "./scene-label";
import type { LabelBox, LabelText } from "./scene-label-types";
import { onGrid, spanOf } from "./scene-numbers";
import type { NumberInfo } from "./scene-numbers-types";
import type { SceneCursor, StageTools } from "./scene-stage-types";
import type { SceneValueInfo } from "./scene-values-types";
import type { ScreenPoint } from "./scene-view-types";

export abstract class NumbersControl<N extends NumberSet = Base.Vector2> extends ControlBase {
    protected readonly sizes: readonly SceneLabel[];
    protected readonly plate: SceneLabel;
    protected start: N;
    protected raw: N;
    protected point: number | undefined;
    protected field: PadAxis = 0;
    protected over: PadAxis | undefined;
    protected hovering = false;
    protected holding = false;
    protected visible = 1;
    protected ripple = 1;
    private shift: Base.Vector2 = [0, 0];
    private pressed: Base.Vector2 | undefined;
    private changed = false;

    constructor(tools: StageTools, { id, values, update }: NumbersOptions, protected scales: NumberScales<N>, none: N, labels: number = values.length, group?: string) {
        super(tools, id ?? values.join("."), values, update, group);
        this.start = none;
        this.raw = none;
        this.sizes = Array.from({ length: labels }, () => tools.label("size"));
        this.plate = tools.label("plate");
    }

    protected abstract get numbers(): N;

    protected abstract set numbers(next: N);

    protected abstract get infos(): readonly SceneValueInfo[];

    protected abstract gripUnder(x: number, y: number): number | undefined;

    protected abstract grasped(): ScreenPoint | undefined;

    protected abstract numbersUnder(x: number, y: number): N | undefined;

    protected abstract changes(): Record<string, number | readonly number[]>;

    hover(x: number, y: number): SceneCursor {
        this.over = this.labelAt(x, y);
        const found = this.over === undefined ? this.gripUnder(x, y) : undefined;
        if (found !== undefined && !(this.hovering && found === this.point)) {
            this.tools.sound.play("hover");
        }
        this.hovering = found !== undefined;
        this.point = found ?? this.point;
        if (this.over === undefined && !this.hovering) {
            return "";
        }
        if (this.locked) {
            return "not-allowed";
        }
        return this.over === undefined ? "grab" : "text";
    }

    leave(): void {
        this.hovering = false;
        this.over = undefined;
    }

    press(x: number, y: number): boolean {
        const label = this.labelAt(x, y);
        const found = label === undefined ? this.gripUnder(x, y) : undefined;
        if (label === undefined && found === undefined) {
            return false;
        }
        this.point = found ?? this.point;
        if (this.isRefused()) {
            return true;
        }
        if (label === undefined) {
            this.take(x, y);
        } else {
            this.field = label;
            this.pressed = [x, y];
        }
        return true;
    }

    drag(x: number, y: number): void {
        if (this.pressed) {
            if (distance2(this.pressed, [x, y]) < HELD.dragStart) {
                return;
            }
            const [startX, startY] = this.pressed;
            this.pressed = undefined;
            this.take(startX, startY);
        }
        const found = this.holding ? this.numbersUnder(x + this.shift[0], y + this.shift[1]) : undefined;
        if (found) {
            this.raw = found;
            this.change(this.settled());
        }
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
            this.gate.commit(this.changes());
            this.ripple = 0;
            this.tools.sound.play("mark", this.share());
        }
        this.tools.stir();
    }

    cancel(): void {
        this.pressed = undefined;
        if (!this.holding) {
            return;
        }
        this.holding = false;
        this.numbers = this.start;
        this.gate.cancel(this.changes());
        if (this.changed) {
            this.tell(this.changes());
        }
        this.tools.stir();
    }

    hide(): void {
        this.plate.hide();
        this.sizes.forEach((label) => { label.hide(); });
    }

    override dispose(): void {
        super.dispose();
        this.plate.dispose();
        this.sizes.forEach((label) => { label.dispose(); });
    }

    protected get locked(): boolean {
        return this.infos.some(({ disabled }) => disabled);
    }

    protected numberOf(axis: number, info: NumberInfo): number {
        const held = this.gate.held(this.keys[axis]!);
        return typeof held === "number" ? held : info.value;
    }

    protected settled(): N {
        return this.onGrids(this.raw);
    }

    protected isSpecial(_numbers: N): boolean {
        return false;
    }

    protected onGrids(numbers: N): N {
        return numbers.map((number, axis) => onGrid(number, this.scales[axis]!)) as N;
    }

    protected change(next: N): void {
        if (this.keys.every((_, axis) => this.numbers[axis] === next[axis])) {
            return;
        }
        const special = this.isSpecial(next);
        this.numbers = next;
        this.changed = true;
        this.tools.sound.play(special ? "mark" : "step", this.share());
        if (special) {
            this.ripple = 0;
            this.tools.buzz(HELD.markBuzz);
        }
        this.gate.move(this.changes());
        this.tell(this.changes());
    }

    protected applyTyped(axis: PadAxis, value: number): void {
        const key = this.keys[axis]!;
        this.numbers = this.numbers.map((number, index) => (index === axis ? value : number)) as N;
        this.ripple = 0;
        this.tools.sound.play("mark", this.share());
        this.settle({ [key]: this.changes()[key]! });
    }

    protected labelAt(x: number, y: number): PadAxis | undefined {
        const room = this.tools.coarse ? HELD.numberRoomCoarse : HELD.numberRoom;
        return AXES.find((axis) => this.sizes[axis]?.covers(x, y, room));
    }

    protected stepHeld(seconds: number, present: boolean): void {
        const { tools, mood, holding, typing } = this;
        mood.step(seconds, { present, open: this.wanted || holding || typing || mood.refusing, hot: this.hovering || holding, held: holding });
        if (this.ripple < 1) {
            this.ripple = Math.min(1, this.ripple + seconds / HELD.rippleTime);
            tools.stir();
        }
        if (holding || typing) {
            tools.stir();
        }
        if (holding) {
            tools.sound.hum(this.share());
        }
    }

    protected drawLabels({ at, note, noteAlpha, alpha, spotOf }: NumberLabels): void {
        const { tools, plate, typing } = this;
        const { x, y } = tools.view.project(at);
        const taken: LabelBox[] = [{ x, y, width: HELD.clearGrip, height: HELD.clearGrip }];
        if (note && !typing) {
            plate.write(tools.theme, tools.print, { main: note });
            plate.draw(at, { x: 0, y: tools.coarse ? HELD.plateLiftCoarse : HELD.plateLift, alpha: noteAlpha, scale: 1, order: HELD.labelOrder });
            taken.push({ ...plate.spot, width: plate.width, height: plate.height });
        } else if (!typing) {
            plate.hide();
        }
        this.sizes.forEach((label, index) => {
            const axis = index as PadAxis;
            const { center, way, out } = spotOf(axis);
            if (typing && axis === this.field) {
                label.hide();
                plate.writeEntry(tools.theme, tools.print, tools.entry.picture(tools.time));
                taken.push(plate.drawBeside(center, { way, out, taken, alpha: 1, order: HELD.labelOrder }));
                tools.entry.place(plate.spot.x, plate.spot.y);
                return;
            }
            label.write(tools.theme, tools.print, { ...this.textOf(axis), lit: this.holding || this.over === axis });
            taken.push(label.drawBeside(center, { way, out, taken, alpha, order: HELD.sizeOrder }));
        });
    }

    protected textOf(axis: PadAxis): LabelText {
        const scale = this.scales[axis];
        return { main: this.tools.numbers.written(this.numbers[axis], scale), unit: scale.unit };
    }

    protected share(): number {
        const [scale] = this.scales;
        return clamped((this.numbers[0] - scale.min) / spanOf(scale), 0, 1);
    }

    private take(x: number, y: number): void {
        const grip = this.grasped();
        if (!grip?.ahead) {
            return;
        }
        this.start = this.numbers;
        this.raw = this.numbers;
        this.shift = [grip.x - x, grip.y - y];
        this.holding = true;
        this.changed = false;
        this.tools.buzz(HELD.tapBuzz);
    }
}
