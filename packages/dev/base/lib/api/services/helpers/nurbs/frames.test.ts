import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { curveFormOf, surfaceFormOf } from "./forms";
import { curveTangent, surfaceAxes } from "./frames";
import { expectNear, QUARTER_CIRCLE } from "./__test__/nurbs-samples";

type Point3 = Inputs.Base.Point3;

const cubic = (poles: Point3[]): Inputs.Base.NurbsCurve => ({ degree: 3, poles, knots: [0, 1], multiplicities: [4, 4] });

const bilinear = (poles: Point3[][]): Inputs.Base.NurbsSurface => ({ degreeU: 1, degreeV: 1, poles, knotsU: [0, 1], multiplicitiesU: [2, 2], knotsV: [0, 1], multiplicitiesV: [2, 2] });

describe("curve tangents", () => {
    it("should give the unit direction of the quarter circle at both ends", () => {
        // Arrange
        const form = curveFormOf(QUARTER_CIRCLE);

        // Act
        const start = curveTangent(form, 0);
        const end = curveTangent(form, 1);

        // Assert
        expectNear(start, [0, 1, 0], 1e-15);
        expectNear(end, [-1, 0, 0], 1e-15);
    });

    it("should follow the next derivative where the first vanishes, the way the curve runs at either end", () => {
        // Arrange
        const leaving = curveFormOf(cubic([[0, 0, 0], [0, 0, 0], [1, 1, 0], [3, 0, 0]]));
        const arriving = curveFormOf(cubic([[0, 0, 0], [2, 1, 0], [3, 0, 0], [3, 0, 0]]));

        // Act
        const start = curveTangent(leaving, 0);
        const end = curveTangent(arriving, 1);

        // Assert
        expectNear(start, [Math.SQRT1_2, Math.SQRT1_2, 0], 1e-15);
        expectNear(end, [Math.SQRT1_2, -Math.SQRT1_2, 0], 1e-15);
    });

    it("should give the zero vector on a curve collapsed to one point", () => {
        // Act
        const tangent = curveTangent(curveFormOf(cubic([[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 2, 3]])), 0.5);

        // Assert
        expect(tangent).toEqual([0, 0, 0]);
    });
});

describe("surface normals and directions", () => {
    it("should give the normal of a flat patch and its direction along U", () => {
        // Arrange
        const form = surfaceFormOf(bilinear([[[0, 0, 0], [0, 2, 0]], [[3, 0, 0], [3, 2, 0]]]));

        // Act
        const axes = surfaceAxes(form, 0.3, 0.6);

        // Assert
        expect(axes).toEqual([[0, 0, 1], [1, 0, 0]]);
    });

    it("should give the normal just beside a side that collapses to a point", () => {
        // Arrange
        const form = surfaceFormOf(bilinear([[[0, 0, 0], [0, 0, 0]], [[1, 0, 0], [1, 1, 0]]]));

        // Act
        const axes = surfaceAxes(form, 0, 0.5);

        // Assert
        expectNear(axes![0], [0, 0, 1], 1e-15);
        expectNear(axes![1], [1 / Math.hypot(1, 0.5), 0.5 / Math.hypot(1, 0.5), 0], 1e-6);
    });

    it("should give nothing for a surface that is only a line", () => {
        // Arrange
        const form = surfaceFormOf(bilinear([[[0, 0, 0], [1, 0, 0]], [[2, 0, 0], [3, 0, 0]]]));

        // Act
        const axes = surfaceAxes(form, 0.5, 0.5);

        // Assert
        expect(axes).toBeUndefined();
    });
});
