import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { borderFanCage, fanCage, farthestFromLimitSurface, prismCage, seamGaps, seamsAt, sharpSeamsOf, smoothSeamsOf } from "./__test__/patch-seams";
import { subdCages } from "./__test__/subd-arbitraries";
import { gridCage, RUNS, SEED } from "./__test__/subd-samples";
import { checkedCage } from "./cage";
import { cornerSmoothingsOf } from "./patch-sectors";
import { subdNurbsPatches } from "./patches";
import { subdSubdivideCage } from "./subdivided-cage";
import type { SubdCage } from "./subd-types";

const STAYS_SHARP = 10;
const NEAR_LIMIT_SURFACE = 0.015;
const KINKED = 1e-3;

const quadCages = subdCages.filter((cage) => cage.faces.every((face) => face.length === 4));

const smoothSeamGaps = (cage: SubdCage): [number, number] => {
    const result = subdNurbsPatches(cage, "tangent", undefined);
    return seamGaps(result, smoothSeamsOf(cage, result.seams));
};

const creasedFan = (sectors: number, spokes: readonly number[]): SubdCage => ({ ...fanCage(sectors), creases: spokes.map((spoke) => ({ a: "p0", b: `p${1 + 2 * spoke}`, sharpness: STAYS_SHARP })) });

const triangleFan: SubdCage = {
    points: [[0, 0, 0.2], [1, 0, 0], [0.7, 0.8, 0.3], [-0.2, 1.1, -0.1], [-1, 0.1, 0.2], [1.8, 1, 0.1], [-1.6, 1.2, 0]],
    faces: [[0, 1, 2], [0, 2, 3], [0, 3, 4], [1, 5, 2], [4, 3, 6]],
};

const SPLIT_POINT = 5;

const splitEdgeCage: SubdCage = {
    points: [[0, 0, 0], [1, 0, 0.1], [2, 0, 0], [2, 1, 0.2], [1, 1, 0.3], [0.5, 1, 0.5], [0, 1, 0], [1, 2, 0.1], [0, 2, 0], [2, 2, 0.1]],
    faces: [[0, 1, 4, 5, 6], [1, 2, 3, 4], [6, 5, 4, 7, 8], [4, 3, 9, 7]],
};

const seamsRoundThreeCreases = (sharpness: number): [number, number] => {
    const cage: SubdCage = { ...fanCage(7), creases: [1, 3, 5].map((spoke) => ({ a: "p0", b: `p${spoke}`, sharpness })) };
    const result = subdNurbsPatches(cage, "tangent", undefined);
    const sharp = new Set(sharpSeamsOf(cage, result.seams));
    return seamGaps(result, seamsAt(cage, result.seams, 0).filter((seam) => !sharp.has(seam)));
};

const smoothingsAt = (cage: SubdCage, point: number, levelsLater: number): string[] => cornerSmoothingsOf(checkedCage(cage, "cage.").level, levelsLater)
    .filter(({ sectors }) => cage.faces[sectors[0]!.face]![sectors[0]!.slot] === point)
    .map((smoothing) => (smoothing.kind === "ring" ? `ring of ${smoothing.sectors.length}` : `${smoothing.endsHeld ? "held" : "free"} sector of ${smoothing.sectors.length} turning ${smoothing.angle / Math.PI} pi`));

const lShapedPlate = (): SubdCage => {
    const grid = gridCage(3);
    return { points: grid.points.slice(0, 15), faces: grid.faces.slice(0, 8) };
};

