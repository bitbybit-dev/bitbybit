import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import type { GivenWithDrawing } from "./sketch-types";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;
type Constraint = Inputs.Constraints.SketchConstraint;

const LEVEL_BASE: readonly Constraint[] = [{ type: "fixed", of: ["corner"] }, { type: "fixed", of: ["right"] }];

const cornerWith = (constraints: readonly Constraint[], drawnAt = 0): Drawn => ({
    points: [{ id: "corner", at: [0, 0] }, { id: "right", at: [40, 0] }, { id: "tip", at: [30 * Math.cos(drawnAt * Math.PI / 180), 30 * Math.sin(drawnAt * Math.PI / 180)] }],
    lines: [{ id: "base", start: "corner", end: "right" }, { id: "arm", start: "corner", end: "tip" }],
    constraints: [...constraints],
});

const seenIn = ({ points }: Drawn): { readonly length: number; readonly degrees: number } => {
    const [corner, right, tip] = ["corner", "right", "tip"].map(id => points.find(point => point.id === id)!.at) as [Inputs.Base.Point2, Inputs.Base.Point2, Inputs.Base.Point2];
    const [base, arm] = [right, tip].map(([x, y]) => Math.atan2(y - corner[1], x - corner[0]) * 180 / Math.PI) as [number, number];
    return { length: Math.hypot(tip[0] - corner[0], tip[1] - corner[1]), degrees: (arm - base + 360) % 360 };
};

describe("an angle that has far to turn", () => {
    it.each([10, 45, 90, 135, 179, -30, -90, -150])("should turn a loose arm by %d degrees and leave its length as it is", degrees => {
        // Arrange
        const lines = cornerWith([...LEVEL_BASE, { type: "angle", of: ["base", "arm"], value: degrees }]);
        const threePoints = cornerWith([...LEVEL_BASE, { type: "angle", of: ["right", "corner", "tip"], value: degrees }]);

        // Act
        const found = [lines, threePoints].map(sketch => solvedSketch(sketch));

        // Assert
        for (const { sketch, solved } of found) {
            const { length, degrees: turned } = seenIn(sketch);
            expect(solved).toBe(true);
            expect(turned).toBeCloseTo((degrees + 360) % 360, 6);
            expect(length).toBeCloseTo(30, 1);
        }
    });

    it.each<{ readonly type: "parallel" | "perpendicular"; readonly drawnAt: number; readonly degrees: number }>([
        { type: "perpendicular", drawnAt: 5, degrees: 90 },
        { type: "perpendicular", drawnAt: -5, degrees: 270 },
        { type: "parallel", drawnAt: 80, degrees: 0 },
        { type: "parallel", drawnAt: 100, degrees: 180 },
    ])("should turn an arm drawn at $drawnAt degrees the short way to be $type", ({ type, drawnAt, degrees }) => {
        // Act
        const { sketch, solved } = solvedSketch(cornerWith([...LEVEL_BASE, { type, of: ["base", "arm"] }], drawnAt));

        // Assert
        const { length, degrees: turned } = seenIn(sketch);
        expect(solved).toBe(true);
        expect(Math.cos((turned - degrees) * Math.PI / 180)).toBeCloseTo(1, 12);
        expect(length).toBeCloseTo(30, 1);
    });

    it("should turn only what is not asked to rest", () => {
        // Arrange
        const angle: Constraint = { type: "angle", of: ["base", "arm"], value: 120 };
        const resting: GivenWithDrawing = { pulled: ["corner", "right"], isPulledAway: false };

        // Act
        const found = solvedSketch(cornerWith([angle]), resting);

        // Assert
        const { length, degrees } = seenIn(found.sketch);
        expect(degrees).toBeCloseTo(120, 6);
        expect(length).toBeCloseTo(30, 1);
        found.sketch.points.slice(0, 2).forEach(({ at }, index) => {
            expect(at[0]).toBeCloseTo([0, 40][index]!, 3);
            expect(at[1]).toBeCloseTo(0, 3);
        });
    });

    it("should end where the pointer is nearest to the arm when its tip is pulled round", () => {
        // Arrange
        const pulledUp = cornerWith([...LEVEL_BASE, { type: "angle", of: ["base", "arm"], value: 30 }], 90);

        // Act
        const { sketch } = solvedSketch(pulledUp, { pulled: ["tip"] });

        // Assert
        expect(seenIn(sketch).degrees).toBeCloseTo(30, 6);
        expect(seenIn(sketch).length).toBeCloseTo(15, 3);
    });

    it("should bring the sizes about first and change nothing on the way that is held", () => {
        // Arrange
        const held = cornerWith([...LEVEL_BASE, { type: "length", of: ["arm"], value: 12 }, { type: "angle", of: ["base", "arm"], value: 100 }]);

        // Act
        const { sketch, solved, free } = solvedSketch(held);

        // Assert
        expect({ solved, free }).toStrictEqual({ solved: true, free: 0 });
        expect(sketch.points[2]!.at[0]).toBeCloseTo(12 * Math.cos(100 * Math.PI / 180), 7);
        expect(sketch.points[2]!.at[1]).toBeCloseTo(12 * Math.sin(100 * Math.PI / 180), 7);
    });

    it("should name the same conflict as ever when the turn cannot be made", () => {
        // Arrange
        const stuck = cornerWith([...LEVEL_BASE, { id: "tilt", type: "angle", of: ["base", "arm"], value: 90 }, { id: "level", type: "horizontal", of: ["arm"] }]);

        // Act
        const { solved, conflicts } = solvedSketch(stuck);

        // Assert
        expect({ solved, conflicts }).toStrictEqual({ solved: false, conflicts: [["constraints[0]", "constraints[1]", "tilt", "level"]] });
    });
});
