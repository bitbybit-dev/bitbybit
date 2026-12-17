import { describe, it, expect } from "vitest";
import { InputError } from "../../../kernel-calls";
import { checkedChoice, checkedCount, checkedDirection, checkedFlag, checkedFrame, checkedFrames, checkedIndexes, checkedNumber, checkedNumberList, checkedPlacements, checkedPoint, checkedPoints, checkedTransformation, checkedUnitDirection, checkedVector, checkedWhole, checkedWithin, isWholeNumberWithin, wholeNumberIssue } from "./input-checks";

const thrownBy = (action: () => unknown): InputError => {
    try {
        action();
    } catch (error) {
        expect(error).toBeInstanceOf(InputError);
        return error as InputError;
    }
    throw new Error("expected an InputError, but nothing was thrown");
};

const world = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const turnAboutZ = (degrees: number): number[] => {
    const c = Math.cos(degrees * Math.PI / 180);
    const s = Math.sin(degrees * Math.PI / 180);
    return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};

const moveBy = (x: number, y: number, z: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

const applied = (matrix: readonly number[], point: readonly number[]): number[] =>
    [0, 1, 2].map(row => matrix[row]! * point[0]! + matrix[4 + row]! * point[1]! + matrix[8 + row]! * point[2]! + matrix[12 + row]!);

describe("input checks", () => {
    describe("numbers, points and directions", () => {
        it.each([Number.NaN, Number.POSITIVE_INFINITY, -0.5, 181, "5"])("should refuse %s where a number from 0 to 180 is asked for", (value) => {
            // Act
            const error = thrownBy(() => checkedNumber(value, "angle", 0, 180));

            // Assert
            expect(error.property).toBe("angle");
            expect(error.message).toContain("from 0 to 180");
        });

        it("should say or more of a range without an upper end", () => {
            // Act
            const error = thrownBy(() => checkedNumber(-1, "tolerance", 0));

            // Assert
            expect(error.message).toBe("`tolerance` must be a finite number 0 or more; it is -1.");
        });

        it.each([
            { bounds: {}, words: "a finite number" },
            { bounds: { above: 0 }, words: "a finite number above 0" },
            { bounds: { atLeast: 0 }, words: "a finite number 0 or more" },
            { bounds: { atLeast: 0, atMost: 1 }, words: "a finite number from 0 to 1" },
            { bounds: { above: 0, atMost: 360 }, words: "a finite number above 0 and at most 360" },
            { bounds: { atLeast: 0, below: 180 }, words: "a finite number at least 0 and below 180" },
        ])("should word the bounds as $words", ({ bounds, words }) => {
            // Act
            const error = thrownBy(() => checkedWithin(Number.NaN, "angle", bounds));

            // Assert
            expect(error.message).toBe(`\`angle\` must be ${words}; it is NaN.`);
        });

        it.each([0, 180, Number.POSITIVE_INFINITY, "90"])("should refuse %s where a number above 0 and below 180 is asked for", (value) => {
            // Act
            const error = thrownBy(() => checkedWithin(value, "angle", { above: 0, below: 180 }));

            // Assert
            expect(error.property).toBe("angle");
        });

        it("should keep a number within its bounds, each end included only where it is", () => {
            // Act
            const checked = [
                checkedWithin(0, "share", { atLeast: 0, atMost: 1 }),
                checkedWithin(1, "share", { atLeast: 0, atMost: 1 }),
                checkedWithin(0.5, "share", { above: 0, below: 1 }),
            ];

            // Assert
            expect(checked).toEqual([0, 1, 0.5]);
        });

        it("should refuse a list of numbers at the first one out of bounds, and a value that is no list", () => {
            // Act
            const past = thrownBy(() => checkedNumberList([0.5, 1.5, 2], "params", { atLeast: 0, atMost: 1 }));
            const notANumber = thrownBy(() => checkedNumberList([1, Number.NaN], "params"));
            const notAList = thrownBy(() => checkedNumberList(0.5, "params"));
            const kept = checkedNumberList([0, 0.5, 1], "params", { atLeast: 0, atMost: 1 });

            // Assert
            expect(past.message).toBe("`params` holds 1.5 at position 1; each is a finite number from 0 to 1.");
            expect(notANumber.message).toBe("`params` holds NaN at position 1; each is a finite number.");
            expect(notAList.message).toBe("`params` is not a list of numbers.");
            expect(kept).toEqual([0, 0.5, 1]);
        });

        it("should refuse a list of points at the first that is not three finite numbers, and a value that is no list", () => {
            // Act
            const notAPoint = thrownBy(() => checkedPoints([[0, 0, 0], [1, Number.NaN, 0]], "points"));
            const notAList = thrownBy(() => checkedPoints(7, "points"));
            const kept = checkedPoints([[0, 0, 0], [1, 2, 3]], "points");

            // Assert
            expect(notAPoint.message).toBe("`points` holds something other than a point at position 1; each is three finite numbers.");
            expect(notAList.message).toBe("`points` is not a list of points.");
            expect(kept).toEqual([[0, 0, 0], [1, 2, 3]]);
        });

        it("should refuse a direction of no length and one that is not three numbers", () => {
            // Act
            const zero = thrownBy(() => checkedDirection([0, 0, 0], "normal"));
            const short = thrownBy(() => checkedDirection([0, 1], "normal"));
            const point = thrownBy(() => checkedPoint([0, Number.NaN, 1], "center"));

            // Assert
            expect(zero.message).toBe("`normal` is [0, 0, 0], which points nowhere.");
            expect(short.message).toBe("`normal` is not a direction: it needs three finite numbers.");
            expect(point.message).toBe("`center` is not a point: it needs three finite numbers.");
            expect([zero, short, point].map(error => error.property)).toEqual(["normal", "normal", "center"]);
            expect(checkedDirection([0, 0, -2], "normal")).toEqual([0, 0, -2]);
        });

        it("should word a number with no bounds as only finite, and keep any finite number", () => {
            // Act
            const error = thrownBy(() => checkedNumber("2", "distance"));
            const kept = checkedNumber(-2, "distance");

            // Assert
            expect(error.message).toBe("`distance` must be a finite number; it is 2.");
            expect(kept).toBe(-2);
        });

        it("should give a direction as it was given, or scaled to a length of 1", () => {
            // Act
            const given = checkedDirection([0, 0, 2], "direction");
            const unit = checkedUnitDirection([0, 0, 2], "direction");
            const none = thrownBy(() => checkedUnitDirection([0, 0, 0], "direction", "loops[0].direction"));

            // Assert
            expect(given).toEqual([0, 0, 2]);
            expect(unit).toEqual([0, 0, 1]);
            expect(none.message).toBe("`loops[0].direction` is [0, 0, 0], which points nowhere.");
            expect(none.property).toBe("direction");
        });
    });

    describe("counts, indexes and choices", () => {
        it.each([0, -1, 2.5, Number.NaN])("should refuse a count of %s", (count) => {
            // Act
            const error = thrownBy(() => checkedCount(count, "count"));

            // Assert
            expect(error.property).toBe("count");
            expect(error.message).toBe(`\`count\` must be a whole number of 1 or more; it is ${String(count)}.`);
        });

        it.each([1, 7, Number.POSITIVE_INFINITY])("should take a count of %s", (count) => {
            // Act
            const checked = checkedCount(count, "count");

            // Assert
            expect(checked).toBe(count);
        });

        it.each([[1.5], [-1], [Number.NaN], ["2"]])("should refuse %s as an index", (index) => {
            // Act
            const error = thrownBy(() => checkedIndexes([0, index], "indexes"));

            // Assert
            expect(error.property).toBe("indexes");
            expect(error.message).toContain("not an index");
        });

        it("should refuse indexes that are not a list, and keep a list of whole numbers as it is", () => {
            // Act
            const error = thrownBy(() => checkedIndexes(3, "indexes"));
            const checked = checkedIndexes([4, 0, 4], "indexes");

            // Assert
            expect(error.property).toBe("indexes");
            expect(checked).toEqual([4, 0, 4]);
        });

        it.each([
            { value: 1, least: 2, most: Number.POSITIVE_INFINITY, words: "2 or more" },
            { value: 2.5, least: 2, most: Number.POSITIVE_INFINITY, words: "2 or more" },
            { value: 26, least: 1, most: 25, words: "from 1 to 25" },
            { value: "3", least: 0, most: Number.POSITIVE_INFINITY, words: "0 or more" },
        ])("should refuse $value where a whole number $words is asked for", ({ value, least, most, words }) => {
            // Act
            const error = thrownBy(() => checkedWhole(value, "degree", least, most));

            // Assert
            expect(error.message).toBe(`\`degree\` must be a whole number ${words}; it is ${String(value)}.`);
        });

        it("should keep a whole number within its range and a flag that is true or false", () => {
            // Act
            const whole = checkedWhole(25, "degree", 1, 25);
            const flag = checkedFlag(false, "closed");
            const notAFlag = thrownBy(() => checkedFlag("yes", "closed"));

            // Assert
            expect(whole).toBe(25);
            expect(flag).toBe(false);
            expect(notAFlag.message).toBe("`closed` must be true or false; it is yes.");
        });

        it("should refuse a choice that is none of those allowed, listing them", () => {
            // Act
            const error = thrownBy(() => checkedChoice("Plane", ["plane", "cylinder"], "type"));

            // Assert
            expect(error.message).toBe("`type` is Plane, which is none of plane, cylinder.");
        });

        it("should name the place a choice is shown, report the property it came in, and keep one that is allowed", () => {
            // Act
            const error = thrownBy(() => checkedChoice("inch", ["mm", "m"], "structure", "structure.lengthUnit"));
            const kept = checkedChoice("m", ["mm", "m"], "structure");

            // Assert
            expect(error.message).toBe("`structure.lengthUnit` is inch, which is none of mm, m.");
            expect(error.property).toBe("structure");
            expect(kept).toBe("m");
        });

        it("should accept only whole numbers inside the range, its ends included", () => {
            // Act
            const accepted = [1, 3, 5, 0, 6, 2.5, Number.NaN, "3", Number.MAX_SAFE_INTEGER + 2].map((value) => isWholeNumberWithin(value, 1, 5));
            const unbounded = isWholeNumberWithin(2 ** 53, 0, Number.POSITIVE_INFINITY);

            // Assert
            expect(accepted).toEqual([true, true, true, false, false, false, false, false, false]);
            expect(unbounded).toBe(false);
        });

        it("should name the range a whole number has to lie in, and nothing for one inside it", () => {
            // Act
            const issues = [wholeNumberIssue(7, 2, 6), wholeNumberIssue(4, 2, 6), wholeNumberIssue(-1, 0, Number.POSITIVE_INFINITY)];

            // Assert
            expect(issues).toEqual(["must be a whole number from 2 to 6", undefined, "must be a whole number 0 or more"]);
        });
    });

    describe("frames", () => {
        it.each([
            { frame: { origin: [0, 0, 0], normal: [0, 0, 1] }, reason: "no direction", says: "is not a frame: it needs" },
            { frame: { ...world, normal: [0, 0, 0] }, reason: "a normal of no length", says: "`normal` has no length" },
            { frame: { ...world, direction: [0, 0, 5] }, reason: "a direction along the normal", says: "runs along its `normal`" },
            { frame: { ...world, origin: [Number.NaN, 0, 0] }, reason: "an origin that is not finite", says: "three finite numbers each" },
        ])("should refuse a frame with $reason", ({ frame, says }) => {
            // Act
            const error = thrownBy(() => checkedFrame(frame, "to"));

            // Assert
            expect(error.property).toBe("to");
            expect(error.message).toContain(says);
        });

        it("should refuse frames that are not a list", () => {
            // Act
            const error = thrownBy(() => checkedFrames(world, "frames"));

            // Assert
            expect(error.message).toBe("`frames` is not a list of frames.");
        });

        it("should name the position of the frame a list cannot use", () => {
            // Act
            const error = thrownBy(() => checkedFrames([world, { ...world, normal: [0, 0, 0] }], "frames"));

            // Assert
            expect(error.property).toBe("frames");
            expect(error.message).toContain("`frames` at position 1 is not a frame");
        });
    });

    describe("checkedPlacements", () => {
        it("should combine a list of matrices first to last, as the frame and transform methods give them", () => {
            // Act
            const [placement] = checkedPlacements([[moveBy(5, 0, 0), turnAboutZ(90)]], "matrices");

            // Assert
            applied(placement!, [1, 0, 0]).forEach((value, i) => expect(value).toBeCloseTo([0, 6, 0][i]!, 12));
        });

        it("should refuse placements that are not a list", () => {
            // Act
            const error = thrownBy(() => checkedPlacements("matrices", "matrices"));

            // Assert
            expect(error.message).toBe("`matrices` is not a list of placements.");
        });

        it("should take a single matrix, and a list of lists, as one placement each", () => {
            // Act
            const placements = checkedPlacements([moveBy(1, 2, 3), [[moveBy(1, 0, 0)], [moveBy(0, 1, 0)]]] as unknown[], "matrices");

            // Assert
            expect(placements).toHaveLength(2);
            expect(applied(placements[0]!, [0, 0, 0])).toEqual([1, 2, 3]);
            expect(applied(placements[1]!, [0, 0, 0])).toEqual([1, 1, 0]);
        });

        it.each([
            { entry: [], reason: "an empty list" },
            { entry: [1, 2, 3], reason: "a short matrix" },
            { entry: [moveBy(0, 0, Number.NaN)], reason: "a matrix holding NaN" },
        ])("should refuse $reason, naming its position", ({ entry }) => {
            // Act
            const error = thrownBy(() => checkedPlacements([moveBy(0, 0, 0), entry] as unknown[], "matrices"));

            // Assert
            expect(error.property).toBe("matrices");
            expect(error.message).toContain("at position 1");
        });
    });

    describe("names shown apart from the property", () => {
        it("should name the place it shows and report the property the value came in", () => {
            // Act
            const parameter = thrownBy(() => checkedNumber(2, "address", 0, 1, "address.u"));
            const whole = thrownBy(() => checkedWhole(2.5, "counts", 1, 9, "counts[0]"));
            const pole = thrownBy(() => checkedPoint([0, 1], "poles", "poles[2][1]"));
            const row = thrownBy(() => checkedPoints([[0, 0, 0], "x"], "poles", "poles[2]"));
            const translation = thrownBy(() => checkedVector([0, Number.NaN, 0], "translations", "translations[1]"));
            const share = thrownBy(() => checkedWithin(1, "loops", { above: 0, below: 1 }, "loops[0].ratio"));

            // Assert
            expect([parameter, whole, pole, row, translation, share].map(error => error.property)).toEqual(["address", "counts", "poles", "poles", "translations", "loops"]);
            expect(parameter.message).toBe("`address.u` must be a finite number from 0 to 1; it is 2.");
            expect(whole.message).toBe("`counts[0]` must be a whole number from 1 to 9; it is 2.5.");
            expect(pole.message).toBe("`poles[2][1]` is not a point: it needs three finite numbers.");
            expect(row.message).toBe("`poles[2]` holds something other than a point at position 1; each is three finite numbers.");
            expect(translation.message).toBe("`translations[1]` is not a vector: it needs three finite numbers.");
            expect(share.message).toBe("`loops[0].ratio` must be a finite number above 0 and below 1; it is 1.");
        });
    });

    describe("checkedTransformation", () => {
        it("should take one matrix, a list of matrices or lists of lists at any depth, and give them as one flat list", () => {
            // Arrange
            const move = moveBy(1, 2, 3);

            // Act
            const one = checkedTransformation(move, "transformation");
            const list = checkedTransformation([move, IDENTITY], "transformation");
            const nested = checkedTransformation([[move], [IDENTITY, [move]]], "transformation");
            const none = checkedTransformation([], "transformation");

            // Assert
            expect(one).toEqual([move]);
            expect(list).toEqual([move, IDENTITY]);
            expect(nested).toEqual([move, IDENTITY, move]);
            expect(none).toEqual([]);
        });

        it.each([
            { value: [1, 2, 3], reason: "a short matrix" },
            { value: "move", reason: "text" },
            { value: [moveBy(Number.NaN, 0, 0)], reason: "a matrix holding NaN" },
        ])("should refuse $reason, naming the property", ({ value }) => {
            // Act
            const error = thrownBy(() => checkedTransformation(value, "transformation"));

            // Assert
            expect(error.property).toBe("transformation");
            expect(error.message).toBe("`transformation` is not a matrix of 16 finite numbers, or a list of them.");
        });

        it.each([
            { value: [], reason: "an empty list" },
            { value: [[], [[]]], reason: "lists holding no matrix" },
        ])("should refuse $reason when at least one matrix is asked for", ({ value }) => {
            // Act
            const error = thrownBy(() => checkedTransformation(value, "transformation", true));

            // Assert
            expect(error.property).toBe("transformation");
            expect(error.message).toBe("`transformation` holds no matrix: it needs a matrix of 16 finite numbers, or a list of them.");
        });
    });
});
