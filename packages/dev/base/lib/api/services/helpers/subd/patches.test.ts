import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { dot3, length3, subtract3 } from "../geometry/vectors";
import { surfaceNormalAt, surfacePointAt } from "../nurbs/surface-operations";
import { bottleCage, creasedEverywhere, expectNear, gridCage, unitCube } from "./__test__/subd-samples";
import { subdPointsAt } from "./address";
import { subdFromRings } from "./create";
import { subdLimitPoints } from "./limit";
import { subdNurbsPatches } from "./patches";
import type { SubdCage } from "./subd-types";

type Point3 = Inputs.Base.Point3;
type Side = Inputs.Base.NurbsSeam["side"];

const SIDE_SAMPLES = [0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95];
const GRID_STEPS = [0, 0.25, 0.5, 0.75, 1];

const onSide = (side: Side, t: number): [number, number] => {
    const places: Record<Side, [number, number]> = { vStart: [t, 0], uEnd: [1, t], vEnd: [1 - t, 1], uStart: [0, 1 - t] };
    return places[side];
};

const prismCage = (corners: number, wobble = 0): SubdCage => {
    const ring = (height: number): Point3[] => Array.from({ length: corners }, (_, at) => {
        const radius = 1 + wobble * Math.sin(1.7 * at + height);
        const angle = (2 * Math.PI * at) / corners + wobble * Math.cos(2.3 * at);
        return [radius * Math.cos(angle), height + wobble * Math.sin(3.1 * at), radius * Math.sin(angle)];
    });
    return subdFromRings([ring(0), ring(1)], true, true);
};

const fanCage = (sectors: number): SubdCage => {
    const points: Point3[] = [[0, 0, 0.2]];
    for (let at = 0; at < sectors; at++) {
        const angle = (2 * Math.PI * at) / sectors + 0.3 * Math.cos(2.3 * at);
        const radius = 1 + 0.3 * Math.sin(1.7 * at);
        const between = angle + Math.PI / sectors;
        points.push([radius * Math.cos(angle), radius * Math.sin(angle), 0.4 * Math.sin(3.1 * at)], [2 * Math.cos(between), 2 * Math.sin(between), 0.3 * Math.cos(1.3 * at)]);
    }
    return { points, faces: Array.from({ length: sectors }, (_, at) => [0, 1 + 2 * at, 2 + 2 * at, 1 + 2 * ((at + 1) % sectors)]) };
};

const worstSeamGaps = (patches: Inputs.Base.SubdPatches): [number, number] => {
    let gap = 0;
    let turn = 0;
    patches.seams.forEach((seam) => SIDE_SAMPLES.forEach((t) => {
        const [u, v] = onSide(seam.side, t);
        const [otherU, otherV] = onSide(seam.otherSide, 1 - t);
        const first = patches.patches[seam.patch]!;
        const second = patches.patches[seam.otherPatch]!;
        gap = Math.max(gap, length3(subtract3(surfacePointAt(first, u, v), surfacePointAt(second, otherU, otherV))));
        turn = Math.max(turn, 1 - dot3(surfaceNormalAt(first, u, v), surfaceNormalAt(second, otherU, otherV)));
    }));
    return [gap, turn];
};

const FINE_STEPS = Array.from({ length: 17 }, (_, at) => at / 16);

const farthestFromLimit = (cage: SubdCage, continuity: string, levels: number | undefined): number => {
    const result = subdNurbsPatches(cage, continuity, levels);
    const addresses = result.quadIds.flatMap((face) => FINE_STEPS.flatMap((u) => FINE_STEPS.map((v) => ({ face, u, v }))));
    const limit = subdPointsAt(cage, addresses, 6);
    return Math.max(...addresses.map((address, at) => length3(subtract3(surfacePointAt(result.patches[result.quadIds.indexOf(address.face)]!, address.u, address.v), limit[at]!))));
};

const gridAddresses = (patches: Inputs.Base.SubdPatches): Inputs.Base.SurfaceAddress[] => patches.quadIds.flatMap((face) => GRID_STEPS.flatMap((u) => GRID_STEPS.map((v) => ({ face, u, v }))));

const gridPoints = (patches: Inputs.Base.SubdPatches): Point3[] => patches.patches.flatMap((patch) => GRID_STEPS.flatMap((u) => GRID_STEPS.map((v) => surfacePointAt(patch, u, v))));

