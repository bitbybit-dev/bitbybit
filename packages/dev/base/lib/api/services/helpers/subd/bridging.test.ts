import { describe, expect, it } from "vitest";
import { checkedCage } from "./cage";
import { subdBox, subdCylinder } from "./create";
import { subdBridgeFaces, subdFillHole } from "./bridging";
import { subdInfo } from "./info";
import type { SubdCage } from "./subd-types";
import { unitCube } from "./__test__/subd-samples";

const longBox = (): SubdCage => subdBox([0, 0, 0], { width: 4, height: 1, length: 1 }, { widthSpans: 4, heightSpans: 1, lengthSpans: 1 });

const cornersNamed = (cage: SubdCage, id: string): string[] => cage.faces[cage.faceIds!.indexOf(id)]!.map((point) => cage.pointIds![point]!);

describe("bridging two faces", () => {
    it("should remove both faces and join their rims with four-sided faces named after the first", () => {
        // Arrange
        const cage = { ...longBox(), tags: { ends: ["f6", "f0"] } };

        // Act
        const bridged = subdBridgeFaces(cage, "f6", "f9", "tube");

        // Assert
        expect(bridged.faceIds).not.toContain("f6");
        expect(bridged.faceIds).not.toContain("f9");
        expect(bridged.faceIds!.slice(-4)).toEqual(["f6.b0", "f6.b1", "f6.b2", "f6.b3"]);
        expect(cornersNamed(bridged, "f6.b0")).toEqual(["p2", "p3", "p19", "p18"]);
        expect(bridged.tags).toEqual({ ends: ["f0"], tube: ["f6.b0", "f6.b1", "f6.b2", "f6.b3"] });
        expect(subdInfo(bridged)).toMatchObject({ faceCount: 20, closed: true, quadsOnly: true, eulerCharacteristic: 0 });
        expect(bridged.points).toEqual(cage.points);
    });

    it("should pair each rim point with the nearest the other rim allows, so every rung runs straight across", () => {
        // Arrange
        const cage = longBox();

        // Act
        const bridged = subdBridgeFaces(cage, "f9", "f6", undefined);

        // Assert
        const rungs = bridged.faceIds!.slice(-4).map((id) => {
            const [, from, to] = cornersNamed(bridged, id).map((name) => bridged.points[bridged.pointIds!.indexOf(name)]!);
            return [from![1] - to![1], from![2] - to![2]];
        });
        expect(rungs).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
        expect(bridged.faceIds!.slice(-4)).toEqual(["f9.b0", "f9.b1", "f9.b2", "f9.b3"]);
        expect(() => checkedCage(bridged, "cage.")).not.toThrow();
    });

    it("should refuse the same face twice, faces of different sizes, faces that touch and a bridge that would overlap the cage", () => {
        // Arrange
        const cage = longBox();
        const capped = subdCylinder([0, 0, 0], 1, 2, 6, 1, true);

        // Act & Assert
        expect(() => subdBridgeFaces(cage, "f6", "f6", undefined)).toThrow("`second` is \"f6\", the face `first` names; a bridge joins two faces.");
        expect(() => subdBridgeFaces(capped, "f0", "f6", undefined)).toThrow(expect.objectContaining({ property: "second", message: expect.stringMatching(/^`first` has 4 points and `second` has 6/) as string }));
        expect(() => subdBridgeFaces(cage, "f6", "f7", undefined)).toThrow("`first` and `second` share the point \"p7\"; a bridge joins faces that share no point.");
        expect(() => subdBridgeFaces(cage, "f6", "f8", undefined)).toThrow(/^Bridging `first` and `second` would make faces "f7" and "f6.b1" run the same way/);
        expect(() => subdBridgeFaces(cage, "f6", "nothing", undefined)).toThrow("`second` is \"nothing\", which names no face of the cage.");
    });
});

describe("filling a hole", () => {
    it("should close a rim with one face named after its first point, whichever rim point is given", () => {
        // Arrange
        const cage = subdCylinder([0, 0, 0], 1, 2, 6, 1, false);

        // Act
        const filled = subdFillHole(cage, "p3", "cap");
        const same = subdFillHole(cage, "p5", "cap");

        // Assert
        expect(filled.faceIds!.at(-1)).toBe("p0.h");
        expect(cornersNamed(filled, "p0.h")).toEqual(["p0", "p1", "p2", "p3", "p4", "p5"]);
        expect(filled.tags).toEqual({ cap: ["p0.h"] });
        expect(subdInfo(filled).boundaryLoops).toEqual([["p6", "p7", "p8", "p9", "p10", "p11"]]);
        expect(same).toEqual(filled);
    });

    it("should close a cage after both holes are filled, a taken id gaining a suffix", () => {
        // Arrange
        const cage = { ...subdCylinder([0, 0, 0], 1, 2, 6, 1, false), faceIds: ["f0", "f1", "f2", "f3", "f4", "p0.h"] };

        // Act
        const closed = subdFillHole(subdFillHole(cage, "p0", undefined), "p6", undefined);

        // Assert
        expect(closed.faceIds!.slice(-2)).toEqual(["p0.h#1", "p6.h"]);
        expect(subdInfo(closed).closed).toBe(true);
        expect(closed.tags).toBeUndefined();
    });

    it("should refuse a point on no open boundary", () => {
        // Act & Assert
        expect(() => subdFillHole(unitCube(), "p0", undefined)).toThrow(expect.objectContaining({ property: "point", message: "`point` is \"p0\", which lies on no open boundary; a hole is filled from a point on its rim." }));
    });
});
