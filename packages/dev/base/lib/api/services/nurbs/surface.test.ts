import { describe, expect, it } from "vitest";
import * as Inputs from "../../inputs";
import { InputError } from "../../kernel-calls";
import { NurbsCurves } from "./curve";
import { NurbsSurfaces } from "./surface";
import { expectNear, PERIODIC_CYLINDER, spread } from "../helpers/nurbs/__test__/nurbs-samples";

type Point3 = Inputs.Base.Point3;
type Surface = Inputs.Base.NurbsSurface;

const surfaces = new NurbsSurfaces();
const curves = new NurbsCurves();
const continuity = Inputs.Base.surfaceContinuityEnum;

const grid = (rows: number, columns: number, height: (i: number, j: number) => number): Point3[][] => Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (__, j): Point3 => [i, j, height(i, j)]));
const SADDLE = grid(4, 4, (i, j) => ((i - 1.5) * (j - 1.5)) / 2);
const saddle = (): Surface => surfaces.create({ poles: SADDLE });

describe("nurbs.surface", () => {
    it("should make a clamped bicubic with evenly spaced knots from a control net alone", () => {
        // Act
        const surface = saddle();

        // Assert
        expect(surface).toEqual({
            degreeU: 3,
            degreeV: 3,
            poles: SADDLE,
            knotsU: [0, 1],
            multiplicitiesU: [4, 4],
            knotsV: [0, 1],
            multiplicitiesV: [4, 4],
            periodicU: false,
            periodicV: false,
        });
    });

    it("should make a surface periodic along one direction and keep the knots given along the other", () => {
        // Act
        const surface = surfaces.create({ degreeU: 2, degreeV: 1, poles: PERIODIC_CYLINDER.poles, weights: PERIODIC_CYLINDER.weights, periodicU: true, knotsV: [0, 3], multiplicitiesV: [2, 2] });

        // Assert
        expect(surface.knotsU).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
        expect(surface.knotsV).toEqual([0, 3]);
        expect(surface.weights).toEqual(PERIODIC_CYLINDER.weights);
        expect(() => surfaces.create({ poles: SADDLE, knotsU: [0, 1] })).toThrow("`knotsU` and `multiplicitiesU` come together");
        expect(() => surfaces.create({ poles: SADDLE, multiplicitiesV: [4, 4] })).toThrow("`knotsV` and `multiplicitiesV` come together");
        expect(() => surfaces.create({ poles: SADDLE, degreeV: 4 })).toThrow("`poles[0]` holds 4 control points; it needs at least 5, the degree plus one.");
        expect(() => surfaces.create({ poles: SADDLE, degreeU: 0 })).toThrow(new InputError("`degreeU` must be a whole number from 1 to 25; it is 0.", "degreeU"));
    });

    it("should find points, normals, frames and derivatives, refusing parameters that are not finite", () => {
        // Arrange
        const surface = saddle();

        // Act
        const point = surfaces.pointAt({ surface, u: 0.5, v: 0.25 });
        const origin = surfaces.pointAt({ surface });
        const normal = surfaces.normalAt({ surface, u: 0.5, v: 0.5 });
        const frame = surfaces.frameAt({ surface, u: 0.5, v: 0.5 });
        const derivatives = surfaces.derivativesAt({ surface, u: 0.5, v: 0.5 });

        // Assert
        expectNear(point, [1.5, 0.75, (0 * -0.75) / 2], 1e-15);
        expectNear(origin, [0, 0, 1.125], 1e-15);
        expectNear(normal, [0, 0, 1], 1e-15);
        expect(frame.origin).toEqual(surfaces.pointAt({ surface, u: 0.5, v: 0.5 }));
        expect(frame.normal).toEqual(normal);
        expectNear(frame.direction, [1, 0, 0], 1e-15);
        expect(derivatives.map((row) => row.length)).toEqual([3, 2, 1]);
        expectNear(derivatives[1]![1]!, [0, 0, 4.5], 1e-14);
        expect(() => surfaces.pointAt({ surface, u: Number.NaN })).toThrow(new InputError("`u` must be a finite number; it is NaN.", "u"));
        expect(() => surfaces.derivativesAt({ surface, order: -1 })).toThrow("`order` must be a whole number from 0 to 3; it is -1.");
    });

    it("should refuse a normal on a surface that is only a line", () => {
        // Arrange
        const line = surfaces.create({ degreeU: 1, degreeV: 1, poles: [[[0, 0, 0], [1, 0, 0]], [[2, 0, 0], [3, 0, 0]]] });

        // Act & Assert
        expect(() => surfaces.normalAt({ surface: line, u: 0.5, v: 0.5 })).toThrow("The surface has no normal at u 0.5 and v 0.5: around there it collapses to a line or a point.");
    });

    it("should give iso curves that lie on the surface", () => {
        // Arrange
        const surface = { ...saddle(), weights: grid(4, 4, (i, j) => 1 + (i * j) / 4).map((row) => row.map((point) => point[2])) };

        // Act
        const alongV = surfaces.isoCurve({ surface, parameter: 0.3 });
        const alongU = surfaces.isoCurve({ surface, parameter: 0.7, isoU: false });

        // Assert
        expect(alongV.weights).toHaveLength(4);
        expect(alongV.periodic).toBe(false);
        spread([0, 1], 8).forEach((t) => {
            expectNear(curves.pointAt({ curve: alongV, parameter: t }), surfaces.pointAt({ surface, u: 0.3, v: t }), 1e-14);
            expectNear(curves.pointAt({ curve: alongU, parameter: t }), surfaces.pointAt({ surface, u: t, v: 0.7 }), 1e-14);
        });
    });

    it("should give the four sides as one loop around the surface", () => {
        // Arrange
        const surface = saddle();

        // Act
        const sides = surfaces.boundaryCurves({ surface });

        // Assert
        expect(sides).toHaveLength(4);
        sides.forEach((side, at) => {
            const next = sides[(at + 1) % 4]!;
            expectNear(curves.pointAt({ curve: side, parameter: 1 }), curves.pointAt({ curve: next, parameter: 0 }), 1e-14);
        });
        expectNear(curves.pointAt({ curve: sides[0]!, parameter: 0.5 }), surfaces.pointAt({ surface, u: 0.5, v: 0 }), 1e-15);
        expectNear(curves.pointAt({ curve: sides[2]!, parameter: 0.25 }), surfaces.pointAt({ surface, u: 0.75, v: 1 }), 1e-15);
        expectNear(curves.pointAt({ curve: sides[3]!, parameter: 0.25 }), surfaces.pointAt({ surface, u: 0, v: 0.75 }), 1e-15);
    });

    it("should mesh the surface with every vertex on it and every triangle facing along the normal", () => {
        // Arrange
        const surface = saddle();

        // Act
        const mesh = surfaces.toMesh({ surface, segmentsPerSpan: 6 });

        // Assert
        expect(mesh.positions.length % 3).toBe(0);
        expect(mesh.indices.length % 3).toBe(0);
        expect(mesh.positions.length / 3).toBeGreaterThanOrEqual(24);
        for (let at = 0; at < mesh.positions.length; at += 3) {
            const [x, y, z] = [mesh.positions[at]!, mesh.positions[at + 1]!, mesh.positions[at + 2]!];
            expect(z).toBeCloseTo(((x - 1.5) * (y - 1.5)) / 2, 12);
        }
        for (let at = 0; at < mesh.indices.length; at += 3) {
            const [a, b, c] = [mesh.indices[at]!, mesh.indices[at + 1]!, mesh.indices[at + 2]!].map((index) => mesh.positions.slice(index * 3, index * 3 + 3));
            const facing = (b![0]! - a![0]!) * (c![1]! - a![1]!) - (b![1]! - a![1]!) * (c![0]! - a![0]!);
            expect(facing).toBeGreaterThan(0);
        }
        expect(() => surfaces.toMesh({ surface, segmentsPerSpan: 1001 })).toThrow("`segmentsPerSpan` must be a whole number from 1 to 1000; it is 1001.");
    });

    it("should mesh a surface that closes on itself and refuse sides cut finer than it allows", () => {
        // Arrange
        const long = surfaces.create({ degreeU: 1, degreeV: 1, poles: Array.from({ length: 2001 }, (_, i): Point3[] => [[i, 0, 0], [i, 1, 0]]) });

        // Act
        const mesh = surfaces.toMesh({ surface: PERIODIC_CYLINDER, segmentsPerSpan: 4 });

        // Assert
        for (let at = 0; at < mesh.positions.length; at += 3) {
            expect(Math.hypot(mesh.positions[at]!, mesh.positions[at + 1]!)).toBeCloseTo(1, 12);
        }
        expect(() => surfaces.toMesh({ surface: long, segmentsPerSpan: 1000 })).toThrow("`segmentsPerSpan` of 1000 asks for more than 4000000 points around the sides.");
    });

    it("should give the control net as rows and columns, closed along a periodic direction", () => {
        // Act
        const net = surfaces.controlNet({ surface: PERIODIC_CYLINDER });

        // Assert
        expect(net).toHaveLength(8 + 2);
        expect(net[0]).toEqual({ points: PERIODIC_CYLINDER.poles[0], isClosed: false });
        expect(net[8]!.points).toEqual(PERIODIC_CYLINDER.poles.map((row) => row[0]));
        expect(net[8]!.isClosed).toBe(true);
    });

    it("should give each control point its parameters in a grid shaped like the net, where the frame faces the way the surface does", () => {
        // Arrange
        const tilted = surfaces.create({ degreeU: 2, degreeV: 3, poles: grid(4, 5, (i) => i) });

        // Act
        const parameters = surfaces.poleParameters({ surface: tilted });
        const frames = parameters.flat().map(([u, v]) => surfaces.frameAt({ surface: tilted, u, v }));
        const around = surfaces.poleParameters({ surface: PERIODIC_CYLINDER });

        // Assert
        expect(parameters.map((row) => row.length)).toEqual([5, 5, 5, 5]);
        expectNear(parameters.map((row) => row[0]![0]), curves.poleParameters({ curve: curves.create({ degree: 2, poles: tilted.poles.map((row) => row[0]!) }) }), 1e-15);
        expectNear(parameters[0]!.map(([, v]) => v), curves.poleParameters({ curve: curves.create({ degree: 3, poles: tilted.poles[0]! }) }), 1e-15);
        frames.forEach((frame) => expectNear(frame.normal, [-Math.SQRT1_2, 0, Math.SQRT1_2], 1e-12));
        expect(around.map((row) => row[0]![0])).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
        expect(around[0]).toEqual([[0, 0], [0, 1]]);
    });

    it("should place the new knots evenly inside the existing knot spans, the widest spans first", () => {
        // Arrange
        const surface = surfaces.create({ degreeU: 2, degreeV: 2, poles: grid(4, 3, () => 0), knotsU: [0, 1, 3], multiplicitiesU: [3, 1, 3] });

        // Act
        const refined = surfaces.refine({ surface, poleCountU: 7, poleCountV: 5 });

        // Assert
        expect(refined.knotsU).toEqual([0, 0.5, 1, 1 + 2 / 3, 1 + 4 / 3, 3]);
        expect(refined.knotsV).toEqual([0, 1 / 3, 2 / 3, 1]);
        expect([refined.poles.length, refined.poles[0]!.length]).toEqual([7, 5]);
    });

    it("should refine to the pole counts asked for without changing the surface, leave a direction left out or already finer, and refuse counts out of range", () => {
        // Arrange
        const surface = saddle();

        // Act
        const finer = surfaces.refine({ surface, poleCountU: 6 });
        const same = surfaces.refine({ surface, poleCountU: 3, poleCountV: 4 });

        // Assert
        expect([finer.poles.length, finer.poles[0]!.length]).toEqual([6, 4]);
        expect(same).toEqual(surface);
        spread([0, 1], 6).forEach((u) => spread([0, 1], 6).forEach((v) => expectNear(surfaces.pointAt({ surface: finer, u, v }), surfaces.pointAt({ surface, u, v }), 1e-14)));
        expect(() => surfaces.refine({ surface, poleCountU: 1 })).toThrow("`poleCountU` must be a whole number from 2 to 1000000; it is 1.");
        expect(() => surfaces.refine({ surface, poleCountU: 2000, poleCountV: 2000 })).toThrow("`poleCountU` and `poleCountV` ask for 4000000 control points; a surface holds at most 1000000.");
    });

    it("should raise the degrees and refuse a degree out of range", () => {
        // Act
        const raised = surfaces.elevateDegree({ surface: surfaces.create({ degreeU: 1, degreeV: 2, poles: grid(2, 3, (i, j) => i * j) }) });

        // Assert
        expect([raised.degreeU, raised.degreeV, raised.poles.length, raised.poles[0]!.length]).toEqual([3, 3, 4, 4]);
        expect(() => surfaces.elevateDegree({ surface: saddle(), degreeV: 0 })).toThrow("`degreeV` must be a whole number from 1 to 25; it is 0.");
    });

    it("should split the surface into one Bezier patch per pair of knot spans, row by row along U", () => {
        // Arrange
        const surface = surfaces.create({ degreeU: 2, degreeV: 2, poles: grid(4, 5, (i, j) => Math.sin(i + j)) });

        // Act
        const patches = surfaces.bezierPatches({ surface });

        // Assert
        expect(patches).toHaveLength(2 * 3);
        expect(patches.map((patch) => [patch.knotsU, patch.knotsV])).toEqual([0, 1].flatMap((i) => [0, 1, 2].map((j) => [[i, i + 1], [j, j + 1]])));
        patches.forEach((patch) => {
            expect([patch.poles.length, patch.poles[0]!.length, patch.periodicU, patch.periodicV]).toEqual([3, 3, undefined, undefined]);
            expect(patch.multiplicitiesU).toEqual([3, 3]);
        });
        expectNear(surfaces.pointAt({ surface: patches[4]!, u: 1.5, v: 1.25 }), surfaces.pointAt({ surface, u: 1.5, v: 1.25 }), 1e-14);
    });

    it("should lock one row for the position, two for the tangent plane and three for the curvature, from each side asked for", () => {
        // Arrange
        const surface = surfaces.create({ poles: grid(6, 5, () => 0) });

        // Act
        const position = surfaces.lockedPoles({ surface, uStart: continuity.position });
        const tangent = surfaces.lockedPoles({ surface, uEnd: continuity.tangent, vStart: continuity.curvature });
        const free = surfaces.lockedPoles({ surface });

        // Assert
        expect(position.map((row) => row.every(Boolean))).toEqual([true, false, false, false, false, false]);
        expect(tangent.map((row) => row.filter(Boolean).length)).toEqual([3, 3, 3, 3, 5, 5]);
        expect(tangent[0]).toEqual([true, true, true, false, false]);
        expect(free.flat().some(Boolean)).toBe(false);
    });

    it("should refuse a side of a periodic direction and a continuity it does not know", () => {
        // Act & Assert
        expect(() => surfaces.lockedPoles({ surface: PERIODIC_CYLINDER, uStart: continuity.tangent })).toThrow("`uStart` is set, but the surface closes on itself along U and has no side there.");
        expect(() => surfaces.lockedPoles({ surface: saddle(), vEnd: "smooth" as Inputs.Base.surfaceContinuityEnum })).toThrow("`vEnd` is smooth; it must be position, tangent or curvature.");
        expect(surfaces.lockedPoles({ surface: PERIODIC_CYLINDER, vEnd: continuity.position }).map((row) => row[1])).toEqual(new Array<boolean>(8).fill(true));
    });

    it("should move control points, adding the moves of a point listed twice, and leave or refuse the locked ones", () => {
        // Arrange
        const surface = saddle();
        const locked = surfaces.lockedPoles({ surface, uStart: continuity.position });

        // Act
        const moved = surfaces.movePoles({ surface, poleIndexes: [[1, 1], [1, 1], [0, 2]], translations: [[0, 0, 1], [0, 0, 2], [5, 5, 5]], locked });

        // Assert
        expect(moved.poles[1]![1]).toEqual([1, 1, SADDLE[1]![1]![2] + 3]);
        expect(moved.poles[0]![2]).toEqual(SADDLE[0]![2]);
        expect(surface.poles[1]![1]).toEqual(SADDLE[1]![1]);
        expect(() => surfaces.movePoles({ surface, poleIndexes: [[0, 2]], translations: [[0, 0, 1]], locked, refuseLocked: true })).toThrow("`poleIndexes[0]` names the control point at row 0, column 2, which `locked` holds in place.");
    });

    it("should refuse pole moves that do not fit the surface", () => {
        // Arrange
        const surface = saddle();

        // Act & Assert
        expect(() => surfaces.movePoles({ surface, poleIndexes: [[0, 0]], translations: [] })).toThrow("`poleIndexes` and `translations` must be lists of the same length, one translation per control point.");
        expect(() => surfaces.movePoles({ surface, poleIndexes: [[4, 0]], translations: [[0, 0, 1]] })).toThrow("`poleIndexes[0]` is not a row from 0 to 3 and a column from 0 to 3.");
        expect(() => surfaces.movePoles({ surface, poleIndexes: [[0, 0]], translations: JSON.parse("[[0, 0]]") })).toThrow("`translations[0]` is not a vector: it needs three finite numbers.");
        expect(() => surfaces.movePoles({ surface, poleIndexes: [[0, 0]], translations: [[0, 0, 1]], locked: [[true]] })).toThrow("`locked` must hold 4 rows of 4 values, one per control point.");
    });

    it("should compile a map and evaluate it into the array given, or a new one", () => {
        // Arrange
        const surface = saddle();
        const map = surfaces.compile({ surface, samplesU: 3, samplesV: 3 });
        const output = new Float32Array(3 * 3 * 6);

        // Act
        const filled = surfaces.evaluate({ map, poles: SADDLE.flat(2), output });
        const fresh = surfaces.evaluate({ map, poles: SADDLE.flat(2) });

        // Assert
        expect(filled).toBe(output);
        expect(fresh).toBeInstanceOf(Float64Array);
        expectNear([...fresh.subarray(12, 15)], surfaces.pointAt({ surface, u: 0.5, v: 0.5 }), 1e-15);
        expect(surfaces.compile({ surface }).samplesU).toBe(16);
    });

    it("should refuse maps, control points and arrays that do not fit, and grids too large", () => {
        // Arrange
        const surface = saddle();
        const map = surfaces.compile({ surface, samplesU: 2, samplesV: 2 });

        // Act & Assert
        expect(() => surfaces.evaluate({ map: {} as Inputs.Base.NurbsSurfaceMap, poles: [] })).toThrow("`map` is not a map that nurbs.surface.compile gives.");
        expect(() => surfaces.evaluate({ map, poles: [1, 2, 3] })).toThrow("`poles` must hold the 48 numbers of the map's control points, x, y and z of each.");
        expect(() => surfaces.evaluate({ map, poles: SADDLE.flat(2), output: new Float64Array(5) })).toThrow("`output` holds 5 numbers; the map's positions and normals need 24.");
        expect(() => surfaces.compile({ surface, samplesU: 1 })).toThrow("`samplesU` must be a whole number from 2 to 4096; it is 1.");
        expect(() => surfaces.compile({ surface, samplesU: 4096, samplesV: 4096 })).toThrow("ask for a map of 268435456 entries");
        expect(() => surfaces.compile({ surface, parametersU: [0.5, 1.5] })).toThrow("`parametersU` holds 1.5 at position 1");
        expect(() => surfaces.compile({ surface, parametersV: JSON.parse("[\"a\"]") })).toThrow("`parametersV` holds a at position 0");
    });

    it("should sample the parameters given besides the even grid, a parameter a rounding past an end landing on that end", () => {
        // Arrange
        const surface = saddle();

        // Act
        const map = surfaces.compile({ surface, samplesU: 2, samplesV: 2, parametersU: [0.25, 1 + 1e-14], parametersV: [0.75] });
        const output = surfaces.evaluate({ map, poles: SADDLE.flat(2) });

        // Assert
        expect(map.parametersU).toEqual([0, 0.25, 1]);
        expect(map.parametersV).toEqual([0, 0.75, 1]);
        expectNear([...output.subarray(3, 6)], surfaces.pointAt({ surface, u: 0, v: 0.75 }), 1e-15);
        expectNear([...output.subarray(9, 12)], surfaces.pointAt({ surface, u: 0.25, v: 0 }), 1e-15);
    });

    it("should name the parameters given when they push the map past its size", () => {
        // Arrange
        const surface = saddle();
        const parametersU = Array.from({ length: 60 }, (_, at) => at / 60);

        // Act & Assert
        expect(() => surfaces.compile({ surface, samplesU: 2, samplesV: 4096, parametersU })).toThrow("`samplesU`, `samplesV` and the parameters given ask for a map of 4063232 entries");
    });

    it("should sample an unclamped surface at its own control points' parameters", () => {
        // Arrange
        const knots = [0, 1, 2, 3, 4, 5, 6, 7, 8];
        const ones = knots.map(() => 1);
        const surface: Surface = { ...surfaces.create({ degreeU: 3, degreeV: 3, poles: grid(5, 5, (i, j) => (i * j) / 4) }), knotsU: knots, multiplicitiesU: ones, knotsV: knots, multiplicitiesV: ones };
        const parameters = surfaces.poleParameters({ surface });

        // Act
        const map = surfaces.compile({ surface, samplesU: 2, samplesV: 2, parametersU: parameters.map((row) => row[0]![0]), parametersV: parameters[0]!.map(([, v]) => v) });

        // Assert
        expect(map.parametersU).toEqual([3, 4, 5]);
        expect(map.parametersV).toEqual([3, 4, 5]);
    });
});
