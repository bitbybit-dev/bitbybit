import { describe, expect, it } from "vitest";
import { subdPlane, subdSphere } from "./create";
import { subdConnectPoints } from "./cuts";
import { subdInfo } from "./info";
import { subdLimitPoints, subdToMesh } from "./limit";
import { subdSoftMove } from "./moves";
import { subdThicken, subdThickenedStructure } from "./thicken";
import type { SubdCage } from "./subd-types";
import { expectNear } from "./__test__/subd-samples";

const pointNamed = (cage: SubdCage, id: string): number[] => cage.points[cage.pointIds!.indexOf(id)]!;

const bumpedPlane = (): SubdCage => subdSoftMove(subdPlane([0, 0, 0], 4, 4, 4, 4), [0.5, 0, 0], 1.5, [0, 1, 0], "easeInOutSine");

const droopAwayFromEdge = (shell: SubdCage, half: number, apart: number): number => {
    const positions = subdToMesh(shell, 3).positions;
    let droop = 0;
    for (let at = 0; at < positions.length; at += 3) {
        const [x, y, z] = [positions[at]!, positions[at + 1]!, positions[at + 2]!];
        if (y > -0.25 && Math.abs(x) <= half - apart && Math.abs(z) <= half - apart) {
            droop = Math.max(droop, -y);
        }
    }
    return droop;
};

