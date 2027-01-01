import type * as Inputs from "../../../inputs";
import type { RayHit, RaySide, TriangleSource } from "../helper-types";

const CORNERS = 3;
const EDGE_SLACK = 1e-9;
const RUNS_ALONG = 1e-12;

const spread = (x: number, y: number, z: number): number => Math.abs(x) + Math.abs(y) + Math.abs(z);

export function firstAlongRay({ positions, indices, first = 0, stride = CORNERS }: TriangleSource, origin: Inputs.Base.Point3, direction: Inputs.Base.Vector3, side: RaySide = "both"): RayHit | undefined {
    const [originX, originY, originZ] = origin;
    const [wayX, wayY, wayZ] = direction;
    let reach = Infinity;
    let triangle = -1;
    let weights: Inputs.Base.Vector3 = [1, 0, 0];
    for (let at = 0; at + CORNERS <= indices.length; at += CORNERS) {
        const a = first + indices[at]! * stride;
        const b = first + indices[at + 1]! * stride;
        const c = first + indices[at + 2]! * stride;
        const x = positions[a]!;
        const y = positions[a + 1]!;
        const z = positions[a + 2]!;
        const firstX = positions[b]! - x;
        const firstY = positions[b + 1]! - y;
        const firstZ = positions[b + 2]! - z;
        const secondX = positions[c]! - x;
        const secondY = positions[c + 1]! - y;
        const secondZ = positions[c + 2]! - z;
        const crossX = wayY * secondZ - wayZ * secondY;
        const crossY = wayZ * secondX - wayX * secondZ;
        const crossZ = wayX * secondY - wayY * secondX;
        const facing = firstX * crossX + firstY * crossY + firstZ * crossZ;
        if (facing === 0 || (side === "front" && facing < 0) || (side === "back" && facing > 0)) {
            continue;
        }
        const awayX = originX - x;
        const awayY = originY - y;
        const awayZ = originZ - z;
        const second = (awayX * crossX + awayY * crossY + awayZ * crossZ) / facing;
        if (second < -EDGE_SLACK || second > 1 + EDGE_SLACK) {
            continue;
        }
        const turnX = awayY * firstZ - awayZ * firstY;
        const turnY = awayZ * firstX - awayX * firstZ;
        const turnZ = awayX * firstY - awayY * firstX;
        const third = (wayX * turnX + wayY * turnY + wayZ * turnZ) / facing;
        if (third < -EDGE_SLACK || second + third > 1 + EDGE_SLACK) {
            continue;
        }
        const found = (secondX * turnX + secondY * turnY + secondZ * turnZ) / facing;
        const runsAlong = Math.abs(facing) <= RUNS_ALONG * spread(firstX, firstY, firstZ) * spread(secondX, secondY, secondZ) * spread(wayX, wayY, wayZ);
        const startSlack = EDGE_SLACK * (spread(originX, originY, originZ) + spread(awayX, awayY, awayZ)) / spread(wayX, wayY, wayZ);
        if (!runsAlong && found >= -startSlack && found < reach) {
            reach = Math.max(0, found);
            triangle = at / CORNERS;
            weights = [1 - second - third, second, third];
        }
    }
    return triangle < 0 ? undefined : { reach, triangle, weights };
}
