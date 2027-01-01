import type { Chart, ChartKind, FaceIndex, LightBox, Rect, Slot, Texels } from "./light-types";
import type { Point } from "../shelf/shelf-types";

const WIDTH = 1024;
const PADDING = 1;
export const FACES: readonly FaceIndex[] = [0, 1, 2, 3, 4, 5];

const CHARTS: Record<ChartKind, Partial<Record<FaceIndex, Texels>>> = {
    room: { 0: [32, 64], 1: [32, 64], 2: [192, 256], 3: [32, 32], 4: [32, 16], 5: [288, 128] },
    upright: { 0: [128, 20], 1: [128, 20], 5: [2, 96] },
    slab: { 0: [2, 12], 1: [2, 12], 2: [16, 160], 3: [20, 160], 5: [160, 2] },
    shelf: { 2: [20, 40], 3: [20, 40], 5: [40, 2] },
    back: { 5: [40, 128] },
    plinth: { 5: [128, 4] },
    door: { 0: [2, 16], 1: [2, 16], 5: [24, 24] },
    thing: { 0: [12, 8], 1: [12, 8], 2: [8, 12], 5: [14, 12] },
};

export const axisOf = (face: FaceIndex): 0 | 1 | 2 => (face < 2 ? 0 : face < 4 ? 1 : 2);

export const inFace = (axis: 0 | 1 | 2): readonly [first: 0 | 1 | 2, second: 0 | 1 | 2] => (axis === 0 ? [1, 2] : axis === 1 ? [2, 0] : [0, 1]);

export class LightAtlas {
    readonly width = WIDTH;
    readonly height: number;
    readonly slots: readonly Slot[];
    private readonly charts = new Map<string, Partial<Record<FaceIndex, Chart>>>();

    constructor(slots: readonly Slot[]) {
        this.slots = slots;
        const wanted = slots.flatMap(({ name, kind }) => FACES.flatMap((face) => {
            const texels = CHARTS[kind][face];
            return texels ? [{ name, face, width: texels[0], height: texels[1] }] : [];
        })).sort((a, b) => b.height - a.height);
        let [x, y, row] = [0, 0, 0];
        for (const { name, face, width, height } of wanted) {
            if (x + width + 2 * PADDING > WIDTH) {
                [x, y, row] = [0, y + row, 0];
            }
            this.charts.set(name, { ...this.charts.get(name), [face]: { x: x + PADDING, y: y + PADDING, width, height } });
            x += width + 2 * PADDING;
            row = Math.max(row, height + 2 * PADDING);
        }
        this.height = y + row;
    }

    rectOf(slot: string, face: FaceIndex): Rect | undefined {
        const chart = this.charts.get(slot)?.[face];
        return chart && [(chart.x + 0.5) / this.width, (chart.y + 0.5) / this.height, (chart.width - 1) / this.width, (chart.height - 1) / this.height];
    }

    place({ slot, center, size }: LightBox, face: FaceIndex, point: Point): [u: number, v: number] {
        const rect = this.rectOf(slot, face);
        if (!rect) {
            return [0, 0];
        }
        const share = (axis: number): number => Math.min(Math.max(((point[axis] ?? 0) - (center[axis] ?? 0)) / (size[axis] ?? 1) + 0.5, 0), 1);
        const [first, second] = inFace(axisOf(face));
        return [rect[0] + share(first) * rect[2], rect[1] + share(second) * rect[3]];
    }

    rectsOf(slot: string): readonly (Rect | undefined)[] {
        return FACES.map((face) => this.rectOf(slot, face));
    }

    texels(): Float32Array {
        const data = new Float32Array(this.width * this.height * 4).fill(-1);
        this.slots.forEach(({ name }, slot) => {
            for (const face of FACES) {
                const chart = this.charts.get(name)?.[face];
                if (chart) {
                    this.fill(data, chart, slot, face);
                }
            }
        });
        return data;
    }

    private fill(data: Float32Array, { x, y, width, height }: Chart, slot: number, face: FaceIndex): void {
        for (let down = -PADDING; down < height + PADDING; down++) {
            for (let along = -PADDING; along < width + PADDING; along++) {
                const share = [Math.min(Math.max(along / (width - 1), 0), 1), Math.min(Math.max(down / (height - 1), 0), 1)];
                data.set([share[0] ?? 0, share[1] ?? 0, slot, face], ((y + down) * this.width + x + along) * 4);
            }
        }
    }
}
