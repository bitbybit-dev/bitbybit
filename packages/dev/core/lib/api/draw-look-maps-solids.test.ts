import { describe, it, expect } from "vitest";
import { BaseBitByBit, Inputs as BaseInputs } from "@bitbybit-dev/base";
import { lookedSolidMeshOf } from "./draw-look-maps";
import type { ManifoldMeshAttributes } from "./draw-helper-types";
import type * as Inputs from "./inputs";
import type * as Models from "./models";

const SIDE = 600;
const CREASE = 40;
const SMOOTH = 180;

const oak: Models.OCCT.DesignBuiltMaps = { size: [SIDE, SIDE], baseColor: { url: "oak.png" } };

const baseIn = (coordinateSystem: BaseInputs.Base.coordinateSystemEnum): BaseBitByBit => {
    const base = new BaseBitByBit();
    base.settings = { coordinateSystem };
    return base;
};

const weldedCube = (): ManifoldMeshAttributes => {
    const positions = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1], value => value * SIDE);
    return {
        positions,
        normals: new Float32Array(positions.length),
        indices: Uint32Array.from([0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5]),
    };
};

const wallFacingX = (): ManifoldMeshAttributes => ({
    positions: Float32Array.from([SIDE, 0, SIDE, SIDE, 0, 0, SIDE, SIDE, 0, SIDE, SIDE, SIDE]),
    normals: Float32Array.from([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3]),
});

const tidy = (values: ArrayLike<number> | undefined): number[] => Array.from(values ?? [], value => Math.round(value * 1e4) / 1e4 + 0);

const laidByBase = (mesh: ManifoldMeshAttributes, inputs: Omit<Inputs.Mesh.MappedMeshDto, "mesh">, coordinateSystem = BaseInputs.Base.coordinateSystemEnum.rightHanded): { positions: number[]; normals: number[]; indices: number[]; uvs: number[] } => {
    const laid = baseIn(coordinateSystem).mesh.mappedMesh({ mesh: { positions: Array.from(mesh.positions), indices: Array.from(mesh.indices) }, ...inputs });
    return { positions: tidy(laid.positions), normals: tidy(laid.normals), indices: laid.indices, uvs: tidy(laid.uvs) };
};

describe("the mesh of a solid drawn in a look", () => {
    it("should keep the mesh as it is when the look draws no images", () => {
        // Arrange
        const mesh = weldedCube();

        // Act
        const drawn = lookedSolidMeshOf(mesh, { mapping: { mode: "box" } }, false, CREASE);

        // Assert
        expect(drawn).toBe(mesh);
    });

    it("should place the coordinates a mesh carries as the look's maps say, whatever its mapping, keeping its points", () => {
        // Arrange
        const mesh = { ...wallFacingX(), uvs: Float32Array.from([0, 0, SIDE, 0, SIDE, SIDE, 0, SIDE]) };
        const maps = { ...oak, size: [SIDE, SIDE / 2] as Inputs.Base.Vector2, offset: [SIDE, 0] as Inputs.Base.Vector2 };

        // Act
        const drawn = lookedSolidMeshOf(mesh, { maps, mapping: { mode: "cylindrical" } }, true, CREASE);

        // Assert
        expect(tidy(drawn.uvs)).toStrictEqual([-1, 0, 0, 0, 0, 2, -1, 2]);
        expect(drawn.positions).toBe(mesh.positions);
        expect(drawn.normals).toBe(mesh.normals);
        expect(drawn.indices).toBe(mesh.indices);
    });

    it("should lay a welded cube's coordinates by box, one image a face, as mesh.mappedMesh lays them in a right-handed system", () => {
        // Act
        const drawn = lookedSolidMeshOf(weldedCube(), { maps: oak, mapping: { mode: "box" } }, false, CREASE);

        // Assert
        expect({ positions: tidy(drawn.positions), normals: tidy(drawn.normals), indices: Array.from(drawn.indices), uvs: tidy(drawn.uvs) })
            .toStrictEqual(laidByBase(weldedCube(), { mapping: BaseInputs.Base.uvMappingEnum.box, size: [SIDE, SIDE], angle: CREASE }));
        expect(drawn.positions.length).toBe(24 * 3);
    });

    it("should lay a projection in the mapping's frame and place it turned and moved, as mesh.mappedMesh does", () => {
        // Arrange
        const frame = { origin: [100, 50, 0] as Inputs.Base.Point3, normal: [0, 0, 1] as Inputs.Base.Vector3, direction: [0, 1, 0] as Inputs.Base.Vector3 };
        const maps = { ...oak, size: [300, 200] as Inputs.Base.Vector2, rotation: 30, offset: [50, 20] as Inputs.Base.Vector2 };

        // Act
        const drawn = lookedSolidMeshOf(weldedCube(), { maps, mapping: { mode: "planar", frame } }, false, CREASE);

        // Assert
        expect(tidy(drawn.uvs)).toStrictEqual(laidByBase(weldedCube(), { mapping: BaseInputs.Base.uvMappingEnum.planar, frame, size: [300, 200], rotation: 30, offset: [50, 20], angle: CREASE }).uvs);
    });

    it("should lay a welded cube's coordinates in a left-handed scene as mesh.mappedMesh lays them in a left-handed system, by box and by projection, the frame left out or given as the ground", () => {
        // Arrange
        const ground = { origin: [0, 0, 0] as Inputs.Base.Point3, normal: [0, 1, 0] as Inputs.Base.Vector3, direction: [1, 0, 0] as Inputs.Base.Vector3 };
        const modes = [["box", BaseInputs.Base.uvMappingEnum.box], ["planar", BaseInputs.Base.uvMappingEnum.planar]] as const;
        const cases = modes.flatMap(([mode, mapping]) => [undefined, ground].map(frame => ({ mode, mapping, frame })));

        // Act
        const pairs = cases.map(({ mode, mapping, frame }) => [
            tidy(lookedSolidMeshOf(weldedCube(), { maps: oak, mapping: frame === undefined ? { mode } : { mode, frame } }, true, CREASE).uvs),
            laidByBase(weldedCube(), { mapping, ...(frame === undefined ? {} : { frame }), size: [SIDE, SIDE], angle: CREASE }, BaseInputs.Base.coordinateSystemEnum.leftHanded).uvs,
        ]);

        // Assert
        expect(pairs.map(([drawn]) => drawn)).toStrictEqual(pairs.map(([, laid]) => laid));
    });

    it("should lay a box image upright on a wall facing +X when the look gives no mapping, along minus Z in a right-handed scene and along Z in a left-handed one", () => {
        // Act
        const [right, left] = [false, true].map(leftHanded => lookedSolidMeshOf(wallFacingX(), { maps: oak }, leftHanded, CREASE));

        // Assert
        expect(tidy(right!.uvs)).toStrictEqual([-1, 0, 0, 0, 0, -1, -1, -1]);
        expect(tidy(left!.uvs)).toStrictEqual([1, 0, 0, 0, 0, -1, 1, -1]);
    });

    it("should crease the laid mesh at the sharp angle it is given", () => {
        // Act
        const [creased, smooth] = [CREASE, SMOOTH].map(angle => lookedSolidMeshOf(weldedCube(), { maps: oak, mapping: { mode: "box" } }, false, angle));

        // Assert
        expect(Array.from(creased!.normals).filter(value => Math.abs(value) > 0.5)).toHaveLength(24);
        expect(Array.from(smooth!.normals).every(value => Math.abs(value) > 0.1 && Math.abs(value) < 0.9)).toBe(true);
    });
});
