import { describe, expect, it } from "vitest";
import { referencesIn } from "./references-in";

const SHAPE = "occ-shape";
const shape = (hash: string | number): { type: string; hash: string | number } => ({ type: SHAPE, hash });

describe("the references in a value", () => {
    it("should be found at any depth of lists and records, as the very objects the value holds", () => {
        // Arrange
        const [first, second, third] = [shape(1), shape("two"), shape(3)];
        const value = { result: first, nested: [[], [{ shape: second }]], parts: [undefined, null, { id: "a", shape: third }] };

        // Act
        const found = referencesIn(value, SHAPE);

        // Assert
        expect(found.map((reference, index) => reference === [first, second, third][index])).toEqual([true, true, true]);
    });

    it("should be none in anything that names no object of that kind", () => {
        // Arrange
        const values = [undefined, null, 3, "text", shape(1).type, { type: SHAPE }, { type: SHAPE, hash: true }, { type: "occ-document", hash: 1 }, new Float32Array(3), new ArrayBuffer(3), []];

        // Act
        const found = values.flatMap(value => referencesIn(value, SHAPE));

        // Assert
        expect(found).toEqual([]);
    });

    it("should be found beside numbers, texts and lists of them", () => {
        // Arrange
        const answers = [[12.5, shape(1)], ["left", shape(1)], [[0, 0, 0], shape(1)], [[[0, 0, 0], shape(1)]]];

        // Act
        const found = answers.map(answer => referencesIn(answer, SHAPE).length);

        // Assert
        expect(found).toEqual([1, 1, 1, 1]);
    });

    it("should not be looked for in every list of a list of points", () => {
        // Arrange
        const second = new Proxy([1, 1, 1], {
            get: (): never => {
                throw new Error("The second point was walked.");
            },
        });

        // Act
        const found = referencesIn({ points: [[0, 0, 0], second] }, SHAPE);

        // Assert
        expect(found).toEqual([]);
    });
});
