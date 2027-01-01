import type { KernelMesh, Occt, Point } from "../shelf/shelf-types";
import { BRANCHES } from "./greenery";
import type { PotId, ThingShapes } from "./things-types";

export const BOOK: Point = [3, 24, 17];

const PRECISION = 0.07;
const BOARD = 0.28;
const PAGES_BACK = 0.35;

const PROFILES: Record<Exclude<PotId, "ring">, readonly (readonly [radius: number, height: number])[]> = {
    floor: [[8, 0], [11.5, 2.5], [14.5, 12], [14.8, 21], [12, 33], [7.2, 42], [5.9, 46.5], [6.6, 50]],
    bottle: [[3.6, 0], [5.4, 1.2], [6.1, 6], [5.2, 11.5], [2.2, 15.5], [1.5, 19], [1.6, 23], [2.1, 25]],
    moon: [[3.2, 0], [6.2, 1.6], [8.6, 6], [8.8, 9.5], [6.9, 14], [3.6, 16.6], [3.2, 17.4], [3.5, 18.2]],
    bowl: [[3.2, 0], [4.2, 0.9], [7.4, 2.6], [10, 5], [11.3, 7.6]],
    gourd: [[3.4, 0], [5.6, 1.6], [6.4, 5], [5, 9], [3.1, 11.6], [3.5, 14], [3.9, 16], [3.2, 18.4], [2, 20]],
    cup: [[3, 0], [4.1, 0.5], [4.5, 3], [4.7, 7], [4.9, 10.5]],
};
const THICKNESS: Record<Exclude<PotId, "ring">, number> = { floor: 0.8, bottle: 0.45, moon: 0.5, bowl: 0.45, gourd: 0.45, cup: 0.35 };

async function meshOf(occt: Occt, shape: Parameters<Occt["shapeToMesh"]>[0]["shape"]): Promise<KernelMesh> {
    return occt.shapeToMesh({ shape, precision: PRECISION, angularDeflection: 0.3 });
}

async function turned(occt: Occt, pot: Exclude<PotId, "ring">): Promise<KernelMesh> {
    const outside = PROFILES[pot].map(([radius, height]): Point => [radius, height, 0]);
    const inside = outside.slice(1).map(([radius, height]): Point => [Math.max(radius - THICKNESS[pot], 0.6), Math.max(height, 1), 0]).reverse();
    const [rim, lip] = [outside.at(-1), inside[0]];
    if (!rim || !lip) {
        throw new Error(`The profile of ${pot} has no points`);
    }
    const { wire, edge, face } = occt.shapes;
    const edges = await Promise.all([
        wire.createLineWire({ start: [0, 0, 0], end: outside[0] ?? rim }),
        wire.interpolatePoints({ points: outside, periodic: false, tolerance: 1e-4 }),
        edge.arcThroughThreePoints({ start: rim, middle: [(rim[0] + lip[0]) / 2, rim[1] + THICKNESS[pot] / 2, 0], end: lip }),
        wire.interpolatePoints({ points: inside, periodic: false, tolerance: 1e-4 }),
        wire.createPolylineWire({ points: [inside.at(-1) ?? lip, [0, inside.at(-1)?.[1] ?? 1, 0], [0, 0, 0]] }),
    ]);
    const outline = await wire.combineEdgesAndWiresIntoAWire({ shapes: edges });
    return meshOf(occt, await occt.operations.revolve({ shape: await face.createFaceFromWire({ shape: outline, planar: true }), angle: 360, direction: [0, 1, 0] }));
}

async function ring(occt: Occt): Promise<KernelMesh> {
    const circle = await occt.shapes.wire.createCircleWire({ radius: 7, center: [0, 8.4, 0], direction: [0, 0, 1] });
    return meshOf(occt, await occt.operations.pipeWireCylindrical({ shape: circle, radius: 1.4 }));
}

async function cover(occt: Occt): Promise<KernelMesh> {
    const [thick, height, deep] = BOOK;
    const [half, spine] = [thick / 2, 0.9];
    const { wire, edge, face } = occt.shapes;
    const outline = await wire.combineEdgesAndWiresIntoAWire({ shapes: await Promise.all([
        edge.arcThroughThreePoints({ start: [-half, 0, spine], middle: [0, 0, 0], end: [half, 0, spine] }),
        wire.createPolylineWire({ points: [[half, 0, spine], [half, 0, deep], [half - BOARD, 0, deep], [half - BOARD, 0, spine + BOARD]] }),
        edge.arcThroughThreePoints({ start: [half - BOARD, 0, spine + BOARD], middle: [0, 0, BOARD], end: [BOARD - half, 0, spine + BOARD] }),
        wire.createPolylineWire({ points: [[BOARD - half, 0, spine + BOARD], [BOARD - half, 0, deep], [-half, 0, deep], [-half, 0, spine]] }),
    ]) });
    const profile = await face.createFaceFromWire({ shape: outline, planar: true });
    return meshOf(occt, await occt.operations.extrude({ shape: profile, direction: [0, height, 0] }));
}

async function pages(occt: Occt): Promise<KernelMesh> {
    const [thick, height, deep] = BOOK;
    return meshOf(occt, await occt.shapes.solid.createBox({
        width: thick - 2 * BOARD, height: height - 2 * PAGES_BACK, length: deep - 1.2 - PAGES_BACK, center: [0, height / 2, (deep + 1.2 - PAGES_BACK) / 2],
    }));
}

async function stems(occt: Occt): Promise<KernelMesh> {
    const branches = await Promise.all(BRANCHES.map(async (points, index) => {
        const path = await occt.shapes.wire.interpolatePoints({ points: [...points], periodic: false, tolerance: 1e-4 });
        return occt.operations.pipeWireCylindrical({ shape: path, radius: index === 0 ? 0.42 : 0.3 });
    }));
    return meshOf(occt, await occt.shapes.compound.makeCompound({ shapes: branches }));
}

async function leaf(occt: Occt): Promise<KernelMesh> {
    const { edge, wire, face } = occt.shapes;
    const outline = await wire.combineEdgesAndWiresIntoAWire({ shapes: await Promise.all([
        edge.arcThroughThreePoints({ start: [0, 0, 0], middle: [0.28, 0.5, 0], end: [0, 1, 0] }),
        edge.arcThroughThreePoints({ start: [0, 1, 0], middle: [-0.28, 0.5, 0], end: [0, 0, 0] }),
    ]) });
    return meshOf(occt, await face.createFaceFromWire({ shape: outline, planar: true }));
}

export async function buildThings(occt: Occt): Promise<ThingShapes> {
    const [coverMesh, pagesMesh, stemsMesh, leafMesh, floor, bottle, moon, bowl, gourd, cup, ringMesh] = await Promise.all([
        cover(occt), pages(occt), stems(occt), leaf(occt), turned(occt, "floor"), turned(occt, "bottle"), turned(occt, "moon"), turned(occt, "bowl"), turned(occt, "gourd"), turned(occt, "cup"), ring(occt),
    ]);
    return { cover: coverMesh, pages: pagesMesh, stems: stemsMesh, leaf: leafMesh, pots: { floor, bottle, moon, bowl, gourd, cup, ring: ringMesh } };
}
