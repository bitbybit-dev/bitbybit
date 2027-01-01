import { describe, expect, it } from "vitest";
import { refuseWrongSketch, sketchIssues } from "./check-sketch";
import type { AskedKind } from "./sketch-types";
import { CONSTRAINT_FORMS } from "./sketch.constants";

const SOUND = {
    points: [{ id: "a", at: [0, 0] }, { id: "b", at: [9, 1] }, { id: "c", at: [4, 6] }, { id: "d", at: [2, 8] }],
    lines: [{ id: "base", start: "a", end: "b" }, { id: "side", start: "b", end: "c" }],
    circles: [{ id: "hole", center: "c", radius: 2 }],
    arcs: [{ id: "bend", center: "c", start: "b", end: "d", clockwise: true }],
    constraints: [{ id: "width", type: "length", of: ["base"], value: 10 }],
};
const withPart = (name: string, value: unknown): unknown => ({ ...SOUND, [name]: value });
const withConstraint = (constraint: unknown): unknown => withPart("constraints", [constraint]);

describe("checking a sketch", () => {
    it("should find nothing wrong with a sound one", () => {
        // Act
        const issues = sketchIssues(SOUND);

        // Assert
        expect(issues).toStrictEqual([]);
    });

    it("should take every kind of constraint in every form it has", () => {
        // Arrange
        const parts: Readonly<Record<AskedKind, readonly string[]>> = { point: ["a", "d", "b"], line: ["base", "side"], round: ["hole", "bend"], circle: ["hole"], arc: ["bend"] };
        const constraints = [...CONSTRAINT_FORMS].flatMap(([type, { of, value, isEitherWay }]) => of.flatMap(form => {
            const named = form.map((kind, at) => parts[kind][at]!);
            const rest = { ...value !== undefined && { value: 5 }, ...type === "symmetric" && { about: "slant" }, ...type === "fixed" && form[0] === "point" && { at: [1, 2] } };
            return [{ type, of: named, ...rest }, ...isEitherWay === true ? [{ type, of: [...named].reverse(), ...rest }] : []];
        }));

        // Act
        const issues = sketchIssues({ ...SOUND, lines: [...SOUND.lines, { id: "slant", start: "a", end: "c" }], constraints });

        // Assert
        expect(issues).toStrictEqual([]);
    });

    it.each([
        ["a relation that is switched off", { type: "horizontal", of: ["base"], holds: false }],
        ["a relation that is told to hold", { type: "horizontal", of: ["base"], holds: true }],
        ["a size that only measures", { type: "length", of: ["base"], holds: false }],
        ["a size that keeps its number while it only measures", { type: "length", of: ["base"], value: 12, holds: false }],
        ["the far edge of a circle", { type: "distance", of: ["base", "hole"], value: 4, far: ["hole"] }],
        ["the far edges of two rounds", { type: "distance", of: ["bend", "hole"], value: 4, far: ["hole", "bend"] }],
        ["a mirror about a point", { type: "symmetric", of: ["a", "b"], about: "c" }],
        ["an arc that goes most of the way round", { type: "angle", of: ["bend"], value: 359 }],
        ["a slope that falls", { type: "angle", of: ["base"], value: -20 }],
    ])("should take %s", (_, constraint) => {
        // Act
        const issues = sketchIssues(withConstraint(constraint));

        // Assert
        expect(issues).toStrictEqual([]);
    });

    it.each([
        ["no object", null, "", "must be an object"],
        ["no points", { lines: [] }, "points", "must be a list of at least one"],
        ["an unknown property", withPart("curves", []), "curves", "is not a property of a sketch, which has points, lines, circles, arcs, constraints"],
        ["a point with one number", withPart("points", [...SOUND.points, { id: "e", at: [1] }]), "points[4].at", "must be two finite numbers"],
        ["a point at no number", withPart("points", [...SOUND.points, { id: "e", at: [1, NaN] }]), "points[4].at", "must be two finite numbers"],
        ["a name used twice", withPart("circles", [{ id: "base", center: "c", radius: 1 }]), "circles[0].id", "`base` names an earlier part of the sketch"],
        ["a part without a name", withPart("circles", [{ center: "c", radius: 1 }]), "circles[0].id", "must be a name"],
        ["a line to nowhere", withPart("lines", [...SOUND.lines, { id: "x", start: "a", end: "z" }]), "lines[2].end", "must be the id of a point of the sketch"],
        ["a line between lines", withPart("lines", [...SOUND.lines, { id: "x", start: "a", end: "base" }]), "lines[2].end", "must be the id of a point of the sketch"],
        ["a line without a length", withPart("lines", [...SOUND.lines, { id: "x", start: "a", end: "a" }]), "lines[2].end", "lies on the start of the line"],
        ["a circle without a size", withPart("circles", [{ id: "hole", center: "c", radius: 0 }]), "circles[0].radius", "must be a finite number above 0"],
        ["an arc that ends at its center", withPart("arcs", [{ id: "bend", center: "c", start: "b", end: "c" }]), "arcs[0].end", "lies on the center of the arc"],
        ["an arc that runs neither way", withPart("arcs", [{ id: "bend", center: "c", start: "b", end: "d", clockwise: "yes" }]), "arcs[0].clockwise", "must be true or false"],
        ["constraints that are no list", withPart("constraints", {}), "constraints", "must be a list, or be left out"],
        ["a constraint that is no object", withConstraint("horizontal"), "constraints[0]", "must be an object"],
        ["an unknown constraint", withConstraint({ type: "touching", of: ["a"] }), "constraints[0].type", "must be one of coincident, horizontal"],
        ["a constraint about nothing", withConstraint({ type: "horizontal" }), "constraints[0].of", "must be a list of ids: a line, or a point and a point"],
        ["a constraint about an unknown part", withConstraint({ type: "parallel", of: ["base", "top"] }), "constraints[0].of", "names `top`, which the sketch does not have"],
        ["a constraint about the wrong parts", withConstraint({ type: "on", of: ["base", "a"] }), "constraints[0].of", "does not suit `on`, which takes a point and a line, or a point and a circle or arc"],
        ["an angle about two points", withConstraint({ type: "angle", of: ["a", "b"], value: 30 }), "constraints[0].of", "does not suit `angle`, which takes a line and a line, or a point, a point and a point, or a line, or an arc"],
        ["an angle at a point one of the others lies on", { ...SOUND, points: [...SOUND.points, { id: "e", at: [9, 1] }], constraints: [{ type: "angle", of: ["a", "b", "e"], value: 30 }] }, "constraints[0].of", "has `b` and `e` drawn in one place, which gives the angle no direction to begin with; draw them apart"],
        ["an angle from the point it is measured at", { ...SOUND, points: [...SOUND.points, { id: "e", at: [9, 1] }], constraints: [{ type: "angle", of: ["e", "b", "a"], value: 30 }] }, "constraints[0].of", "has `b` and `e` drawn in one place"],
        ["a constraint about one part twice", withConstraint({ type: "parallel", of: ["base", "base"] }), "constraints[0].of", "names the same part twice"],
        ["a size without a number", withConstraint({ type: "length", of: ["base"] }), "constraints[0].value", "must be a finite number above 0"],
        ["a size below nothing", withConstraint({ type: "distance", of: ["a", "b"], value: -2 }), "constraints[0].value", "must be a finite number above 0"],
        ["an angle without a number", withConstraint({ type: "angle", of: ["base", "side"] }), "constraints[0].value", "must be a finite number"],
        ["a relation with a size", withConstraint({ type: "horizontal", of: ["base"], value: 4 }), "constraints[0].value", "is not a property of a `horizontal` constraint, which has id, type, of, holds"],
        ["a symmetry about nothing", withConstraint({ type: "symmetric", of: ["a", "b"] }), "constraints[0].about", "must be the id of a line or a point of the sketch"],
        ["a symmetry about a circle", withConstraint({ type: "symmetric", of: ["a", "b"], about: "hole" }), "constraints[0].about", "must be the id of a line or a point of the sketch"],
        ["a symmetry about one of the two", withConstraint({ type: "symmetric", of: ["a", "b"], about: "b" }), "constraints[0].about", "names one of the parts that should mirror each other"],
        ["a distance between a part and nothing", withConstraint({ type: "distance", of: ["base"], value: 3 }), "constraints[0].of", "does not suit `distance`, which takes two points, lines, circles or arcs"],
        ["a far edge of a line", withConstraint({ type: "distance", of: ["base", "hole"], value: 3, far: ["base"] }), "constraints[0].far", "must be a list of ids of circles and arcs that `of` names"],
        ["a far edge of a circle it does not measure", withConstraint({ type: "distance", of: ["base", "a"], value: 3, far: ["hole"] }), "constraints[0].far", "must be a list of ids of circles and arcs that `of` names"],
        ["a far edge of a radius", withConstraint({ type: "radius", of: ["hole"], value: 3, far: ["hole"] }), "constraints[0].far", "is not a property of a `radius` constraint, which has id, type, of, holds, value"],
        ["a size that holds and has no number", withConstraint({ type: "length", of: ["base"], holds: true }), "constraints[0].value", "must be a finite number above 0"],
        ["a wrong number of a size that only measures", withConstraint({ type: "length", of: ["base"], value: -3, holds: false }), "constraints[0].value", "must be a finite number above 0"],
        ["a constraint that half holds", withConstraint({ type: "horizontal", of: ["base"], holds: "no" }), "constraints[0].holds", "must be true or false"],
        ["an arc that turns backwards", withConstraint({ type: "angle", of: ["bend"], value: -90 }), "constraints[0].value", "must be a finite number above 0"],
        ["an arc that goes all the way round", withConstraint({ type: "angle", of: ["bend"], value: 360 }), "constraints[0].value", "must be below 360, since an arc that goes all the way round is a circle"],
        ["a length of a circle", withConstraint({ type: "length", of: ["hole"], value: 9 }), "constraints[0].of", "does not suit `length`, which takes a line, or an arc"],
        ["a whole line held at one place", withConstraint({ type: "fixed", of: ["base"], at: [1, 2] }), "constraints[0].at", "is for a point only"],
        ["a point held nowhere", withConstraint({ type: "fixed", of: ["a"], at: "here" }), "constraints[0].at", "must be two finite numbers, X and Y, neither beyond 1e+100, or be left out"],
        ["a constraint with an empty name", withConstraint({ id: "", type: "fixed", of: ["a"] }), "constraints[0].id", "must be a name, or be left out"],
        ["a constraint named like a place in the list", withConstraint({ id: "constraints[1]", type: "fixed", of: ["a"] }), "constraints[0].id", "looks like a place in the list"],
        ["a point too far to calculate with", withPart("points", [...SOUND.points, { id: "e", at: [1, -2e100] }]), "points[4].at", "neither beyond 1e+100"],
        ["a size too large to calculate with", withConstraint({ type: "distance", of: ["a", "b"], value: 1e101 }), "constraints[0].value", "not beyond 1e+100"],
        ["an offset too large to calculate with", withConstraint({ type: "distanceX", of: ["a", "b"], value: -1e101 }), "constraints[0].value", "not beyond 1e+100"],
        ["a constraint named as another", withPart("constraints", [{ id: "x", type: "fixed", of: ["a"] }, { id: "x", type: "fixed", of: ["b"] }]), "constraints[1].id", "`x` names an earlier constraint"],
    ])("should tell of %s", (_, sketch, path, message) => {
        // Act
        const issues = sketchIssues(sketch);

        // Assert
        expect(issues).toHaveLength(1);
        expect(issues[0]!.path).toBe(path);
        expect(issues[0]!.message).toContain(message);
    });

    it("should take an angle whose first and last points lie in one place", () => {
        // Act
        const issues = sketchIssues({ ...SOUND, points: [...SOUND.points, { id: "e", at: [9, 1] }], constraints: [{ type: "angle", of: ["b", "a", "e"], value: 30 }] });

        // Assert
        expect(issues).toStrictEqual([]);
    });

    it.each([
        ["one tenth of a billionth of a large sketch", [0, 0], [1e-6, 0], [1e4, 0], false],
        ["a hundredth of a tiny sketch", [0, 0], [1e-9, 0], [1e-7, 0], true],
        ["less than the numbers can tell so far out", [1e12, 0], [1e12 + 0.001, 0], [1e12 + 1, 0], false],
        ["a length the numbers can still tell far out", [1e6, 0], [1e6 + 0.01, 0], [1e6 + 1, 0], true],
    ])("should tell a line from no line by the size of the sketch and what its numbers can hold: %s", (_, start, end, other, isLine) => {
        // Act
        const issues = sketchIssues({ points: [{ id: "a", at: start }, { id: "b", at: end }, { id: "c", at: other }], lines: [{ id: "ab", start: "a", end: "b" }] });

        // Assert
        expect(issues.map(({ path }) => path)).toStrictEqual(isLine ? [] : ["lines[0].end"]);
    });

    it("should cut long names and long lists of them", () => {
        // Arrange
        const names = Array.from({ length: 40 }, (_, at) => `${"n".repeat(300)}${at}`);

        // Act
        const issues = sketchIssues(withConstraint({ type: "parallel", of: names }));

        // Assert
        expect(issues[0]!.message).toContain("and 34 more, which the sketch does not have");
        expect(issues[0]!.message.length).toBeLessThan(600);
    });

    it("should stop listing after the first fifty", () => {
        // Act
        const issues = sketchIssues(withPart("circles", Array.from({ length: 80 }, () => null)));

        // Assert
        expect(issues).toHaveLength(50);
    });

    it("should refuse a wrong sketch in one sentence, with only the first few problems spelled out", () => {
        // Arrange
        const wrong = { ...SOUND, circles: Array.from({ length: 7 }, (_, at) => ({ id: `k${at}`, center: "c", radius: -1 })) };

        // Act
        const refuse = (): void => refuseWrongSketch(wrong);

        // Assert
        expect(refuse).toThrow(/^`sketch` cannot be used: `circles\[0\]\.radius` must be a finite number above 0, not beyond 1e\+100; .*`circles\[4\]\.radius` must be a finite number above 0, not beyond 1e\+100; and 2 more\.$/);
    });
});
