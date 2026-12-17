import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { surfaceFormOf } from "./forms";
import { compiledSurfaceMap, evaluatedSurfaceMap } from "./maps";
import { surfaceNormalAt, surfacePointAt, surfaceWithMovedPoles } from "./surface-operations";
import { expectNear, PERIODIC_CYLINDER, spread } from "./__test__/nurbs-samples";

type Surface = Inputs.Base.NurbsSurface;

const SAMPLES = 9;
const BICUBIC: Surface = {
    degreeU: 3,
    degreeV: 3,
    poles: Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (__, j): Inputs.Base.Point3 => [i, j, Math.sin(i) * Math.cos(j)])),
    weights: Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (__, j) => 1 + ((i + j) % 3) * 0.25)),
    knotsU: [0, 1, 2, 3, 4, 5, 6],
    multiplicitiesU: [4, 1, 1, 1, 1, 1, 4],
    knotsV: [0, 1, 2, 3, 4, 5, 6],
    multiplicitiesV: [4, 1, 1, 1, 1, 1, 4],
};

const compiled = (surface: Surface, samplesU: number, samplesV: number): Inputs.Base.NurbsSurfaceMap => compiledSurfaceMap(surfaceFormOf(surface), [surface.poles.length, surface.poles[0]!.length], samplesU, samplesV);

const sampleAt = (values: Float32Array | Float64Array, sample: number, offset = 0): number[] => [...values.subarray(offset + sample * 3, offset + sample * 3 + 3)];

