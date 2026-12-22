import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { BaseBitByBit, InputError, Inputs as BaseInputs } from "@bitbybit-dev/base";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import type * as Inputs from "../../api/inputs";
import { namesOf, openWindow } from "../../../../__test__/embind-ledger";

type Mesh = Inputs.OCCT.DecomposedMeshDto;
type Unwrapped = Inputs.OCCT.UnwrappedFacesDto;

const CLOSE = 6;
const COARSE = 0.05;
const Z_UP: BaseInputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
const LEANING: BaseInputs.Base.Frame = { origin: [7, -2, 5], normal: [0, 0, -3], direction: [0, 2, 1] };

describe("the faces of a mesh laid flat together", () => {
    let kernel: BitbybitOcctModule;
    let helper: OccHelper;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        helper = new OccHelper(kernel);
        occt = new OCCTService(kernel, helper);
    });

    const boxOf = (width: number, length: number, height: number): TopoDS_Shape => occt.shapes.solid.createBox({ width, length, height, center: [0, 0, 0] });
    const cylinder = (): TopoDS_Shape => occt.shapes.solid.createCylinder({ radius: 5, height: 20, center: [0, 0, 0], direction: [0, 1, 0] });
    const roundedBox = (): TopoDS_Shape => occt.fillets.filletEdges({ shape: boxOf(20, 20, 20), radius: 4, indexes: [1] });
    const meshed = (shape: TopoDS_Shape, unwraps?: Inputs.OCCT.UnwrapFacesDto[], precision = 0.01): Mesh => occt.shapeToMesh({ shape, precision, unwraps });
    const laidOf = (shape: TopoDS_Shape, unwrap: Inputs.OCCT.UnwrapFacesDto = {}, precision = 0.01): { mesh: Mesh; laid: Unwrapped } => {
        const mesh = meshed(shape, [unwrap], precision);
        return { mesh, laid: mesh.unwraps![0]! };
    };
    const areaIn = (points: readonly number[], size: number, triangles: readonly number[]): number => {
        const at = (corner: number): [number, number, number] => [points[corner * size]!, points[corner * size + 1]!, size === 3 ? points[corner * size + 2]! : 0];
        let area = 0;
        for (let start = 0; start < triangles.length; start += 3) {
            const [a, b, c] = [at(triangles[start]!), at(triangles[start + 1]!), at(triangles[start + 2]!)];
            const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const];
            area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
        }
        return area;
    };
    const sharedCorners = (mesh: Mesh, laid: Unwrapped, first: number, second: number): number => {
        const cornersOf = (face: number): string[] => {
            const uvs = laid.uvs[laid.faces.indexOf(face)]!;
            const { vertexCoord } = mesh.faceList[face]!;
            return Array.from({ length: uvs.length / 2 }, (_, at) => [...vertexCoord.slice(at * 3, at * 3 + 3), ...uvs.slice(at * 2, at * 2 + 2)].map(value => (Math.round(value * 1e5) / 1e5 + 0).toString()).join(" "));
        };
        const others = new Set(cornersOf(second));
        return cornersOf(first).filter(corner => others.has(corner)).length;
    };
    const thrownBy = (action: () => unknown): InputError => {
        try {
            action();
        } catch (error) {
            expect(error).toBeInstanceOf(InputError);
            return error as InputError;
        }
        throw new Error("expected an InputError, but nothing was thrown");
    };
    const loose = <T>(value: unknown): T => value as T;
    const fromFirst = (uvs: readonly number[]): number[] => uvs.map((value, at) => Number((value - uvs[at % 2]!).toFixed(CLOSE)) + 0);
    const boxMapped = (mesh: Mesh, frame?: BaseInputs.Base.Frame): number[][] => mesh.faceList.map(({ vertexCoord, triIndexes, normalCoord }) => fromFirst(new BaseBitByBit().mesh.mappedUvs({ mesh: { positions: vertexCoord, indices: triIndexes, normals: normalCoord }, mapping: BaseInputs.Base.uvMappingEnum.box, ...(frame === undefined ? {} : { frame }) })));
    const inSystem = (system: BaseInputs.Base.coordinateSystemEnum | undefined, action: () => void): void => {
        const { settings } = helper.base;
        helper.base.settings = { ...settings, coordinateSystem: system };
        try {
            action();
        } finally {
            helper.base.settings = settings;
        }
    };

    it("should lay every face of a box apart when the edges to cut are not given, each at its own size, two numbers per vertex", () => {
        // Act
        const { mesh, laid } = laidOf(boxOf(10, 20, 30), { id: "oak" });

        // Assert
        expect(laid.id).toBe("oak");
        expect(laid.faces).toEqual([0, 1, 2, 3, 4, 5]);
        expect(laid.seams).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
        expect([laid.pieceCount, new Set(laid.pieces).size, laid.overlapping]).toEqual([6, 6, []]);
        laid.uvs.forEach((uvs, face) => {
            const { vertexCoord, triIndexes } = mesh.faceList[face]!;
            expect(uvs).toHaveLength(vertexCoord.length / 3 * 2);
            expect(areaIn(uvs, 2, triIndexes)).toBeCloseTo(areaIn(vertexCoord, 3, triIndexes), CLOSE);
        });
        const [across, up] = [0, 1].map(axis => laid.uvs.flat().filter((_, at) => at % 2 === axis));
        expect([Math.min(...across!), Math.min(...up!)].map(value => Math.round(value * 1e6) / 1e6 + 0)).toEqual([0, 0]);
        expect([Math.max(...across!), Math.max(...up!)].map(value => Math.round(value * 1e6) / 1e6)).toEqual([laid.width, laid.height].map(value => Math.round(value * 1e6) / 1e6));
    });

    it.each([
        ["on the Y-up ground when no frame is given", undefined],
        ["on the ground of a Z-up shape", Z_UP],
        ["in a frame of its own, squared as the box mapping squares it", LEANING],
    ])("should stand each face apart from the others as the box mapping lays it, so an image reads the right way round and up on it, %s", (_, frame) => {
        // Act
        const { mesh, laid } = laidOf(boxOf(10, 20, 30), { frame });

        // Assert
        expect(laid.uvs.map(fromFirst)).toEqual(boxMapped(mesh, frame));
    });

    it("should lay faces the same way wherever the frame's origin is", () => {
        // Arrange
        const shape = roundedBox();

        // Act
        const [near, far] = meshed(shape, [{ frame: Z_UP }, { frame: { ...Z_UP, origin: [100, -40, 9] } }]).unwraps!;

        // Assert
        expect(far).toStrictEqual(near);
    });

    it("should lay a cylinder's side flat at its own height and round, apart from its ends", () => {
        // Act
        const { mesh, laid } = laidOf(cylinder(), {}, COARSE);

        // Assert
        const side = mesh.faceList.findIndex(face => areaIn(face.vertexCoord, 3, face.triIndexes) > 200);
        const uvs = laid.uvs[side]!;
        const spans = [0, 1].map(axis => uvs.filter((_, at) => at % 2 === axis)).map(values => Math.max(...values) - Math.min(...values)).sort((first, second) => first - second);
        expect([laid.pieceCount, laid.overlapping]).toEqual([3, []]);
        expect(spans[0]).toBeCloseTo(20, CLOSE);
        expect(Math.abs(spans[1]! - 2 * Math.PI * 5)).toBeLessThan(0.5);
    });

    it("should run on across an edge that is not cut, and stop at one that is", () => {
        // Arrange
        const shape = roundedBox();
        const smooth = laidOf(shape);
        const round = smooth.mesh.faceList.findIndex(face => face.normalCoord.some((value, at) => Math.abs(value - face.normalCoord[at % 3]!) > 0.1));
        const beside = smooth.laid.faces.filter(face => face !== round && smooth.laid.pieces[face] === smooth.laid.pieces[round]);

        // Act
        const cut = laidOf(shape, { seams: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] });

        // Assert
        expect(beside).toHaveLength(2);
        beside.forEach(face => expect(sharedCorners(smooth.mesh, smooth.laid, round, face)).toBeGreaterThanOrEqual(2));
        expect(cut.laid.pieceCount).toBe(7);
        beside.forEach(face => expect(sharedCorners(cut.mesh, cut.laid, round, face)).toBeLessThan(2));
    });

    it("should name the piece that lies over itself when nothing is cut on a closed shape", () => {
        // Act
        const { laid } = laidOf(boxOf(10, 20, 30), { seams: [] });

        // Assert
        expect([laid.pieceCount, laid.overlapping, laid.seams]).toEqual([1, [0], []]);
        expect(laid.uvs.flat().every(Number.isFinite)).toBe(true);
    });

    it("should lay the faces asked for and leave out those excepted, passing over faces and edges the shape lacks", () => {
        // Arrange
        const shape = boxOf(10, 20, 30);

        // Act
        const mesh = meshed(shape, [{ faces: [4, 1, 9, 1] }, { exceptFaces: [0, 5, 12] }, { faces: [2, 3], exceptFaces: [3], seams: [3, 40, 3] }]);

        // Assert
        expect(mesh.unwraps?.map(laid => laid.faces)).toEqual([[1, 4], [1, 2, 3, 4], [2]]);
        expect(mesh.unwraps?.map(laid => [laid.uvs.length, laid.pieces.length])).toEqual([[2, 2], [4, 4], [1, 1]]);
        expect(mesh.unwraps?.[2]?.seams).toEqual([3]);
        expect(mesh.unwraps?.some(laid => "id" in laid)).toBe(false);
    });

    it("should answer an empty set for faces that leave none, in its place among the others", () => {
        // Act
        const mesh = meshed(boxOf(10, 20, 30), [{ faces: [9], id: "none" }, { faces: [0] }]);

        // Assert
        expect(mesh.unwraps?.[0]).toStrictEqual({ id: "none", faces: [], uvs: [], pieces: [], pieceCount: 0, overlapping: [], seams: [], width: 0, height: 0 });
        expect(mesh.unwraps?.[1]?.faces).toEqual([0]);
    });

    it("should give no layouts when none are asked for, and the same mesh with them as without", () => {
        // Act
        const plain = meshed(cylinder());
        const laid = meshed(cylinder(), [{}]);

        // Assert
        expect("unwraps" in plain).toBe(false);
        expect(laid).toStrictEqual({ ...plain, unwraps: laid.unwraps });
    });

    it("should give the buffers a drawing reads the same layout as the lists, one buffer for each set", () => {
        // Arrange
        const shape = cylinder();
        const unwraps = [{}, { faces: [0] }];

        // Act
        const lists = meshed(shape, unwraps);
        const [buffers] = helper.meshingService.shapesToMeshBuffers({ shapes: [shape], precision: 0.01, unwraps: [unwraps] });

        // Assert
        const flat = buffers!.unwraps!;
        expect(flat.map(({ uvs, ...laid }) => laid)).toStrictEqual(lists.unwraps!.map(({ uvs, ...laid }) => laid));
        expect(flat.map(laid => laid.uvs.map(uvs => Array.from(uvs)))).toEqual(lists.unwraps!.map(laid => laid.uvs.map(uvs => Array.from(Float32Array.from(uvs)))));
        expect(flat.map(laid => new Set(laid.uvs.map(uvs => uvs.buffer)).size)).toEqual([1, 1]);
        expect(flat[0]!.uvs[0]!.buffer).not.toBe(flat[1]!.uvs[0]!.buffer);
    });

    it("should lay the faces of each of several shapes as its own list asks", () => {
        // Act
        const meshes = occt.shapesToMeshes({ shapes: [boxOf(1, 1, 1), cylinder(), boxOf(2, 2, 2)], unwraps: [[], [{ faces: [0] }], [{ faces: [1, 2] }, { faces: [3] }]] });

        // Assert
        expect(meshes.map(mesh => mesh.unwraps?.map(laid => laid.faces))).toEqual([[], [[0]], [[1, 2], [3]]]);
    });

    it("should give a mesh turned to Z up in right-handed coordinates the same layout as one left as it is", () => {
        // Arrange
        const shape = boxOf(10, 20, 30);
        const sets = [{}, { frame: LEANING }];

        inSystem(BaseInputs.Base.coordinateSystemEnum.rightHanded, () => {
            // Act
            const turned = occt.shapeToMesh({ shape, unwraps: sets, upAxis: loose("yUpToZUp") });

            // Assert
            const tidy = (mesh: Mesh): number[][][] => mesh.unwraps!.map(laid => laid.uvs.map(uvs => uvs.map(value => Number(value.toFixed(CLOSE)) + 0)));
            expect(tidy(turned)).toEqual(tidy(meshed(shape, sets)));
            expect(turned.faceList[0]?.vertexCoord).not.toEqual(meshed(shape).faceList[0]?.vertexCoord);
        });
    });

    it.each([
        ["no coordinate system set", undefined],
        ["left-handed coordinates", BaseInputs.Base.coordinateSystemEnum.leftHanded],
        ["right-handed coordinates", BaseInputs.Base.coordinateSystemEnum.rightHanded],
    ])("should stand images upright on the mesh a Z-up drawing gets, with %s", (_, system) => {
        inSystem(system, () => {
            // Act
            const mesh = occt.shapeToMesh({ shape: boxOf(10, 20, 30), unwraps: [{}], upAxis: loose("yUpToZUp") });

            // Assert
            expect(mesh.unwraps![0]!.uvs.map(fromFirst)).toEqual(boxMapped(mesh, Z_UP));
        });
    });

    it("should refuse sets that are not a list of objects, indexes that are not whole numbers from 0, frames that are none and lists that do not match the shapes", () => {
        // Arrange
        const shape = boxOf(1, 1, 1);
        const withUnwraps = (unwraps: unknown) => (): unknown => occt.shapeToMesh({ shape, unwraps: loose(unwraps) });
        const eachWith = (unwraps: unknown) => (): unknown => occt.shapesToMeshes({ shapes: [shape, shape], unwraps: loose(unwraps) });

        // Act
        const errors = [withUnwraps({}), withUnwraps([3]), withUnwraps([{ faces: [0.5] }]), withUnwraps([{ exceptFaces: 2 }]), withUnwraps([{ seams: [-1] }]), withUnwraps([{ frame: 3 }]), withUnwraps([{ frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [0, 2, 0] } }]), eachWith({}), eachWith([[]])].map(thrownBy);

        // Assert
        expect(errors.map(error => error.property)).toEqual(errors.map(() => "unwraps"));
        expect(errors.map(error => error.message)).toEqual([
            "`unwraps` is not a list of face sets, each an object with `faces`, `exceptFaces`, `seams` and `frame` when it needs them.",
            "`unwraps` is not a list of face sets, each an object with `faces`, `exceptFaces`, `seams` and `frame` when it needs them.",
            "`unwraps` holds 0.5, which is not an index: indexes are whole numbers from 0.",
            "`unwraps` is not a list of indexes.",
            "`unwraps` holds -1, which is not an index: indexes are whole numbers from 0.",
            "`unwraps` is not a frame: it needs `origin`, `normal` and `direction`, three finite numbers each.",
            "`unwraps` is not a frame: its `direction` runs along its `normal` or has no length.",
            "`unwraps` is not a list: it holds one list of face sets for each of the 2 shapes, an empty one for a shape that needs none.",
            "`unwraps` holds 1 lists: it holds one list of face sets for each of the 2 shapes, an empty one for a shape that needs none.",
        ]);
    });

    it("should mesh without layouts on a kernel that cannot lay faces flat", () => {
        // Arrange
        const original: unknown = Reflect.get(kernel, "UnwrapAtMeshNodes");
        Reflect.set(kernel, "UnwrapAtMeshNodes", undefined);

        // Act
        try {
            const mesh = meshed(boxOf(1, 1, 1), [{}]);

            // Assert
            expect(mesh.faceList).toHaveLength(6);
            expect("unwraps" in mesh).toBe(false);
        } finally {
            Reflect.set(kernel, "UnwrapAtMeshNodes", original);
        }
    });

    it("should free every kernel object it makes to lay faces flat", () => {
        // Arrange
        const shape = roundedBox();
        const opened = openWindow();

        // Act
        try {
            laidOf(shape);
        } finally {
            opened.close();
        }

        // Assert
        expect(namesOf(opened.made().filter(handle => !handle.isDeleted()))).toEqual([]);
    });
});
