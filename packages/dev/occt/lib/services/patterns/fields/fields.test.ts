import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { OccHelper } from "../../../occ-helper";
import { OCCTService } from "../../../occ-service";
import { wasReadFromKernel } from "../../../kernel-exception-reads";
import type { OCCTPatternFields } from "./fields";
import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";

type Point = Inputs.Base.Point3;

describe("OCCT pattern fields", () => {
    let occt: OCCTService;
    let fields: OCCTPatternFields;

    beforeAll(async () => {
        const kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel, new OccHelper(kernel));
        fields = occt.patterns.fields;
    }, 120_000);

    const ball = (): TopoDS_Shape => occt.shapes.solid.createSphere({ radius: 1, center: [0, 0, 0] });
    const vertexAt = (x: number, y: number, z: number): TopoDS_Shape => occt.shapes.vertex.vertexFromXYZ({ x, y, z });
    const affectorOf = (shape: TopoDS_Shape, more: Partial<Inputs.OCCT.PatternAffectorDto<TopoDS_Shape>> = {}): Models.OCCT.PatternAffector<TopoDS_Shape> => fields.affector({ shape, ...more });
    const refusalOf = (act: () => unknown): Error => {
        try {
            act();
        } catch (thrown) {
            if (thrown instanceof Error) {
                return thrown;
            }
            throw thrown;
        }
        throw new Error("nothing was refused");
    };

    describe("affector", () => {
        it("should describe a shape as an affector of radius and strength 1, a linear falloff and the automatic mode unless told otherwise", () => {
            // Arrange
            const shape = vertexAt(0, 0, 0);

            // Act
            const affector = fields.affector({ shape });

            // Assert
            expect(affector).toEqual({ shape, radius: 1, strength: 1, falloff: Inputs.OCCT.patternFalloffEnum.linear, mode: Inputs.OCCT.patternAffectorModeEnum.auto });
        });
    });

    describe("field", () => {
        it("should fall linearly from 1 at a vertex to 0 at its radius, and map that onto from and to", () => {
            // Arrange
            const affectors = [affectorOf(vertexAt(0, 0, 0))];
            const points: Point[] = [[0, 0, 0], [0.5, 0, 0], [2, 0, 0]];

            // Act
            const plain = fields.field({ points, affectors });
            const mapped = fields.field({ points, affectors, from: 0.8, to: 0.2 });

            // Assert
            expect(plain).toEqual([1, expect.closeTo(0.5, 12), 0]);
            expect(mapped).toEqual([expect.closeTo(0.2, 12), expect.closeTo(0.5, 12), expect.closeTo(0.8, 12)]);
        });

        it("should follow each falloff's curve halfway to the radius, scaled by the strength", () => {
            // Arrange
            const halfway: Point[] = [[0.5, 0, 0]];
            const at = (falloff: Inputs.OCCT.patternFalloffEnum, strength = 1): number => fields.field({ points: halfway, affectors: [affectorOf(vertexAt(0, 0, 0), { falloff, strength })] })[0]!;

            // Act
            const values = [
                at(Inputs.OCCT.patternFalloffEnum.linear),
                at(Inputs.OCCT.patternFalloffEnum.smooth),
                at(Inputs.OCCT.patternFalloffEnum.inverse),
                at(Inputs.OCCT.patternFalloffEnum.exponential),
                at(Inputs.OCCT.patternFalloffEnum.linear, 0.5),
            ];

            // Assert
            expect(values).toEqual([
                expect.closeTo(0.5, 12),
                expect.closeTo(1 - (3 * 0.25 - 2 * 0.125), 12),
                expect.closeTo(0.5 / (1 + 9 * 0.5), 12),
                expect.closeTo((Math.exp(-2) - Math.exp(-4)) / (1 - Math.exp(-4)), 12),
                expect.closeTo(0.25, 12),
            ]);
        });

        it("should measure an edge by the exact distance to it", () => {
            // Arrange
            const edge = occt.shapes.edge.line({ start: [0, 0, 0], end: [1, 0, 0] });

            // Act
            const values = fields.field({ points: [[0.5, 0.3, 0], [1.6, 0, 0]], affectors: [affectorOf(edge)] });

            // Assert
            expect(values).toEqual([expect.closeTo(0.7, 9), expect.closeTo(0.4, 9)]);
        });

        it("should give a ball full influence everywhere inside as a region, and fall off with the depth to its surface as a surface", () => {
            // Arrange
            const points: Point[] = [[0, 0, 0], [0.75, 0, 0], [1.25, 0, 0], [2, 0, 0]];

            // Act
            const region = fields.field({ points, affectors: [affectorOf(ball(), { radius: 0.5 })] });
            const surface = fields.field({ points, affectors: [affectorOf(ball(), { radius: 0.5, mode: Inputs.OCCT.patternAffectorModeEnum.surface })] });

            // Assert
            expect(region).toEqual([1, 1, expect.closeTo(0.5, 6), 0]);
            expect(surface).toEqual([0, expect.closeTo(0.5, 6), expect.closeTo(0.5, 6), 0]);
        });

        it("should combine two affectors by the strongest, the weakest, their sum up to 1 or their mean", () => {
            // Arrange
            const affectors = [affectorOf(vertexAt(0, 0, 0)), affectorOf(vertexAt(1, 0, 0))];
            const points: Point[] = [[0.25, 0, 0], [0.5, 0, 0]];
            const combined = (combine: Inputs.OCCT.patternCombineEnum): number[] => fields.field({ points, affectors, combine });

            // Act
            const values = [Inputs.OCCT.patternCombineEnum.max, Inputs.OCCT.patternCombineEnum.min, Inputs.OCCT.patternCombineEnum.sum, Inputs.OCCT.patternCombineEnum.mean].map(combined);

            // Assert
            expect(values).toEqual([
                [expect.closeTo(0.75, 12), expect.closeTo(0.5, 12)],
                [expect.closeTo(0.25, 12), expect.closeTo(0.5, 12)],
                [expect.closeTo(1, 12), expect.closeTo(1, 12)],
                [expect.closeTo(0.5, 12), expect.closeTo(0.5, 12)],
            ]);
        });

        it("should give every point the from value with no affectors", () => {
            // Act
            const values = fields.field({ points: [[0, 0, 0], [3, 4, 5]], from: 0.3, to: 0.9 });

            // Assert
            expect(values).toEqual([expect.closeTo(0.3, 12), expect.closeTo(0.3, 12)]);
        });

        it("should refuse a region of an edge in the kernel's words, and an affector with no shape by its place", () => {
            // Arrange
            const edge = occt.shapes.edge.line({ start: [0, 0, 0], end: [1, 0, 0] });

            // Act
            const region = refusalOf(() => fields.field({ points: [[0, 0, 0]], affectors: [affectorOf(edge, { mode: Inputs.OCCT.patternAffectorModeEnum.region })] }));
            const shapeless = refusalOf(() => fields.field({ points: [[0, 0, 0]], affectors: [{ radius: 1 } as Models.OCCT.PatternAffector<TopoDS_Shape>] }));

            // Assert
            expect(region.message).toBe("patterns.fields.field: affector 0 is not a solid or a closed shell, so it cannot be a region");
            expect(wasReadFromKernel(region)).toBe(true);
            expect(shapeless).toBeInstanceOf(InputError);
            expect((shapeless as InputError).property).toBe("affectors[0].shape");
        });
    });


    describe("the names before the move", () => {
        it("should make the same affector and field through patterns.voronoi as through patterns.fields", () => {
            // Arrange
            const shape = vertexAt(0, 0, 0);
            const points: Point[] = [[0.25, 0, 0], [0.5, 0, 0], [2, 0, 0]];

            // Act
            const before = occt.patterns.voronoi.affector({ shape, radius: 1, falloff: Inputs.OCCT.voronoiFalloffEnum.smooth });
            const after = fields.affector({ shape, radius: 1, falloff: Inputs.OCCT.patternFalloffEnum.smooth });
            const valuesBefore = occt.patterns.voronoi.field({ points, affectors: [before], from: 0.2, to: 0.9 });
            const valuesAfter = fields.field({ points, affectors: [after], from: 0.2, to: 0.9 });

            // Assert
            expect(before).toEqual(after);
            expect(valuesBefore).toEqual(valuesAfter);
            expect(valuesAfter[0]).toBeGreaterThan(valuesAfter[1]!);
            expect(valuesAfter[2]).toBeCloseTo(0.2, 12);
        });

        it("should keep the input and enum names from before the move as the new ones", () => {
            // Assert
            expect(Inputs.OCCT.VoronoiAffectorDto).toBe(Inputs.OCCT.PatternAffectorDto);
            expect(Inputs.OCCT.VoronoiFieldDto).toBe(Inputs.OCCT.PatternFieldDto);
            expect(Inputs.OCCT.voronoiFalloffEnum).toBe(Inputs.OCCT.patternFalloffEnum);
            expect(Inputs.OCCT.voronoiCombineEnum).toBe(Inputs.OCCT.patternCombineEnum);
            expect(Inputs.OCCT.voronoiAffectorModeEnum).toBe(Inputs.OCCT.patternAffectorModeEnum);
        });
    });
});
