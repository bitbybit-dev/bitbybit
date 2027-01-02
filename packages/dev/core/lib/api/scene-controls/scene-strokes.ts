import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { clamped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add2, add3, between2, cross3, leftOf2, polar2, scale2, scale3, subtract2, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneStrokeBuffers } from "./scene-host-types";
import type { SceneLightMixing } from "./scene-light-mixing";
import type { FilledArc, StrokeInk, StrokeOffset, StrokeRow, StrokeStrength } from "./scene-strokes-types";
import {
    ARC_STEP, COLOR_SIZE, DISC_INSET, DISC_SIDES_PER_PIXEL, DISC_SOFTNESS, EDGE_INSET, EDGE_SOFTNESS, GLOW_ROWS, HALO_ROWS, HEAD_CORNERS, HEAD_SIDES, LEAST_DISC_SIDES,
    LEAST_GLOW, MOST_DISC_SIDES, POSITION_SIZE, RING_SOFTNESS, STARTING_INDICES, STARTING_VERTICES,
} from "./scene-strokes.constants";
import type { SceneRgb } from "./scene-style-types";
import type { SceneView } from "./scene-view";

const NO_SHIFT: StrokeOffset = [0, 0];

const strengthAt = (strength: StrokeStrength, share: number): number => (typeof strength === "number" ? strength : strength(share));

