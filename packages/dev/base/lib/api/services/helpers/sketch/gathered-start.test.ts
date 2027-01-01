import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { flatSketch } from "./flat-sketch";
import { gatheredStart } from "./gathered-start";

type Drawn = Inputs.Constraints.ConstrainedSketch;

const placesOf = (drawn: Drawn): { readonly drawnAt: number[]; readonly gatheredAt: number[] } => {
    const flat = flatSketch(drawn);
    const { unit, shift, points } = flat;
    const inSketch = (values: Float64Array): number[] => Array.from(values, (value, at) => value * unit + (at < 2 * points.size ? shift[at % 2]! : 0));
    return { drawnAt: inSketch(flat.start), gatheredAt: inSketch(gatheredStart(drawn, flat)) };
};

const closeTo = (received: readonly number[], expected: readonly number[]): void => {
    expect(received).toHaveLength(expected.length);
    expected.forEach((value, at) => expect(received[at]).toBeCloseTo(value, 9));
};

describe("where a sketch drawn too large begins again", () => {
    it("should be the drawing brought down to the size that is asked, about its own middle", () => {
        // Arrange
        const drawn: Drawn = { points: [{ id: "a", at: [100, 0] }, { id: "b", at: [300, 100] }], constraints: [{ type: "distance", of: ["a", "b"], value: 2 }] };

        // Act
        const { gatheredAt } = placesOf(drawn);

        // Assert
        closeTo(gatheredAt, [199, 49.5, 201, 50.5]);
    });

    it("should be the drawing as it is when it is only a few times too large, or no size is asked", () => {
        // Arrange
        const points: Drawn["points"] = [{ id: "a", at: [100, 0] }, { id: "b", at: [300, 100] }];

        // Act
        const near = placesOf({ points, constraints: [{ type: "distance", of: ["a", "b"], value: 26 }] });
        const sizeless = placesOf({
            points: [...points, { id: "c", at: [100, 100] }], lines: [{ id: "long", start: "a", end: "b" }, { id: "short", start: "a", end: "c" }],
            constraints: [{ type: "angle", of: ["long", "short"], value: 10 }],
        });

        // Assert
        expect(near.gatheredAt).toStrictEqual(near.drawnAt);
        expect(sizeless.gatheredAt).toStrictEqual(sizeless.drawnAt);
    });

    it("should gather about the place a point is held at, circles growing smaller with the rest", () => {
        // Arrange
        const drawn: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [300, 100] }], circles: [{ id: "k", center: "b", radius: 60 }],
            constraints: [{ type: "fixed", of: ["a"], at: [1000, 500] }, { type: "distance", of: ["a", "b"], value: 3 }, { type: "on", of: ["a", "k"] }],
        };

        // Act
        const { gatheredAt } = placesOf(drawn);

        // Assert
        closeTo(gatheredAt, [1000, 500, 1003, 501, 0.6]);
    });

    it("should leave what hangs together with nothing too large where it is drawn", () => {
        // Arrange
        const drawn: Drawn = {
            points: [{ id: "a", at: [0, 0] }, { id: "b", at: [300, 0] }, { id: "c", at: [10, 10] }, { id: "d", at: [13, 14] }],
            constraints: [{ type: "distance", of: ["a", "b"], value: 3 }, { type: "distance", of: ["c", "d"], value: 6 }],
        };

        // Act
        const { gatheredAt } = placesOf(drawn);

        // Assert
        closeTo(gatheredAt, [148.5, 0, 151.5, 0, 10, 10, 13, 14]);
    });
});
