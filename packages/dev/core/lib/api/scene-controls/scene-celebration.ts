import type { Base } from "@bitbybit-dev/base";
import { interpolated } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { polar2, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { CelebrationAxis } from "./scene-celebration-types";
import { CELEBRATION } from "./scene-celebration.constants";
import { middleOf } from "./scene-part-view";
import type { StageTools } from "./scene-stage-types";

const AXES: readonly CelebrationAxis[] = [0, 1, 2];

const softened = (share: number): number => Math.sign(share) * Math.abs(share) ** CELEBRATION.roundness;

function loopAround({ min, max }: Base.BoundingBox, axis: CelebrationAxis, share: number): Base.Point3[] {
    const middle = middleOf({ min, max });
    const size = subtract3(max, min);
    const [first, second] = AXES.filter((each) => each !== axis) as [CelebrationAxis, CelebrationAxis];
    return Array.from({ length: CELEBRATION.steps + 1 }, (_, index) => {
        const [x, y] = polar2(1, index / CELEBRATION.steps * 2 * Math.PI);
        const point: Base.Point3 = [...middle];
        point[axis] = interpolated(min[axis], max[axis], share);
        point[first] += softened(x) * size[first] * CELEBRATION.room / Math.SQRT2;
        point[second] += softened(y) * size[second] * CELEBRATION.room / Math.SQRT2;
        return point;
    });
}

export class SceneCelebration {
    private box: Base.BoundingBox | undefined;
    private axis: CelebrationAxis = 0;
    private share = 0;
    private calm = false;

    start(box: Base.BoundingBox, calm: boolean): void {
        const size = subtract3(box.max, box.min);
        this.box = box;
        this.calm = calm;
        this.axis = AXES.reduce((longest, axis) => (size[axis] > size[longest] ? axis : longest), AXES[0]!);
        this.share = 0;
    }

    draw({ surface, theme }: StageTools, seconds: number): boolean {
        if (!this.box) {
            return false;
        }
        this.share += seconds / CELEBRATION.time;
        if (this.share >= 1) {
            this.box = undefined;
            return false;
        }
        const path = loopAround(this.box, this.axis, this.calm ? 1 / 2 : this.share);
        const alpha = Math.sin(Math.PI * this.share) * (this.calm ? CELEBRATION.calm : 1);
        surface.glow(path, CELEBRATION.glow, { color: theme.accent, alpha: alpha * CELEBRATION.glowAlpha });
        surface.line(path, CELEBRATION.line, { color: theme.accent, alpha });
        return true;
    }
}
