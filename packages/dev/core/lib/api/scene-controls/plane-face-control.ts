import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, distance2, dot3, scale2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { seenArrow } from "./arrow-painter";
import { drawWave } from "./control-knob";
import { MOOD } from "./control-mood.constants";
import { drawPlane } from "./plane-painter";
import { planeCorners } from "./plane-stand";
import type { PlaneArrow, PlaneFrame, PlaneStand } from "./plane-types";
import { PLANE } from "./plane.constants";
import { ControlBase } from "./scene-control-base";
import type { ScenePlaneOptions } from "./scene-kinds-types";
import type { SceneLabel } from "./scene-label";
import { SceneSpring } from "./scene-spring";
import { FOLLOWING } from "./scene-spring.constants";
import type { SceneCursor, StageTools } from "./scene-stage-types";
import type { SceneValueInfo } from "./scene-values-types";

const FORWARD = 1;
const BACKWARD = -1;

export class PlaneFaceControl extends ControlBase {
    private readonly swing = new SceneSpring(FORWARD, FOLLOWING);
    private readonly letters: readonly SceneLabel[];
    private readonly notice: SceneLabel;
    private stand: PlaneStand | undefined;
    private info: SceneValueInfo | undefined;
    private isFlipped = false;
    private hot: number | undefined;
    private pressed: number | undefined;
    private flippedAt = 0;
    private wave = 1;
    private visible = 0;
    private drawn = false;

    constructor(tools: StageTools, private readonly options: ScenePlaneOptions, private readonly standNow: () => PlaneStand | undefined) {
        const { id, values: { flipped }, update } = options;
        super(tools, `${id}.flipped`, flipped === undefined ? [] : [flipped], update, id);
        this.letters = options.label === undefined ? [] : [tools.label("tag"), tools.label("tag")];
        this.notice = tools.label("plate");
    }

    get usable(): boolean {
        return this.live() && !this.info?.disabled;
    }

    refresh(): void {
        const { options: { values: { flipped } }, tools } = this;
        this.stand = this.standNow();
        this.info = flipped === undefined ? undefined : tools.describe(flipped);
        if (flipped !== undefined && this.info) {
            this.isFlipped = (this.gate.held(flipped) ?? this.info.value) === true;
        }
        if (this.info?.disabled && this.pressed !== undefined) {
            this.isRefused();
        }
    }

    live(): boolean {
        return this.present && this.stand !== undefined && this.visible > MOOD.live;
    }

    near(x: number, y: number): number {
        const { stand, tools } = this;
        if (!stand) {
            return Infinity;
        }
        const corners = planeCorners(stand);
        const toEdge = tools.view.pixelsToLine([...corners, corners[0]], x, y) + PLANE.lineRoom;
        const toArrow = this.info ? Math.min(...this.arrows(stand).map((arrow) => this.pixelsTo(arrow, x, y))) - PLANE.arrowRoom : Infinity;
        return Math.min(toEdge, toArrow);
    }

    hover(x: number, y: number): SceneCursor {
        const before = this.hot;
        this.hot = this.arrowAt(x, y);
        if (this.hot === undefined) {
            return "";
        }
        if (before === undefined) {
            this.tools.sound.play("hover");
        }
        return this.info?.disabled ? "not-allowed" : "pointer";
    }

    leave(): void {
        this.hot = undefined;
    }

    press(x: number, y: number): boolean {
        this.hot = this.arrowAt(x, y);
        if (this.hot === undefined) {
            return false;
        }
        if (!this.isRefused()) {
            this.pressed = this.hot;
            this.tools.buzz(PLANE.tapBuzz);
        }
        return true;
    }

    drag(x: number, y: number): void {
        this.hot = this.arrowAt(x, y);
    }

    release(): void {
        const { pressed, hot, options: { values: { flipped } }, tools } = this;
        this.pressed = undefined;
        if (pressed !== undefined && hot !== undefined && flipped !== undefined && !this.isRefused()) {
            this.isFlipped = !this.isFlipped;
            this.flippedAt = hot;
            this.wave = 0;
            tools.sound.play("snap");
            this.settle({ [flipped]: this.isFlipped });
        }
        if (tools.coarse) {
            this.hot = undefined;
        }
        tools.stir();
    }

    cancel(): void {
        this.pressed = undefined;
        this.tools.stir();
    }