describe("subdNurbsPatches where creases and borders meet", () => {
    it.each([3, 4, 5])("should meet in tangent across every smooth seam round a border point where %i faces meet", (faces) => {
        // Arrange
        const cage = borderFanCage(faces);

        // Act
        const [gap, turn] = smoothSeamGaps(cage);

        // Assert
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it("should meet in tangent round the inner border point of an L-shaped plate", () => {
        // Act
        const [gap, turn] = smoothSeamGaps(lShapedPlate());

        // Assert
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it.each([3, 4, 5, 6])("should meet in tangent round a crease that ends at a point where %i faces meet", (sectors) => {
        // Arrange
        const cage = creasedFan(sectors, [0]);

        // Act
        const [gap, turn] = smoothSeamGaps(cage);

        // Assert
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it("should meet in tangent round both ends of a crease that ends inside a grid", () => {
        // Arrange
        const cage: SubdCage = { ...gridCage(4), creases: [{ a: "p7", b: "p12", sharpness: STAYS_SHARP }] };

        // Act
        const [gap, turn] = smoothSeamGaps(cage);

        // Assert
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it.each([[4, 1], [5, 1], [5, 2], [6, 2], [6, 3], [7, 3]])("should meet in tangent on both sides of a crease through a point where %i faces meet, %i of them on one side", (sectors, side) => {
        // Arrange
        const cage = creasedFan(sectors, [0, side]);

        // Act
        const [gap, turn] = smoothSeamGaps(cage);

        // Assert
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it("should meet in tangent across every smooth seam of a cage of triangles with a border", () => {
        // Arrange
        const quads = subdSubdivideCage(triangleFan, 1);

        // Act
        const result = subdNurbsPatches(triangleFan, "tangent", undefined);

        // Assert
        const [gap, turn] = seamGaps(result, smoothSeamsOf(quads, result.seams));
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it("should meet in tangent across every smooth seam of a five-sided prism with a crease ending at two of its points", () => {
        // Arrange
        const cage: SubdCage = { ...prismCage(5, 0.3), creases: [{ a: "p0", b: "p5", sharpness: STAYS_SHARP }] };
        const quads = subdSubdivideCage(cage, 1);

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const [gap, turn] = seamGaps(result, smoothSeamsOf(quads, result.seams));
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it("should keep a crease through such a point sharp, its two sides meeting along it in position only", () => {
        // Arrange
        const cage = creasedFan(5, [0, 2]);

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const [gap, turn] = seamGaps(result, sharpSeamsOf(cage, result.seams));
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeGreaterThan(1e-3);
    });

    it("should leave the faces next to a point the cage holds as a corner only touching", () => {
        // Arrange
        const cage: SubdCage = { ...fanCage(5), corners: ["p0"] };

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const [gap, turn] = seamGaps(result, seamsAt(cage, result.seams, 0));
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeGreaterThan(KINKED);
    });

    it("should leave the faces round a point where three creases that stay sharp meet only touching", () => {
        // Act
        const [gap, turn] = seamsRoundThreeCreases(STAYS_SHARP);

        // Assert
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeGreaterThan(KINKED);
    });

    it("should make the faces round a point where three creases of sharpness 2 meet tangent, the creases having softened by the patches' level", () => {
        // Act
        const [gap, turn] = seamsRoundThreeCreases(2);

        // Assert
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it("should leave the faces round a point on only two edges only touching, and every other smooth seam tangent", () => {
        // Arrange
        const quads = subdSubdivideCage(splitEdgeCage, 1);

        // Act
        const result = subdNurbsPatches(splitEdgeCage, "tangent", undefined);

        // Assert
        const round = new Set(seamsAt(quads, result.seams, SPLIT_POINT));
        const [, kink] = seamGaps(result, [...round]);
        const [gap, turn] = seamGaps(result, smoothSeamsOf(quads, result.seams).filter((seam) => !round.has(seam)));
        expect(kink).toBeGreaterThan(KINKED);
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it.each([
        ["a border point where four faces meet", borderFanCage(4)],
        ["a border point where five faces meet", borderFanCage(5)],
        ["the end of a crease", creasedFan(5, [0])],
        ["a crease through a point", creasedFan(5, [0, 2])],
        ["a crease through a point with four faces on one side", creasedFan(7, [0, 3])],
    ])("should stay within 0.015 of the limit surface in tangent round %s on a cage about five across, and closer with more levels", (_, cage) => {
        // Act
        const tangent = farthestFromLimitSurface(cage, "tangent", undefined);
        const finer = farthestFromLimitSurface(cage, "tangent", 3);

        // Assert
        expect(tangent).toBeLessThan(NEAR_LIMIT_SURFACE);
        expect(finer).toBeLessThan(0.5 * tangent);
    });

    it("should meet in tangent across every smooth seam of a cage of quads, away from its corners", () => {
        // Act & Assert
        fc.assert(fc.property(quadCages, (cage) => {
            const [gap, turn] = smoothSeamGaps(cage);
            expect(gap).toBeLessThan(1e-9);
            expect(turn).toBeLessThan(1e-9);
        }), { seed: SEED, numRuns: RUNS });
    });
});

describe("cornerSmoothingsOf", () => {
    it.each([
        ["an inside point where five faces meet", fanCage(5), ["ring of 5"]],
        ["a regular inside point", fanCage(4), []],
        ["a border point where four faces meet", borderFanCage(4), ["held sector of 4 turning 1 pi"]],
        ["a border point where two faces meet", borderFanCage(2), []],
        ["the end of a crease", creasedFan(5, [0]), ["free sector of 5 turning 2 pi"]],
        ["a crease through a point with three faces on each side", creasedFan(6, [0, 3]), ["held sector of 3 turning 1 pi", "held sector of 3 turning 1 pi"]],
        ["a crease through a point with two faces on one side", creasedFan(5, [0, 2]), ["held sector of 3 turning 1 pi"]],
        ["a point where three creases meet, five faces lying between two of them", creasedFan(7, [0, 1, 2]), []],
        ["a point the cage holds as a corner", { ...fanCage(5), corners: ["p0"] }, []],
        ["a crease of sharpness 2 that ends there", { ...fanCage(5), creases: [{ a: "p0", b: "p1", sharpness: 2 }] }, ["ring of 5"]],
        ["three creases of sharpness 2 that meet there", { ...fanCage(7), creases: [1, 3, 5].map((spoke) => ({ a: "p0", b: `p${spoke}`, sharpness: 2 })) }, ["ring of 7"]],
    ])("should smooth %s as its faces and sharp edges call for, two levels before the patches", (_, cage, expected) => {
        // Act
        const smoothings = smoothingsAt(cage, 0, 2);

        // Assert
        expect(smoothings).toEqual(expected);
    });

    it("should treat a crease that is still sharp one level before the patches as sharp", () => {
        // Arrange
        const cage: SubdCage = { ...fanCage(5), creases: [{ a: "p0", b: "p1", sharpness: 2 }] };

        // Act
        const smoothings = smoothingsAt(cage, 0, 1);

        // Assert
        expect(smoothings).toEqual(["free sector of 5 turning 2 pi"]);
    });

    it("should leave a point on only two edges as it is", () => {
        // Arrange
        const cage: SubdCage = {
            points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0], [1.5, 1.5, 0.8], [1, 2, 0], [2, 2, 0]],
            faces: [[0, 1, 4, 3], [1, 2, 5, 4], [4, 5, 8, 6], [4, 6, 8, 7]],
        };

        // Act
        const smoothings = smoothingsAt(cage, 6, 2);

        // Assert
        expect(smoothings).toEqual([]);
    });
});
