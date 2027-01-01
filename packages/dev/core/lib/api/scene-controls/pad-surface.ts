import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { clamped, interpolated, wrapped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add2, cross3, dot2, dot3, length2, length3, scale2, scale3, subtract2, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { PadArea, PadAxis, PadFound, PadScales, PadSheetPlace } from "./pad-types";
import { AXES, GRID, NO_GRASP, NO_WAY, SURFACE } from "./pad.constants";
import type { ScenePadSurface } from "./scene-kinds-types";
import { spanOf } from "./scene-numbers";
import type { SceneView } from "./scene-view";

const nearest = (places: readonly PadSheetPlace[], costOf: (place: PadSheetPlace) => number): PadSheetPlace =>
    places.reduce((best, place) => (costOf(place) < costOf(best) ? place : best));

const isHit = ({ pixels }: PadSheetPlace): boolean => pixels < SURFACE.inside;

export function padSurfaceOf({ at, closed = [false, false], facing }: ScenePadSurface, scales: PadScales): PadArea {
    const spans = scales.map(spanOf) as [number, number];
    const numbersOf = (shares: Base.Vector2): Base.Vector2 => scales.map(({ min, max }, axis) => clamped(interpolated(min, max, shares[axis]!), min, max)) as Base.Vector2;
    const sharesOf = (numbers: Base.Vector2): Base.Vector2 => scales.map(({ min }, axis) => (numbers[axis]! - min) / spans[axis]!) as Base.Vector2;
    const kept = (shares: Base.Vector2): Base.Vector2 => AXES.map((axis) => (closed[axis] ? wrapped(shares[axis], 0, 1) : clamped(shares[axis], 0, 1))) as Base.Vector2;
    const pointAt = (numbers: Base.Vector2): Base.Point3 => {
        const [first, second] = numbersOf(kept(sharesOf(numbers)));
        return at(first, second);
    };
    const nudged = (shares: Base.Vector2, axis: PadAxis): [shares: Base.Vector2, step: number] => {
        const step = shares[axis] > 1 / 2 ? -SURFACE.nudge : SURFACE.nudge;
        return [add2(shares, axis === 0 ? [step, 0] : [0, step]), step];
    };
    const slopesAt = (numbers: Base.Vector2): Base.Vector3[] => {
        const shares = kept(sharesOf(numbers));
        const point = at(...numbersOf(shares));
        return AXES.map((axis) => {
            const [beside, step] = nudged(shares, axis);
            return scale3(subtract3(at(...numbersOf(beside)), point), 1 / (step * spans[axis]));
        });
    };
    const sideAt = (view: SceneView, numbers: Base.Vector2): number => {
        const [first, second] = slopesAt(numbers) as [Base.Vector3, Base.Vector3];
        const normal = unitOf(cross3(first, second));
        const towards = normal ? dot3(normal, view.towardsEye(pointAt(numbers))) : 0;
        return Math.abs(towards) < SURFACE.grazing ? 0 : Math.sign(towards);
    };
    const seen = (view: SceneView, x: number, y: number, shares: Base.Vector2): PadSheetPlace => {
        const point = at(...numbersOf(shares));
        const screen = view.project(point);
        const away: Base.Vector2 = [x - screen.x, y - screen.y];
        return { shares, away, pixels: screen.ahead ? length2(away) : Infinity, depth: view.depthOf(point) };
    };
    const slid = (view: SceneView, x: number, y: number, from: PadSheetPlace): PadSheetPlace => {
        let best = from;
        let damping = SURFACE.damping;
        for (let round = 0; round < SURFACE.rounds && best.pixels > SURFACE.enough; round++) {
            const { shares, away } = best;
            const [first, second] = AXES.map((axis): Base.Vector2 => {
                const [beside, step] = nudged(shares, axis);
                const way = scale2(subtract2(away, seen(view, x, y, beside).away), 1 / step);
                const wish = dot2(way, away);
                const atEnd = !closed[axis] && ((shares[axis] <= 0 && wish < 0) || (shares[axis] >= 1 && wish > 0));
                return atEnd ? [0, 0] : way;
            }) as [Base.Vector2, Base.Vector2];
            const [along, shared, across] = [dot2(first, first), dot2(first, second), dot2(second, second)];
            const held = damping * (along + across) || 1;
            const spread = (along + held) * (across + held) - shared * shared;
            const [firstWish, secondWish] = [dot2(first, away), dot2(second, away)];
            const move: Base.Vector2 = [((across + held) * firstWish - shared * secondWish) / spread, ((along + held) * secondWish - shared * firstWish) / spread];
            const next = seen(view, x, y, kept(add2(shares, move)));
            if (next.pixels < best.pixels) {
                best = next;
                damping /= SURFACE.trust;
            } else {
                damping *= SURFACE.trust ** 2;
            }
        }
        return best;
    };
    return {
        bent: true, closed, facing: facing && unitOf(facing), pointAt,
        waysAt: (numbers) => slopesAt(numbers).map((slope) => unitOf(slope) ?? NO_WAY) as [Base.Vector3, Base.Vector3],
        unitsAt: (numbers) => slopesAt(numbers).map(length3) as Base.Vector2,
        graspAt: (view, numbers) => ({ ...NO_GRASP, side: sideAt(view, numbers) }),
        under: (view, x, y, now, { side }): PadFound => {
            const held = side || sideAt(view, now);
            const isOnSide = ({ shares }: PadSheetPlace): boolean => held * sideAt(view, numbersOf(shares)) >= 0;
            const kin = slid(view, x, y, seen(view, x, y, kept(sharesOf(now))));
            if (held !== 0 && isHit(kin) && isOnSide(kin)) {
                return { numbers: numbersOf(kin.shares), inside: true };
            }
            const places = GRID.map((shares) => seen(view, x, y, shares));
            const start = nearest(places, ({ pixels }) => pixels);
            const room = start.pixels * SURFACE.neighbours + SURFACE.same;
            const front = nearest(places, ({ pixels, depth }) => (pixels < room ? depth : Infinity));
            const hits = [kin, slid(view, x, y, start), slid(view, x, y, front)].filter(isHit);
            const wanted = hits.filter(isOnSide);
            const { shares } = wanted.length > 0 ? nearest(wanted, ({ depth }) => depth) : kin;
            return { numbers: numbersOf(shares), inside: hits.length > 0 };
        },
    };
}
