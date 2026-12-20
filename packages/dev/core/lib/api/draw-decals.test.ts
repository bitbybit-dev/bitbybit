import { describe, it, expect } from "vitest";
import { decalMeshesOf } from "./draw-decals";
import { lookGroupsOf, lookedMeshOf } from "./draw-appearance";
import type { LookMeshSource } from "./draw-appearance";
import { lookUvsOf } from "./draw-look-maps";
import type { DecalMesh } from "./draw-decals-types";
import type * as Models from "./models";

const plate = (faceIndex: number, z: number, xs: readonly [number, number] = [-5, 5]) => ({
    faceIndex,
    vertexCoord: [xs[0], -5, z, xs[1], -5, z, xs[1], 5, z, xs[0], 5, z],
    normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    triIndexes: [0, 1, 2, 0, 2, 3],
});

const underside = (faceIndex: number, z: number) => ({
    faceIndex,
    vertexCoord: [-5, -5, z, 5, -5, z, 5, 5, z, -5, 5, z],
    normalCoord: [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1],
    triIndexes: [0, 2, 1, 0, 3, 2],
});

const logo = (more: Partial<Models.OCCT.DesignBuiltDecal> = {}): Models.OCCT.DesignBuiltDecal => ({
    id: "logo",
    image: { url: "logo.png", sha256: "cd34" },
    faces: [0],
    frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] },
    size: [4, 2],
    ...more,
});

const pointsOf = (values: ArrayLike<number>, size: number): number[][] =>
    Array.from({ length: values.length / size }, (_, at) => Array.from({ length: size }, (__, axis) => values[at * size + axis]!));

const areaOf = (decal: Pick<DecalMesh, "positions" | "indices">): number => {
    const points = pointsOf(decal.positions, 3);
    let area = 0;
    for (let at = 0; at < decal.indices.length; at += 3) {
        const [a, b, c] = [points[decal.indices[at]!]!, points[decal.indices[at + 1]!]!, points[decal.indices[at + 2]!]!];
        area += ((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)) / 2;
    }
    return area;
};

const uvAt = (decal: DecalMesh, x: number, y: number): number[] => {
    const at = pointsOf(decal.positions, 3).findIndex(point => Math.abs(point[0]! - x) < 1e-6 && Math.abs(point[1]! - y) < 1e-6);
    return [decal.uvs[at * 2]!, decal.uvs[at * 2 + 1]!].map(value => Math.round(value * 1e6) / 1e6 + 0);
};

describe("the decals of a shape as meshes", () => {
    it("should cut a decal from the face it lists inside its box, lifted a thousandth of its larger side, with its image laid across once", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };

        // Act
        const [decal, ...rest] = decalMeshesOf(mesh, [logo()], false);

        // Assert
        expect(rest).toStrictEqual([]);
        const points = pointsOf(decal!.positions, 3);
        expect(points.every(([x, y, z]) => Math.abs(x!) <= 2 + 1e-6 && Math.abs(y!) <= 1 + 1e-6 && Math.abs(z! - 0.004) < 1e-6)).toBe(true);
        expect(areaOf(decal!)).toBeCloseTo(8, 5);
        expect(pointsOf(decal!.uvs, 2).every(([u, v], at) => Math.abs(u! - (points[at]![0]! / 4 + 0.5)) < 1e-6 && Math.abs(v! - (0.5 - points[at]![1]! / 2)) < 1e-6)).toBe(true);
        expect(pointsOf(decal!.normals, 3).every(([x, y, z]) => x === 0 && y === 0 && z === 1)).toBe(true);
        expect(decal!.faceRanges).toStrictEqual([{ face: 0, start: 0, count: decal!.indices.length }]);
        expect(decal!.decal).toStrictEqual(logo());
    });

    it("should keep to the faces the decal lists and leave out the triangles facing away from its frame", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0), underside(1, -0.5), plate(2, 0.5)] };

        // Act
        const [decal] = decalMeshesOf(mesh, [logo({ faces: [0, 1] })], false);

        // Assert
        expect(decal!.faceRanges.map(range => range.face)).toStrictEqual([0]);
        expect(areaOf(decal!)).toBeCloseTo(8, 5);
    });

    it("should lay the image as on the faces mirrored across the YZ plane in a left-handed scene, keeping the triangles where and as they are", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };

        // Act
        const [right] = decalMeshesOf(mesh, [logo()], false);
        const [left] = decalMeshesOf(mesh, [logo()], true);

        // Assert
        expect([uvAt(right!, 2, 1), uvAt(right!, -2, -1)]).toStrictEqual([[1, 0], [0, 1]]);
        expect([uvAt(left!, 2, 1), uvAt(left!, -2, -1)]).toStrictEqual([[1, 1], [0, 0]]);
        expect(areaOf(left!)).toBeCloseTo(8, 5);
        expect(pointsOf(left!.normals, 3).every(([x, y, z]) => x === 0 && y === 0 && z === 1)).toBe(true);
    });

    it("should turn the image and its box by the decal's rotation", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };

        // Act
        const [decal] = decalMeshesOf(mesh, [logo({ rotation: 90 })], false);

        // Assert
        expect(pointsOf(decal!.positions, 3).every(([x, y]) => Math.abs(x!) <= 1 + 1e-6 && Math.abs(y!) <= 2 + 1e-6)).toBe(true);
        expect([uvAt(decal!, 1, 2), uvAt(decal!, -1, -2)]).toStrictEqual([[1, 1], [0, 0]]);
    });

    it("should leave out a decal that covers nothing and one whose direction runs along its normal, keeping the order of the rest", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };
        const away = logo({ id: "away", frame: { origin: [20, 20, 0], normal: [0, 0, 1], direction: [1, 0, 0] } });
        const upright = logo({ id: "upright", frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [0, 0, 1] } });

        // Act
        const decals = decalMeshesOf(mesh, [away, logo({ id: "first" }), upright, logo({ id: "second" })], false);

        // Assert
        expect(decals.map(decal => decal.decal.id)).toStrictEqual(["first", "second"]);
        expect(decalMeshesOf(mesh, undefined, false)).toStrictEqual([]);
    });

    it("should leave out a decal whose text has not been drawn into an image yet", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };
        const lettered: Models.OCCT.DesignBuiltDecal = {
            id: "lettered",
            text: { text: "Oak", color: "#000000", background: "#ffffff", backgroundOpacity: 0, align: "center", lineSpacing: 1.4, letterSpacing: 0, padding: 0.1, strokeWidth: 0.12, resolution: 32 },
            faces: [0],
            frame: logo().frame,
            size: [4, 2],
        };

        // Act
        const decals = decalMeshesOf(mesh, [lettered, logo()], false);

        // Assert
        expect(decals.map(decal => decal.decal.id)).toStrictEqual(["logo"]);
    });

    it("should take every face that shares a listed index, each with its own range", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0, [-5, 0]), plate(0, 0, [0, 5])] };

        // Act
        const [decal] = decalMeshesOf(mesh, [logo()], false);

        // Assert
        const [first, second] = decal!.faceRanges;
        expect([first!.face, first!.start, second!.face, second!.start]).toStrictEqual([0, 0, 0, first!.count]);
        expect(first!.count + second!.count).toBe(decal!.indices.length);
        expect(areaOf(decal!)).toBeCloseTo(8, 5);
    });

    it("should leave the mesh and the decals it is given as they were", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };
        const decals = [logo()];
        const before = structuredClone({ mesh, decals });

        // Act
        decalMeshesOf(mesh, decals, true);

        // Assert
        expect({ mesh, decals }).toStrictEqual(before);
    });
});

