import type { Base } from "@bitbybit-dev/base";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneImage } from "./scene-host-types";
import { entryPicture, labelPicture } from "./scene-label-painters";
import { clearOf } from "./scene-label-room";
import type { LabelBeside, LabelBox, LabelEntry, LabelKind, LabelPicture, LabelPlace, LabelSpot, LabelText } from "./scene-label-types";
import { LABEL_EDGE, LABEL_FADED, LABEL_MARGIN, LABEL_TOUCHABLE, NUMBER_RANK } from "./scene-label.constants";
import type { SceneTheme } from "./scene-style-types";
import type { SceneView } from "./scene-view";

const FRAME = 2 * LABEL_MARGIN;

export class SceneLabel {
    width = 0;
    height = 0;
    spot: LabelSpot = { x: 0, y: 0 };
    private alpha = 0;
    private painted = "";

    constructor(private readonly image: SceneImage, private readonly view: SceneView, private readonly kind: LabelKind) { }

    write(theme: SceneTheme, print: string, text: LabelText): void {
        this.paint([print, text.main, text.unit, text.note, text.lit].join("|"), () => labelPicture(theme, this.kind, text));
    }

    writeEntry(theme: SceneTheme, print: string, entry: LabelEntry): void {
        this.paint([print, "entry", entry.text, entry.from, entry.to, entry.unit, entry.range, entry.refused, entry.caret].join("|"), () => entryPicture(theme, entry));
    }

    covers(x: number, y: number, room: number): boolean {
        return this.alpha > LABEL_TOUCHABLE && Math.abs(x - this.spot.x) < this.width / 2 + room && Math.abs(y - this.spot.y) < this.height / 2 + room;
    }

    draw(center: Base.Point3, place: LabelPlace): void {
        this.alpha = place.alpha;
        const middle = this.view.project(center);
        if (place.alpha <= LABEL_FADED || this.painted === "" || !middle.ahead) {
            this.hide();
            return;
        }
        const { right, up } = this.view.pose;
        const units = this.view.unitsPerPixel(center) * place.scale;
        const at = this.view.offset(center, this.keptInside(middle.x, place), place.y);
        this.spot = this.view.project(at);
        this.image.place({
            center: at,
            across: scale3(right, (this.width + FRAME) * units),
            up: scale3(up, (this.height + FRAME) * units),
            alpha: Math.min(1, place.alpha),
            order: place.order,
        });
    }

    drawBeside(center: Base.Point3, { way, out, taken, alpha, order }: LabelBeside): LabelBox {
        const { x, y } = this.view.project(center);
        const [right, up] = way;
        const { width, height } = this;
        const box = clearOf({ x: x + right * out, y: y - up * out, width, height }, [right, -up], taken);
        this.draw(center, { alpha, order, x: box.x - x, y: y - box.y, scale: 1 });
        return box;
    }

    hide(): void {
        this.alpha = 0;
        this.image.hide();
    }

    dispose(): void {
        this.image.dispose();
    }

    private keptInside(middle: number, place: LabelPlace): number {
        const room = this.width * place.scale / 2 + LABEL_EDGE;
        const { width } = this.view.pose;
        const onScreen = middle > 0 && middle < width && room * 2 < width;
        return this.kind === "plate" && onScreen ? clamped(middle + place.x, room, width - room) - middle : place.x;
    }

    private paint(key: string, picture: () => LabelPicture): void {
        if (key === this.painted) {
            return;
        }
        this.painted = key;
        const { width, height, draw } = picture();
        this.width = width;
        this.height = height;
        this.image.paint(width + FRAME, height + FRAME, (canvas) => {
            canvas.translate(LABEL_MARGIN, LABEL_MARGIN);
            draw(canvas);
        });
    }
}

export function numberRank(labels: readonly SceneLabel[], x: number, y: number): number {
    return labels.some((label) => label.covers(x, y, 0)) ? NUMBER_RANK.ON : NUMBER_RANK.BESIDE;
}
