import type { Base } from "@bitbybit-dev/base";
import { distance2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { clearOf } from "./scene-label-room";
import type { LabelBox } from "./scene-label-types";

const WAYS: readonly Base.Vector2[] = [[0, 1], [0, -1], [1, 0], [-1, 0]];

const isInside = ({ x, y, width, height }: LabelBox, [across, down]: Base.Vector2): boolean =>
    x >= width / 2 && x <= across - width / 2 && y >= height / 2 && y <= down - height / 2;

export class SceneOpenRoom {
    private readonly open = new Map<object, LabelBox>();

    placeFor(owner: object, box: LabelBox, picture: Base.Vector2): LabelBox {
        const owners = [...this.open.keys()];
        const before = owners.slice(0, this.open.has(owner) ? owners.indexOf(owner) : owners.length).map((other) => this.open.get(other)!);
        const away = ({ x, y }: LabelBox): number => distance2([x, y], [box.x, box.y]);
        const placed = WAYS.map((way) => clearOf(box, way, before)).filter((clear) => isInside(clear, picture)).sort((first, second) => away(first) - away(second))[0] ?? box;
        this.open.set(owner, placed);
        return placed;
    }

    leave(owner: object): void {
        this.open.delete(owner);
    }
}
