import { describe, expect, it } from "vitest";
import type { UvFace, UvMapping } from "../helper-types";
import { WORLD_AXES, squareFrame } from "../geometry/frame-axes";
import type { FrameAxes } from "../geometry/frame-axes";
import { boxUvs, cylindricalUvs, layingAxesOf, mappedUvs, placedUvs, planarUvs, rightHandedTwin, rightHandedTwinFrame, sphericalUvs, worldScaledSurfaceUvs } from "./mesh-uvs";

const TILE = 600;
const SIDE = 600;
const RADIUS = 100;
const SEGMENTS = 64;

type Vec3 = [number, number, number];

function square(corner: Vec3, along: Vec3, up: Vec3, normal: Vec3, uvs?: number[]): UvFace {
    const points = [corner, [corner[0] + along[0], corner[1] + along[1], corner[2] + along[2]], [corner[0] + along[0] + up[0], corner[1] + along[1] + up[1], corner[2] + along[2] + up[2]], [corner[0] + up[0], corner[1] + up[1], corner[2] + up[2]]];
    return { positions: points.flat(), indices: [0, 1, 2, 0, 2, 3], normals: [normal, normal, normal, normal].flat(), uvs };
}

function cylinderBand(from: number, to: number, height: number, rising = 1): UvFace {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    for (let column = 0; column <= SEGMENTS; column++) {
        const angle = from + (to - from) * column / SEGMENTS;
        for (const z of [0, height]) {
            positions.push(RADIUS * Math.cos(angle), RADIUS * Math.sin(angle), z);
            normals.push(Math.cos(angle), Math.sin(angle), 0);
            uvs.push(angle, rising * z);
        }
    }
    const indices: number[] = [];
    for (let column = 0; column < SEGMENTS; column++) {
        const bottom = column * 2;
        indices.push(bottom, bottom + 2, bottom + 3, bottom, bottom + 3, bottom + 1);
    }
    return { positions, indices, normals, uvs };
}

function cube(): { face: UvFace; normal: Vec3 }[] {
    const s = SIDE;
    return [
        { normal: [1, 0, 0], face: square([s, 0, 0], [0, s, 0], [0, 0, s], [1, 0, 0]) },
        { normal: [-1, 0, 0], face: square([0, s, 0], [0, -s, 0], [0, 0, s], [-1, 0, 0]) },
        { normal: [0, 1, 0], face: square([s, s, 0], [-s, 0, 0], [0, 0, s], [0, 1, 0]) },
        { normal: [0, -1, 0], face: square([0, 0, 0], [s, 0, 0], [0, 0, s], [0, -1, 0]) },
        { normal: [0, 0, 1], face: square([0, 0, s], [s, 0, 0], [0, s, 0], [0, 0, 1]) },
        { normal: [0, 0, -1], face: square([s, 0, 0], [-s, 0, 0], [0, s, 0], [0, 0, -1]) },
    ];
}

function spans(uvs: readonly number[]): [number, number] {
    const us = uvs.filter((_, at) => at % 2 === 0);
    const vs = uvs.filter((_, at) => at % 2 === 1);
    return [Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs)];
}

function seenFromOutside(face: UvFace, uvs: readonly number[]): number {
    const p = (at: number): Vec3 => [face.positions[at * 3]!, face.positions[at * 3 + 1]!, face.positions[at * 3 + 2]!];
    const [a, b, c] = [face.indices[0]!, face.indices[1]!, face.indices[2]!];
    const e1 = p(b).map((value, axis) => value - p(a)[axis]!);
    const e2 = p(c).map((value, axis) => value - p(a)[axis]!);
    const du1 = uvs[b * 2]! - uvs[a * 2]!;
    const dv1 = uvs[b * 2 + 1]! - uvs[a * 2 + 1]!;
    const du2 = uvs[c * 2]! - uvs[a * 2]!;
    const dv2 = uvs[c * 2 + 1]! - uvs[a * 2 + 1]!;
    const det = du1 * dv2 - du2 * dv1;
    const right = e1.map((value, axis) => (value * dv2 - e2[axis]! * dv1) / det);
    const up = e1.map((value, axis) => -(e2[axis]! * du1 - value * du2) / det);
    const n = [face.normals![a * 3]!, face.normals![a * 3 + 1]!, face.normals![a * 3 + 2]!];
    const cross = [right[1]! * up[2]! - right[2]! * up[1]!, right[2]! * up[0]! - right[0]! * up[2]!, right[0]! * up[1]! - right[1]! * up[0]!];
    return Math.sign(cross[0]! * n[0]! + cross[1]! * n[1]! + cross[2]! * n[2]!);
}