describe("subdNurbsPatches", () => {
    it("should follow the limit surface exactly where every point is regular, in both continuities", () => {
        // Arrange
        const cage = gridCage(5);

        // Act
        const position = subdNurbsPatches(cage, "position", undefined);
        const tangent = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const limit = subdPointsAt(cage, gridAddresses(position), 4);
        expectNear(gridPoints(position).flat(), limit.flat(), 1e-12);
        expectNear(gridPoints(tangent).flat(), limit.flat(), 1e-12);
    });

    it("should make one patch per face, name it by the face, and seam every inside edge once", () => {
        // Arrange
        const cage = gridCage(3);

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        expect(result.patches).toHaveLength(9);
        expect(result.faceIds).toStrictEqual(["f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8"]);
        expect(result.quadIds).toStrictEqual(result.faceIds);
        expect(result.seams).toHaveLength(12);
    });

    it("should put each patch corner at the limit point of its cage corner", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const result = subdNurbsPatches(cage, "position", undefined);

        // Assert
        const limits = subdLimitPoints(cage, 1);
        cage.faces.forEach((face, at) => {
            const patch = result.patches[at]!;
            const corners = [surfacePointAt(patch, 0, 0), surfacePointAt(patch, 1, 0), surfacePointAt(patch, 1, 1), surfacePointAt(patch, 0, 1)];
            corners.forEach((corner, slot) => expectNear(corner, limits[face[slot]!]!, 1e-12));
        });
    });

    it.each([[3, 0], [5, 0], [6, 0], [8, 0], [4, 0.3], [6, 0.3], [8, 0.3]])("should meet in position and in tangent around points where %i faces meet, wobbled by %d", (corners, wobble) => {
        // Arrange
        const cage = prismCage(corners, wobble);

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const [gap, turn] = worstSeamGaps(result);
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it.each([3, 5, 6, 8])("should meet in tangent around an uneven cage point where %i faces meet", (sectors) => {
        // Arrange
        const cage = fanCage(sectors);

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const [gap, turn] = worstSeamGaps(result);
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeLessThan(1e-12);
    });

    it.each([3, 5, 6, 8])("should stay about as close to the limit surface in tangent as in position, and closer with more levels, where %i faces meet", (sectors) => {
        // Arrange
        const cage = fanCage(sectors);

        // Act
        const position = farthestFromLimit(cage, "position", undefined);
        const tangent = farthestFromLimit(cage, "tangent", undefined);
        const finer = farthestFromLimit(cage, "tangent", 3);

        // Assert
        expect(tangent).toBeLessThan(1.25 * position);
        expect(tangent).toBeLessThan(0.05);
        expect(finer).toBeLessThan(0.7 * tangent);
    });

    it("should meet in position but not in tangent around a cube's corners when position is asked for", () => {
        // Arrange
        const cage = unitCube();

        // Act
        const result = subdNurbsPatches(cage, "position", undefined);

        // Assert
        const [gap, turn] = worstSeamGaps(result);
        expect(gap).toBeLessThan(1e-12);
        expect(turn).toBeGreaterThan(1e-6);
    });

    it("should name corner quads when a face is not four-sided", () => {
        // Arrange
        const cage = prismCage(5);

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const expectedFaces = cage.faces.flatMap((face, at) => face.map(() => `f${at}`));
        const expectedQuads = cage.faces.flatMap((face, at) => face.map((_, corner) => `f${at}.${corner}`));
        expect(result.patches).toHaveLength(5 * 4 + 5 * 2);
        expect(result.faceIds).toStrictEqual(expectedFaces);
        expect(result.quadIds).toStrictEqual(expectedQuads);
    });

    it("should keep a bottle with softened creases and eight-sided caps closed and tangent-continuous", () => {
        // Arrange
        const cage = bottleCage();

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const [gap, turn] = worstSeamGaps(result);
        expect(gap).toBeLessThan(1e-9);
        expect(turn).toBeLessThan(1e-12);
        expect(result.patches[0]!.knotsU).toStrictEqual([0, 0.25, 0.5, 0.75, 1]);
    });

    it("should match the limit surface of a fully creased cube on every face", () => {
        // Arrange
        const cube = unitCube();
        const cage = { ...cube, creases: creasedEverywhere(cube, 10) };

        // Act
        const result = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        expectNear(gridPoints(result).flat(), subdPointsAt(cage, gridAddresses(result), 4).flat(), 1e-12);
    });

    it("should refuse curvature, naming the continuity", () => {
        // Act
        const refused = (): unknown => subdNurbsPatches(unitCube(), "curvature", undefined);

        // Assert
        expect(refused).toThrow(expect.objectContaining({ property: "continuity", message: "`continuity` is curvature; patches made from a cage meet in position or in tangent, so choose one of those." }));
    });

    it("should refuse fewer levels than the continuity needs, saying the continuity needs them", () => {
        // Act
        const refused = (): unknown => subdNurbsPatches(unitCube(), "tangent", 1);

        // Assert
        expect(refused).toThrow(expect.objectContaining({ property: "levels", message: "`levels` is 1, fewer than this cage needs: tangent continuity needs 2. Leave it out for the least." }));
    });

    it("should refuse fewer levels than the sharpest crease needs, saying the crease needs them", () => {
        // Arrange
        const cage = { ...gridCage(2), creases: [{ a: "p3", b: "p4", sharpness: 3 }] };

        // Act
        const refused = (): unknown => subdNurbsPatches(cage, "position", 2);

        // Assert
        expect(refused).toThrow(expect.objectContaining({ property: "levels", message: "`levels` is 2, fewer than this cage needs: its sharpest crease, of sharpness 3, needs 3. Leave it out for the least." }));
    });

    it("should refuse a crease too sharp to follow and too soft to stay sharp, at the cage", () => {
        // Arrange
        const cube = unitCube();
        const cage = { ...cube, creases: creasedEverywhere(cube, 7) };

        // Act
        const refused = (): unknown => subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        expect(refused).toThrow(expect.objectContaining({ property: "cage", message: "The cage's sharpest crease has a sharpness of 7; patches follow creases with a sharpness of at most 5, or of 10 and more, which stay sharp." }));
    });

    it.each([6, 2.5])("should refuse %d levels, which are more than five or not whole", (levels) => {
        // Act
        const refused = (): unknown => subdNurbsPatches(unitCube(), "tangent", levels);

        // Assert
        expect(refused).toThrow(expect.objectContaining({ property: "levels" }));
    });

    it("should refuse a cage that would make more control points than are made at once, naming its patches", () => {
        // Act
        const refused = (): unknown => subdNurbsPatches(gridCage(28), "tangent", 5);

        // Assert
        expect(refused).toThrow(expect.objectContaining({ property: "cage", message: "This cage makes 784 patches of about 1369 control points each; at most 1048576 control points are made, so use fewer faces or fewer levels." }));
    });

    it("should subdivide a cage with faces of other than four sides once more than its levels, and one level fewer for position", () => {
        // Arrange
        const cage = prismCage(5);

        // Act
        const position = subdNurbsPatches(cage, "position", undefined);
        const tangent = subdNurbsPatches(cage, "tangent", undefined);
        const given = subdNurbsPatches(cage, "position", 2);

        // Assert
        expect(position.patches[0]!.knotsU).toStrictEqual([0, 0.5, 1]);
        expect(tangent.patches[0]!.knotsU).toStrictEqual([0, 0.25, 0.5, 0.75, 1]);
        expect(given.patches[0]!.knotsU).toStrictEqual([0, 0.25, 0.5, 0.75, 1]);
    });

    it.each(["position", "tangent"])("should put each patch of a cage with faces of other than four sides where its corner quad's limit surface is, closer with more levels, in %s", (continuity) => {
        // Arrange
        const cage = prismCage(5, 0.3);

        // Act
        const least = farthestFromLimit(cage, continuity, 2);
        const finer = farthestFromLimit(cage, continuity, 3);

        // Assert
        expect(least).toBeLessThan(0.05);
        expect(finer).toBeLessThan(0.7 * least);
    });

    it("should still meet in position where a border point has three faces and where a crease ends, which tangent does not smooth", () => {
        // Arrange
        const grid = gridCage(3);
        const plate: SubdCage = { points: grid.points.slice(0, 15), faces: grid.faces.slice(0, 8) };
        const dart: SubdCage = { ...gridCage(4), creases: [{ a: "p7", b: "p12", sharpness: 10 }] };

        // Act
        const gaps = [plate, dart].map((cage) => worstSeamGaps(subdNurbsPatches(cage, "tangent", undefined))[0]);

        // Assert
        expect(gaps[0]).toBeLessThan(1e-12);
        expect(gaps[1]).toBeLessThan(1e-12);
    });

    it("should leave the cage it was given unchanged", () => {
        // Arrange
        const cage = prismCage(6);
        const before = structuredClone(cage);

        // Act
        subdNurbsPatches(cage, "tangent", 3);

        // Assert
        expect(cage).toStrictEqual(before);
    });
});