const longerFloats = (values: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> => {
    const longer = new Float32Array(values.length * 2);
    longer.set(values);
    return longer;
};

export class SceneStrokes implements SceneStrokeBuffers {
    positions = new Float32Array(POSITION_SIZE * STARTING_VERTICES);
    colors = new Float32Array(COLOR_SIZE * STARTING_VERTICES);
    indices = new Uint32Array(STARTING_INDICES);
    vertexCount = 0;
    indexCount = 0;
    thickness = 1;
    glowing = 1;
    mixing: SceneLightMixing | undefined;
    private keptVertices = 0;
    private keptIndices = 0;

    constructor(private readonly view: SceneView) { }

    clear(): void {
        this.vertexCount = 0;
        this.indexCount = 0;
    }

    keep(): void {
        this.keptVertices = this.vertexCount;
        this.keptIndices = this.indexCount;
    }

    backToKept(): void {
        this.vertexCount = this.keptVertices;
        this.indexCount = this.keptIndices;
    }

    line(points: readonly Base.Point3[], width: number, ink: StrokeInk): void {
        const half = width * this.thickness / 2;
        const inside = Math.max(0, half - EDGE_INSET);
        this.ribbon(points, [[-half - EDGE_SOFTNESS, 0], [-inside, 1], [inside, 1], [half + EDGE_SOFTNESS, 0]], 1, 1, ink);
    }

    glow(points: readonly Base.Point3[], radius: number, ink: StrokeInk): void {
        if (this.glowing >= LEAST_GLOW) {
            this.ribbon(points, GLOW_ROWS, radius, this.glowing, ink);
        }
    }

    flat(center: Base.Point3, points: readonly StrokeOffset[], width: number, ink: StrokeInk): void {
        this.line(points.map(([x, y]) => this.view.offset(center, x, y)), width, ink);
    }

    dot(center: Base.Point3, radius: number, color: SceneRgb, alpha: number, shift: StrokeOffset = NO_SHIFT): void {
        this.disc(center, [[0, 1], [Math.max(0, radius - DISC_INSET), 1], [radius + DISC_SOFTNESS, 0]], color, alpha, shift);
    }

    ring(center: Base.Point3, radius: number, width: number, color: SceneRgb, alpha: number, shift: StrokeOffset = NO_SHIFT): void {
        const half = width * this.thickness / 2;
        this.disc(center, [[Math.max(0, radius - half - RING_SOFTNESS), 0], [Math.max(0, radius - half), 1], [radius + half, 1], [radius + half + RING_SOFTNESS, 0]], color, alpha, shift);
    }

    halo(center: Base.Point3, radius: number, color: SceneRgb, alpha: number): void {
        if (this.glowing >= LEAST_GLOW) {
            this.disc(center, HALO_ROWS.map(([offset, strength]): StrokeRow => [offset * radius, strength]), color, alpha * this.glowing);
        }
    }

    disc(center: Base.Point3, rows: readonly StrokeRow[], color: SceneRgb, alpha: number, shift: StrokeOffset = NO_SHIFT): void {
        const { right, up } = this.view.pose;
        const units = this.view.unitsPerPixel(center);
        const middle = this.view.offset(center, shift[0], shift[1]);
        const widest = rows[rows.length - 1]?.[0] ?? 0;
        const sides = Math.round(clamped(widest * DISC_SIDES_PER_PIXEL, LEAST_DISC_SIDES, MOST_DISC_SIDES));
        rows.forEach(([radius, strength], row) => {
            const start = this.vertexCount;
            for (let side = 0; side < sides; side++) {
                const [across, above] = polar2(radius * units, (side / sides) * 2 * Math.PI);
                this.vertex(add3(middle, add3(scale3(right, across), scale3(up, above))), color, strength * alpha);
            }
            if (row > 0) {
                for (let side = 0; side < sides; side++) {
                    const next = (side + 1) % sides;
                    this.band(start - sides + side, start + side, start - sides + next, start + next);
                }
            }
        });
    }

    arc(center: Base.Point3, across: Base.Vector3, along: Base.Vector3, shape: FilledArc, color: SceneRgb): void {
        const count = Math.max(2, Math.ceil(Math.abs(shape.to - shape.from) / ARC_STEP));
        for (let index = 0; index <= count; index++) {
            const [x, y] = polar2(1, shape.from + (shape.to - shape.from) * index / count);
            const direction = add3(scale3(across, x), scale3(along, y));
            const near = this.vertex(add3(center, scale3(direction, shape.inner)), color, shape.innerAlpha);
            const far = this.vertex(add3(center, scale3(direction, shape.outer)), color, shape.outerAlpha);
            if (index > 0) {
                this.band(near - 2, near, far - 2, far);
            }
        }
    }

    head(tip: Base.Point3, way: StrokeOffset, [length, half]: StrokeOffset, ink: StrokeInk): void {
        const middle = scale2(way, -length * 2 / HEAD_CORNERS);
        const back = scale2(way, -length);
        const side = scale2(leftOf2(way), half);
        const soft = 1 + EDGE_SOFTNESS * HEAD_CORNERS / Math.max(EDGE_SOFTNESS, Math.min(length, half * 2));
        const alpha = strengthAt(ink.alpha, 1);
        const place = ([x, y]: StrokeOffset): Base.Point3 => this.view.offset(tip, x, y);
        const center = this.vertex(place(middle), ink.color, alpha);
        for (const corner of [NO_SHIFT, add2(back, side), subtract2(back, side)]) {
            this.vertex(place(corner), ink.color, alpha);
            this.vertex(place(between2(middle, corner, soft)), ink.color, 0);
        }
        for (const [corner, next] of HEAD_SIDES) {
            this.triangle(center, center + corner, center + next);
            this.band(center + corner, center + corner + 1, center + next, center + next + 1);
        }
    }

    private ribbon(points: readonly Base.Point3[], rows: readonly StrokeRow[], scale: number, power: number, ink: StrokeInk): void {
        const last = points.length - 1;
        if (last < 1) {
            return;
        }
        points.forEach((point, index) => {
            const along = subtract3(points[Math.min(last, index + 1)]!, points[Math.max(0, index - 1)]!);
            const side = unitOf(cross3(along, this.view.towardsEye(point))) ?? this.view.pose.right;
            const units = this.view.unitsPerPixel(point) * scale;
            const alpha = strengthAt(ink.alpha, index / last) * power;
            const start = this.vertexCount;
            for (const [offset, strength] of rows) {
                this.vertex(add3(point, scale3(side, offset * units)), ink.color, strength * alpha);
            }
            if (index > 0) {
                for (let row = 0; row < rows.length - 1; row++) {
                    const before = start - rows.length + row;
                    this.band(before, start + row, before + 1, start + row + 1);
                }
            }
        });
    }

    private band(first: number, second: number, third: number, fourth: number): void {
        this.triangle(first, second, third);
        this.triangle(third, second, fourth);
    }

    private vertex(point: Base.Point3, color: SceneRgb, alpha: number): number {
        const index = this.vertexCount++;
        if (this.vertexCount * POSITION_SIZE > this.positions.length) {
            this.positions = longerFloats(this.positions);
            this.colors = longerFloats(this.colors);
        }
        this.positions.set(point, index * POSITION_SIZE);
        this.colors.set(color, index * COLOR_SIZE);
        this.colors[(index + 1) * COLOR_SIZE - 1] = this.mixing?.alphaOf(color, alpha) ?? clamped(alpha, 0, 1);
        return index;
    }

    private triangle(first: number, second: number, third: number): void {
        const start = this.indexCount;
        this.indexCount += POSITION_SIZE;
        if (this.indexCount > this.indices.length) {
            const longer = new Uint32Array(this.indices.length * 2);
            longer.set(this.indices);
            this.indices = longer;
        }
        this.indices[start] = first;
        this.indices[start + 1] = second;
        this.indices[start + 2] = third;
    }
}