const tile = { size: [TILE, TILE] as const, rotation: 0, offset: [0, 0] as const };

describe("texture coordinates laid on a face", () => {
    it("should repeat a 600 mm tile once over 600 mm of a plane, of a cylinder's arc and of every side of a box", () => {
        // Arrange
        const plane = square([0, 0, 0], [SIDE, 0, 0], [0, SIDE, 0], [0, 0, 1]);
        const arc = TILE / RADIUS;
        const band = cylinderBand(0, arc, SIDE);

        // Act
        const onPlane = spans(placedUvs(mappedUvs(plane, "box", WORLD_AXES), tile));
        const onCylinder = spans(placedUvs(cylindricalUvs(band, WORLD_AXES), tile));
        const onBox = cube().map(({ face }) => spans(placedUvs(boxUvs(face, WORLD_AXES), tile)));

        // Assert
        expect(onPlane[0]).toBeCloseTo(1, 12);
        expect(onPlane[1]).toBeCloseTo(1, 12);
        expect(onCylinder[0]).toBeCloseTo(1, 12);
        expect(onCylinder[1]).toBeCloseTo(1, 12);
        expect(onBox.flat().map(span => Math.round(span * 1e12) / 1e12)).toStrictEqual(Array<number>(12).fill(1));
    });

    it("should show no side of a box mirrored, v running down and up running along Z on the sides and along Y on top and bottom", () => {
        // Act
        const facings = cube().map(({ face }) => seenFromOutside(face, boxUvs(face, WORLD_AXES)));
        const side = boxUvs(cube()[0]!.face, WORLD_AXES);
        const top = boxUvs(cube()[4]!.face, WORLD_AXES);

        // Assert
        expect(facings).toStrictEqual([1, 1, 1, 1, 1, 1]);
        expect(side.slice(0, 8)).toStrictEqual([0, -0, SIDE, -0, SIDE, -SIDE, 0, -SIDE]);
        expect(top.slice(0, 8)).toStrictEqual([0, -0, SIDE, -0, SIDE, -SIDE, 0, -SIDE]);
    });

    it("should project along the frame's normal with planar, in the frame's own axes", () => {
        // Arrange
        const plane = square([10, 0, 0], [0, SIDE, 0], [0, 0, SIDE], [1, 0, 0]);
        const frame = squareFrame([10, 0, 0], [1, 0, 0], [0, 1, 0]) as FrameAxes;

        // Act
        const uvs = planarUvs(plane, frame);

        // Assert
        expect(uvs.map(value => Math.round(value * 1e9) / 1e9 + 0)).toStrictEqual([0, 0, SIDE, 0, SIDE, -SIDE, 0, -SIDE]);
    });

    it("should scale a cylinder's own parameters to arc lengths with surface, within the chord of its mesh, and agree with the cylindrical projection", () => {
        // Arrange
        const band = cylinderBand(0, Math.PI, SIDE);

        // Act
        const surface = worldScaledSurfaceUvs(band, WORLD_AXES);
        const projected = cylindricalUvs(band, WORLD_AXES);

        // Assert
        expect(spans(surface)[0] / (Math.PI * RADIUS)).toBeCloseTo(1, 3);
        expect(spans(surface)[1]).toBeCloseTo(SIDE, 9);
        expect(spans(projected)[0]).toBeCloseTo(Math.PI * RADIUS, 9);
        expect(seenFromOutside(band, surface)).toBe(1);
        expect(seenFromOutside(band, projected)).toBe(1);
    });

    it("should unwrap the angle across the half turn behind the X axis, so a face crossing it has no seam inside", () => {
        // Arrange
        const band = cylinderBand(Math.PI / 2, 3 * Math.PI / 2, SIDE);

        // Act
        const uvs = cylindricalUvs(band, WORLD_AXES);
        const steps = Array.from({ length: SEGMENTS }, (_, column) => uvs[(column + 1) * 4]! - uvs[column * 4]!);

        // Assert
        expect(spans(uvs)[0]).toBeCloseTo(Math.PI * RADIUS, 9);
        expect(steps.map(step => Math.round((step - Math.PI * RADIUS / SEGMENTS) * 1e9) / 1e9 + 0)).toStrictEqual(Array<number>(SEGMENTS).fill(0));
    });

    it("should turn u round where a face's own parameters would show the image mirrored from the side its normals face", () => {
        // Arrange
        const facing = square([0, 0, 0], [SIDE, 0, 0], [0, SIDE, 0], [0, 0, 1], [0, 0, SIDE, 0, SIDE, SIDE, 0, SIDE]);
        const mirrored = square([0, 0, 0], [SIDE, 0, 0], [0, SIDE, 0], [0, 0, 1], [0, 0, -SIDE, 0, -SIDE, SIDE, 0, SIDE]);

        // Act
        const kept = worldScaledSurfaceUvs(facing, WORLD_AXES);
        const turned = worldScaledSurfaceUvs(mirrored, WORLD_AXES);

        // Assert
        expect(kept).toStrictEqual([0, -0, SIDE, -0, SIDE, -SIDE, 0, -SIDE]);
        expect(turned).toStrictEqual([-0, -0, SIDE, -0, SIDE, -SIDE, -0, -SIDE]);
        expect(seenFromOutside(mirrored, turned)).toBe(1);
    });

    it("should turn u round by the side the triangles face where the face carries no normals", () => {
        // Arrange
        const mirrored = { ...square([0, 0, 0], [SIDE, 0, 0], [0, SIDE, 0], [0, 0, 1], [0, 0, -SIDE, 0, -SIDE, SIDE, 0, SIDE]), normals: undefined };
        const facing = { ...square([0, 0, 0], [SIDE, 0, 0], [0, SIDE, 0], [0, 0, 1], [0, 0, SIDE, 0, SIDE, SIDE, 0, SIDE]), normals: undefined };

        // Act
        const turned = worldScaledSurfaceUvs(mirrored, WORLD_AXES);

        // Assert
        expect(turned).toStrictEqual([-0, -0, SIDE, -0, SIDE, -SIDE, -0, -SIDE]);
        expect(worldScaledSurfaceUvs(facing, WORLD_AXES)).toStrictEqual([0, -0, SIDE, -0, SIDE, -SIDE, 0, -SIDE]);
    });

    it("should turn a curved face's image a half turn where its own parameters would hang it upside down against the frame's Z axis, and leave one lying level as it is", () => {
        // Arrange
        const band = cylinderBand(0, Math.PI, SIDE);
        const hanging = cylinderBand(0, Math.PI, SIDE, -1);
        const sideways = squareFrame([0, 0, 0], [1, 0, 0], [0, 1, 0]) as FrameAxes;

        // Act
        const upright = worldScaledSurfaceUvs(band, WORLD_AXES);
        const turned = worldScaledSurfaceUvs(hanging, WORLD_AXES);
        const level = worldScaledSurfaceUvs(hanging, sideways);

        // Assert
        expect(turned).toStrictEqual(upright);
        expect(seenFromOutside(hanging, turned)).toBe(1);
        expect(mappedUvs(hanging, "auto", WORLD_AXES)).toStrictEqual(upright);
        expect(level).toStrictEqual(upright.map(value => -value));
    });

    it("should project a flat face as box and scale a curved one's own parameters with auto, and fall back to box with no parameters", () => {
        // Arrange
        const plane = square([0, 0, 0], [SIDE, 0, 0], [0, SIDE, 0], [0, 0, 1], [5, 5, 6, 5, 6, 6, 5, 6]);
        const band = cylinderBand(0, 1, SIDE);
        const bare: UvFace = { positions: band.positions, indices: band.indices, normals: band.normals };

        // Act
        const flat = mappedUvs(plane, "auto", WORLD_AXES);
        const curved = mappedUvs(band, "auto", WORLD_AXES);
        const fallback = [mappedUvs(bare, "auto", WORLD_AXES), mappedUvs(bare, "surface", WORLD_AXES), mappedUvs(bare, "uv", WORLD_AXES)];

        // Assert
        expect(flat).toStrictEqual(boxUvs(plane, WORLD_AXES));
        expect(curved).toStrictEqual(worldScaledSurfaceUvs(band, WORLD_AXES));
        expect(fallback).toStrictEqual(Array(3).fill(boxUvs(bare, WORLD_AXES)));
        expect(mappedUvs(band, "uv", WORLD_AXES)).toStrictEqual(band.uvs);
        expect(mappedUvs(band, "triplanar", WORLD_AXES)).toStrictEqual(boxUvs(band, WORLD_AXES));
        expect(mappedUvs(band, "unwrap", WORLD_AXES)).toStrictEqual(boxUvs(band, WORLD_AXES));
    });

    it("should measure the longitude and latitude of a sphere's face as arc lengths at its radius", () => {
        // Arrange
        const points: number[] = [];
        const turns = [0, 0.5, 0.5, 0];
        const heights = [0, 0, 0.4, 0.4];
        turns.forEach((turn, at) => points.push(RADIUS * Math.cos(heights[at]!) * Math.cos(turn), RADIUS * Math.cos(heights[at]!) * Math.sin(turn), RADIUS * Math.sin(heights[at]!)));
        const face: UvFace = { positions: points, indices: [0, 1, 2, 0, 2, 3] };

        // Act
        const uvs = sphericalUvs(face, WORLD_AXES);

        // Assert
        expect(uvs[2]! - uvs[0]!).toBeCloseTo(0.5 * RADIUS, 9);
        expect(uvs[7]! - uvs[1]!).toBeCloseTo(-0.4 * RADIUS, 9);
    });

    it("should turn the image counterclockwise, move it right and up, and divide by its size when placing it", () => {
        // Arrange
        const uvs = [0, 0, 100, 0, 0, -100];

        // Act
        const turned = placedUvs(uvs, { size: [100, 100], rotation: 90, offset: [0, 0] });
        const moved = placedUvs(uvs, { size: [50, 200], rotation: 0, offset: [10, 20] });

        // Assert
        expect(turned.map(value => Math.round(value * 1e12) / 1e12 + 0)).toStrictEqual([0, 0, 0, 1, 1, 0]);
        expect(moved).toStrictEqual([-0.2, 0.1, 1.8, 0.1, -0.2, -0.4]);
    });

    it("should find a face's facing from its triangles when it carries no normals", () => {
        // Arrange
        const plane = square([0, 0, 0], [SIDE, 0, 0], [0, 0, SIDE], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
        const bare: UvFace = { positions: plane.positions, indices: plane.indices, uvs: plane.uvs };
        const band = cylinderBand(0, 1, SIDE);
        const curved: UvFace = { positions: band.positions, indices: band.indices, uvs: band.uvs };

        // Act
        const projected = boxUvs(bare, WORLD_AXES);
        const automatic = mappedUvs(bare, "auto", WORLD_AXES);
        const surface = mappedUvs(curved, "auto", WORLD_AXES);

        // Assert
        expect(projected).toStrictEqual(boxUvs(plane, WORLD_AXES));
        expect(automatic).toStrictEqual(projected);
        expect(surface).toStrictEqual(worldScaledSurfaceUvs(curved, WORLD_AXES));
        expect(spans(surface)[0] / RADIUS).toBeCloseTo(1, 3);
    });

    it("should give no coordinates for a face with no points, and project a face with no area along Z", () => {
        // Arrange
        const empty: UvFace = { positions: [], indices: [], uvs: [] };
        const line: UvFace = { positions: [0, 0, 0, 1, 2, 3, 2, 4, 6], indices: [0, 1, 2] };

        // Act
        const modes = (["auto", "planar", "box", "cylindrical", "spherical", "surface", "triplanar", "uv", "unwrap"] as const).map(mapping => mappedUvs(empty, mapping, WORLD_AXES));
        const flattened = boxUvs(line, WORLD_AXES);

        // Assert
        expect(modes).toStrictEqual(Array(9).fill([]));
        expect(flattened).toStrictEqual([0, -0, 1, -2, 2, -4]);
    });

    it("should pass over triangles whose own parameters or points span nothing when scaling a face's parameters", () => {
        // Arrange
        const face: UvFace = {
            positions: [0, 0, 0, SIDE, 0, 0, SIDE, SIDE, 0, 0, SIDE, 0, 0, 0, 0],
            indices: [0, 1, 2, 0, 2, 3, 0, 4, 1, 1, 2, 2],
            uvs: [0, 0, 1, 0, 1, 1, 0, 1, 0, 0],
        };
        const collapsed: UvFace = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], uvs: [3, 4, 3, 4, 3, 4] };

        // Act
        const scaled = worldScaledSurfaceUvs(face, WORLD_AXES);
        const kept = worldScaledSurfaceUvs(collapsed, WORLD_AXES);

        // Assert
        expect(scaled.slice(0, 8)).toStrictEqual([0, -0, SIDE, -0, SIDE, -SIDE, 0, -SIDE]);
        expect(kept).toStrictEqual([3, -4, 3, -4, 3, -4]);
    });

    it("should mirror a face's points and normals across the YZ plane and wind each triangle the other way for its right-handed twin, keeping its own parameters", () => {
        // Arrange
        const face = square([1, 2, 3], [SIDE, 0, 0], [0, SIDE, 0], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
        const bare: UvFace = { positions: face.positions, indices: face.indices };

        // Act
        const twin = rightHandedTwin(face);

        // Assert
        expect(Array.from(twin.positions)).toStrictEqual([-1, 2, 3, -601, 2, 3, -601, 602, 3, -1, 602, 3]);
        expect(Array.from(twin.indices)).toStrictEqual([0, 2, 1, 0, 3, 2]);
        expect(Array.from(twin.normals!)).toStrictEqual([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
        expect(twin.uvs).toBe(face.uvs);
        expect(rightHandedTwin(bare).normals).toBeUndefined();
    });

    it("should mirror a frame's origin, normal and direction across the YZ plane for its right-handed twin", () => {
        // Act
        const twin = rightHandedTwinFrame({ origin: [1, 2, 3], normal: [0.5, 0, 1], direction: [1, 1, 0] });

        // Assert
        expect(twin).toStrictEqual({ origin: [-1, 2, 3], normal: [-0.5, 0, 1], direction: [-1, 1, 0] });
    });

    it("should read every mapping the other way round from outside when laid on a face's right-handed twin, as a left-handed view needs", () => {
        // Arrange
        const band = cylinderBand(0, 1, SIDE);
        const turns = [0, 0.5, 0.5, 0];
        const heights = [0, 0, 0.4, 0.4];
        const normals = turns.flatMap((turn, at) => [Math.cos(heights[at]!) * Math.cos(turn), Math.cos(heights[at]!) * Math.sin(turn), Math.sin(heights[at]!)]);
        const globe: UvFace = { positions: normals.map(value => value * RADIUS), indices: [0, 1, 2, 0, 2, 3], normals };
        const cases: [UvFace, UvMapping][] = [
            ...cube().map(({ face }): [UvFace, UvMapping] => [face, "box"]),
            [cube()[4]!.face, "planar"], [band, "cylindrical"], [band, "surface"], [band, "auto"], [globe, "spherical"],
        ];

        // Act
        const facings = cases.map(([face, mapping]) => [seenFromOutside(face, mappedUvs(face, mapping, WORLD_AXES)), seenFromOutside(face, mappedUvs(rightHandedTwin(face), mapping, WORLD_AXES))]);

        // Assert
        expect(facings).toStrictEqual(cases.map(() => [1, -1]));
        expect(cases.map(([face, mapping]) => mappedUvs(face, mapping, WORLD_AXES, true))).toStrictEqual(cases.map(([face, mapping]) => mappedUvs(rightHandedTwin(face), mapping, WORLD_AXES)));
    });

    it("should square a frame into the axes coordinates are laid along, its twin's for a left-handed model, and name the part it cannot square", () => {
        // Act
        const [own, twin] = [false, true].map(leftHanded => layingAxesOf({ origin: [1, 2, 3], normal: [2, 0, 0], direction: [1, 1, 0] }, leftHanded));

        // Assert
        expect(own).toStrictEqual({ origin: [1, 2, 3], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] });
        expect(twin).toEqual({ origin: [-1, 2, 3], x: [0, 1, 0], y: [0, 0, -1], z: [-1, 0, 0] });
        expect(layingAxesOf({ origin: [0, 0, 0], normal: [0, 0, 1], direction: [0, 0, 1] }, false)).toBe("direction");
    });

    it("should leave the face it reads as it was", () => {
        // Arrange
        const band = cylinderBand(0, 1, SIDE);
        const before = JSON.stringify(band);

        // Act
        (["auto", "planar", "box", "cylindrical", "spherical", "surface", "triplanar", "uv", "unwrap"] as const).forEach(mapping => mappedUvs(band, mapping, WORLD_AXES));
        placedUvs(band.uvs!, tile);

        // Assert
        expect(JSON.stringify(band)).toBe(before);
    });
});
