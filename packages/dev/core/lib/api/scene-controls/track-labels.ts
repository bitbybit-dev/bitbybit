import type { Base } from "@bitbybit-dev/base";
import { clamped, interpolated, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, scale2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { numberRank, type SceneLabel } from "./scene-label";
import type { LabelEntry } from "./scene-label-types";
import { SceneSpring } from "./scene-spring";
import { OPENING } from "./scene-spring.constants";
import type { StageTools } from "./scene-stage-types";
import { pixelsBetween } from "./scene-view";
import type { ScreenPoint } from "./scene-view-types";
import { dimensionMiddle, dimensionShift } from "./track-dimension";
import type { TrackFrame, TrackLook, TrackSaying } from "./track-types";
import { DIMENSION, TRACK } from "./track.constants";

const OFF_SCREEN: ScreenPoint = { x: -Infinity, y: -Infinity, ahead: false };

const staysInMiddle = ({ dimension }: TrackFrame, look: TrackLook): boolean => dimension && !look.numberInGrip && !look.steady;

export class TrackLabels {
    clearance: Base.Vector2 = [0, 0];
    private readonly room = new SceneSpring(1, OPENING);
    private readonly plate: SceneLabel;
    private readonly grip: SceneLabel;
    private readonly size: SceneLabel;
    private readonly names: SceneLabel[] = [];

    constructor(private readonly tools: StageTools, private readonly written: (value: number) => string) {
        this.plate = tools.label("plate");
        this.grip = tools.label("grip");
        this.size = tools.label("size");
    }

    covers(x: number, y: number): boolean {
        const room = this.tools.coarse ? TRACK.numberRoomCoarse : TRACK.numberRoom;
        return this.plate.covers(x, y, room) || this.size.covers(x, y, room) || this.grip.covers(x, y, 0);
    }

    rankAt(x: number, y: number): number {
        return numberRank([this.plate, this.size, this.grip], x, y);
    }

    draw(frame: TrackFrame, look: TrackLook, saying: TrackSaying, seconds: number): void {
        this.clearance = [0, 0];
        if (saying.entry) {
            this.size.hide();
            this.drawEntry(frame, look, saying.entry);
        } else {
            this.drawSize(frame, look, saying, seconds);
            this.drawNumber(frame, look, saying);
        }
        this.drawNames(frame, look, saying);
    }

    hide(): void {
        this.all().forEach((label) => { label.hide(); });
    }

    dispose(): void {
        this.all().forEach((label) => { label.dispose(); });
    }

    private all(): SceneLabel[] {
        return [this.plate, this.grip, this.size, ...this.names];
    }

    private drawEntry(frame: TrackFrame, look: TrackLook, entry: LabelEntry): void {
        const { course, value, side, theme } = frame;
        this.grip.hide();
        this.plate.writeEntry(theme, this.tools.print, entry);
        const place = { alpha: 1, scale: 1, order: TRACK.labelOrder };
        if (staysInMiddle(frame, look)) {
            const [x, y] = dimensionShift(frame);
            this.plate.draw(dimensionMiddle(frame), { ...place, x, y });
            this.clearance = [this.plate.width, this.plate.height];
        } else {
            this.plate.draw(course.pointAt(value, side), { ...place, x: 0, y: TRACK.entryLift + this.plate.height / 2 - TRACK.labelGap });
        }
        this.tools.entry.place(this.plate.spot.x, this.plate.spot.y);
    }

    private drawSize(frame: TrackFrame, look: TrackLook, { number, unit, notice, lit }: TrackSaying, seconds: number): void {
        if (!frame.dimension || (look.steady && frame.open > 1 - TRACK.gone)) {
            this.size.hide();
            return;
        }
        const { theme, open, grab, visible, view, order } = frame;
        const { size, room, tools } = this;
        const middle = dimensionMiddle(frame);
        const [x, y] = dimensionShift(frame);
        const screen = view.project(middle);
        size.write(theme, tools.print, { main: number, unit, note: notice, lit });
        const claim = { owner: this, x: screen.x + x, y: screen.y - y, width: size.width, height: size.height, weight: (open > TRACK.awake ? DIMENSION.first : 0) - order };
        room.target = tools.labelRoom.isFree(claim) ? 1 : 0;
        const shown = clamped(room.step(seconds, 0), 0, 1) * (1 - clamped(staysInMiddle(frame, look) ? grab : open, 0, 1));
        if (!room.resting) {
            tools.stir();
        }
        size.draw(middle, { x, y, alpha: visible * interpolated(1, DIMENSION.hushed, tools.busy) * shown, scale: 1, order: DIMENSION.order });
        this.clearance = scale2([size.width, size.height], shown);
    }

    private drawNumber(frame: TrackFrame, look: TrackLook, { number, unit, note, holding, pop }: TrackSaying): void {
        const { course, value, side, theme, open, hot, grab, visible, stepping, front, coarse } = frame;
        const { print } = this.tools;
        const point = course.pointAt(value, side);
        const awake = staysInMiddle(frame, look) ? Math.min(open, grab) : open;
        const shown = visible > TRACK.awake ? smoothstep(awake) : 0;
        const underFinger = coarse && holding;
        const lift = (underFinger ? TRACK.labelLiftCoarse : look.lift) + TRACK.labelLiftGrab * grab * theme.playfulness;
        if (theme.quiet) {
            front.flat(point, [[0, TRACK.stemStart], [0, lift - TRACK.labelGap]], 1, { color: theme.ink, alpha: TRACK.stemAlpha * shown });
        }
        if (look.numberInGrip) {
            this.grip.write(theme, print, { main: number, unit, lit: holding });
            const scale = interpolated(TRACK.gripLabelSmall, 1 + TRACK.gripLabelHot * hot, open) * (1 - TRACK.gripLabelPop + TRACK.gripLabelPop * pop);
            this.grip.draw(point, { x: 0, y: 0, alpha: stepping ? 0 : shown, scale, order: TRACK.gripOrder });
        } else {
            this.grip.hide();
        }
        const noteOnly = look.numberInGrip && !underFinger && !stepping;
        if (noteOnly && note === "") {
            this.plate.hide();
            return;
        }
        this.plate.write(theme, print, noteOnly ? { main: note, lit: holding } : { main: number, unit, note, lit: holding });
        this.plate.draw(point, { x: 0, y: lift + this.plate.height / 2 - TRACK.labelGap, alpha: shown, scale: interpolated(TRACK.labelSmall, 1, open) * pop, order: TRACK.labelOrder });
    }

    private drawNames(frame: TrackFrame, look: TrackLook, { marks, value }: TrackSaying): void {
        const { course, side, view, open, hot, visible, theme } = frame;
        const grip = view.project(course.pointAt(frame.value, side));
        let last = OFF_SCREEN;
        this.names.slice(marks.length).forEach((label) => { label.hide(); });
        marks.forEach((mark, index) => {
            const label = this.names[index] ??= this.tools.label("tag");
            const point = course.pointAt(mark.value, side);
            const screen = view.project(point);
            const clashes = pixelsBetween(screen, last) < TRACK.nameClash;
            const alpha = clashes ? 0 : smoothstep(clamped(open, 0, 1) * TRACK.nameSpeed - TRACK.nameStart) * visible * look.nameShare(pixelsBetween(screen, grip), course.bent) * (TRACK.nameAlpha + TRACK.nameHot * hot);
            if (alpha <= TRACK.gone) {
                label.hide();
                return;
            }
            last = screen;
            const out = view.project(add3(point, scale3(course.ticksAt(mark.value), view.unitsPerPixel(point) * TRACK.nameOut)));
            label.write(theme, this.tools.print, { main: this.written(mark.value), lit: mark.value === value });
            label.draw(point, { x: out.x - screen.x, y: screen.y - out.y, alpha, scale: 1, order: TRACK.nameOrder });
        });
    }
}
