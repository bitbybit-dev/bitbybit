import { describe, it, expect } from "vitest";
import { checkDrawableMesh, checkedDrawableMeshes, checkIndexedMesh, checkKeptDesignMesh } from "./mesh-checks";
import type { DrawableShapeMesh } from "./draw-helper-types";
import type { KeptDesignMesh } from "./draw-appearance";
import type * as Inputs from "./inputs";

const triangleFace = (faceIndex: number): DrawableShapeMesh["faceList"][number] => ({
    faceIndex,
    vertexCoord: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normalCoord: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    triIndexes: new Uint32Array([0, 1, 2]),
    numberOfTriangles: 1,
    uvs: new Float32Array(0),
    centerPoint: null,
    centerNormal: null,
});

const meshOfFaces = (faceList: unknown[]): DrawableShapeMesh => ({ faceList, edgeList: [], pointsList: [] }) as DrawableShapeMesh;

const keptOf = (mesh: DrawableShapeMesh): KeptDesignMesh<DrawableShapeMesh> => ({ shapeHash: "box-shape", mesh });

describe("a mesh a drawer is about to draw", () => {
    it("should let a mesh through whose faces hold whole points and triangles, as lists or typed arrays", () => {
        // Arrange
        const lists = { faceIndex: 4, vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0], normalCoord: [], triIndexes: [0, 1, 2] };

        // Act
        const check = (): void => checkDrawableMesh(meshOfFaces([triangleFace(0), lists]));

        // Assert
        expect(check).not.toThrow();
    });

    it("should name the face by its index, not its place in the list, when its positions do not come in threes", () => {
        // Arrange
        const tenCoordinates = { ...triangleFace(7), vertexCoord: [0, 0, 0, 1, 0, 0, 0, 1, 0, 5] };

        // Act
        const check = (): void => checkDrawableMesh(meshOfFaces([triangleFace(0), tenCoordinates]));

        // Assert
        expect(check).toThrow("Face 7 cannot be drawn: it holds 10 position values and 3 indexes; both must be whole points and triangles, three values each.");
    });

    it("should refuse a face whose indexes do not come in threes", () => {
        // Arrange
        const fourIndexes = { ...triangleFace(2), triIndexes: [0, 1, 2, 0] };

        // Act
        const check = (): void => checkDrawableMesh(meshOfFaces([fourIndexes]));

        // Assert
        expect(check).toThrow("Face 2 cannot be drawn: it holds 9 position values and 4 indexes; both must be whole points and triangles, three values each.");
    });

    it("should refuse a face whose positions or indexes are not a list of numbers", () => {
        // Arrange
        const positionsAsRecord = { ...triangleFace(3), vertexCoord: { 0: 0, 1: 0, 2: 0 } };
        const noIndexes = { ...triangleFace(5), triIndexes: null };

        // Act
        const record = (): void => checkDrawableMesh(meshOfFaces([positionsAsRecord]));
        const missing = (): void => checkDrawableMesh(meshOfFaces([noIndexes]));

        // Assert
        expect(record).toThrow("Face 3 cannot be drawn: its positions and its triangle indexes must each be a list of numbers.");
        expect(missing).toThrow("Face 5 cannot be drawn: its positions and its triangle indexes must each be a list of numbers.");
    });

    it("should name a face without an index by its place in the list", () => {
        // Arrange
        const unnamed = { vertexCoord: [0, 0], triIndexes: [] };

        // Act
        const check = (): void => checkDrawableMesh(meshOfFaces([triangleFace(0), unnamed]));

        // Assert
        expect(check).toThrow("The face at 1 cannot be drawn: it holds 2 position values and 0 indexes; both must be whole points and triangles, three values each.");
    });

    it("should let a mesh without a list of faces through, since it has none to draw", () => {
        // Arrange
        const edgesOnly: unknown = { edgeList: [], pointsList: [] };

        // Act
        const check = (): void => checkDrawableMesh(edgesOnly as DrawableShapeMesh);

        // Assert
        expect(check).not.toThrow();
    });

    it("should let a missing mesh through, which has no faces to draw", () => {
        // Arrange
        const missing: unknown = undefined;

        // Act
        const check = (): void => checkDrawableMesh(missing as DrawableShapeMesh);

        // Assert
        expect(check).not.toThrow();
    });
});

