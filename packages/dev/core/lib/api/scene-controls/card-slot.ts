import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { add3, cross3, dot3, polar2, rotated2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { CardPlace } from "./cards-types";
import { CARDS, LIFTING, SIZING, SLIDING, TILTING, TURNING } from "./cards.constants";
import type { SceneImage } from "./scene-host-types";
import { SceneSpring } from "./scene-spring";
import type { SceneView } from "./scene-view";

const mixed = (first: Base.Vector3, second: Base.Vector3, [along, aside]: Base.Vector2): Base.Vector3 => add3(scale3(first, along), scale3(second, aside));

export class CardSlot {
    readonly x = new SceneSpring(0, SLIDING);
    readonly y = new SceneSpring(0, SLIDING);
    readonly turn = new SceneSpring(0, TURNING);
    readonly size = new SceneSpring(0, SIZING);
    readonly lift = new SceneSpring(0, LIFTING);
    readonly yaw = new SceneSpring(0, TILTING);
    readonly pitch = new SceneSpring(0, TILTING);
    image: SceneImage | undefined;
    print = "";
    wait = 0;
    fade = 0;
    shake: number = CARDS.shakeStill;

    get above(): number { return this.y.value - this.lift.value; }

    get still(): boolean {
        return this.wait <= 0 && this.shake >= CARDS.shakeTime && this.springs().every(({ resting }) => resting);
    }

    step(seconds: number, playfulness: number): void {
        this.shake += seconds;
        this.wait -= seconds;
        this.springs().forEach((spring) => { spring.step(seconds, playfulness); });
    }

    covers(x: number, y: number, [across, up]: Base.Vector2): boolean {
        const { size } = this;
        const [aside, above] = rotated2([x - this.x.value, this.above - y], -this.turn.value);
        return this.fade > 1 / 2 && Math.abs(aside) < across / 2 * size.value && Math.abs(above) < up / 2 * size.value + CARDS.reachBelow;
    }

    place(view: SceneView, [across, up]: Base.Vector2, { x, y, size, turn, spin, alpha, order }: CardPlace): void {
        const { pose } = view;
        const lean = polar2(1, turn);
        const right = mixed(pose.right, pose.up, lean);
        const top = mixed(pose.right, pose.up, [-lean[1], lean[0]]);
        const [near, far] = polar2(1, this.yaw.value + spin);
        const side = unitOf(mixed(right, pose.forward, [near, -far])) ?? right;
        const normal = cross3(side, top);
        const [flat, tipped] = polar2(1, this.pitch.value * (dot3(normal, pose.forward) > 0 ? -1 : 1));
        const center = view.inFront(x, y);
        const units = view.unitsPerPixel(center) * size;
        this.image?.place({
            center, across: scale3(side, (across + 2 * CARDS.margin) * units), up: scale3(mixed(top, normal, [flat, tipped]), (up + 2 * CARDS.margin) * units), alpha, order,
        });
    }

    forget(): void {
        this.image?.dispose();
        this.image = undefined;
        this.print = "";
    }

    private springs(): readonly SceneSpring[] {
        return [this.x, this.y, this.turn, this.size, this.lift, this.yaw, this.pitch];
    }
}
