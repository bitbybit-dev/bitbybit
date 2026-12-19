import { describe, expect, it } from "vitest";
import { length3 } from "../geometry/vectors";
import { subdBox, subdCylinder, subdPlane, subdSphere } from "./create";
import { subdInfo } from "./info";
import { subdLimitPoints } from "./limit";
import { subdSoftMove } from "./moves";
import { subdThicken, subdThickenedStructure } from "./thicken";
import { subdDeleteFaces } from "./welding";
import type { SubdCage, SubdCrease } from "./subd-types";

const pointNamed = (cage: SubdCage, id: string): number[] => cage.points[cage.pointIds!.indexOf(id)]!;

const rounded = (points: readonly (readonly number[])[]): number[][] => points.map((point) => point.map((value) => Number(value.toFixed(12)) + 0));

const creasedAlongBoxEdges = (box: SubdCage, sharpness: number): SubdCage => {
    const creases = new Map<string, SubdCrease>();
    box.faces.forEach((corners) => corners.forEach((a, slot) => {
        const b = corners[(slot + 1) % corners.length]!;
        const middle = [0, 1, 2].map((axis) => (box.points[a]![axis]! + box.points[b]![axis]!) / 2);
        if (middle.filter((value) => Math.abs(value) === 1).length === 2) {
            creases.set([a, b].sort().join(), { a: box.pointIds![a]!, b: box.pointIds![b]!, sharpness });
        }
    }));
    return { ...box, creases: [...creases.values()] };
};

