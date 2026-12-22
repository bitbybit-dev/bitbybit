import { describe, expect, it } from "vitest";
import { expectNear } from "../helpers/subd/__test__/subd-samples";
import * as Inputs from "../../inputs";
import { Subd } from "./subd";

const subd = new Subd();

describe("subd.limit", () => {
    it("should mesh at level 3 when no level is given, with a normal for every point", () => {
        // Arrange
        const cage = subd.create.box({});

        // Act
        const mesh = subd.limit.toMesh({ cage });

        // Assert
        expect(mesh.positions).toHaveLength(386 * 3);
        expect(mesh.indices).toHaveLength(384 * 3 * 2);
        expect(mesh.normals).toHaveLength(mesh.positions.length);
    });

    it("should land a cube's corners at a half and give unit normals pointing out", () => {
        // Arrange
        const cage = subd.create.box({});

        // Act
        const points = subd.limit.limitPoints({ cage, level: 1 });
        const normals = subd.limit.limitNormals({ cage });

        // Assert
        points.forEach((point) => point.forEach((value) => expect(Math.abs(value)).toBeCloseTo(0.5, 14)));
        normals.forEach((normal, at) => expect(normal[0] * points[at]![0] + normal[1] * points[at]![1] + normal[2] * points[at]![2]).toBeGreaterThan(0));
    });

    it("should find points and frames at addresses, singly and many at once, at level 3 by default", () => {
        // Arrange
        const cage = subd.create.plane({ width: 4, length: 4, widthSpans: 2, lengthSpans: 2 });
        const addresses = subd.limit.addressesOnGrid({ cage, faces: ["f3"] });

        // Act
        const point = subd.limit.pointAt({ cage, address: { face: "f3", u: 0.5, v: 0.5 } });
        const frame = subd.limit.frameAt({ cage, address: { face: "f3", u: 0.5, v: 0.5 }, level: 3 });
        const points = subd.limit.pointsAt({ cage, addresses });
        const frames = subd.limit.framesAt({ cage, addresses });

        // Assert
        expect(point[1]).toBe(0);
        expect(frame.origin).toEqual(point);
        expect(frame.normal).toEqual([0, 1, 0]);
        expect(addresses).toHaveLength(16);
        expect(points).toHaveLength(16);
        expect(frames[0]!.origin).toEqual(points[0]);
    });

    it("should read texture coordinates at addresses at level 3 by default, and mesh them with the cage", () => {
        // Arrange
        const cage = subd.create.cage({
            points: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
            faces: [[0, 3, 2, 1]],
            uvs: { coordinates: [[0, 0], [1, 0], [1, 1], [0, 1]] },
        });

        // Act
        const uvs = subd.limit.uvsAt({ cage, addresses: [{ face: "f0", u: 0.5, v: 0.5 }, { face: "f0", u: 0, v: 1 }] });
        const mesh = subd.limit.toMesh({ cage });

        // Assert
        expectNear(uvs.flat(), [0.5, 0.5, 1, 0], 1e-14);
        expect(mesh.uvs).toHaveLength(81 * 2);
        expect(() => subd.limit.uvsAt({ cage: subd.create.box({}), addresses: [] })).toThrow(expect.objectContaining({ property: "cage" }));
    });

    it("should give a patch of texture coordinates for each patch of a cage that has them, its corners at the held corners' coordinates", () => {
        // Arrange
        const cage = subd.create.cage({
            points: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
            faces: [[0, 3, 2, 1]],
            uvs: { coordinates: [[0, 0], [1, 0], [1, 1], [0, 1]] },
        });

        // Act
        const network = subd.limit.toNurbsPatches({ cage });

        // Assert
        expect(network.uvPatches).toHaveLength(network.patches.length);
        const poles = network.uvPatches![0]!.poles;
        const corners = [poles[0]![0]!, poles.at(-1)![0]!, poles.at(-1)!.at(-1)!, poles[0]!.at(-1)!];
        expectNear(corners.flat(), [0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0], 1e-12);
    });

    it("should find frames at cage points at level 3 by default, in the order of the ids", () => {
        // Arrange
        const cage = subd.create.box({});
        const ids = ["p7", "p0"];

        // Act
        const frames = subd.limit.framesAtPoints({ cage, ids });

        // Assert
        expect(frames.map((frame) => frame.origin)).toEqual(ids.map((id) => subd.limit.limitPoints({ cage, level: 3 })[Number(id.slice(1))]));
        expect(() => subd.limit.framesAtPoints({ cage, ids: ["p9"] })).toThrow(expect.objectContaining({ property: "ids" }));
    });

    it("should compile a map at level 3 by default and evaluate it into a new array or the one given", () => {
        // Arrange
        const cage = subd.create.box({});
        const map = subd.limit.compile({ cage });
        const output = new Float32Array(map.limitPointCount * 6);

        // Act
        const made = subd.limit.evaluate({ map, points: cage.points.flat() });
        const filled = subd.limit.evaluate({ map, points: cage.points.flat(), output });

        // Assert
        expect(map.level).toBe(3);
        expect(made).toBeInstanceOf(Float64Array);
        expect(filled).toBe(output);
        expectNear(Array.from(made.subarray(0, map.limitPointCount * 3)), subd.limit.toMesh({ cage }).positions, 1e-14);
    });

    it("should refuse levels, addresses, counts and maps out of range, naming the property", () => {
        // Arrange
        const cage = subd.create.box({});
        const map = subd.limit.compile({ cage, level: 1 });

        // Act & Assert
        expect(() => subd.limit.toMesh({ cage, level: 9 })).toThrow(expect.objectContaining({ property: "level" }));
        expect(() => subd.limit.limitPoints({ cage, level: 0 })).toThrow(expect.objectContaining({ property: "level" }));
        expect(() => subd.limit.pointAt({ cage, address: { face: "f6", u: 0, v: 0 } })).toThrow(expect.objectContaining({ property: "address" }));
        expect(() => subd.limit.framesAt({ cage, addresses: [{ face: "f0", u: 2, v: 0 }] })).toThrow(expect.objectContaining({ property: "addresses" }));
        expect(() => subd.limit.addressesOnGrid({ cage, count: 65 })).toThrow(expect.objectContaining({ property: "count" }));
        expect(() => subd.limit.compile({ cage: { points: [[0, 0, 0]], faces: [] } })).toThrow(expect.objectContaining({ property: "cage" }));
        expect(() => subd.limit.evaluate({ map, points: [0, 0, 0] })).toThrow(expect.objectContaining({ property: "points" }));
        expect(() => subd.limit.evaluate({ map: { ...map, weight: [] }, points: cage.points.flat() })).toThrow(expect.objectContaining({ property: "map" }));
    });

    it("should make tangent-continuous patches when no continuity is given, one per face of a box", () => {
        // Arrange
        const cage = subd.create.box({});

        // Act
        const unset = subd.limit.toNurbsPatches({ cage });
        const tangent = subd.limit.toNurbsPatches({ cage, continuity: Inputs.Base.patchContinuityEnum.tangent });

        // Assert
        expect(unset).toStrictEqual(tangent);
        expect(unset.patches).toHaveLength(cage.faces.length);
        expect(unset.seams).toHaveLength(cage.faces.length * 2);
    });
});
