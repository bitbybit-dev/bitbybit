import { describe, it, expect, beforeAll } from "vitest";
import initOpenCascade from "@bitbybit-dev/occt/bitbybit-dev-occt/bitbybit-dev-occt";
import { initializationComplete, onMessageInput } from "./occ-worker";

type Ref = { type: string; hash: number };
type Piece = { seeds: number[]; walls: number[] };
type Cell = { seed: number; state: string; area?: number; volume?: number; placement?: string; pieces: number[]; hole?: { fate: string; area?: number } };
type Reported = { shape: Ref; report: { cells: Cell[]; pieces: Piece[]; booleans: number } };

const call = <R>(functionName: string, inputs: Record<string, unknown>): Promise<R> => new Promise<R>((resolve, reject) => {
    onMessageInput({ action: { functionName, inputs: { ...inputs } }, uid: functionName }, message => {
        if (message === "busy") {
            return;
        }
        const data = message as { result: R; error?: string };
        if (data.error) {
            reject(new Error(data.error));
        } else {
            resolve(data.result);
        }
    });
});

const SEEDS = [[-20, 0, -10], [15, 0, 12], [25, 0, -18], [-5, 0, 20]];

describe("voronoi cells, through the worker", () => {
    beforeAll(async () => {
        initializationComplete(await initOpenCascade(), undefined, true);
    }, 120_000);

    const rectangle = (): Promise<Ref> => call<Ref>("shapes.face.createRectangleFace", { width: 100, length: 60, center: [0, 0, 0], direction: [0, 1, 0] });

    it("should hand the cells back as a reference whose faces tile the face, and the report whole", async () => {
        // Arrange
        const face = await rectangle();

        // Act
        const { shape, report } = await call<Reported>("patterns.voronoi.cells2dWithReport", { face, seeds: SEEDS });

        // Assert
        const faces = await call<Ref[]>("shapes.face.getFaces", { shape });
        const areas = await call<number[]>("shapes.face.getFacesAreas", { shapes: faces });
        expect(shape.type).toBe("occ-shape");
        expect(report.cells.map(cell => [cell.seed, cell.state, cell.placement])).toEqual(SEEDS.map((_, index) => [index, "built", "inside"]));
        expect(report.cells.map(cell => cell.area)).toEqual(areas.map(area => expect.closeTo(area, 9)));
        expect(areas.reduce((total, area) => total + area, 0)).toBeCloseTo(6000, 8);
    });

    it("should hand a perforated face back as one reference, its holes as the report made them", async () => {
        // Arrange
        const face = await rectangle();

        // Act
        const { shape, report } = await call<Reported>("patterns.voronoi.perforateWithReport", { face, seeds: SEEDS, scale: 0.5 });

        // Assert
        const area = await call<number>("shapes.face.getFaceArea", { shape });
        const holes = report.cells.map(cell => cell.hole?.area ?? 0);
        expect(report.cells.map(cell => cell.hole?.fate)).toEqual(["made", "made", "made", "made"]);
        expect(area).toBeCloseTo(6000 - holes.reduce((total, hole) => total + hole, 0), 8);
    });

    it("should carry an affector's shape through the worker into the field and the seeds, as a reference inside a list", async () => {
        // Arrange
        const face = await rectangle();
        const corner = await call<Ref>("shapes.vertex.vertexFromXYZ", { x: -50, y: 0, z: -30 });
        const affector = await call<{ shape: Ref; radius: number }>("patterns.voronoi.affector", { shape: corner, radius: 40 });

        // Act
        const values = await call<number[]>("patterns.voronoi.field", { points: [[-50, 0, -30], [-30, 0, -30], [50, 0, 30]], affectors: [affector] });
        const seeds = await call<number[][]>("patterns.voronoi.seeds2d", { face, method: "poisson", maxSpacing: 12, minSpacing: 4, affectors: [affector], seed: 5 });

        // Assert
        expect(affector.shape.type).toBe("occ-shape");
        expect(values).toEqual([1, expect.closeTo(0.5, 12), 0]);
        expect(seeds.filter(seed => seed[0]! < 0 && seed[2]! < 0).length).toBeGreaterThan(seeds.filter(seed => seed[0]! > 0 && seed[2]! > 0).length);
    });

    it("should reject with the kernel's own refusal, named for the method called", async () => {
        // Arrange
        const face = await rectangle();

        // Act
        const refused = call<Ref>("patterns.voronoi.cells2d", { face, seeds: [...SEEDS, [500, 0, 0]] });

        // Assert
        await expect(refused).rejects.toThrow("patterns.voronoi.cells2d: seed 4 lies outside the face");
    });
});
