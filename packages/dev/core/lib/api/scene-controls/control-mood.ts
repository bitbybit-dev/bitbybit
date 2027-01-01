import type { Base } from "@bitbybit-dev/base";
import { clamped, interpolated, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { dot3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { MoodState } from "./control-mood-types";
import { MOOD } from "./control-mood.constants";
import { SceneSpring } from "./scene-spring";
import { GRABBING, HEATING, OPENING } from "./scene-spring.constants";
import type { StageTools } from "./scene-stage-types";

export class ControlMood {
    readonly presence = new SceneSpring(1, OPENING);
    readonly opening = new SceneSpring(0, OPENING);
    readonly heat = new SceneSpring(0, HEATING);
    readonly grabbing = new SceneSpring(0, GRABBING);
    private note = "";
    private noteUntil = 0;
    private drawn = false;

    constructor(private readonly tools: StageTools) { }

    get refusing(): boolean { return this.tools.time < this.noteUntil; }

    get refusal(): string { return this.refusing ? this.note : ""; }

    lightOf(locked: boolean): number {
        return locked && !this.refusing ? MOOD.disabled : 1;
    }

    refuse(note: string): void {
        this.note = note;
        this.noteUntil = this.tools.time + MOOD.noticeTime;
        this.tools.sound.play("refuse");
        this.tools.stir();
    }

    step(seconds: number, { present, open, hot, held }: MoodState): void {
        const { presence, opening, heat, grabbing, tools } = this;
        presence.target = present ? 1 : 0;
        opening.target = present && open ? 1 : 0;
        heat.target = hot ? 1 : 0;
        grabbing.target = held ? 1 : 0;
        if (!this.drawn) {
            this.drawn = present;
            presence.jump(presence.target);
        }
        const springs = [presence, opening, heat, grabbing];
        springs.forEach((spring) => { spring.step(seconds, tools.theme.playfulness); });
        if (held || this.refusing || springs.some((spring) => !spring.resting)) {
            tools.stir();
        }
    }

    seen(facing: Base.Vector3 | undefined, point: Base.Point3): number {
        const share = facing ? smoothstep((dot3(facing, this.tools.view.towardsEye(point)) - MOOD.facingStart) / MOOD.facingRise) : 1;
        return interpolated(MOOD.buried, 1, share) * clamped(this.presence.value, 0, 1);
    }

    othersHeld(owner: object): boolean {
        const { held } = this.tools;
        return held !== undefined && held !== owner;
    }
}
