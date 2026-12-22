import { describe, expect, it } from "vitest";
import * as Inputs from "../inputs";
import { InputError } from "../kernel-calls";
import { BaseBitByBit } from "./base-bitbybit";

const SIDE = 600;
const RING = 16;

const base = new BaseBitByBit();

const inSystem = (coordinateSystem: Inputs.Base.coordinateSystemEnum): BaseBitByBit => {
    const each = new BaseBitByBit();
    each.settings = { coordinateSystem };
    return each;
};

const tidy = (values: number[]): number[] => values.map(value => Math.round(value * 1e9) / 1e9 + 0);

const weldedCube = (): Inputs.Base.IndexedMesh => ({
    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1].map(value => value * SIDE),
    indices: [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5],
});

const frontWall = (): Inputs.Base.IndexedMesh => ({
    positions: [0, 0, 0, SIDE, 0, 0, SIDE, SIDE, 0, 0, SIDE, 0],
    indices: [0, 1, 2, 0, 2, 3],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
});

const closedBand = (): Inputs.Base.IndexedMesh => {
    const positions: number[] = [];
    for (const y of [0, SIDE]) {
        for (let step = 0; step < RING; step++) {
            const angle = (step + 0.5) * 2 * Math.PI / RING;
            positions.push(SIDE * Math.cos(angle), y, SIDE * Math.sin(angle));
        }
    }
    const indices: number[] = [];
    for (let step = 0; step < RING; step++) {
        const next = (step + 1) % RING;
        indices.push(step, RING + next, next, step, RING + step, RING + next);
    }
    return { positions, indices };
};

describe("mesh: mappedMesh", () => {
    it("should split a welded cube laid as box into four points a face, each face's image covering it once", () => {
        // Act
        const laid = base.mesh.mappedMesh({ mesh: weldedCube(), mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE] });

        // Assert
        expect(laid.positions.length / 3).toBe(24);
        const faces = Array.from({ length: 6 }, (_, face) => laid.indices.slice(face * 6, face * 6 + 6));
        const spans = faces.map(corners => {
            const us = corners.map(point => laid.uvs![point * 2]!);
            const vs = corners.map(point => laid.uvs![point * 2 + 1]!);
            return tidy([Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs)]);
        });
        expect(spans).toStrictEqual(Array.from({ length: 6 }, () => [1, 1]));
    });

    it("should give a flat mesh the coordinates mappedUvs gives it, in a right-handed and a left-handed coordinate system", () => {
        // Arrange
        const systems = [Inputs.Base.coordinateSystemEnum.rightHanded, Inputs.Base.coordinateSystemEnum.leftHanded];

        // Act
        const pairs = systems.map(system => [
            inSystem(system).mesh.mappedMesh({ mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE] }).uvs!,
            inSystem(system).mesh.mappedUvs({ mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.box, size: [SIDE, SIDE] }),
        ]);

        // Assert
        expect(tidy(pairs[0]![0]!)).toStrictEqual(tidy(pairs[0]![1]!));
        expect(tidy(pairs[1]![0]!)).toStrictEqual(tidy(pairs[1]![1]!));
        expect(tidy(pairs[1]![0]!)).toStrictEqual([0, 0, -1, 0, -1, -1, 0, -1]);
    });

    it("should cut a closed band laid as cylindrical about the ground's normal behind its X axis, splitting the points there and leaving no triangle wider than its arc", () => {
        // Act
        const laid = base.mesh.mappedMesh({ mesh: closedBand(), mapping: Inputs.Base.uvMappingEnum.cylindrical, angle: 180 });

        // Assert
        expect(laid.positions.length / 3).toBe(2 * RING + 2);
        const arc = 2 * Math.PI * SIDE / RING;
        const widest = Math.max(...Array.from({ length: laid.indices.length / 3 }, (_, triangle) => {
            const us = [0, 1, 2].map(corner => laid.uvs![laid.indices[triangle * 3 + corner]! * 2]!);
            return Math.max(...us) - Math.min(...us);
        }));
        expect(widest).toBeCloseTo(arc, 9);
    });

    it("should shade a band smoothly across its seam at 180 degrees, the points either side of it keeping one normal", () => {
        // Act
        const laid = base.mesh.mappedMesh({ mesh: closedBand(), mapping: Inputs.Base.uvMappingEnum.cylindrical, angle: 180 });

        // Assert
        const point = (at: number): string => tidy([laid.positions[at * 3]!, laid.positions[at * 3 + 1]!, laid.positions[at * 3 + 2]!]).join();
        const normal = (at: number): string => tidy([laid.normals![at * 3]!, laid.normals![at * 3 + 1]!, laid.normals![at * 3 + 2]!]).join();
        const byPoint = new Map<string, Set<string>>();
        Array.from({ length: laid.positions.length / 3 }, (_, at) => byPoint.set(point(at), (byPoint.get(point(at)) ?? new Set()).add(normal(at))));
        expect([...byPoint.values()].every(normals => normals.size === 1)).toBe(true);
    });

    it("should keep the mesh's own coordinates for uv and place them by size", () => {
        // Arrange
        const mesh = { ...frontWall(), uvs: [0, 0, 4, 0, 4, 4, 0, 4] };

        // Act
        const laid = base.mesh.mappedMesh({ mesh, mapping: Inputs.Base.uvMappingEnum.uv, size: [2, 2] });

        // Assert
        expect(tidy(laid.uvs!)).toStrictEqual([0, 0, 2, 0, 2, 2, 0, 2]);
    });

    it.each([
        ["the uv mapping and no uvs", { mesh: frontWall(), mapping: Inputs.Base.uvMappingEnum.uv }, "holds none"],
        ["an angle over 180", { mesh: frontWall(), angle: 200 }, "`angle`"],
        ["a rotation that is not a number", { mesh: frontWall(), rotation: Number.NaN }, "`rotation`"],
        ["indices past its points", { mesh: { positions: [0, 0, 0], indices: [0, 1, 2] } }, "`indices`"],
    ])("should refuse %s", (_, inputs, words) => {
        // Act
        const act = (): Inputs.Base.IndexedMesh => base.mesh.mappedMesh(inputs);

        // Assert
        expect(act).toThrow(InputError);
        expect(act).toThrow(words);
    });

    it("should show the image of surface the right way round where the mesh's own coordinates run mirrored, as mappedUvs does", () => {
        // Arrange
        const mesh = { ...frontWall(), uvs: [1, 0, 0, 0, 0, 1, 1, 1] };
        const mapping = Inputs.Base.uvMappingEnum.surface;

        // Act
        const laid = base.mesh.mappedMesh({ mesh, mapping });

        // Assert
        const expected = tidy(base.mesh.mappedUvs({ mesh, mapping }));
        const corners = laid.indices.map(point => tidy(laid.uvs!.slice(point * 2, point * 2 + 2)));
        expect(corners).toStrictEqual(mesh.indices.map(point => expected.slice(point * 2, point * 2 + 2)));
    });

    it("should leave the mesh it reads as it was", () => {
        // Arrange
        const mesh = closedBand();
        const before = structuredClone(mesh);

        // Act
        base.mesh.mappedMesh({ mesh, mapping: Inputs.Base.uvMappingEnum.cylindrical });

        // Assert
        expect(mesh).toStrictEqual(before);
    });
});