describe("the decals of a looked mesh", () => {
    it("should follow the looks, each with its span, wound as the faces are, with its triangles in the ranges of the face under it", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };
        const groups = lookGroupsOf(undefined, [0], "#ff0000");
        const [decal] = decalMeshesOf(mesh, [logo()], false);

        // Act
        const looked = lookedMeshOf(mesh, groups, { reverseWinding: true }, [logo()]);

        // Assert
        const count = decal!.indices.length;
        expect(looked.decals).toStrictEqual([{ decal: logo(), vertexStart: 4, vertexCount: decal!.positions.length / 3, indexStart: 6, indexCount: count }]);
        expect(looked.faceRanges).toStrictEqual([{ face: 0, start: 0, count: 6 }, { face: 0, start: 6, count }]);
        expect([...looked.positions.slice(12)]).toStrictEqual([...decal!.positions]);
        expect([...looked.uvs!]).toStrictEqual([0, 0, 0, 0, 0, 0, 0, 0, ...decal!.uvs]);
        const reversed = Array.from(decal!.indices, (_, at) => decal!.indices[at - at % 3 + [0, 2, 1][at % 3]!]! + 4);
        expect([...looked.indices.slice(6)]).toStrictEqual(reversed);
    });

    it("should keep the images of a look at the start of the texture coordinates when decals follow", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };
        const maps: Models.OCCT.DesignBuiltMaps = { size: [2, 2], baseColor: { url: "oak.png" } };
        const groups = lookGroupsOf({ maps, faces: [] }, [0], "#ff0000");
        const [decal] = decalMeshesOf(mesh, [logo()], true);

        // Act
        const looked = lookedMeshOf(mesh, groups, { leftHanded: true }, [logo()]);

        // Assert
        const faceUvs = lookUvsOf([{ look: groups[0]!.look, faces: mesh.faceList }], true)!;
        expect([...looked.uvs!]).toStrictEqual([...faceUvs, ...decal!.uvs]);
    });

    it("should hold no decals, nor texture coordinates for looks without images, when no decal is drawn", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [plate(0, 0)] };
        const groups = lookGroupsOf(undefined, [0], "#ff0000");

        // Act
        const plain = lookedMeshOf(mesh, groups);
        const missed = lookedMeshOf(mesh, groups, {}, [logo({ faces: [3] })]);

        // Assert
        expect(["decals" in plain, "uvs" in plain, "decals" in missed, "uvs" in missed]).toStrictEqual([false, false, false, false]);
        expect(missed.faceRanges).toStrictEqual([{ face: 0, start: 0, count: 6 }]);
    });
});