describe("a mesh a caller hands back to keep for a design part", () => {
    it("should let through the meshes a drawer handed out, and a structured clone of them", () => {
        // Arrange
        const kept = keptOf(meshOfFaces([triangleFace(0), triangleFace(1)]));

        // Act
        const handedOut = (): void => checkKeptDesignMesh(kept);
        const cloned = (): void => checkKeptDesignMesh(structuredClone(kept));

        // Assert
        expect(handedOut).not.toThrow();
        expect(cloned).not.toThrow();
    });

    it("should refuse a mesh whose buffers were handed away to another thread, which leaves them empty", () => {
        // Arrange
        const kept = keptOf(meshOfFaces([triangleFace(0), triangleFace(1)]));
        const buffers = kept.mesh.faceList.flatMap(face => [face.vertexCoord, face.normalCoord, face.triIndexes].map(values => (values as Float32Array | Uint32Array).buffer as ArrayBuffer));
        structuredClone(kept, { transfer: buffers });

        // Act
        const check = (): void => checkKeptDesignMesh(kept);

        // Assert
        expect(kept.mesh.faceList[0]!.triIndexes).toHaveLength(0);
        expect(check).toThrow("The mesh kept for box-shape cannot be drawn: face 0 counts 1 triangles but holds no indexes, as a mesh does once its buffers were handed away to another thread. Post the meshes keptDesignMeshes hands out without transferring their buffers.");
    });

    it("should refuse a mesh stored as JSON, whose typed arrays come back as plain records", () => {
        // Arrange
        const kept = keptOf(meshOfFaces([triangleFace(0)]));
        const restored = JSON.parse(JSON.stringify(kept)) as KeptDesignMesh<DrawableShapeMesh>;

        // Act
        const check = (): void => checkKeptDesignMesh(restored);

        // Assert
        expect(check).toThrow("The mesh kept for box-shape cannot be drawn: face 0 holds its positions, normals or indexes as something other than a list of numbers, as typed arrays stored as JSON come back. Keep the meshes in a store that keeps typed arrays, such as IndexedDB.");
    });

    it("should refuse a kept face whose numbers do not come in threes", () => {
        // Arrange
        const kept = keptOf(meshOfFaces([{ ...triangleFace(3), normalCoord: new Float32Array(4) }]));

        // Act
        const check = (): void => checkKeptDesignMesh(kept);

        // Assert
        expect(check).toThrow("The mesh kept for box-shape cannot be drawn: face 3 holds 9 position values, 4 normal values and 3 indexes; each must come in threes.");
    });

    it("should let through a kept face that has no triangles to draw", () => {
        // Arrange
        const kept = keptOf(meshOfFaces([{ ...triangleFace(0), vertexCoord: new Float32Array(0), normalCoord: new Float32Array(0), triIndexes: new Uint32Array(0), numberOfTriangles: 0 }]));

        // Act
        const check = (): void => checkKeptDesignMesh(kept);

        // Assert
        expect(check).not.toThrow();
    });
});