describe("thickening a cage", () => {
    it("should give an open cage a second skin behind its faces, joined to it by a rim of four-sided faces creased sharp", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 1, 1), tags: { top: ["f0"] } };

        // Act
        const slab = subdThicken(plane, 0.5, "inside", 10, "inner", "rim");

        // Assert
        expect(slab.pointIds).toEqual(["p0", "p1", "p2", "p3", "p0.t", "p1.t", "p2.t", "p3.t"]);
        expect(slab.points.slice(0, 4)).toEqual(plane.points);
        expect(rounded(slab.points.slice(4))).toEqual([[-1, -0.5, -1], [-1, -0.5, 1], [1, -0.5, -1], [1, -0.5, 1]]);
        expect(slab.faces).toEqual([[0, 1, 3, 2], [4, 6, 7, 5], [1, 0, 4, 5], [3, 1, 5, 7], [2, 3, 7, 6], [0, 2, 6, 4]]);
        expect(slab.faceIds).toEqual(["f0", "f0.t", "f0.r0", "f0.r1", "f0.r2", "f0.r3"]);
        expect(slab.tags).toEqual({ top: ["f0"], inner: ["f0.t"], rim: ["f0.r0", "f0.r1", "f0.r2", "f0.r3"] });
        expect(slab.creases).toEqual([
            { a: "p0", b: "p1", sharpness: 10 }, { a: "p0.t", b: "p1.t", sharpness: 10 },
            { a: "p1", b: "p3", sharpness: 10 }, { a: "p1.t", b: "p3.t", sharpness: 10 },
            { a: "p3", b: "p2", sharpness: 10 }, { a: "p3.t", b: "p2.t", sharpness: 10 },
            { a: "p2", b: "p0", sharpness: 10 }, { a: "p2.t", b: "p0.t", sharpness: 10 },
        ]);
        expect(slab.corners).toEqual(["p0", "p1", "p2", "p3", "p0.t", "p1.t", "p2.t", "p3.t"]);
        expect(subdInfo(slab).boundaryLoops).toHaveLength(0);
    });

    it("should leave the smooth surface of the cage it was given where it was, under a sharp rim", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 4, 4, 4, 4);
        const bumped = subdSoftMove(plane, [0.5, 0, 0], 1.5, [0, 1, 0], "easeInOutSine");
        const ids = bumped.pointIds!;

        // Act
        const slab = subdThicken(bumped, 0.2, "inside", 10, undefined, undefined);

        // Assert
        const before = subdLimitPoints(bumped, 2);
        const after = subdLimitPoints(slab, 2);
        ids.forEach((id, at) => {
            const kept = after[slab.pointIds!.indexOf(id)]!;
            before[at]!.forEach((value, axis) => expect(kept[axis]).toBeCloseTo(value, 12));
        });
    });

    it("should put the smooth skins the thickness apart, not only the cage's faces", () => {
        // Arrange
        const sphere = subdSphere([0, 0, 0], 10, 2);
        const count = sphere.points.length;

        // Act
        const hollow = subdThicken(sphere, 1, "inside", 10, undefined, undefined);

        // Assert
        const limit = subdLimitPoints(hollow, 1);
        const gaps = limit.slice(0, count).map((outer, at) => length3(outer) - length3(limit[count + at] as [number, number, number]));
        gaps.forEach((gap) => expect(gap).toBeCloseTo(1, 1));
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.05);
    });

    it("should make a closed cage hollow, its second skin facing in, with no rim", () => {
        // Arrange
        const box = subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 });

        // Act
        const hollow = subdThicken(box, 0.25, "inside", 10, undefined, "rim");

        // Assert
        expect(hollow.faces).toHaveLength(12);
        expect(hollow.faces.slice(6)).toEqual(box.faces.map((corners) => [corners[0]! + 8, ...corners.slice(1).reverse().map((corner) => corner + 8)]));
        expect(hollow.creases).toBeUndefined();
        expect(hollow.tags).toBeUndefined();
        expect(rounded([pointNamed(hollow, "p0.t")])).toEqual(rounded([pointNamed(box, "p0").map((value) => value * (1 - (0.25 * Math.sqrt(3)) / 1.5))]));
    });

    it("should move corners and points on sharp creases the thickness in from each face they touch, and a semi-sharp crease part of the way", () => {
        // Arrange
        const cube = subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 });
        const cornered = { ...cube, corners: cube.pointIds };
        const box = subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 2, heightSpans: 2, lengthSpans: 2 });
        const inwardOf = (cage: SubdCage, id: string): number => 1 - pointNamed(subdThicken(cage, 0.1, "inside", 10, undefined, undefined), id)[0]!;
        const onEdge = box.pointIds![box.points.findIndex((point) => point[0] === 1 && point[1] === 1 && point[2] === 0)]!;
        const corner = box.pointIds![box.points.findIndex((point) => point[0] === 1 && point[1] === 1 && point[2] === 1)]!;

        // Act
        const heldShell = subdThicken(cornered, 0.1, "inside", 10, undefined, undefined);
        const sharpShell = subdThicken(creasedAlongBoxEdges(box, 10), 0.1, "inside", 10, undefined, undefined);
        const smooth = inwardOf(box, `${onEdge}.t`);
        const semiSharp = inwardOf(creasedAlongBoxEdges(box, 0.5), `${onEdge}.t`);

        // Assert
        expect(rounded(heldShell.points.slice(8))).toEqual(rounded(cube.points.map((point) => point.map((value) => value * 0.9))));
        expect(rounded([pointNamed(sharpShell, `${onEdge}.t`), pointNamed(sharpShell, `${corner}.t`)])).toEqual([[0.9, 0.9, 0], [0.9, 0.9, 0.9]]);
        expect(semiSharp).toBeGreaterThan(smooth + 0.005);
        expect(semiSharp).toBeLessThan(0.1);
    });

    it("should grow the second skin in front of the faces for outside, and split the thickness across both sides for both", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 2, 2, 1, 1);

        // Act
        const outside = subdThicken(plane, 0.5, "outside", 10, undefined, undefined);
        const both = subdThicken(plane, 0.5, "both", 10, undefined, undefined);

        // Assert
        expect(outside.points.slice(0, 4)).toEqual(plane.points);
        expect(rounded(outside.points.slice(4)).map((point) => point[1])).toEqual([0.5, 0.5, 0.5, 0.5]);
        expect(outside.faces.slice(0, 2)).toEqual([[0, 2, 3, 1], [4, 5, 7, 6]]);
        expect(outside.faces[2]).toEqual([5, 4, 0, 1]);
        expect(rounded(both.points).map((point) => point[1])).toEqual([0.25, 0.25, 0.25, 0.25, -0.25, -0.25, -0.25, -0.25]);
        expect(both.faces.slice(0, 2)).toEqual([[0, 1, 3, 2], [4, 6, 7, 5]]);
    });

    it("should carry creases, corners and symmetry onto the second skin, and crease the rim only as sharp as asked", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), creases: [{ a: "p3", b: "p4", sharpness: 2 }], corners: ["p4"], symmetry: { origin: [0, 0, 0] as [number, number, number], normal: [1, 0, 0] as [number, number, number] } };

        // Act
        const soft = subdThicken(plane, 0.1, "inside", 0, undefined, undefined);
        const rounder = subdThicken(plane, 0.1, "inside", 3, undefined, undefined);

        // Assert
        expect(soft.creases).toEqual([{ a: "p3", b: "p4", sharpness: 2 }, { a: "p3.t", b: "p4.t", sharpness: 2 }]);
        expect(soft.corners).toEqual(["p4", "p4.t"]);
        expect(soft.symmetry).toEqual(plane.symmetry);
        expect(rounder.creases).toHaveLength(2 + 16);
        expect(rounder.creases!.slice(2).every((crease) => crease.sharpness === 3)).toBe(true);
        expect(rounder.corners).toEqual(["p4", "p4.t"]);
    });

    it("should crease the rim's edges as sharp as the rim asks, in place of a crease the open boundary had", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 1, 1), creases: [{ a: "p0", b: "p1", sharpness: 4 }] };

        // Act
        const slab = subdThicken(plane, 0.5, "inside", 10, undefined, undefined);

        // Assert
        expect(slab.creases!.filter((crease) => [crease.a, crease.b].sort().join() === "p0,p1")).toEqual([{ a: "p0", b: "p1", sharpness: 10 }]);
        expect(slab.creases!.filter((crease) => [crease.a, crease.b].sort().join() === "p0.t,p1.t")).toEqual([{ a: "p0.t", b: "p1.t", sharpness: 10 }]);
        expect(slab.creases!.some((crease) => crease.sharpness === 4)).toBe(false);
    });

    it("should thicken an open dome as evenly at its rim as at its top", () => {
        // Arrange
        const sphere = subdSphere([0, 0, 0], 10, 2);
        const lowest = sphere.faceIds!.filter((_, face) => sphere.faces[face]!.every((corner) => sphere.points[corner]![1] < -1));
        const dome = subdDeleteFaces(sphere, lowest);

        // Act
        const shell = subdThicken(dome, 0.5, "inside", 10, undefined, undefined);

        // Assert
        const limit = subdLimitPoints(shell, 1);
        const outer = dome.pointIds!.map((id) => limit[shell.pointIds!.indexOf(id)]!);
        const inner = dome.pointIds!.map((id) => limit[shell.pointIds!.indexOf(`${id}.t`)]!);
        const gaps = outer.map((point, at) => length3(point) - length3(inner[at] as [number, number, number]));
        gaps.forEach((gap) => expect(gap).toBeCloseTo(0.5, 1));
    });

    const square = subdPlane([0, 0, 0], 2, 2, 1, 1);
    const folded = { points: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, 0, 0], [0, 0, 1]], faces: [[0, 3, 2, 1], [1, 2, 5, 4]] };
    const nearlyFolded = { ...folded, points: [...folded.points.slice(0, 5), [0, 1e-9, 1]] };
    const flat = { points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], faces: [[0, 1, 2]] };
    const foldedAtP1 = "The faces around \"p1\" fold back onto each other, so the cage has no side to thicken toward there.";

    it.each([
        ["a thickness that is not above zero", square, 0, "inside", 10, undefined, undefined, { property: "thickness" }],
        ["a side it does not know", square, 1, "across", 10, undefined, undefined, { property: "side", message: "`side` is across, which is none of inside, outside, both." }],
        ["a rim sharpness above 10", square, 1, "inside", 11, undefined, undefined, { property: "rimSharpness" }],
        ["a skin tag that is an empty text", square, 1, "inside", 10, "", undefined, { property: "skinTag" }],
        ["a rim tag that is not a text", square, 1, "inside", 10, undefined, 3, { property: "rimTag" }],
        ["faces folded flat onto each other", folded, 1, "inside", 10, undefined, undefined, { property: "cage", message: foldedAtP1 }],
        ["faces folded all but flat onto each other", nearlyFolded, 1, "inside", 10, undefined, undefined, { property: "cage", message: foldedAtP1 }],
        ["a point whose faces have no area", flat, 1, "inside", 10, undefined, undefined, { property: "cage", message: "The faces around \"p0\" have no area, so the cage has no side to thicken toward there." }],
    ])("should refuse %s", (_, cage, thickness, side, rimSharpness, skinTag, rimTag, refusal) => {
        // Act & Assert
        expect(() => subdThicken(cage, thickness, side, rimSharpness, skinTag, rimTag)).toThrow(expect.objectContaining(refusal));
    });

    it("should move a held point the thickness in from each face it touches, whichever way its faces turn", () => {
        // Arrange
        const cylinder = subdCylinder([0, 0, 0], 1, 2, 8, 1, true);
        const held = { ...cylinder, corners: cylinder.pointIds };
        const inward = 1 - 0.2 / Math.cos(Math.PI / 8);

        // Act
        const shell = subdThicken(held, 0.2, "inside", 10, undefined, undefined);

        // Assert
        const expected = cylinder.points.map(([x, y, z]) => [x * inward, y === 0 ? 0.2 : 1.8, z * inward]);
        expect(rounded(cylinder.pointIds!.map((id) => pointNamed(shell, `${id}.t`)))).toEqual(rounded(expected));
    });

    it("should move points alike on a cage with three-sided faces alike", () => {
        // Arrange
        const prism = subdCylinder([0, 0, 0], 1, 2, 3, 1, true);

        // Act
        const shell = subdThicken(prism, 0.2, "inside", 10, undefined, undefined);

        // Assert
        const bottom = ["p0.t", "p1.t", "p2.t"].map((id) => pointNamed(shell, id));
        const across = bottom.map(([x, , z]) => Number(Math.hypot(x!, z!).toFixed(12)));
        const heights = bottom.map(([, y]) => Number(y!.toFixed(12)));
        expect(new Set(across).size).toBe(1);
        expect(new Set(heights).size).toBe(1);
    });

    it("should close an open tube with a rim along each of its two open edges", () => {
        // Arrange
        const tube = subdCylinder([0, 0, 0], 1, 2, 6, 1, false);

        // Act
        const shell = subdThicken(tube, 0.2, "inside", 10, undefined, "rim");

        // Assert
        expect(subdInfo(shell).boundaryLoops).toHaveLength(0);
        expect(shell.tags!["rim"]).toHaveLength(2 * tube.faces.length);
    });

    it("should turn the faces of a closed cage to face in for outside, the new skin around them facing out", () => {
        // Arrange
        const box = subdBox([0, 0, 0], { width: 2, height: 2, length: 2 }, { widthSpans: 1, heightSpans: 1, lengthSpans: 1 });

        // Act
        const shell = subdThicken(box, 0.25, "outside", 10, undefined, undefined);

        // Assert
        expect(shell.faces.slice(0, 6)).toEqual(box.faces.map((corners) => [corners[0]!, ...corners.slice(1).reverse()]));
        expect(shell.faces.slice(6)).toEqual(box.faces.map((corners) => corners.map((corner) => corner + 8)));
        expect(length3(pointNamed(shell, "p0.t") as [number, number, number])).toBeGreaterThan(length3(pointNamed(box, "p0") as [number, number, number]));
    });

    it("should name a copy with a numbered suffix when the cage already holds the name it would take", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 2, 1, 2, 1);
        const named = { ...plane, pointIds: ["p0", "p0.t", "p2", "p3", "p4", "p5"], faceIds: ["f0", "f0.t"] };

        // Act
        const slab = subdThicken(named, 0.1, "inside", 10, undefined, undefined);

        // Assert
        expect(slab.pointIds!.slice(6)).toEqual(["p0.t#1", "p0.t.t", "p2.t", "p3.t", "p4.t", "p5.t"]);
        expect(slab.faceIds!.slice(2, 4)).toEqual(["f0.t#1", "f0.t.t"]);
    });

    it("should end a crease that reaches the open edge in a corner under a sharp rim, and let it fade under a round one", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), creases: [{ a: "p3", b: "p4", sharpness: 10 }] };
        const limitOf = (rimSharpness: number): number[] => {
            const shell = subdThicken(plane, 0.2, "inside", rimSharpness, undefined, undefined);
            return subdLimitPoints(shell, 2)[shell.pointIds!.indexOf("p3")]!;
        };

        // Act
        const sharp = limitOf(10);
        const round = limitOf(0);

        // Assert
        expect(rounded([sharp])).toEqual(rounded([pointNamed(plane, "p3")]));
        expect(round[1]).toBeLessThan(-0.01);
    });

    it("should leave the cage it was given unchanged", () => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), tags: { top: ["f0"] }, corners: ["p4"] };
        const copy = structuredClone(plane);

        // Act
        subdThicken(plane, 0.3, "both", 10, "inner", "rim");

        // Assert
        expect(plane).toEqual(copy);
    });

    it.each(["inside", "outside", "both"])("should give the ids, faces, creases, corners and tags of a thickened cage without its points for %s, even of a cage whose points all lie at one place", (side) => {
        // Arrange
        const plane = { ...subdPlane([0, 0, 0], 2, 2, 2, 2), tags: { top: ["f0"] }, corners: ["p4"], creases: [{ a: "p3", b: "p4", sharpness: 2 }] };
        const gathered = { ...plane, points: plane.points.map(() => [0, 0, 0] as [number, number, number]) };

        // Act
        const thickened = subdThicken(plane, 0.3, side, 4, "inner", "rim");
        const structure = subdThickenedStructure(gathered, side, 4, "inner", "rim");

        // Assert
        expect(structure.points).toEqual(thickened.points.map(() => [0, 0, 0]));
        expect({ ...structure, points: [] }).toEqual({ ...thickened, points: [] });
    });

    it("should refuse a structure for a side or a rim sharpness thickening refuses", () => {
        // Arrange
        const plane = subdPlane([0, 0, 0], 2, 2, 1, 1);

        // Act
        const sideways = (): unknown => subdThickenedStructure(plane, "sideways", 10, undefined, undefined);
        const tooSharp = (): unknown => subdThickenedStructure(plane, "inside", 11, undefined, undefined);

        // Assert
        expect(sideways).toThrow(/side/);
        expect(tooSharp).toThrow(/rimSharpness/);
    });
});
