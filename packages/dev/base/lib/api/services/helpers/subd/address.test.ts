import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { surfacePointAt } from "../nurbs/surface-operations";
import { subdAddressesOnGrid, subdFrameAt, subdFramesAt, subdFramesAtPoints, subdPointAt, subdPointsAt } from "./address";
import { subdCylinder, subdPlane } from "./create";
import { subdLimitPoints } from "./limit";
import { expectNear, gridCage, heightAt, unitCube } from "./__test__/subd-samples";

type Point3 = Inputs.Base.Point3;

const GRID_SPANS = 8;

const gridSurface = (): Inputs.Base.NurbsSurface => {
    const knots = Array.from({ length: GRID_SPANS + 5 }, (_, at) => at);
    return {
        degreeU: 3,
        degreeV: 3,
        poles: Array.from({ length: GRID_SPANS + 1 }, (_, i) => Array.from({ length: GRID_SPANS + 1 }, (__, j): Point3 => [i, j, heightAt(i, j)])),
        knotsU: knots,
        multiplicitiesU: knots.map(() => 1),
        knotsV: knots,
        multiplicitiesV: knots.map(() => 1),
    };
};

const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((sum, value, at) => sum + value * b[at]!, 0);

describe("surface addresses", () => {
    it("should land the corners of a face's parameters on the limit points of its corners", () => {
        // Arrange
        const cage = unitCube();
        const limit = subdLimitPoints(cage, 3);

        // Act
        const corners = cage.faceIds!.map((face) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => subdPointAt(cage, { face, u: u!, v: v! }, 3)));

        // Assert
        corners.forEach((points, face) => points.forEach((point, corner) => expectNear(point, limit[cage.faces[face]![corner]!]!, 1e-14)));
    });

    it("should find the uniform bicubic B-spline exactly where the parameters fall on the mesh's points", () => {
        // Arrange
        const cage = gridCage(GRID_SPANS);
        const surface = gridSurface();
        const face = 3 * GRID_SPANS + 4;

        // Act
        const points = [[0.25, 0.75], [0.5, 0.5], [0.75, 0.125]].map(([u, v]) => subdPointAt(cage, { face: `f${face}`, u: u!, v: v! }, 3));

        // Assert
        expectNear(points[0]!, surfacePointAt(surface, 3.25 + 2, 4.75 + 2), 1e-12);
        expectNear(points[1]!, surfacePointAt(surface, 3.5 + 2, 4.5 + 2), 1e-12);
        expectNear(points[2]!, surfacePointAt(surface, 3.75 + 2, 4.125 + 2), 1e-12);
    });

    it("should follow the B-spline closely between the mesh's points as the level rises", () => {
        // Arrange
        const cage = gridCage(GRID_SPANS);
        const surface = gridSurface();

        // Act
        const point = subdPointAt(cage, { face: `f${3 * GRID_SPANS + 4}`, u: 0.3, v: 0.6 }, 5);

        // Assert
        expectNear(point, surfacePointAt(surface, 3.3 + 2, 4.6 + 2), 1e-4);
    });

    it("should give a frame whose direction follows u across the face and whose normal faces out", () => {
        // Arrange
        const cage = gridCage(GRID_SPANS);

        // Act
        const frame = subdFrameAt(cage, { face: `f${3 * GRID_SPANS + 4}`, u: 0.4, v: 0.4 }, 4);

        // Assert
        expect(frame.direction[0]).toBeGreaterThan(0.5);
        expect(frame.normal[2]).toBeGreaterThan(0.5);
        expect(dot(frame.normal, frame.direction)).toBeCloseTo(0, 12);
        expect(Math.hypot(...frame.normal)).toBeCloseTo(1, 12);
    });

    it("should keep u's direction through every level, whichever quarter of the face the address falls in", () => {
        // Arrange
        const cage = subdPlane([0, 0, 0], 4, 4, 1, 1);

        // Act
        const frames = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]].map(([u, v]) => subdFrameAt(cage, { face: "f0", u: u!, v: v! }, 4));

        // Assert
        frames.forEach((frame) => {
            expectNear(frame.normal, [0, 1, 0], 1e-12);
            expectNear(frame.direction, [0, 0, 1], 1e-12);
        });
    });

    it("should address a face that is not four-sided by its corner quads, from its corner to its middle", () => {
        // Arrange
        const cage = subdCylinder([0, 0, 0], 2, 2, 6, 1, true);
        const cap = cage.faces.findIndex((face) => face.length === 6);
        const limit = subdLimitPoints(cage, 3);

        // Act
        const corner = subdPointAt(cage, { face: `f${cap}.2`, u: 0, v: 0 }, 3);
        const middle = subdPointAt(cage, { face: `f${cap}.0`, u: 1, v: 1 }, 3);
        const otherMiddle = subdPointAt(cage, { face: `f${cap}.4`, u: 1, v: 1 }, 3);

        // Assert
        expectNear(corner, limit[cage.faces[cap]![2]!]!, 1e-14);
        expectNear(middle, otherMiddle, 1e-14);
        expect(Math.hypot(middle[0], middle[2])).toBeLessThan(1e-12);
    });

    it("should give many points and frames as the single calls do", () => {
        // Arrange
        const cage = unitCube();
        const addresses = [{ face: "f1", u: 0.1, v: 0.9 }, { face: "f4", u: 0.5, v: 0.3 }];

        // Act
        const points = subdPointsAt(cage, addresses, 2);
        const frames = subdFramesAt(cage, addresses, 2);

        // Assert
        expect(points).toEqual(addresses.map((address) => subdPointAt(cage, address, 2)));
        expect(frames).toEqual(addresses.map((address) => subdFrameAt(cage, address, 2)));
    });

    it("should give a cage point's frame at the corner of the earliest face holding it, a corner quad's on a face that is not four-sided", () => {
        // Arrange
        const cage: Inputs.Base.SubdCage = {
            points: [[1, 0, 0], [0.3, 0.95, 0], [-0.8, 0.6, 0], [-0.8, -0.6, 0], [0.3, -0.95, 0], [2, 0.5, 0], [1.2, 1.6, 0]],
            faces: [[0, 1, 2, 3, 4], [1, 0, 5, 6]],
        };
        const limit = subdLimitPoints(cage, 3);

        // Act
        const frames = subdFramesAtPoints(cage, ["p0", "p5", "p2"], 3);

        // Assert
        expect(frames[0]).toEqual(subdFrameAt(cage, { face: "f0.0", u: 0, v: 0 }, 3));
        expect(frames[1]).toEqual(subdFrameAt(cage, { face: "f1", u: 1, v: 1 }, 3));
        expect(frames[2]).toEqual(subdFrameAt(cage, { face: "f0.2", u: 0, v: 0 }, 3));
        [0, 5, 2].forEach((point, at) => expectNear(frames[at]!.origin, limit[point]!, 1e-14));
    });

    it("should refuse point ids the cage does not hold or names a second time", () => {
        // Arrange
        const cage = unitCube();

        // Act & Assert
        expect(() => subdFramesAtPoints(cage, ["p8"], 2)).toThrow(expect.objectContaining({ property: "ids", message: expect.stringMatching(/names no point of the cage/) as string }));
        expect(() => subdFramesAtPoints(cage, ["p1", "p1"], 2)).toThrow(/a second time/);
        expect(() => subdFramesAtPoints(cage, "p1", 2)).toThrow(/is not a list of point ids/);
        expect(subdFramesAtPoints(cage, [], 2)).toEqual([]);
    });

    it("should refuse an address naming no face, a face that is not four-sided, or parameters outside 0 to 1", () => {
        // Arrange
        const cylinder = subdCylinder([0, 0, 0], 2, 2, 6, 1, true);
        const cap = cylinder.faces.findIndex((face) => face.length === 6);

        // Act & Assert
        expect(() => subdPointAt(unitCube(), { face: "f9", u: 0, v: 0 }, 2)).toThrow(expect.objectContaining({ property: "address", message: expect.stringMatching(/names no face of the cage/) as string }));
        expect(() => subdPointAt(cylinder, { face: `f${cap}`, u: 0, v: 0 }, 2)).toThrow(/a face of 6 points; address one of its corner quads/);
        expect(() => subdPointAt(cylinder, { face: `f${cap}.6`, u: 0, v: 0 }, 2)).toThrow(/names no face of the cage/);
        expect(() => subdPointAt(unitCube(), { face: "f0", u: 1.5, v: 0 }, 2)).toThrow("`address.u` must be a finite number from 0 to 1; it is 1.5.");
        expect(() => subdPointAt(unitCube(), "f0", 2)).toThrow(/is not a surface address/);
        expect(() => subdPointsAt(unitCube(), [{ face: "f0", u: 0, v: Number.NaN }], 2)).toThrow(expect.objectContaining({ property: "addresses", message: expect.stringMatching(/`addresses\[0\].v`/) as string }));
        expect(() => subdPointsAt(unitCube(), "f0", 2)).toThrow(/is not a list/);
    });

    it("should put addresses at the middles of an even grid on each face, and on each corner quad of the other faces", () => {
        // Arrange
        const cylinder = subdCylinder([0, 0, 0], 2, 2, 6, 1, true);
        const cap = cylinder.faces.findIndex((face) => face.length === 6);

        // Act
        const onCube = subdAddressesOnGrid(unitCube(), undefined, 2);
        const onCap = subdAddressesOnGrid(cylinder, [`f${cap}`], 1);

        // Assert
        expect(onCube).toHaveLength(6 * 4);
        expect(onCube.slice(0, 4)).toEqual([{ face: "f0", u: 0.25, v: 0.25 }, { face: "f0", u: 0.25, v: 0.75 }, { face: "f0", u: 0.75, v: 0.25 }, { face: "f0", u: 0.75, v: 0.75 }]);
        expect(onCap.map((address) => address.face)).toEqual([0, 1, 2, 3, 4, 5].map((corner) => `f${cap}.${corner}`));
        expect(() => subdPointsAt(cylinder, onCap, 2)).not.toThrow();
    });

    it("should refuse a grid count out of range and faces the cage does not have", () => {
        // Act & Assert
        expect(() => subdAddressesOnGrid(unitCube(), undefined, 0)).toThrow(expect.objectContaining({ property: "count" }));
        expect(() => subdAddressesOnGrid(unitCube(), ["f6"], 2)).toThrow(expect.objectContaining({ property: "faces" }));
    });
});
