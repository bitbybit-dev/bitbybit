import { describe, expect, it } from "vitest";
import { autoSmoothed } from "./auto-smooth";
import { flatFaceWeights } from "./flat-face-weights";

const radians = (degrees: number): number => degrees * Math.PI / 180;
const quad = (a: number[], b: number[], c: number[], d: number[]): number[] => [...a, ...b, ...c, ...a, ...c, ...d];

const strips = (turns: readonly number[], lengths: readonly number[]): Float32Array => {
    let [x, z, turn] = [0, 0, 0];
    return Float32Array.from(turns.flatMap((by, at) => {
        turn += by;
        const [fromX, fromZ] = [x, z];
        x += lengths[at]! * Math.cos(radians(turn));
        z -= lengths[at]! * Math.sin(radians(turn));
        return quad([fromX, 0, fromZ], [x, 0, z], [x, 1, z], [fromX, 1, fromZ]);
    }));
};

const leansAt = (mesh: ReturnType<typeof autoSmoothed>, x: number): number[] => {
    const { positions, normals = [] } = mesh;
    const found = positions.flatMap((value, at) => (at % 3 === 0 && Math.abs(value - x) < 1e-5 ? [Math.atan2(normals[at]!, normals[at + 2]!) * 180 / Math.PI] : []));
    return [...new Set(found.map(lean => Math.round(lean * 10) / 10 + 0))].sort((a, b) => a - b);
};

describe("a mesh that came without normals", () => {
    it("should share its corners and shade a coarse rounding as one surface", () => {
        // Act
        const mesh = autoSmoothed(strips([0, 45, 45], [1, 1, 1]));

        // Assert
        expect(mesh.positions).toHaveLength(8 * 3);
        expect(leansAt(mesh, 1)).toEqual([22.5]);
    });

    it("should keep an edge as sharp as a hexagon's, one normal a side", () => {
        // Act
        const mesh = autoSmoothed(strips([0, 60], [1, 1]));

        // Assert
        expect(leansAt(mesh, 1)).toEqual([0, 60]);
    });

    it("should keep a large flat face flat beside a small rounding, also when it is cut into many triangles", () => {
        // Arrange
        const rounding = [30, 30, 30];
        const whole = strips([0, ...rounding], [10, 0.1, 0.1, 0.1]);
        const cut = strips([...Array.from({ length: 100 }, () => 0), ...rounding], [...Array.from({ length: 100 }, () => 0.1), 0.1, 0.1, 0.1]);

        // Act
        const leans = [whole, cut].map(corners => leansAt(autoSmoothed(corners), 10)[0]!);

        // Assert
        leans.forEach(lean => expect(lean).toBeLessThan(0.5));
    });

    it("should count a face that curves a little as one, and one that turns more as two", () => {
        // Arrange
        const weightsOf = (turn: number): number[] => {
            const { positions, indices } = autoSmoothed(strips([0, turn], [1, 1]));
            return [...flatFaceWeights(positions, indices)];
        };

        // Act
        const [little, more] = [weightsOf(0.5), weightsOf(5)];

        // Assert
        expect(Math.max(...little) / Math.max(...more)).toBeCloseTo(2, 5);
    });

    it.each([90, 119, 180, 720])("should keep the flat of a shaft flat, its rounding cut into %i strips", count => {
        // Arrange
        const [step, edge] = [360 / count, 25];
        const turns = Array.from({ length: Math.floor((180 - edge) / step) }, (_, at) => 180 - edge - at * step);
        const at = (angle: number): number[] => [Math.sin(radians(angle)), Math.cos(radians(angle))];
        const round = [...turns.map(at), at(0), ...turns.map(angle => at(-angle)).reverse()];
        const corners = round.flatMap(([x, z], place) => {
            const [toX, toZ] = round[(place + 1) % round.length]!;
            return quad([x!, 0, z!], [toX!, 0, toZ!], [toX!, 1, toZ!], [x!, 1, z!]);
        });

        // Act
        const { positions, normals = [] } = autoSmoothed(Float32Array.from(corners));

        // Assert
        const [edgeX, edgeZ] = round[0]!;
        const tilts = normals.flatMap((_, place) => (place % 3 === 0 && Math.abs(positions[place]! - edgeX!) < 1e-6 && Math.abs(positions[place + 2]! - edgeZ!) < 1e-6 ? [Math.acos(Math.min(1, Math.abs(normals[place + 2]!))) * 180 / Math.PI] : []));
        expect(Math.min(...tilts)).toBeLessThan(2.5);
    });

    it("should not slow down where thousands of triangles without an area meet in a point", () => {
        // Arrange
        const lines = Array.from({ length: 20000 }, (_, at) => [0, 0, 0, at + 1, 0, 0, at + 2, 0, 0]).flat();
        const start = performance.now();

        // Act
        const mesh = autoSmoothed(Float32Array.from([...lines, 0, 0, 0, 1, 0, 0, 0, 1, 0]));

        // Assert
        expect(mesh.indices).toEqual([0, 1, 2]);
        expect(performance.now() - start).toBeLessThan(2000);
    });

    it("should not slow down where tens of thousands of triangles share one edge", () => {
        // Arrange
        const count = 30000;
        const leaves = Array.from({ length: count }, (_, at) => [0, 0, 0, 0, 0, 1, Math.cos(at), Math.sin(at), at / count]).flat();
        const start = performance.now();

        // Act
        const mesh = autoSmoothed(Float32Array.from(leaves));

        // Assert
        expect(mesh.indices).toHaveLength(count * 3);
        expect(performance.now() - start).toBeLessThan(4000);
    });

    it("should give a triangle without an area no say, and leave nothing for no triangles", () => {
        // Arrange
        const flat = [0, 0, 0, 1, 0, 0, 0, 1, 0];

        // Act
        const mesh = autoSmoothed(Float32Array.from([...flat, 0, 0, 0, 1, 0, 0, 2, 0, 0]));

        // Assert
        expect(mesh).toEqual({ positions: flat, indices: [0, 1, 2], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1] });
        expect(autoSmoothed(new Float32Array(0))).toEqual({ positions: [], indices: [], normals: [] });
    });
});
