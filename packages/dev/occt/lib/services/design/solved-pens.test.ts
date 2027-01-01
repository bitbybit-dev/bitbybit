import { describe, expect, it } from "vitest";
import { degreesOf, radiansOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { distance2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { Piece, Vec2 } from "../sketch/outline";
import type { Command, Constraint, Sketch } from "./__test__/drawn-pens";
import { piecesOf, valuesOf } from "./__test__/drawn-pens";
import type { RoughSketch } from "./__test__/random-pens";
import { roughSketch } from "./__test__/random-pens";
import { solvedSketchFeature } from "./solved-sketch";

const PENS = 400;
const NEAR = 1e-6;

const sketchesFrom = (first: number, count: number, sway: number, isWide = false): RoughSketch[] =>
    Array.from({ length: count }, (_, index) => roughSketch(first + index, sway, isWide)).filter(rough => rough !== undefined);

const placesIn = ({ pen = [], start }: Pick<Sketch, "pen" | "start">): Map<string, Piece> =>
    new Map(piecesOf({ pen, ...(start === undefined ? {} : { start }) }, undefined, false).map(piece => [pen[piece.owner]!.id!, piece]));

const placeOf = (name: string, drawn: ReadonlyMap<string, Piece>): Vec2 => {
    const [id, point] = name.split(".");
    const piece = id === "origin" ? undefined : drawn.get(id!)!;
    return piece === undefined ? [0, 0] : point === "start" ? piece.from : point === "end" ? piece.to : (piece as Extract<Piece, { kind: "arc" }>).center;
};

const lengthOf = (piece: Piece): number => (piece.kind === "arc" ? piece.radius * Math.abs(piece.sweep) : distance2(piece.from, piece.to));

const missOf = (constraint: Constraint, drawn: ReadonlyMap<string, Piece>, before: ReadonlyMap<string, Piece>): number => {
    const [first, second] = constraint.of;
    switch (constraint.type) {
        case "length":
            return lengthOf(drawn.get(first!)!) - Number(constraint.value);
        case "radius": {
            const { radius } = drawn.get(first!) as Extract<Piece, { kind: "arc" }>;
            return (radius - Number(constraint.value)) / Math.max(1, radius);
        }
        case "distanceX":
            return placeOf(second!, drawn)[0] - placeOf(first!, drawn)[0] - Number(constraint.value);
        case "distanceY":
            return placeOf(second!, drawn)[1] - placeOf(first!, drawn)[1] - Number(constraint.value);
        case "distance":
            return Math.abs(placeOf(first!, drawn)[1]) - Number(constraint.value);
        case "coincident":
            return distance2(placeOf(first!, drawn), placeOf(second!, drawn));
        case "fixed":
            return distance2(placeOf(first!, drawn), placeOf(first!, before));
        case "angle": {
            const piece = drawn.get(second ?? first!)!;
            if (piece.kind === "arc") {
                return Math.abs(piece.sweep) - radiansOf(Number(constraint.value));
            }
            const { from, to } = piece;
            return Math.sin(Math.atan2(to[1] - from[1], to[0] - from[0]) - radiansOf(Number(constraint.value)));
        }
        default:
            return NaN;
    }
};

const textsIn = (value: unknown): string[] => (typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(textsIn) : []);

const heldIn = (command: Command): string[] => Object.values(command).flatMap(textsIn);

const ownSizesOf = ({ sketch, wanted }: RoughSketch): Constraint[] => wanted.flatMap((piece, index): Constraint[] => {
    const of = [sketch.pen![piece.owner]!.id!];
    if (piece.kind === "line") {
        return index % 3 === 0 ? [{ type: "angle", of, value: degreesOf(Math.atan2(piece.to[1] - piece.from[1], piece.to[0] - piece.from[0])) }] : [];
    }
    return piece.kind !== "arc" ? [] : index % 2 === 0 ? [{ type: "length", of, value: lengthOf(piece) }] : [{ type: "angle", of, value: degreesOf(Math.abs(piece.sweep)) }];
});

const drawnAgain = (roughs: readonly RoughSketch[]) => roughs.map(({ sketch, wanted }) => {
    const { feature, solution } = solvedSketchFeature(sketch, "/features/0", valuesOf());
    const [before, drawn] = [placesIn(sketch), placesIn(feature)];
    return { sketch, wanted, feature, solution, worst: Math.max(0, ...sketch.constraints!.map(constraint => Math.abs(missOf(constraint, drawn, before)))) };
});

describe("pens moved to where their constraints hold", () => {
    it.each([{ first: 0, sway: 0.05, least: 0.99 }, { first: 50000, sway: 0.4, least: 0.98 }, { first: 90000, sway: 1.5, least: 0.95 }])("should draw what is asked with every kind of command, drawn up to $sway off", ({ first, sway, least }) => {
        // Arrange
        const roughs = sketchesFrom(first, PENS, sway);

        // Act
        const answers = drawnAgain(roughs);

        // Assert
        const solved = answers.filter(({ solution }) => solution.solved);
        expect(roughs.length).toBeGreaterThan(PENS * 0.9);
        expect(solved.length / answers.length).toBeGreaterThan(least);
        for (const { sketch, wanted, feature, worst } of solved) {
            expect(worst, JSON.stringify(sketch)).toBeLessThan(NEAR);
            expect(feature.pen!.map(heldIn)).toStrictEqual(sketch.pen!.map(heldIn));
            expect(piecesOf(feature, undefined, false).map(({ kind, owner }) => [kind, owner])).toStrictEqual(wanted.map(({ kind, owner }) => [kind, owner]));
        }
        for (const { sketch, feature } of answers.filter(({ solution }) => !solution.solved)) {
            expect(feature).toBe(sketch);
        }
    });

    it.each([{ first: 0, sway: 0.05, least: 0.5 }, { first: 50000, sway: 0.4, least: 0.5 }])("should hold points where they were drawn and outlines closed by their last line, solved again to the same sketch, drawn up to $sway off", ({ first, sway, least }) => {
        // Arrange
        const roughs = sketchesFrom(first, PENS, sway, true);

        // Act
        const answers = drawnAgain(roughs);

        // Assert
        const solved = answers.filter(({ solution }) => solution.solved);
        expect(solved.length / answers.length).toBeGreaterThan(least);
        for (const { sketch, feature, worst } of solved) {
            expect(worst, JSON.stringify(sketch)).toBeLessThan(NEAR);
            const again = solvedSketchFeature(feature, "/features/0", valuesOf());
            expect(again.solution.solved, JSON.stringify(sketch)).toBe(true);
            const [places, once] = [placesIn(again.feature), placesIn(feature)];
            expect(Math.max(...[...once].map(([id, { to }]) => distance2(to, places.get(id)!.to)))).toBeLessThan(NEAR);
        }
        for (const { sketch, feature, solution } of answers.filter(({ solution: { solved: isSolved } }) => !isSolved)) {
            expect(feature).toBe(sketch);
            expect(solution.conflicts.every(names => names.length > 0)).toBe(true);
        }
    });

    it.each([{ first: 0, sway: 0.05, least: 0.98 }, { first: 50000, sway: 0.4, least: 0.95 }])("should bend arcs and slope lines by sizes of their own, drawn up to $sway off", ({ first, sway, least }) => {
        // Arrange
        const roughs = sketchesFrom(first, PENS / 2, sway).map(rough => ({ ...rough, sketch: { ...rough.sketch, constraints: [...rough.sketch.constraints!, ...ownSizesOf(rough)] } }));

        // Act
        const answers = drawnAgain(roughs);

        // Assert
        const solved = answers.filter(({ solution }) => solution.solved);
        expect(solved.length / answers.length).toBeGreaterThan(least);
        for (const { sketch, worst } of solved) {
            expect(worst, JSON.stringify(sketch)).toBeLessThan(NEAR);
        }
    });

    it.each([{ seed: 50050, sway: 0.4 }, { seed: 95201, sway: 1.5 }, { seed: 103579, sway: 1.5 }])("should solve again from what the pen drew when that is another arc than the one solved for", ({ seed, sway }) => {
        // Act
        const [answer] = drawnAgain([roughSketch(seed, sway)!]);

        // Assert
        expect(answer!.solution.solved).toBe(true);
        expect(answer!.worst).toBeLessThan(NEAR);
    });

    it("should give the sketch back as it was when the pen keeps drawing another arc than the one solved for", () => {
        // Arrange
        const { sketch } = roughSketch(664997, 1.5)!;

        // Act
        const { feature, solution } = solvedSketchFeature(sketch, "/features/0", valuesOf());

        // Assert
        expect(feature).toBe(sketch);
        expect(solution).toStrictEqual({ solved: false, free: 0, loose: [], repeated: [], conflicts: [], missed: [], measured: [], message: "No way was found to draw `c1` where its constraints put it." });
    });
});
