import { describe, expect, it } from "vitest";
import { SharedValues } from "./shared-values";

describe("values that differ by a fixed amount", () => {
    it("should know the difference between any two values tied through others", () => {
        // Arrange
        const shared = new SharedValues(5);

        // Act
        const gaps = [shared.link({ first: 1, second: 0, shift: 2 }), shared.link({ first: 3, second: 2, shift: 10 }), shared.link({ first: 2, second: 1, shift: 0.5 })];

        // Assert
        expect(gaps).toStrictEqual([undefined, undefined, undefined]);
        expect([shared.between(3, 0), shared.between(0, 3), shared.between(2, 2), shared.between(4, 0)]).toStrictEqual([12.5, -12.5, 0, undefined]);
    });

    it("should give the gap that is left where two values were tied before", () => {
        // Arrange
        const shared = new SharedValues(3);
        shared.link({ first: 0, second: 1, shift: 1 });
        shared.link({ first: 1, second: 2, shift: 1 });

        // Act
        const gaps = [shared.link({ first: 0, second: 2, shift: 2 }), shared.link({ first: 0, second: 2, shift: 5 })];

        // Assert
        expect(gaps).toStrictEqual([0, 3]);
        expect(shared.between(0, 2)).toBe(2);
    });

    it("should know the number of every value tied to the ground, whichever was tied first", () => {
        // Arrange
        const shared = new SharedValues(4);
        shared.link({ first: 0, second: 1, shift: 3 });
        shared.link({ first: 1, second: shared.ground, shift: 7 });
        shared.link({ first: shared.ground, second: 2, shift: -4 });

        // Act
        const numbers = [0, 1, 2, 3].map(value => shared.numberOf(value));

        // Assert
        expect(numbers).toStrictEqual([10, 7, 4, undefined]);
        expect(shared.rootOf(0)).toBe(shared.ground);
    });

    it("should forget what tied the values it is given, and keep the others", () => {
        // Arrange
        const shared = new SharedValues(4);
        shared.link({ first: 0, second: 1, shift: 3 });
        shared.link({ first: 2, second: 3, shift: 5 });

        // Act
        shared.forget([0, 1]);

        // Assert
        expect([shared.between(0, 1), shared.shiftOf(0), shared.between(2, 3)]).toStrictEqual([undefined, 0, 5]);
    });
});
