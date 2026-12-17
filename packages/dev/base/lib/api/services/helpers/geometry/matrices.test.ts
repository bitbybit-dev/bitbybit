import { describe, it, expect } from "vitest";
import { affineInverse, composed, followedBy, isRigidMatrix, isTransformMatrix, linearDeterminant, movedCoordinate, movedPoint, movedPositions, rigidInverse, symmetricEigen, transposed, turnedVector } from "./matrices";

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const moveBy = (x: number, y: number, z: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

const quarterTurnAboutZ = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const applied = (matrix: readonly number[], point: readonly number[]): number[] =>
    [0, 1, 2].map(row => matrix[row]! * point[0]! + matrix[4 + row]! * point[1]! + matrix[8 + row]! * point[2]! + matrix[12 + row]!);

const times = (matrix: readonly (readonly number[])[], vector: readonly number[]): number[] =>
    matrix.map(row => row[0]! * vector[0]! + row[1]! * vector[1]! + row[2]! * vector[2]!);

describe("matrices", () => {
    describe("moving points by a column-major matrix", () => {
        it("should turn a point about z and then move it", () => {
            // Arrange
            const matrix = followedBy(quarterTurnAboutZ, moveBy(10, 20, 30));

            // Act
            const moved = movedPoint(matrix, [1, 2, 3]);

            // Assert
            expect(moved).toEqual([8, 21, 33]);
        });

        it("should turn a vector without moving it", () => {
            // Arrange
            const matrix = followedBy(quarterTurnAboutZ, moveBy(10, 20, 30));

            // Act
            const turned = turnedVector(matrix, [1, 2, 3]);

            // Assert
            expect(turned).toEqual([-2, 1, 3]);
        });

        it("should move every point of a flat position buffer, leaving the buffer it was given as it was", () => {
            // Arrange
            const positions = new Float32Array([1, 2, 3, 4, 5, 6]);

            // Act
            const moved = movedPositions(moveBy(1, 0, -1), positions);

            // Assert
            expect(Array.from(moved)).toEqual([2, 2, 2, 5, 5, 5]);
            expect(Array.from(positions)).toEqual([1, 2, 3, 4, 5, 6]);
        });

        it("should give the homogeneous w of a point as its fourth coordinate", () => {
            // Arrange
            const projective = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0.5, 0, 0, 0, 1];

            // Act
            const w = movedCoordinate(projective, 1, 2, 4, 3);

            // Assert
            expect(w).toBe(3);
        });

        it("should agree with the plain formula for an arbitrary matrix", () => {
            // Arrange
            const matrix = [0.3, -1.2, 2.5, 0, 4.1, 0.7, -0.6, 0, -2.2, 1.9, 0.4, 0, 7, -3, 5, 1];
            const point = [1.5, -2.25, 3.75];

            // Act
            const moved = movedPoint(matrix, point);

            // Assert
            expect(moved).toEqual(applied(matrix, point));
        });
    });


    describe("linearDeterminant", () => {
        it.each([
            { matrix: moveBy(5, 6, 7), expected: 1, reason: "a move, which keeps volume" },
            { matrix: quarterTurnAboutZ, expected: 1, reason: "a turn" },
            { matrix: [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 0, 0, 0, 1], expected: 24, reason: "a scale, by the volume it scales by" },
            { matrix: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], expected: -1, reason: "a mirror, below zero" },
            { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], expected: 0, reason: "a flattening, zero" },
        ])("should give $expected for $reason", ({ matrix, expected }) => {
            // Act
            const determinant = linearDeterminant(matrix);

            // Assert
            expect(determinant).toBe(expected);
        });
    });

    describe("isTransformMatrix", () => {
        it("should take sixteen finite numbers", () => {
            // Act
            const taken = isTransformMatrix(IDENTITY);

            // Assert
            expect(taken).toBe(true);
        });

        it.each([
            { value: IDENTITY.slice(1), reason: "fifteen numbers" },
            { value: [...IDENTITY.slice(1), Number.NaN], reason: "a number that is not finite" },
            { value: [...IDENTITY.slice(1), "1"], reason: "a string among the numbers" },
            { value: { length: 16 }, reason: "something that is not a list" },
        ])("should refuse $reason", ({ value }) => {
            // Act
            const taken = isTransformMatrix(value);

            // Assert
            expect(taken).toBe(false);
        });
    });

    describe("followedBy", () => {
        it("should apply the first matrix, then the second", () => {
            // Act
            const moveThenTurn = followedBy(moveBy(5, 0, 0), quarterTurnAboutZ);
            const turnThenMove = followedBy(quarterTurnAboutZ, moveBy(5, 0, 0));

            // Assert
            expect(applied(moveThenTurn, [1, 0, 0])).toEqual([0, 6, 0]);
            expect(applied(turnThenMove, [1, 0, 0])).toEqual([5, 1, 0]);
        });

        it("should leave a matrix as it is when the other is the identity", () => {
            // Act
            const before = followedBy(IDENTITY, quarterTurnAboutZ);
            const after = followedBy(quarterTurnAboutZ, IDENTITY);

            // Assert
            expect(before).toEqual(quarterTurnAboutZ);
            expect(after).toEqual(quarterTurnAboutZ);
        });
    });

    describe("composed", () => {
        it("should give the identity for an empty list", () => {
            // Act
            const matrix = composed([]);

            // Assert
            expect(matrix).toEqual(IDENTITY);
        });

        it("should apply a list first to last, as nested products do", () => {
            // Arrange
            const list = [moveBy(1, 2, 3), quarterTurnAboutZ, moveBy(0, 0, -4)];

            // Act
            const matrix = composed(list);

            // Assert
            expect(matrix).toEqual(followedBy(followedBy(list[0]!, list[1]!), list[2]!));
            expect(applied(matrix, [0, 0, 0])).toEqual([-2, 1, -1]);
        });

        it("should give a new list, leaving the ones it was handed alone", () => {
            // Arrange
            const only = moveBy(1, 1, 1);

            // Act
            const matrix = composed([only]);

            // Assert
            expect(matrix).toEqual(only);
            expect(matrix).not.toBe(only);
        });
    });

    describe("symmetricEigen", () => {
        it("should give the axes of a diagonal matrix, largest value first", () => {
            // Act
            const pairs = symmetricEigen([[2, 0, 0], [0, 5, 0], [0, 0, 3]]);

            // Assert
            expect(pairs.map(pair => pair.value)).toEqual([5, 3, 2]);
            expect(pairs.map(pair => pair.vector.map(Math.abs))).toEqual([[0, 1, 0], [0, 0, 1], [1, 0, 0]]);
        });

        it("should give unit vectors at right angles, each turned by the matrix into its value times itself", () => {
            // Arrange
            const matrix = [[4, 1, 2], [1, 3, 0.5], [2, 0.5, 6]];

            // Act
            const pairs = symmetricEigen(matrix);

            // Assert
            pairs.forEach(({ value, vector }) => {
                times(matrix, vector).forEach((entry, i) => expect(entry).toBeCloseTo(value * vector[i]!, 12));
                expect(Math.hypot(...vector)).toBeCloseTo(1, 14);
            });
            expect(times([pairs[0]!.vector, pairs[1]!.vector, pairs[2]!.vector], pairs[0]!.vector)).toEqual([expect.closeTo(1, 14), expect.closeTo(0, 14), expect.closeTo(0, 14)]);
            expect(pairs[0]!.value).toBeGreaterThanOrEqual(pairs[1]!.value);
            expect(pairs[1]!.value).toBeGreaterThanOrEqual(pairs[2]!.value);
        });

        it("should leave the matrix it was handed alone", () => {
            // Arrange
            const matrix = [[2, 1, 0], [1, 2, 0], [0, 0, 1]];

            // Act
            symmetricEigen(matrix);

            // Assert
            expect(matrix).toEqual([[2, 1, 0], [1, 2, 0], [0, 0, 1]]);
        });
    });
});

