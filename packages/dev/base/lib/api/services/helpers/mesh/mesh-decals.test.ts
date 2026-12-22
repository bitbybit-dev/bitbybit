import { describe, expect, it } from "vitest";
import type { DecalBox, DecalMesh, UvFace } from "../helper-types";
import { WORLD_AXES } from "../geometry/frame-axes";
import type { FrameAxes } from "../geometry/frame-axes";
import { cross3, dot3, length3, subtract3, vectorAt } from "../geometry/vectors";
import { decalMeshOf } from "./mesh-decals";

type Vec3 = [number, number, number];

const BOX: DecalBox = { size: [1, 1], depth: 1, rotation: 0, lift: 0 };
const FLIPPED: FrameAxes = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, -1, 0], z: [0, 0, -1] };
const EXACT = 12;

function plate(half: number, height = 0, withNormals = true): UvFace {
    const positions = [[-half, -half, height], [half, -half, height], [half, half, height], [-half, half, height]].flat();
    return { positions, indices: [0, 1, 2, 0, 2, 3], normals: withNormals ? [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1] : undefined };
}

function pointsOf(values: readonly number[]): Vec3[] {
    return Array.from({ length: values.length / 3 }, (_, at) => vectorAt(values, at));
}

function trianglesOf(mesh: DecalMesh): Vec3[] {
    return Array.from({ length: mesh.indices.length / 3 }, (_, at) => {
        const [a, b, c] = [0, 1, 2].map(corner => vectorAt(mesh.positions, mesh.indices[at * 3 + corner]!));
        return cross3(subtract3(b!, a!), subtract3(c!, a!));
    });
}

function areaOf(mesh: DecalMesh): number {
    return trianglesOf(mesh).reduce((sum, normal) => sum + length3(normal) / 2, 0);
}

function uvAt(mesh: DecalMesh, point: Vec3): number[] {
    const at = pointsOf(mesh.positions).findIndex(candidate => candidate.every((value, axis) => Math.abs(value - point[axis]!) < 1e-12));
    return [mesh.uvs[at * 2]!, mesh.uvs[at * 2 + 1]!];
}

