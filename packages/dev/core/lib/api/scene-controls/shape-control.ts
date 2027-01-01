import type { Base } from "@bitbybit-dev/base";
import { clamped, interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { average3, distance2, scale2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { drawWave } from "./control-knob";
import { MOOD } from "./control-mood.constants";
import { NumbersControl } from "./numbers-control";
import { isWithin } from "./pad-area";
import type { PadAxis } from "./pad-types";
import { AXES, NO_GRASP } from "./pad.constants";
import type { SceneShapeOptions } from "./scene-kinds-types";
import { numberRank } from "./scene-label";
import { isListInfo, isNumberList, NO_SCALES, scaleOf } from "./scene-number-info";
import { spanOf } from "./scene-numbers";
import type { ListInfo, NumberScale } from "./scene-numbers-types";
import { SceneSpring } from "./scene-spring";
import { FOLLOWING, HEATING } from "./scene-spring.constants";
import type { StageTools } from "./scene-stage-types";
import type { ScreenPoint } from "./scene-view-types";
import { shapeCourseOf } from "./shape-course";
import { followed, numbersAt, withNumbers } from "./shape-lists";
import { drawShape } from "./shape-painter";
import type { ShapeCourse, ShapeFrame, ShapeGrasp, ShapeGrip, ShapeLists, ShapeNearest, ShapePoint } from "./shape-types";
import { SHAPE } from "./shape.constants";

const newPoint = ([first, second]: Base.Vector2): ShapePoint => ({ numbers: [new SceneSpring(first, FOLLOWING), new SceneSpring(second, FOLLOWING)], light: new SceneSpring(0, HEATING) });

export class ShapeControl extends NumbersControl {
    protected infos: readonly ListInfo[] = [];
    private course: ShapeCourse | undefined;
    private described: ShapeLists = [];
    private lists: ShapeLists = [];
    private shown: ShapePoint[] = [];
    private grasp: ShapeGrasp = { ...NO_GRASP, lifts: false };

    constructor(tools: StageTools, private readonly options: SceneShapeOptions) {
        super(tools, options, NO_SCALES, [0, 0]);
    }

    override get typable(): boolean { return this.count > 0; }

    get usable(): boolean {
        return this.present && this.count > 0 && !this.locked;
    }

    refresh(): void {
        const { tools, options } = this;
        const infos = options.values.map((key) => tools.limits.within(key));
        if (!infos.every(isListInfo)) {
            this.infos = [];
            return;
        }
        this.infos = infos;
        const [first, second] = infos;
        this.scales = [scaleOf(first ?? {}), scaleOf(second ?? {})];
        this.course = shapeCourseOf(typeof options.place === "function" ? options.place() : options.place, this.scales);
        if (this.locked && (this.holding || this.typing)) {
            this.isRefused();
        }
        this.follow(infos.map(({ value }) => value));
        if ((this.point ?? 0) >= this.count) {
            this.cancel();
            this.point = undefined;
            if (this.typing) {
                tools.entry.finish(false);
            }
        }
    }

    live(): boolean {
        return this.present && this.count > 0 && this.visible > MOOD.live;
    }

    near(x: number, y: number): number {
        if (this.labelAt(x, y) !== undefined) {
            return numberRank(this.sizes, x, y);
        }
        const points = this.pointsNow(this.lists);
        const toLine = [...this.linesOf(this.lists, points), this.cageOf(points)].map((line) => this.tools.view.pixelsToLine(line, x, y));
        return Math.min(this.nearest(x, y).pixels - SHAPE.gripRoom, Math.min(...toLine) + SHAPE.lineDistance);
    }

    override type(first?: string): boolean {
        const point = this.point ?? 0;
        const info = this.infos[this.field];
        if (!info || point >= this.count || this.holding) {
            return false;
        }
        const { field } = this;
        this.point = point;
        return this.openEntry({
            name: `${info.name ?? this.options.values[field]!} ${String(point + 1)}`, value: this.numbers[field],
            scale: () => this.scaleNow(field),
            apply: (value) => { this.applyTo(point, field, value); },
        }, first);
    }

    override enter(backwards: boolean): boolean {
        return this.typeAt(backwards ? this.count * this.infos.length - 1 : 0);
    }

    override typeNext(backwards: boolean): boolean {
        return this.typeAt((this.point ?? 0) * this.infos.length + this.field + (backwards ? -1 : 1));
    }

    draw(seconds: number): void {
        const { tools, course, mood } = this;
        this.step(seconds);
        if (!course || this.count === 0 || mood.presence.value <= MOOD.gone) {
            this.visible = 0;
            this.hide();
            return;
        }
        const lists = this.lists.map((list, axis) => list.map((number, index) => this.shown[index]?.numbers[axis as PadAxis].value ?? number));
        const points = this.pointsNow(lists);
        this.visible = mood.seen(course.facing, average3(points));
        const { opening, heat, grabbing } = mood;
        const isOpen = opening.value > MOOD.gone;
        const frame: ShapeFrame = {
            points, lights: this.shown.map(({ light }) => light.value), open: opening.value, hot: heat.value, grab: grabbing.value,
            lines: isOpen ? this.linesOf(lists, points) : [], cage: isOpen ? this.cageOf(points) : [], grip: this.gripOf(course),
            visible: this.visible * (mood.othersHeld(this) ? MOOD.others : 1) * mood.lightOf(this.locked),
        };
        drawShape(tools, frame);
        if (this.point === undefined) {
            this.hide();
            return;
        }
        const at = points[this.point]!;
        this.drawLabels({
            at, note: mood.refusal, noteAlpha: frame.visible, alpha: clamped(opening.value, 0, 1) * frame.visible,
            spotOf: (axis) => ({ center: at, way: tools.view.wayOf(at, course.wayAt(this.point ?? 0, axis)) ?? [0, 1], out: SHAPE.labelOut }),
        });
        drawWave(tools, at, this.ripple, frame.visible);
    }

    protected get numbers(): Base.Vector2 {
        return numbersAt(this.lists, this.point ?? 0);
    }

    protected set numbers(next: Base.Vector2) {
        this.lists = withNumbers(this.lists, this.point ?? 0, next);
    }

    protected gripUnder(x: number, y: number): number | undefined {
        const { index, pixels } = this.nearest(x, y);
        return pixels < (this.tools.coarse ? SHAPE.reachCoarse : SHAPE.reach) ? index : undefined;
    }

    protected grasped(): ScreenPoint | undefined {
        const { course, point, numbers, tools } = this;
        if (!course || point === undefined) {
            return undefined;
        }
        this.grasp = course.graspAt(tools.view, point, numbers);
        return tools.view.project(course.pointAt(point, numbers));
    }

    protected numbersUnder(x: number, y: number): Base.Vector2 | undefined {
        return this.course?.under(this.tools.view, x, y, this.point ?? 0, this.start, this.grasp);
    }

    protected changes(): Record<string, readonly number[]> {
        return Object.fromEntries(this.options.values.map((key, axis) => [key, this.lists[axis]!]));
    }

    private get count(): number {
        const { course, infos, lists } = this;
        return course && infos.length === course.axes.length ? Math.min(course.count, ...lists.map(({ length }) => length)) : 0;
    }

    private scaleNow(axis: PadAxis): NumberScale {
        const info = this.tools.limits.within(this.options.values[axis]!);
        return info ? scaleOf(info) : this.scales[axis];
    }

    private follow(described: ShapeLists): void {
        const point = this.point ?? 0;
        if (this.holding) {
            this.lists = followed(this.lists, described, this.described, point);
            if (point < this.count && !this.locked && !isWithin(this.numbers, this.scales)) {
                this.change(this.onGrids(this.numbers));
            }
        } else {
            this.lists = described.map((list, axis) => {
                const held = this.gate.held(this.options.values[axis]!);
                return isNumberList(held) ? held : list;
            });
        }
        this.described = described;
    }

    private pointsNow(lists: ShapeLists): Base.Point3[] {
        return Array.from({ length: this.count }, (_, index) => this.course!.pointAt(index, numbersAt(lists, index)));
    }

    private joined(points: readonly Base.Point3[]): readonly Base.Point3[] {
        const { joined = this.options.lines ? "none" : "open" } = this.options;
        if (joined === "none") {
            return [];
        }
        return joined === "closed" ? [...points, ...points.slice(0, 1)] : points;
    }

    private cageOf(points: readonly Base.Point3[]): readonly Base.Point3[] {
        return this.options.lines ? this.joined(points) : [];
    }

    private linesOf([first = [], second = []]: ShapeLists, points: readonly Base.Point3[]): readonly (readonly Base.Point3[])[] {
        return this.options.lines?.(first, second) ?? [this.joined(points)];
    }

    private nearest(x: number, y: number): ShapeNearest {
        let found: ShapeNearest = { index: 0, pixels: Infinity };
        this.pointsNow(this.lists).forEach((point, index) => {
            const at = this.tools.view.project(point);
            const pixels = at.ahead ? distance2([at.x, at.y], [x, y]) : Infinity;
            found = pixels < found.pixels ? { index, pixels } : found;
        });
        return found;
    }

    private applyTo(point: number, axis: PadAxis, value: number): void {
        if (point < this.count) {
            this.point = point;
            this.applyTyped(axis, value);
        }
    }

    private typeAt(order: number): boolean {
        const axes = this.infos.length;
        if (order < 0 || order >= this.count * axes) {
            return false;
        }
        this.point = Math.floor(order / axes);
        this.field = order % axes === 0 ? 0 : 1;
        return this.type();
    }

    private gripOf(course: ShapeCourse): ShapeGrip | undefined {
        const { point, scales, tools } = this;
        if (point === undefined) {
            return undefined;
        }
        const numbers = this.shown[point]!.numbers.map(({ value }) => value) as Base.Vector2;
        const at = course.pointAt(point, numbers);
        const isLine = course.axes.length === 1;
        const way = isLine ? tools.view.wayOf(at, course.wayAt(point, 0)) ?? [0, 1] : undefined;
        const travelled = this.holding || (isLine && this.mood.heat.value > MOOD.gone) ? course.axes : [];
        return {
            index: point, start: this.holding ? course.pointAt(point, this.start) : undefined, ways: way && [way, scale2(way, -1)],
            travels: travelled.map((axis) => [scales[axis].min, scales[axis].max].map((end) => course.pointAt(point, axis === 0 ? [end, numbers[1]] : [numbers[0], end]))),
        };
    }

    private step(seconds: number): void {
        const { tools, count } = this;
        const isTouched = this.hovering || this.holding || this.over !== undefined || this.typing;
        this.stepHeld(seconds, this.present && count > 0);
        if (this.shown.length !== count) {
            this.shown = Array.from({ length: count }, (_, index) => newPoint(numbersAt(this.lists, index)));
        }
        this.shown.forEach(({ numbers, light }, index) => {
            const isHeld = this.holding && index === this.point;
            const settled = numbersAt(this.lists, index);
            light.target = isTouched && index === this.point ? 1 : 0;
            light.step(seconds, tools.theme.playfulness);
            for (const axis of AXES) {
                const { min, max, step } = this.scales[axis];
                numbers[axis].target = isHeld ? interpolated(clamped(this.raw[axis], min, max), settled[axis], SHAPE.stick) : settled[axis];
                numbers[axis].step(seconds, tools.theme.playfulness, (step > 0 ? step : spanOf(this.scales[axis])) * SHAPE.shownTolerance);
            }
            if ([...numbers, light].some(({ resting }) => !resting)) {
                tools.stir();
            }
        });
    }
}