    draw(seconds: number, order: number): void {
        const { mood, stand, tools } = this;
        this.step(seconds);
        this.visible = clamped(mood.presence.value, 0, 1);
        if (!stand || this.visible <= MOOD.gone) {
            this.visible = 0;
            this.hide();
            return;
        }
        const isOtherHeld = tools.held !== undefined && tools.held.group !== this.group;
        const frame: PlaneFrame = {
            corners: planeCorners(stand), arrows: this.arrows(stand), hot: this.hot, heat: clamped(mood.heat.value, 0, 1), open: clamped(mood.opening.value, 0, 1),
            visible: this.visible * (isOtherHeld ? MOOD.others : 1) * mood.lightOf(this.info?.disabled === true), tone: tools.theme.accent,
        };
        drawPlane(tools, frame);
        this.drawLabels(stand, frame, order);
        drawWave(tools, frame.arrows[this.flippedAt]!.from, this.wave, frame.visible);
    }

    hide(): void {
        [...this.letters, this.notice].forEach((label) => { label.hide(); });
    }

    override dispose(): void {
        super.dispose();
        [...this.letters, this.notice].forEach((label) => { label.dispose(); });
    }

    private step(seconds: number): void {
        const { mood, swing, tools } = this;
        mood.step(seconds, { present: this.present && this.stand !== undefined, open: this.wanted || this.pressed !== undefined || mood.refusing, hot: this.hot !== undefined, held: this.pressed !== undefined });
        swing.target = this.isFlipped ? BACKWARD : FORWARD;
        if (!this.drawn && this.stand) {
            swing.jump(swing.target);
            this.drawn = true;
        }
        swing.step(seconds, tools.theme.playfulness, PLANE.shownTolerance);
        this.wave = Math.min(1, this.wave + seconds / PLANE.waveTime);
        if (!swing.resting || this.wave < 1) {
            tools.stir();
        }
    }

    private drawLabels(stand: PlaneStand, { arrows, visible, hot }: PlaneFrame, order: number): void {
        const { label } = this.options;
        const { mood, tools } = this;
        arrows.forEach((arrow, at) => {
            const letter = this.letters[at];
            if (letter && label !== undefined) {
                letter.write(tools.theme, tools.print, { main: label, lit: hot === at });
                letter.drawBeside(arrow.from, { way: this.awayFrom(stand, arrow), out: PLANE.letterOut + letter.height / 2 + (arrow.endOn ? PLANE.endOnRing : 0), taken: [], alpha: visible, order: PLANE.letterOrder + order });
            }
        });
        if (mood.refusal === "") {
            this.notice.hide();
            return;
        }
        const arrow = arrows[hot ?? 0]!;
        this.notice.write(tools.theme, tools.print, { main: mood.refusal });
        this.notice.drawBeside(arrow.tip, { way: [0, 1], out: PLANE.noticeOut, taken: [], alpha: visible, order: PLANE.noticeOrder });
    }

    private awayFrom(stand: PlaneStand, { from, tip, endOn }: PlaneArrow): Base.Vector2 {
        const { view } = this.tools;
        return endOn ? seenArrow(view, stand.now.origin, from).way : scale2(seenArrow(view, from, tip).way, -1);
    }

    private arrows(stand: PlaneStand): readonly PlaneArrow[] {
        const { swing, tools: { view } } = this;
        const [left, right] = planeCorners(stand);
        return [left, right].map((from): PlaneArrow => {
            const reach = PLANE.arrow * view.unitsPerPixel(from);
            const whole = add3(from, scale3(stand.now.z, -reach));
            return {
                from, tip: add3(from, scale3(stand.now.z, -reach * swing.value)), endOn: seenArrow(view, from, whole).pixels < PLANE.endOn,
                comesNearer: -swing.value * dot3(stand.now.z, view.towardsEye(from)) > 0,
            };
        });
    }

    private arrowAt(x: number, y: number): number | undefined {
        const { stand, tools } = this;
        if (!stand || !this.info) {
            return undefined;
        }
        const away = this.arrows(stand).map((arrow) => this.pixelsTo(arrow, x, y));
        const nearest = Math.min(...away);
        return nearest < (tools.coarse ? PLANE.reachCoarse : PLANE.reach) ? away.indexOf(nearest) : undefined;
    }

    private pixelsTo({ from, tip, endOn }: PlaneArrow, x: number, y: number): number {
        const { view } = this.tools;
        const at = view.project(from);
        return endOn && at.ahead ? distance2([at.x, at.y], [x, y]) : view.pixelsToLine([from, tip], x, y);
    }
}