describe("decalMeshOf", () => {
    it("should cut the middle of a larger face to the decal's box, wound as the face is", () => {
        // Act
        const decal = decalMeshOf(plate(1), WORLD_AXES, BOX);

        // Assert
        expect(areaOf(decal)).toBeCloseTo(1, EXACT);
        expect(pointsOf(decal.positions).filter(([x, y]) => Math.abs(x) > 0.5 || Math.abs(y) > 0.5)).toStrictEqual([]);
        expect([...new Set(trianglesOf(decal).map(normal => Math.sign(dot3(normal, [0, 0, 1]))))]).toStrictEqual([1]);
    });

    it("should lay u along X and v down the image from the box's top left corner", () => {
        // Act
        const decal = decalMeshOf(plate(0.5), WORLD_AXES, BOX);

        // Assert
        expect(uvAt(decal, [-0.5, 0.5, 0])).toStrictEqual([0, 0]);
        expect(uvAt(decal, [0.5, 0.5, 0])).toStrictEqual([1, 0]);
        expect(uvAt(decal, [0.5, -0.5, 0])).toStrictEqual([1, 1]);
    });

    it("should stretch the image over a box wider than it is tall", () => {
        // Act
        const decal = decalMeshOf(plate(2), WORLD_AXES, { ...BOX, size: [2, 1] });

        // Assert
        expect(areaOf(decal)).toBeCloseTo(2, EXACT);
        expect(uvAt(decal, [-1, 0.5, 0])).toStrictEqual([0, 0]);
        expect(uvAt(decal, [1, -0.5, 0])).toStrictEqual([1, 1]);
    });

    it("should share the face's points inside the box and keep a point on a wall once", () => {
        // Act
        const decal = decalMeshOf(plate(0.5), WORLD_AXES, BOX);

        // Assert
        expect(decal.positions).toHaveLength(12);
        expect(decal.indices).toStrictEqual([0, 1, 2, 0, 2, 3]);
    });

    it("should give each triangle its own points and normal when the face has no normals", () => {
        // Act
        const decal = decalMeshOf(plate(0.5, 0, false), WORLD_AXES, BOX);

        // Assert
        expect(decal.positions).toHaveLength(18);
        expect(pointsOf(decal.normals)).toStrictEqual(Array.from({ length: 6 }, () => [0, 0, 1]));
    });

    it("should leave out a triangle that only touches the box along a wall", () => {
        // Arrange
        const sliver: UvFace = { positions: [0.5, -0.2, 0, 1, 0, 0, 0.5, 0.2, 0], indices: [0, 1, 2], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1] };

        // Act
        const decal = decalMeshOf(sliver, WORLD_AXES, BOX);

        // Assert
        expect(decal).toStrictEqual({ positions: [], indices: [], normals: [], uvs: [] });
    });

    it("should leave out triangles that face away from the frame", () => {
        // Act
        const decal = decalMeshOf(plate(1), FLIPPED, BOX);

        // Assert
        expect(decal).toStrictEqual({ positions: [], indices: [], normals: [], uvs: [] });
    });

    it("should leave out what lies beyond half the box's depth from the frame", () => {
        // Act
        const beyond = decalMeshOf(plate(1, 0.6), WORLD_AXES, BOX);
        const within = decalMeshOf(plate(1, 0.4), WORLD_AXES, BOX);

        // Assert
        expect(beyond.indices).toStrictEqual([]);
        expect(areaOf(within)).toBeCloseTo(1, EXACT);
    });

    it("should lift every point along its normal", () => {
        // Act
        const decal = decalMeshOf(plate(1), WORLD_AXES, { ...BOX, lift: 0.25 });

        // Assert
        expect([...new Set(pointsOf(decal.positions).map(point => point[2]))]).toStrictEqual([0.25]);
    });

    it("should turn the image counterclockwise by the rotation, seen from the frame's positive side", () => {
        // Act
        const decal = decalMeshOf(plate(0.5), WORLD_AXES, { ...BOX, rotation: 90 });

        // Assert
        const corners = [...uvAt(decal, [-0.5, -0.5, 0]), ...uvAt(decal, [-0.5, 0.5, 0])];
        expect(corners.map(value => Math.round(value * 1e12) / 1e12 + 0)).toStrictEqual([0, 0, 1, 0]);
    });

    it("should give unit normals where it cuts between the face's tilted normals", () => {
        // Arrange
        const face: UvFace = { positions: [-2, -2, 0, 2, -2, 0, 0, 2, 0], indices: [0, 1, 2], normals: [-0.6, 0, 0.8, 0.6, 0, 0.8, 0, 0.6, 0.8] };

        // Act
        const decal = decalMeshOf(face, WORLD_AXES, BOX);

        // Assert
        expect([...new Set(pointsOf(decal.normals).map(normal => Math.round(length3(normal) * 1e12) / 1e12))]).toStrictEqual([1]);
    });

    it("should cut a left-handed face's decal from its twin and mirror it back, so the image runs the other way across the same place", () => {
        // Act
        const [own, mirrored] = [false, true].map(leftHanded => decalMeshOf(plate(1), WORLD_AXES, BOX, leftHanded)) as [DecalMesh, DecalMesh];

        // Assert
        expect(areaOf(mirrored)).toBeCloseTo(1, EXACT);
        expect(trianglesOf(mirrored).every(normal => normal[2] > 0)).toBe(true);
        expect(uvAt(own, [-0.5, 0.5, 0])).toEqual([0, 0]);
        expect(uvAt(mirrored, [-0.5, 0.5, 0])).toEqual([1, 0]);
    });

    it("should not change the face it is given", () => {
        // Arrange
        const face = plate(1);
        const before = structuredClone(face);

        // Act
        decalMeshOf(face, WORLD_AXES, { ...BOX, lift: 0.1, rotation: 30 });

        // Assert
        expect(face).toStrictEqual(before);
    });
});