describe("compiled surface maps", () => {
    it("should give the points and unit normals of the surface on an even grid over its domain", () => {
        // Arrange
        const map = compiled(BICUBIC, SAMPLES, SAMPLES - 2);

        // Act
        const output = evaluatedSurfaceMap(map, BICUBIC.poles.flat(2), new Float64Array(SAMPLES * (SAMPLES - 2) * 6));

        // Assert
        const normals = SAMPLES * (SAMPLES - 2) * 3;
        spread([0, 6], SAMPLES - 1).forEach((u, i) => spread([0, 6], SAMPLES - 3).forEach((v, j) => {
            const sample = i * (SAMPLES - 2) + j;
            expectNear(sampleAt(output, sample), surfacePointAt(BICUBIC, u, v), 1e-13);
            expectNear(sampleAt(output, sample, normals), surfaceNormalAt(BICUBIC, u, v), 1e-12);
        }));
    });

    it("should sample the parameters given as well as the even grid, list every sampled parameter in order and agree with the surface there", () => {
        // Arrange
        const form = surfaceFormOf(BICUBIC);

        // Act
        const map = compiledSurfaceMap(form, [9, 9], 3, 2, [1.25, 3, 4.5], [0.5]);
        const output = evaluatedSurfaceMap(map, BICUBIC.poles.flat(2), new Float64Array(map.samplesU * map.samplesV * 6));

        // Assert
        expect(map.parametersU).toEqual([0, 1.25, 3, 4.5, 6]);
        expect(map.parametersV).toEqual([0, 0.5, 6]);
        expect([map.samplesU, map.samplesV]).toEqual([5, 3]);
        expect(map.triangles).toHaveLength(2 * 4 * 2 * 3);
        map.parametersU.forEach((u, i) => map.parametersV.forEach((v, j) => expectNear(sampleAt(output, i * 3 + j), surfacePointAt(BICUBIC, u, v), 1e-13)));
    });

    it("should follow control points that moved, the weights staying as compiled", () => {
        // Arrange
        const map = compiled(BICUBIC, SAMPLES, SAMPLES);
        const moved = surfaceWithMovedPoles(BICUBIC, { poleIndexes: [[4, 4], [2, 7]], translations: [[0, 0, 3], [1, -1, 2]], refuseLocked: false });

        // Act
        const output = evaluatedSurfaceMap(map, moved.poles.flat(2), new Float32Array(SAMPLES * SAMPLES * 6));

        // Assert
        spread([0, 6], SAMPLES - 1).forEach((u, i) => spread([0, 6], SAMPLES - 1).forEach((v, j) => expectNear(sampleAt(output, i * SAMPLES + j), surfacePointAt(moved, u, v), 1e-5)));
    });

    it("should name only the surface's own control points when it closes on itself", () => {
        // Arrange
        const map = compiled(PERIODIC_CYLINDER, 17, 3);

        // Act
        const output = evaluatedSurfaceMap(map, PERIODIC_CYLINDER.poles.flat(2), new Float64Array(17 * 3 * 6));

        // Assert
        expect([map.poleCountU, map.poleCountV]).toEqual([8, 2]);
        expect(Math.max(...map.indices)).toBe(15);
        spread([0, 4], 16).forEach((u, i) => expectNear(sampleAt(output, i * 3 + 1), surfacePointAt(PERIODIC_CYLINDER, u, 0.5), 1e-14));
    });

    it("should write into the array it is given and return it, a zero normal where the surface has none", () => {
        // Arrange
        const line: Surface = { degreeU: 1, degreeV: 1, poles: [[[0, 0, 0], [1, 0, 0]], [[2, 0, 0], [3, 0, 0]]], knotsU: [0, 1], multiplicitiesU: [2, 2], knotsV: [0, 1], multiplicitiesV: [2, 2] };
        const map = compiled(line, 2, 2);
        const output = new Float32Array(24);

        // Act
        const returned = evaluatedSurfaceMap(map, line.poles.flat(2), output);

        // Assert
        expect(returned).toBe(output);
        expect([...output.subarray(12)]).toEqual(new Array<number>(12).fill(0));
    });

    it("should give a unit normal where a corner collapses, as the surface's own normal does", () => {
        // Arrange
        const collapsed: Surface = { degreeU: 1, degreeV: 1, poles: [[[0, 0, 0], [0, 0, 0]], [[1, 0, 0], [1, 1, 0]]], knotsU: [0, 1], multiplicitiesU: [2, 2], knotsV: [0, 1], multiplicitiesV: [2, 2] };
        const map = compiled(collapsed, 2, 2);

        // Act
        const output = evaluatedSurfaceMap(map, collapsed.poles.flat(2), new Float64Array(24));

        // Assert
        expectNear(sampleAt(output, 0, 12), surfaceNormalAt(collapsed, 0, 0), 1e-12);
        expectNear(sampleAt(output, 1, 12), surfaceNormalAt(collapsed, 0, 1), 1e-12);
        expectNear(sampleAt(output, 0, 12), [0, 0, 1], 1e-12);
    });

    it("should give two triangles per grid cell, covering it, each facing the way the normal at its first corner points", () => {
        // Arrange
        const map = compiled(BICUBIC, 4, 5);
        const output = evaluatedSurfaceMap(map, BICUBIC.poles.flat(2), new Float64Array(4 * 5 * 6));

        // Act
        const triangles = Array.from({ length: map.triangles.length / 3 }, (_, at) => map.triangles.slice(at * 3, at * 3 + 3));

        // Assert
        expect(triangles).toHaveLength(2 * 3 * 4);
        const cells = new Map<number, Set<number>>();
        triangles.forEach((corners) => {
            const rows = corners.map((index) => Math.floor(index / 5));
            const columns = corners.map((index) => index % 5);
            const cell = Math.min(...rows) * 4 + Math.min(...columns);
            expect(Math.max(...rows) - Math.min(...rows)).toBe(1);
            expect(Math.max(...columns) - Math.min(...columns)).toBe(1);
            cells.set(cell, new Set([...(cells.get(cell) ?? []), ...corners]));
            const [a, b, c] = corners.map((index) => sampleAt(output, index));
            const ab = b!.map((value, axis) => value - a![axis]!);
            const ac = c!.map((value, axis) => value - a![axis]!);
            const facing = [ab[1]! * ac[2]! - ab[2]! * ac[1]!, ab[2]! * ac[0]! - ab[0]! * ac[2]!, ab[0]! * ac[1]! - ab[1]! * ac[0]!];
            const normal = sampleAt(output, corners[0]!, 4 * 5 * 3);
            expect(facing[0]! * normal[0]! + facing[1]! * normal[1]! + facing[2]! * normal[2]!).toBeGreaterThan(0);
        });
        expect(cells.size).toBe(3 * 4);
        [...cells.values()].forEach((corners) => expect(corners.size).toBe(4));
    });

    it("should evaluate a 64 by 64 grid of a 9 by 9 bicubic under a ceiling only a slower kind of algorithm would cross", () => {
        // Arrange
        const map = compiled(BICUBIC, 64, 64);
        const poles = Float64Array.from(BICUBIC.poles.flat(2));
        const output = new Float32Array(64 * 64 * 6);
        const runs = 50;

        // Act
        const start = performance.now();
        for (let run = 0; run < runs; run++) {
            evaluatedSurfaceMap(map, poles, output);
        }
        const perRun = (performance.now() - start) / runs;

        // Assert
        expect(perRun).toBeLessThan(60);
    });
});
