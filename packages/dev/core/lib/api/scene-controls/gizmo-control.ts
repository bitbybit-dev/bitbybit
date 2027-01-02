import type { Base } from "@bitbybit-dev/base";
import { unitQuaternion } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/quaternions";
import { add3, distance2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { MOOD } from "./control-mood.constants";
import { gizmoGripsOf, gizmoKeys, gizmoPlaceOf, isGizmoValue } from "./gizmo-options";
import { drawGizmo } from "./gizmo-painter";
import { axesOfTurn, gripAt, isSameGrip, pulledFrom, pulledTo } from "./gizmo-pull";
import type { GizmoGrip, GizmoNumbers, GizmoPlace, GizmoPull, GizmoShape, GizmoStand } from "./gizmo-types";
import { GIZMO, GIZMO_LOOK, NO_PLACE, NO_TURN, SCENE_AXES } from "./gizmo.constants";
import { ControlBase } from "./scene-control-base";
import type { SceneGizmoOptions } from "./scene-gizmo-types";
import type { SceneLabel } from "./scene-label";
import type { SceneCursor, StageTools } from "./scene-stage-types";
import type { SceneValueChanges, SceneValueInfo } from "./scene-values-types";

const isSame = (first: GizmoNumbers, second: GizmoNumbers): boolean =>
    first.position.every((number, at) => number === second.position[at]) && first.turn.every((part, at) => part === second.turn[at]);

const standOf = ({ position, turn }: GizmoNumbers, { from, scale, offset }: GizmoPlace): GizmoStand => {
    const thing = add3(from, scale3(position, scale));
    return { thing, at: add3(thing, offset), turn: unitQuaternion(turn) ?? NO_TURN };
};

export class GizmoControl extends ControlBase {
    private readonly grips: readonly GizmoGrip[];
    private readonly notice: SceneLabel;
    private infos: readonly SceneValueInfo[] = [];
    private place: GizmoPlace = NO_PLACE;
    private numbers: GizmoNumbers | undefined;
    private asked: GizmoNumbers | undefined;
    private ahead = false;
    private pull: GizmoPull | undefined;
    private grip: GizmoGrip | undefined;
    private hovering = false;
    private changed = false;
    private visible = 1;

    constructor(tools: StageTools, private readonly options: SceneGizmoOptions) {
        super(tools, options.id ?? gizmoKeys(options.values).join("."), gizmoKeys(options.values), options.update);
        this.grips = gizmoGripsOf(options);
        this.notice = tools.label("plate");
    }

    get usable(): boolean {
        return this.placed && !this.locked;
    }

    refresh(): void {
        const { tools, options, keys } = this;
        const infos = keys.map((key) => (key === options.values.position ? tools.limits.within(key, true) : tools.describe(key))).filter((info, at): info is SceneValueInfo => info !== undefined && isGizmoValue(options.values, keys[at]!, info.value));
        const place = gizmoPlaceOf(options);
        const isWhole = infos.length === keys.length && place !== undefined;
        this.infos = infos.length === keys.length ? infos : [];
        this.place = place ?? this.place;
        this.ahead = this.isAsking && (this.ahead || this.gate.waits);
        this.numbers = isWhole ? (this.ahead ? this.asked : undefined) ?? this.given() : undefined;
        if (this.locked && this.pull) {
            this.isRefused();
        }
    }

    live(): boolean {
        return this.placed && this.visible > MOOD.live;
    }

    near(x: number, y: number): number {
        const shape = this.shape();
        if (!shape) {
            return Infinity;
        }
        const { view } = this.tools;
        const middle = view.project(shape.at);
        const pixels = middle.ahead ? distance2([middle.x, middle.y], [x, y]) : Infinity;
        if (!this.isAwake) {
            return pixels - shape.knobRoom;
        }
        return gripAt(view, shape, x, y) ? GIZMO.insideDistance : Math.max(0, pixels - this.radius * GIZMO.arrowReach);
    }

    hover(x: number, y: number): SceneCursor {
        const found = this.gripUnder(x, y);
        if (found && !(this.hovering && isSameGrip(found, this.grip))) {
            this.tools.sound.play("hover");
        }
        this.hovering = found !== undefined;
        this.grip = found ?? this.grip;
        if (!found) {
            return "";
        }
        return this.locked ? "not-allowed" : "grab";
    }

    leave(): void {
        this.hovering = false;
    }

    press(x: number, y: number): boolean {
        const { numbers, place, tools } = this;
        const found = this.gripUnder(x, y);
        const shape = this.shape();
        if (!found || !shape || !numbers) {
            return false;
        }
        this.grip = found;
        if (!this.isRefused()) {
            this.pull = pulledFrom(tools.view, shape, { numbers, stand: standOf(numbers, place), scale: place.scale }, found, x, y);
            this.asked = numbers;
            this.changed = false;
            tools.buzz(GIZMO.tapBuzz);
        }
        return true;
    }

    drag(x: number, y: number): void {
        const { pull, tools, options, infos, asked } = this;
        const { min = -Infinity, max = Infinity } = (options.values.position === undefined ? undefined : infos[0]) ?? {};
        const next = pull && pulledTo(tools.view, pull, x, y, { min, max, moveStep: options.moveStep ?? 0, turnStep: options.turnStep ?? 0 });
        if (!next || (asked && isSame(asked, next))) {
            return;
        }
        this.asked = next;
        this.changed = true;
        this.gate.move(this.changesTo(next));
        this.tell(this.changesTo(next));
    }

    release(): void {
        const { asked, pull } = this;
        this.pull = undefined;
        if (pull && asked && this.changed) {
            this.gate.commit(this.changesTo(asked));
            this.tools.sound.play("mark", GIZMO.hum);
        }
        this.tools.stir();
    }

    cancel(): void {
        const { pull } = this;
        this.pull = undefined;
        if (pull) {
            const changes = this.changesTo(pull.numbers);
            this.asked = pull.numbers;
            this.gate.cancel(changes);
            if (this.changed) {
                this.tell(changes);
            }
            this.tools.stir();
        }
    }

    draw(seconds: number): void {
        const { tools, mood, pull, hovering, grip } = this;
        const isHeld = pull !== undefined;
        mood.step(seconds, { present: this.placed, open: this.wanted || isHeld || mood.refusing, hot: hovering || isHeld, held: isHeld });
        const shape = this.shape();
        if (!shape || mood.presence.value <= MOOD.gone) {
            this.hide();
            return;
        }
        this.visible = mood.seen(undefined, shape.at);
        if (isHeld) {
            tools.stir();
            tools.sound.hum(GIZMO.hum);
        }
        const visible = this.visible * (mood.othersHeld(this) ? MOOD.others : 1) * mood.lightOf(this.locked);
        drawGizmo(tools, { shape, open: mood.opening.value, hot: mood.heat.value, grab: mood.grabbing.value, visible, grip, start: pull?.stand.at });
        this.drawNotice(shape.at, visible);
    }

    hide(): void {
        this.visible = 0;
        this.notice.hide();
    }

    override dispose(): void {
        super.dispose();
        this.notice.dispose();
    }

    private get locked(): boolean {
        return this.infos.some(({ disabled }) => disabled);
    }

    private get placed(): boolean {
        return this.present && this.numbers !== undefined;
    }

    private get isAwake(): boolean {
        return this.mood.opening.value > GIZMO.awake;
    }

    private get isAsking(): boolean {
        return this.pull !== undefined || this.keys.some((key) => this.gate.held(key) !== undefined);
    }

    private get radius(): number {
        return (this.options.size ?? GIZMO.radius) * (this.tools.coarse ? GIZMO.coarse : 1);
    }

    private given(): GizmoNumbers {
        const { keys, infos, options: { values } } = this;
        const listOf = (key: string | undefined): unknown => key === undefined ? undefined : infos[keys.indexOf(key)]!.value;
        return { position: listOf(values.position) as Base.Point3 | undefined ?? NO_PLACE.from, turn: listOf(values.turn) as Base.Quaternion | undefined ?? NO_TURN };
    }

    private shape(): GizmoShape | undefined {
        const { options, tools, radius, grips, numbers, place } = this;
        if (!numbers) {
            return undefined;
        }
        const { thing, at, turn } = standOf(numbers, place);
        const units = tools.view.unitsPerPixel(at);
        return {
            thing, at, axes: options.axes === "scene" ? SCENE_AXES : axesOfTurn(turn), ring: radius * units, arrow: radius * GIZMO.arrowReach * units,
            room: tools.coarse ? GIZMO.roomCoarse : GIZMO.room, knobRoom: tools.coarse ? GIZMO.knobRoomCoarse : GIZMO.knobRoom,
            grips,
        };
    }

    private gripUnder(x: number, y: number): GizmoGrip | undefined {
        const shape = this.shape();
        const grips = this.isAwake ? this.grips : this.grips.filter(({ kind }) => kind === "knob");
        return shape && gripAt(this.tools.view, { ...shape, grips }, x, y);
    }

    private changesTo({ position, turn }: GizmoNumbers): SceneValueChanges {
        const { values } = this.options;
        return { ...(values.position === undefined ? {} : { [values.position]: position }), ...(values.turn === undefined ? {} : { [values.turn]: turn }) };
    }

    private drawNotice(at: Base.Point3, alpha: number): void {
        const { tools, notice, mood: { refusal } } = this;
        if (refusal === "") {
            notice.hide();
            return;
        }
        notice.write(tools.theme, tools.print, { main: refusal });
        notice.draw(at, { x: 0, y: this.radius * GIZMO.arrowReach + GIZMO_LOOK.notice, alpha, scale: 1, order: GIZMO_LOOK.noticeOrder });
    }
}
