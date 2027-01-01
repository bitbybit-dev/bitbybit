import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { add3, cross3, dot3, length3, scale3 } from "../geometry/vectors";
import { icosphere } from "./mesh-primitives";
import { firstAlongRay } from "./mesh-ray";
import type { TriangleSource } from "../helper-types";

const facet: TriangleSource = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };

describe("firstAlongRay", () => {
    it("should tell the front of a triangle from its back", () => {
        // Arrange
        const above: Inputs.Base.Point3 = [0.2, 0.2, 1];
        const down: Inputs.Base.Vector3 = [0, 0, -1];

        // Act
        const hits = (["front", "back", "both"] as const).map((side) => firstAlongRay(facet, above, down, side)?.reach);

        // Assert
        expect(hits).toEqual([1, undefined, 1]);
    });

    it("should read points that are packed among other numbers", () => {
        // Arrange
        const packed: TriangleSource = { positions: new Float32Array([9, 9, 0, 0, 0, 9, 9, 1, 0, 0, 9, 9, 0, 1, 0]), indices: new Uint16Array([0, 1, 2]), first: 2, stride: 5 };

        // Act
        const hit = firstAlongRay(packed, [0.2, 0.2, 2], [0, 0, -1]);

        // Assert
        expect(hit).toMatchObject({ reach: 2, triangle: 0 });
    });

    it("should weigh the corners of the triangle so that they give the place it met", () => {
        // Arrange
        const corners: Inputs.Base.Point3[] = [[0, 0, 0], [4, 0, 1], [0, 2, 3]];
        const slanted: TriangleSource = { positions: [9, 9, 9, ...corners.flat()], indices: [0, 0, 0, 1, 2, 3] };
        const place = add3(add3(scale3(corners[0]!, 0.5), scale3(corners[1]!, 0.2)), scale3(corners[2]!, 0.3));

        // Act
        const hit = firstAlongRay(slanted, add3(place, [0.5, 0.25, 7]), [-0.5, -0.25, -7]);

        // Assert
        expect(hit?.triangle).toBe(1);
        [0.5, 0.2, 0.3].forEach((weight, corner) => { expect(hit?.weights[corner]).toBeCloseTo(weight, 12); });
    });

    it.each([1e-6, 1e-3, 1, 1e6])("should meet a triangle of the size %d as surely as any other", (size) => {
        // Arrange
        const scaled: TriangleSource = { positions: Array.from(facet.positions, (value) => value * size), indices: [0, 1, 2] };

        // Act
        const hit = firstAlongRay(scaled, [0.3 * size, 0.3 * size, size], [0, 0, -1]);

        // Assert
        expect(hit?.reach).toBeCloseTo(size, 12);
    });

    it("should leave out a triangle without an area, and points that are no numbers", () => {
        // Arrange
        const broken: TriangleSource = { positions: [0, 0, 0, 1, 1, 0, 2, 2, 0, NaN, 0, 0], indices: [0, 1, 2, 0, 1, 3] };

        // Act
        const hit = firstAlongRay(broken, [0.5, 0.5, 1], [0, 0, -1]);

        // Assert
        expect(hit).toBeUndefined();
    });

    it("should meet a mesh at once where a ray starts on it, however the mesh is turned and wherever it stands", () => {
        // Arrange
        const number = fc.integer({ min: -999, max: 999 }).map((value) => Math.sin(value));
        const point = fc.tuple(number, number, number);
        const share = fc.double({ min: 0.05, max: 0.45, noNaN: true });

        // Act
        const holds = fc.property(point, point, point, point, share, share, fc.constantFrom(0, 100, 1e4), (a, first, second, direction, along, aside, away) => {
            const normal = cross3(first, second);
            const steep = Math.abs(dot3(normal, direction)) / (length3(normal) * length3(direction) || 1);
            fc.pre(length3(normal) > 0.01 && length3(direction) > 0.1 && steep > 0.05);
            const corner = add3(a, [away, away, away]);
            const facing: TriangleSource = { positions: [corner, add3(corner, first), add3(corner, second)].flat(), indices: [0, 1, 2] };
            const start = add3(corner, add3(scale3(first, along), scale3(second, aside)));
            const hit = firstAlongRay(facing, start, direction);
            return hit !== undefined && hit.reach >= 0 && hit.reach < 1e-6;
        });

        // Assert
        fc.assert(holds, { numRuns: 1000 });
    });

    it("should miss a triangle that the ray only runs along, however it is turned", () => {
        // Arrange
        const facing: TriangleSource = { positions: [
            -2.099606408319767, -0.21019907470139043, 1.229337855429748, -3.068748433546345, 0.03263971563489515, 1.1869933534520845, -2.3243924601995114, -1.0103214963935474, 1.7854631481343644,
        ], indices: [0, 1, 2] };

        // Act
        const hit = firstAlongRay(facing, [-0.8356805135058443, -3.096243920450432, 2.9824027374989237], [-0.969142025226578, 0.24283879033628558, -0.04234450197766359]);

        // Assert
        expect(hit).toBeUndefined();
    });

    it("should let no ray slip through a closed mesh, along its edges and corners too", () => {
        // Arrange
        const { positions, indices } = icosphere(2);
        const along = fc.double({ min: -1, max: 1, noNaN: true });
        const way = fc.oneof(
            fc.tuple(along, along, along).filter((each) => Math.hypot(...each) > 0.1),
            fc.integer({ min: 0, max: indices.length / 3 - 1 }).chain((triangle) => fc.double({ min: 0, max: 1, noNaN: true }).map((share): [number, number, number] => {
                const corner = (index: number, axis: number): number => positions[indices[triangle * 3 + index]! * 3 + axis]!;
                const between = (axis: number): number => corner(0, axis) * (1 - share) + corner(1, axis) * share;
                return [between(0), between(1), between(2)];
            })),
        );

        // Act
        const holds = fc.property(way, (direction) => {
            const hit = firstAlongRay({ positions, indices }, [0, 0, 0], direction);
            const reached = (hit?.reach ?? 0) * Math.hypot(...direction);
            return reached > 0.9 && reached < 1 + 1e-9 && firstAlongRay({ positions, indices }, [0, 0, 0], direction, "front") === undefined;
        });

        // Assert
        fc.assert(holds, { numRuns: 400 });
    });
});
