import type { Base } from "@bitbybit-dev/base";
import type { LabelBox, LabelClaim } from "./scene-label-types";

const meets = (first: LabelBox, second: LabelBox): boolean =>
    Math.abs(first.x - second.x) * 2 < first.width + second.width && Math.abs(first.y - second.y) * 2 < first.height + second.height;

const wayOut = (way: number, lead: number, room: number): number => (way === 0 ? Infinity : (room - Math.sign(way) * lead) / Math.abs(way));

const pushedOut = (label: LabelBox, [right, down]: Base.Vector2, other: LabelBox): LabelBox => {
    const steps = Math.min(
        wayOut(right, label.x - other.x, (label.width + other.width) / 2),
        wayOut(down, label.y - other.y, (label.height + other.height) / 2),
    );
    return { ...label, x: label.x + right * steps, y: label.y + down * steps };
};

export function clearOf(label: LabelBox, way: Base.Vector2, taken: readonly LabelBox[]): LabelBox {
    let placed = label;
    for (let turn = 0; turn < taken.length; turn++) {
        const met = taken.find((other) => meets(placed, other));
        if (!met) {
            break;
        }
        placed = pushedOut(placed, way, met);
    }
    return placed;
}

export class SceneLabelRoom {
    private taken: LabelClaim[] = [];
    private asked: LabelClaim[] = [];

    turn(): void {
        this.taken = this.asked;
        this.asked = [];
    }

    isFree(claim: LabelClaim): boolean {
        const free = !this.taken.some((other) => other.owner !== claim.owner && other.weight > claim.weight && meets(other, claim));
        if (free) {
            this.asked.push(claim);
        }
        return free;
    }
}
