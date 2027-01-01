import type { Board, BuiltBoard, FrontId, KernelMesh, Occt, Point, ShelfShape } from "./shelf-types";

const EDGE_ROUNDING = 0.15;
const RIB = 1.7;
const RIB_DEPTH = 0.7;
const PRECISION = 0.02;
const MOST_KEPT = 300;

async function flutedDoor(occt: Occt, [width, height, depth]: Point): Promise<ShelfShape> {
    const count = Math.round(width / RIB);
    const rib = width / count;
    const [left, front, back, bottom] = [-width / 2, RIB_DEPTH - depth / 2, depth / 2, -height / 2];
    const ribs = Array.from({ length: count }, (_, index) => occt.shapes.edge.arcThroughThreePoints({
        start: [left + index * rib, bottom, front],
        middle: [left + (index + 0.5) * rib, bottom, front - RIB_DEPTH],
        end: [left + (index + 1) * rib, bottom, front],
    }));
    const behind = occt.shapes.wire.createPolylineWire({ points: [[width / 2, bottom, front], [width / 2, bottom, back], [left, bottom, back], [left, bottom, front]] });
    const outline = await occt.shapes.wire.combineEdgesAndWiresIntoAWire({ shapes: await Promise.all([...ribs, behind]) });
    const profile = await occt.shapes.face.createFaceFromWire({ shape: outline, planar: true });
    return occt.operations.extrude({ shape: profile, direction: [0, height, 0] });
}

async function board(occt: Occt, [width, height, length]: Point): Promise<ShelfShape> {
    const block = await occt.shapes.solid.createBox({ width, height, length, center: [0, 0, 0] });
    return occt.fillets.filletEdges({ shape: block, radius: EDGE_ROUNDING });
}

function shapeOf(occt: Occt, { kind, size }: Board, front: FrontId): Promise<ShelfShape> {
    return kind === "door" && front === "fluted" ? flutedDoor(occt, size) : board(occt, size);
}

export class ShelfBuilder {
    private readonly occt: Occt;
    private readonly meshes = new Map<string, Promise<KernelMesh>>();

    constructor(occt: Occt) {
        this.occt = occt;
    }

    async build(boards: readonly Board[], front: FrontId): Promise<BuiltBoard[]> {
        if (this.meshes.size > MOST_KEPT) {
            this.meshes.clear();
            await this.occt.cleanAllCache();
        }
        return Promise.all(boards.map(async (each) => ({ ...each, mesh: await this.meshOf(each, front) })));
    }

    async wholeShelf(boards: readonly Board[], front: FrontId): Promise<ShelfShape> {
        const shapes = await Promise.all(boards.map(async (each) => this.occt.transforms.translate({ shape: await shapeOf(this.occt, each, front), translation: each.center })));
        return this.occt.shapes.compound.makeCompound({ shapes });
    }

    private meshOf(each: Board, front: FrontId): Promise<KernelMesh> {
        const key = `${each.kind === "door" ? front : ""} ${each.size.map((length) => length.toFixed(2)).join(" ")}`;
        const known = this.meshes.get(key);
        if (known) {
            return known;
        }
        const made = shapeOf(this.occt, each, front).then((shape) => this.occt.shapeToMesh({ shape, precision: PRECISION }));
        this.meshes.set(key, made);
        made.catch(() => { this.meshes.delete(key); });
        return made;
    }
}
