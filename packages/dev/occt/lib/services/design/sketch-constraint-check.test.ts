import { describe, expect, it } from "vitest";
import { occtDtoRegistry } from "../../api/dto-registry";
import { documentIssues } from "./document-check";

type Issue = [path: string, message: string];

const pen = [{ type: "hLine", id: "base", length: 40 }, { type: "vLine", id: "right", length: 20 }, { type: "sagittaArc", id: "top", to: [0, 20], sagitta: 3 }, { type: "close", id: "left" }];

const issuesOf = (sketch: Record<string, unknown>): Issue[] =>
    documentIssues({ schemaVersion: 1, parameters: { width: 40 }, features: [{ id: "outline", type: "sketch", on: { plane: "XY" }, pen, ...sketch }] }, occtDtoRegistry).map(({ path, message }) => [path, message]);

const constrained = (...constraints: unknown[]): Issue[] => issuesOf({ constraints });

const pathOf = (...constraints: unknown[]): string | undefined => constrained(...constraints)[0]?.[0];

describe("constraints of a sketch in the design document check", () => {
    it("should accept every way to name a part, with expressions for sizes and places", () => {
        // Arrange
        const loops = [
            { pen },
            { pen: [{ type: "circle", id: "bore", centre: [10, 10], radius: 2 }] },
            { pen: [{ type: "gear", id: "wheel", centre: [60, 0], teeth: 12, module: 1 }] },
            { pen: [{ type: "rack", id: "bar", start: [0, 60], teeth: 4, module: 1, height: 3 }] },
        ];
        const guides = [{ start: [0, 0], pen: [{ type: "line", id: "ray", to: [9, 9] }, { type: "quadratic", id: "dip", control: [12, 4], to: [15, 9] }, { type: "cubic", id: "wave", control1: [17, 12], control2: [19, 12], to: [21, 9] }] }];

        // Act
        const issues = issuesOf({
            pen: undefined, loops, guides,
            constraints: [
                { id: "wide", type: "length", of: ["base"], value: "width" },
                { type: "distance", of: ["bore.centre", "right"], value: "width / 4" },
                { type: "coincident", of: ["ray.start", "origin"] },
                { type: "coincident", of: ["top.start", "ray.end"] },
                { type: "angle", of: ["xAxis", "ray"], value: "width + 5" },
                { type: "symmetric", of: ["base.start", "base.end"], about: "yAxis" },
                { type: "fixed", of: ["wheel.centre"], at: ["width", 0] },
                { type: "fixed", of: ["bar.start"] },
                { type: "on", of: ["dip.control", "top"] },
                { type: "horizontal", of: ["wave.control1", "wave.control2"] },
                { type: "concentric", of: ["bore", "top"] },
                { type: "distance", of: ["bore", "right"], value: "width / 8", far: ["bore"] },
                { type: "length", of: ["top"], value: "width + 2" },
                { type: "angle", of: ["top"], value: 40 },
                { type: "angle", of: ["base"], value: "width - 40" },
                { type: "diameter", of: ["right", "yAxis"], value: "2 * width" },
                { type: "fixed", of: ["top"] },
                { type: "symmetric", of: ["bore", "top"], about: "base.end" },
                { type: "length", of: ["left"], holds: false },
                { type: "length", of: ["left"], value: "width", holds: false },
            ],
        });

        // Assert
        expect(issues).toEqual([]);
    });

    it("should refuse a name no part of the sketch has, wherever it stands", () => {
        // Act
        const line = constrained({ type: "horizontal", of: ["base"] }, { type: "length", of: ["bottom"], value: 4 });
        const middle = constrained({ type: "distance", of: ["base.start", "base.centre"], value: 4 });
        const about = constrained({ type: "symmetric", of: ["base.start", "base.end"], about: "axis" });
        const corner = issuesOf({ pen: [pen[0], { type: "filletCorner", id: "round", radius: 1 }, ...pen.slice(1)], constraints: [{ type: "radius", of: ["round"], value: 2 }] });

        // Assert
        expect(line).toEqual([["/features/0/constraints/1/of/0", "\"bottom\" is not a part of this sketch: a part is named by its command's id, an end as \"<id>.start\" or \"<id>.end\", the middle of a circle, an arc or a gear as \"<id>.centre\", a point by its own id, or it is the sketch's origin, xAxis or yAxis"]]);
        expect([middle, about, corner].map(([issue]) => issue![0])).toEqual(["/features/0/constraints/0/of/1", "/features/0/constraints/0/about", "/features/0/constraints/0/of/0"]);
    });

    it("should refuse what the solver could not read, at the place it is written", () => {
        // Act
        const paths = [
            pathOf({ type: "level", of: ["base"] }),
            pathOf({ type: "radius", of: ["base"], value: 3 }),
            pathOf({ type: "length", of: ["base"] }),
            pathOf({ type: "length", of: ["base"], value: "height" }),
            pathOf({ type: "length", of: ["base"], value: -4 }),
            pathOf({ type: "fixed", of: ["base.end"], at: ["width", "height"] }),
            pathOf({ id: "2 wide", type: "length", of: ["base"], value: 4 }),
            pathOf({ type: "parallel", of: ["base", "base"] }),
            pathOf({ id: "same", type: "horizontal", of: ["base"] }, { id: "same", type: "vertical", of: ["right"] }),
            pathOf("horizontal"),
            pathOf({ type: "angle", of: ["top"], value: 400 }),
            pathOf({ type: "distance", of: ["base", "top"], value: 4, far: ["base"] }),
            pathOf({ type: "fixed", of: ["top"], at: [1, 2] }),
            pathOf({ type: "horizontal", of: ["base"], holds: "off" }),
            pathOf({ type: "length", of: ["base"], value: "height", holds: false }),
            pathOf({ type: "symmetric", of: ["base.start", "base.end"], about: "top" }),
        ];

        // Assert
        expect(paths).toEqual([
            "/features/0/constraints/0/type", "/features/0/constraints/0/of", "/features/0/constraints/0/value", "/features/0/constraints/0/value", "/features/0/constraints/0/value",
            "/features/0/constraints/0/at/1", "/features/0/constraints/0/id", "/features/0/constraints/0/of", "/features/0/constraints/1/id", "/features/0/constraints/0",
            "/features/0/constraints/0/value", "/features/0/constraints/0/far", "/features/0/constraints/0/at", "/features/0/constraints/0/holds", "/features/0/constraints/0/value", "/features/0/constraints/0/about",
        ]);
    });

    it("should refuse the length, the middle and the mirror image of an axis, which has no ends", () => {
        // Act
        const issues = [
            constrained({ type: "length", of: ["xAxis"], value: 4 }),
            constrained({ type: "equal", of: ["base", "yAxis"] }),
            constrained({ type: "midpoint", of: ["base.end", "xAxis"] }),
            constrained({ type: "symmetric", of: ["base", "xAxis"], about: "yAxis" }),
            constrained({ type: "distance", of: ["base.end", "xAxis"], value: 4 }, { type: "parallel", of: ["base", "xAxis"] }),
        ];

        // Assert
        expect(issues).toEqual([
            [["/features/0/constraints/0/of/0", "the sketch's xAxis has no ends, so it has no length, no middle and no mirror image"]],
            [["/features/0/constraints/0/of/1", "the sketch's yAxis has no ends, so it has no length, no middle and no mirror image"]],
            [["/features/0/constraints/0/of/1", "the sketch's xAxis has no ends, so it has no length, no middle and no mirror image"]],
            [["/features/0/constraints/0/of/1", "the sketch's xAxis has no ends, so it has no length, no middle and no mirror image"]],
            [],
        ]);
    });

    it("should take only names a person gave, not the end of an axis or the place of a command without an id", () => {
        // Act
        const paths = [
            pathOf({ type: "coincident", of: ["base.end", "xAxis.end"] }),
            issuesOf({ pen: [{ type: "hLine", length: 4 }], constraints: [{ type: "length", of: ["pen0[0]"], value: 4 }] })[0]?.[0],
            issuesOf({ pen: [{ type: "hLine", length: 4 }], constraints: [{ type: "length", of: ["pen[0]"], value: 4 }] })[0]?.[0],
        ];

        // Assert
        expect(paths).toEqual(["/features/0/constraints/0/of/1", "/features/0/constraints/0/of/0", "/features/0/constraints/0/of/0"]);
    });

    it("should say that neighbouring commands share their corner when a constraint would join them", () => {
        // Act
        const corner = constrained({ type: "coincident", of: ["base.end", "right.start"] });
        const closed = constrained({ type: "distance", of: ["base.start", "left.end"], value: 0 });

        // Assert
        expect(corner).toEqual([["/features/0/constraints/0/of", "\"base.end\" and \"right.start\" are the same point already: a command starts where the one before it ends, and close ends where the pen started"]]);
        expect(closed[0]![0]).toBe("/features/0/constraints/0/of");
        expect(closed[0]![1]).toContain("\"base.start\" and \"left.end\" are the same point already");
    });

    it("should refuse constraints and guides that are not lists of what they hold", () => {
        // Act
        const constraints = issuesOf({ constraints: { type: "horizontal", of: ["base"] } });
        const guides = issuesOf({ guides: { pen } });
        const none = issuesOf({ guides: [] });
        const guide = issuesOf({ guides: [{ pen: [{ type: "line", id: "ray", to: ["height", 1] }] }] });
        const extra = issuesOf({ guides: [{ pen: [{ type: "line", id: "ray", to: [1, 1] }], closed: true }] });

        // Assert
        expect(constraints).toEqual([["/features/0/constraints", "constraints is a list of what has to hold between the parts of the sketch"]]);
        expect(guides).toEqual([["/features/0/guides", "guides is a list of { start?, pen }, helper lines for the constraints"]]);
        expect(none).toEqual(guides);
        expect(guide[0]![0]).toBe("/features/0/guides/0/pen/0/to/0");
        expect(extra[0]![0]).toBe("/features/0/guides/0/closed");
    });

    it("should keep the ids of outlines and guides apart, and the sketch's own names free where constraints use them", () => {
        // Act
        const twice = issuesOf({ guides: [{ pen: [{ type: "line", id: "base", to: [1, 1] }] }] });
        const own = issuesOf({ pen: [{ type: "hLine", id: "xAxis", length: 4 }], constraints: [] });
        const free = issuesOf({ pen: [{ type: "hLine", id: "xAxis", length: 4 }] });
        const origin = issuesOf({ pen: [{ type: "circle", id: "origin", centre: [0, 0], radius: 4 }], constraints: [] });

        // Assert
        expect(twice[0]![0]).toBe("/features/0/guides/0/pen/0/id");
        expect(own).toEqual([["/features/0/pen/0/id", "\"xAxis\" is the sketch's own axis in its constraints: give the command another id"]]);
        expect(origin).toEqual([["/features/0/pen/0/id", "\"origin\" is the sketch's own origin in its constraints: give the command another id"]]);
        expect(free).toEqual([]);
    });
});
