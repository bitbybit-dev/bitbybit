import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { measuredMiss, measuredSize } from "./__test__/measured";
import { roundsDrawnRandomly } from "./__test__/random-rounds";
import { measuredSizes, sizeIn } from "./measured-sizes";
import { solvedSketch } from "./solve-sketch";

type Drawn = Inputs.Constraints.ConstrainedSketch;

const SEEDS = Array.from({ length: 40 }, (_, at) => at + 1);
const farthestMove = (from: Drawn, to: Drawn): number => Math.max(...from.points.map(({ at }, index) => Math.hypot(at[0] - to.points[index]!.at[0], at[1] - to.points[index]!.at[1])));

describe("random sketches of circles, arcs and lines", () => {
    it.each([[3, 5], [6, 1]])("should be solved, %i parts drawn up to %i off", (count, off) => {
        // Act
        const failed = SEEDS.filter(seed => {
            const found = solvedSketch(roundsDrawnRandomly(count, off, seed));
            return !found.solved || found.sketch.constraints!.some(constraint => measuredMiss(found.sketch, constraint) > 1e-6);
        });

        // Assert
        expect(failed).toStrictEqual([]);
    });

    it("should read every size of an answer as it was asked, and leave the answer where it is when solved again", () => {
        // Arrange
        const answers = SEEDS.map(seed => solvedSketch(roundsDrawnRandomly(5, 2, seed))).filter(({ solved }) => solved).map(({ sketch }) => sketch);

        // Act
        const wrong = answers.filter(sketch => {
            const onlyMeasured = { ...sketch, constraints: sketch.constraints!.map(constraint => ({ ...constraint, holds: false })) };
            const read = measuredSizes(onlyMeasured).map(({ value }) => value);
            const asked = sketch.constraints!.flatMap(constraint => ("value" in constraint ? [constraint] : []));
            const isRead = asked.length === read.length && asked.every((size, at) => {
                const off = read[at]! - (size.type === "angle" ? measuredSize(sketch, size) : size.value!);
                return Math.abs(size.type === "angle" ? off - 360 * Math.round(off / 360) : off) < 1e-6;
            });
            return !isRead || farthestMove(sketch, solvedSketch(sketch).sketch) > 1e-6;
        });

        // Assert
        expect(wrong).toStrictEqual([]);
    });
});

describe("a distance to a far edge that sends one circle into another", () => {
    const beside = (far: string[], value: number): Drawn => ({
        points: [{ id: "o", at: [0, 0] }, { id: "m", at: [14, 0] }],
        circles: [{ id: "ring", center: "o", radius: 10 }, { id: "hole", center: "m", radius: 3 }],
        constraints: [{ type: "fixed", of: ["ring"] }, { type: "radius", of: ["hole"], value: 3 }, { id: "across", type: "distance", of: ["hole", "ring"], far, value }],
    });

    it("should measure what it asked for once the circle lies inside", () => {
        // Act
        const found = solvedSketch(beside(["ring"], 13.5));

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(found.sketch.points[1]!.at[0]).toBeCloseTo(0.5, 9);
        expect(sizeIn(found.sketch, { type: "distance", of: ["hole", "ring"], far: ["ring"] })).toBeCloseTo(13.5, 9);
    });

    it("should let a circle stick out of the other by what is asked", () => {
        // Act
        const found = solvedSketch(beside(["hole"], 2));

        // Assert
        expect(found.solved, found.message).toBe(true);
        expect(found.sketch.points[1]!.at[0]).toBeCloseTo(9, 9);
    });
});