describe("an indexed mesh a caller hands to a drawer", () => {
    const triangle = (): Inputs.Base.IndexedMesh => ({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] });

    const loose = (mesh: unknown): Inputs.Base.IndexedMesh => mesh as Inputs.Base.IndexedMesh;

    it("should let through a mesh of whole points and triangles, with normals or without", () => {
        // Arrange
        const withNormals = { ...triangle(), normals: [0, 0, 1, 0, 0, 1, 0, 0, 1] };

        // Act
        const checks = [(): void => checkIndexedMesh(triangle()), (): void => checkIndexedMesh(withNormals)];

        // Assert
        checks.forEach(check => expect(check).not.toThrow());
    });

    it("should refuse positions or indices that are not lists of numbers", () => {
        // Act
        const check = (): void => checkIndexedMesh(loose({ positions: "0 0 0", indices: [0, 1, 2] }));

        // Assert
        expect(check).toThrow("The indexed mesh cannot be drawn: its positions and its indices must each be a list of numbers.");
    });

    it("should refuse positions or indices that do not come in threes, naming the mesh as asked", () => {
        // Act
        const shortPositions = (): void => checkIndexedMesh({ positions: [0, 0, 0, 1, 0], indices: [0, 1, 2] }, "Indexed mesh 2");
        const shortIndices = (): void => checkIndexedMesh({ ...triangle(), indices: [0, 1] });

        // Assert
        expect(shortPositions).toThrow("Indexed mesh 2 cannot be drawn: it holds 5 position values and 3 indices; both must be whole points and triangles, three values each.");
        expect(shortIndices).toThrow("The indexed mesh cannot be drawn: it holds 9 position values and 2 indices; both must be whole points and triangles, three values each.");
    });

    it("should refuse a position that is not a finite number", () => {
        // Act
        const check = (): void => checkIndexedMesh({ ...triangle(), positions: [0, 0, 0, 1, Number.NaN, 0, 0, 1, 0] });

        // Assert
        expect(check).toThrow("The indexed mesh cannot be drawn: position value 4 is NaN, not a finite number.");
    });

    it("should refuse normals that do not give one direction per point, or are not numbers", () => {
        // Act
        const fewer = (): void => checkIndexedMesh({ ...triangle(), normals: [0, 0, 1] });
        const notAList = (): void => checkIndexedMesh(loose({ ...triangle(), normals: "up" }));
        const notFinite = (): void => checkIndexedMesh({ ...triangle(), normals: [0, 0, 1, 0, 0, Number.POSITIVE_INFINITY, 0, 0, 1] });

        // Assert
        expect(fewer).toThrow("The indexed mesh cannot be drawn: it holds 3 normal values for 9 position values; give one direction of three values per point, or no normals.");
        expect(notAList).toThrow("The indexed mesh cannot be drawn: it holds normals that are not a list of numbers for 9 position values; give one direction of three values per point, or no normals.");
        expect(notFinite).toThrow("The indexed mesh cannot be drawn: normal value 5 is Infinity, not a finite number.");
    });

    it("should refuse a triangle that points past the last point, below the first or between two", () => {
        // Act
        const past = (): void => checkIndexedMesh({ ...triangle(), indices: [1, 2, 3] });
        const below = (): void => checkIndexedMesh({ ...triangle(), indices: [-1, 0, 1] });
        const between = (): void => checkIndexedMesh({ ...triangle(), indices: [0, 0.5, 2] });

        // Assert
        expect(past).toThrow("The indexed mesh cannot be drawn: a triangle points at point 3 of its 3 points; indices are whole numbers that count the points from 0.");
        expect(below).toThrow("a triangle points at point -1 of its 3 points");
        expect(between).toThrow("a triangle points at point 0.5 of its 3 points");
    });
});

describe("the meshes the worker made of several shapes", () => {
    it("should hand them back when there is one mesh of faces and edges per shape", () => {
        // Arrange
        const meshes = [meshOfFaces([triangleFace(0)]), meshOfFaces([])];

        // Act
        const checked = checkedDrawableMeshes(meshes, 2);

        // Assert
        expect(checked).toBe(meshes);
    });

    it.each([
        ["no list", { faceList: [], edgeList: [] }],
        ["a mesh too few", [meshOfFaces([])]],
        ["a mesh without edges", [meshOfFaces([]), { faceList: [] }]],
        ["nothing in a mesh's place", [meshOfFaces([]), null]],
    ])("should refuse %s, counting the shapes", (_name, meshes) => {
        // Act
        const check = (): unknown => checkedDrawableMeshes(meshes, 2);

        // Assert
        expect(check).toThrow("Meshing 2 shapes did not return one mesh of faces and edges per shape.");
    });

    it("should refuse a mesh with a face that cannot be drawn", () => {
        // Act
        const check = (): unknown => checkedDrawableMeshes([meshOfFaces([{ ...triangleFace(7), vertexCoord: [0, 0] }])], 1);

        // Assert
        expect(check).toThrow(/^Face 7 cannot be drawn/);
    });
});