describe("thickening a cage with a loop near its rim", () => {
    it("should run a loop of points rimLoop in from the open edge on both skins, the faces between it and the edge named after the face they came from and tagged as it is", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), tags: { lip: ["f0"] } };
        const border = subdInfo(plane).boundaryLoops[0]!;
        const inward = (value: number): number => (Math.abs(value) === 1 ? value * 0.75 : value);

        // Act
        const slab = subdThicken(plane, 0.5, "inside", 10, "inner", "rim", 0.25);

        // Assert
        expect(border).toHaveLength(8);
        border.forEach((id) => {
            const [x, , z] = pointNamed(plane, id) as [number, number, number];
            expectNear(pointNamed(slab, `${id}.i`), [inward(x), 0, inward(z)], 1e-12);
            expectNear(pointNamed(slab, `${id}.i.t`), [inward(x), -0.5, inward(z)], 1e-12);
        });
        expect(slab.points).toHaveLength(2 * (9 + 8));
        const strips = slab.faceIds!.filter((id) => /^f0\.i\d$/.test(id));
        expect(strips).toHaveLength(2);
        expect(slab.tags!["lip"]).toEqual(["f0", ...strips]);
        expect(slab.tags!["inner"]).toHaveLength(4 + 8);
        expect(slab.tags!["rim"]).toHaveLength(8);
        expect(slab.tags!["rim"]!.every((id) => /^f\d\.i\d\.r\d$/.test(id))).toBe(true);
        expect(subdInfo(slab).boundaryLoops).toHaveLength(0);
    });

    it.each([0, 3, 10])("should keep the corners a thickening without the loop keeps, under a rim of sharpness %i", (rimSharpness) => {
        // Arrange
        const plane = { ...bumpedPlane(), corners: ["p12"] };

        // Act
        const plain = subdThicken(plane, 0.2, "inside", rimSharpness, undefined, undefined);
        const looped = subdThicken(plane, 0.2, "inside", rimSharpness, undefined, undefined, 0.3);

        // Assert
        expect(looped.corners).toEqual(plain.corners);
    });

    it("should leave the curve of the open edge where it was under a sharp rim", () => {
        // Arrange
        const plane = bumpedPlane();
        const border = subdInfo(plane).boundaryLoops[0]!;
        const limitsOf = (shell: SubdCage): number[][] => {
            const limits = subdLimitPoints(shell, 2);
            return border.map((id) => limits[shell.pointIds!.indexOf(id)]!);
        };

        // Act
        const plain = limitsOf(subdThicken(plane, 0.2, "inside", 10, undefined, undefined));
        const looped = limitsOf(subdThicken(plane, 0.2, "inside", 10, undefined, undefined, 0.3));

        // Assert
        plain.forEach((point, at) => expectNear(looped[at]!, point, 1e-9));
    });

    it("should hold a skin flat nearer to a round rim", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 4, 4, 4, 4);

        // Act
        const plain = droopAwayFromEdge(subdThicken(plane, 0.5, "inside", 0, undefined, undefined), 2, 0.5);
        const looped = droopAwayFromEdge(subdThicken(plane, 0.5, "inside", 0, undefined, undefined, 0.2), 2, 0.5);

        // Assert
        expect(plain).toBeGreaterThan(0.02);
        expect(looped).toBeLessThan(1e-12);
    });

    it("should run a crease that reaches the open edge on across the loop to the edge, on both skins", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), creases: [{ a: "p1", b: "p4", sharpness: 5 }] };

        // Act
        const slab = subdThicken(plane, 0.2, "inside", 10, undefined, undefined, 0.25);

        // Assert
        expect(slab.creases).toEqual(expect.arrayContaining([
            { a: "p1.i", b: "p4", sharpness: 5 }, { a: "p1", b: "p1.i", sharpness: 5 },
            { a: "p1.i.t", b: "p4.t", sharpness: 5 }, { a: "p1.t", b: "p1.i.t", sharpness: 5 },
        ]));
    });

    it("should crease the edge from a point of the open edge to its copy once, as sharp as the sharpest crease that reached the point", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 2, 2, 2, 2);
        const split = { ...subdConnectPoints(plane, ["p1", "p3"]), creases: [{ a: "p1", b: "p4", sharpness: 5 }, { a: "p1", b: "p3", sharpness: 2 }] };

        // Act
        const slab = subdThicken(split, 0.2, "inside", 10, undefined, undefined, 0.1);

        // Assert
        const rungs = slab.creases!.filter((crease) => crease.b === `${crease.a}.i`);
        expect(rungs).toEqual([{ a: "p1", b: "p1.i", sharpness: 5 }, { a: "p3", b: "p3.i", sharpness: 2 }]);
    });

    it("should refuse a rimLoop that is not above 0, and one as wide as the faces beside the open edge, naming a face it would turn over", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 2, 2, 2, 2);

        // Act
        const none = (): unknown => subdThicken(plane, 0.2, "inside", 10, undefined, undefined, 0);
        const wide = (): unknown => subdThicken(plane, 0.2, "inside", 10, undefined, undefined, 1);
        const narrower = (): unknown => subdThicken(plane, 0.2, "inside", 10, undefined, undefined, 0.9);

        // Assert
        expect(none).toThrow(expect.objectContaining({ property: "rimLoop", message: "`rimLoop` must be a finite number above 0; it is 0." }));
        expect(wide).toThrow(expect.objectContaining({ property: "rimLoop", message: "A loop 1 in from the open edge would turn face \"f0\" over: the faces beside the edge are narrower than that there." }));
        expect(narrower).not.toThrow();
    });

    it("should thicken a closed cage as it does without the loop, since it has no open edge", () => {
        // Arrange
        const sphere = subdSphere([0, 0, 0], 5, 2);

        // Act
        const looped = subdThicken(sphere, 1, "inside", 10, undefined, undefined, 0.5);

        // Assert
        expect(looped).toEqual(subdThicken(sphere, 1, "inside", 10, undefined, undefined));
    });

    it("should leave the cage it was given unchanged", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), tags: { top: ["f0"] }, corners: ["p4"], creases: [{ a: "p3", b: "p4", sharpness: 2 }] };
        const copy = structuredClone(plane);

        // Act
        subdThicken(plane, 0.3, "both", 10, "inner", "rim", 0.2);

        // Assert
        expect(plane).toEqual(copy);
    });

    it.each(["inside", "outside", "both"])("should give the ids, faces, creases, corners and tags of a thickened cage with a loop without its points for %s, even of a cage whose points all lie at one place", (side) => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), tags: { top: ["f0"] }, corners: ["p4"], creases: [{ a: "p3", b: "p4", sharpness: 2 }] };
        const gathered = { ...plane, points: plane.points.map(() => [0, 0, 0] as [number, number, number]) };

        // Act
        const thickened = subdThicken(plane, 0.3, side, 10, "inner", "rim", 0.2);
        const structure = subdThickenedStructure(gathered, side, 10, "inner", "rim", 0.2);

        // Assert
        expect(structure.points).toEqual(thickened.points.map(() => [0, 0, 0]));
        expect({ ...structure, points: [] }).toEqual({ ...thickened, points: [] });
    });
});