describe("isRigidMatrix", () => {
    it("should keep a matrix that only turns and moves, within the tolerance of a turn written in single precision", () => {
        // Arrange
        const cosine = 0.8660254;
        const singlePrecisionTurn = [cosine, 0.5, 0, 0, -0.5, cosine, 0, 0, 0, 0, 1, 0, 3, 4, 5, 1];

        // Act
        const rigid = [IDENTITY, quarterTurnAboutZ, moveBy(1, 2, 3), singlePrecisionTurn].map((matrix) => isRigidMatrix(matrix));

        // Assert
        expect(rigid).toEqual([true, true, true, true]);
    });

    it("should refuse a matrix that mirrors, scales, stretches or shears, and one just outside the tolerance given", () => {
        // Arrange
        const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        const scale = [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1];
        const stretch = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1];
        const shear = [1, 0, 0, 0, 0.001, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        const almost = [1.001, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

        // Act
        const rigid = [mirror, scale, stretch, shear].map((matrix) => isRigidMatrix(matrix));
        const [strict, loose] = [isRigidMatrix(almost), isRigidMatrix(almost, 0.01)];

        // Assert
        expect(rigid).toEqual([false, false, false, false]);
        expect([strict, loose]).toEqual([false, true]);
    });

    describe("rigidInverse", () => {
        it("should undo a turn and a move, so a matrix followed by its inverse is the identity", () => {
            // Arrange
            const angle = Math.PI / 5;
            const matrix = [Math.cos(angle), Math.sin(angle), 0, 0, -Math.sin(angle), Math.cos(angle), 0, 0, 0, 0, 1, 0, 3, -4, 7, 1];

            // Act
            const back = followedBy(matrix, rigidInverse(matrix));

            // Assert
            back.forEach((value, index) => expect(value).toBeCloseTo([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1][index]!, 12));
        });
    });
});

describe("affineInverse", () => {
    it("should undo a scale, a shear, a turn and a move in both orders, so either product is the identity", () => {
        // Arrange
        const stretch = [2, 0, 0, 0, 0.5, 3, 0, 0, 0, 0, -1.5, 0, 0, 0, 0, 1];
        const matrix = composed([stretch, quarterTurnAboutZ, moveBy(3, -4, 7)]);

        // Act
        const inverse = affineInverse(matrix)!;

        // Assert
        followedBy(matrix, inverse).forEach((value, index) => expect(value).toBeCloseTo(IDENTITY[index]!, 12));
        followedBy(inverse, matrix).forEach((value, index) => expect(value).toBeCloseTo(IDENTITY[index]!, 12));
        applied(inverse, applied(matrix, [1, 2, 3])).forEach((value, axis) => expect(value).toBeCloseTo([1, 2, 3][axis]!, 12));
    });

    it("should give a mirror back as itself, and agree with the rigid inverse on a turn and a move", () => {
        // Arrange
        const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 0, 0, 1];
        const placement = composed([quarterTurnAboutZ, moveBy(1, 2, 3)]);

        // Act
        const undone = affineInverse(mirror)!;
        const unplaced = affineInverse(placement)!;

        // Assert
        undone.forEach((value, index) => expect(value).toBeCloseTo(mirror[index]!, 15));
        unplaced.forEach((value, index) => expect(value).toBeCloseTo(rigidInverse(placement)[index]!, 15));
    });

    it("should give nothing for a matrix that flattens space, however large it is", () => {
        // Arrange
        const flattening = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 5, 5, 5, 1];
        const nearlyFlat = [1e6, 0, 0, 0, 0, 1e6, 0, 0, 1e6, 1e6, 1e-9, 0, 0, 0, 0, 1];
        const zero = new Array<number>(16).fill(0);

        // Act
        const results = [flattening, nearlyFlat, zero].map(affineInverse);

        // Assert
        expect(results).toEqual([undefined, undefined, undefined]);
        expect(affineInverse([1e-6, 0, 0, 0, 0, 1e-6, 0, 0, 0, 0, 1e-6, 0, 0, 0, 0, 1])![0]).toBeCloseTo(1e6, 3);
    });
});

describe("transposed", () => {
    it("should turn rows into columns, and nothing into nothing", () => {
        // Act
        const turned = transposed([[1, 2, 3], [4, 5, 6]]);
        const empty = transposed([]);

        // Assert
        expect(turned).toEqual([[1, 4], [2, 5], [3, 6]]);
        expect(empty).toEqual([]);
    });
});
