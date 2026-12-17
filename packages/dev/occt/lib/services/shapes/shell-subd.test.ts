import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import { BaseBitByBit, InputError } from "@bitbybit-dev/base";

describe("OCCT shells and solids of subdivision cages", () => {
    let occt: OCCTService;
    let kernel: BitbybitOcctModule;
    const base = new BaseBitByBit();

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const thrownBy = (action: () => unknown): Error => {
        try {
            action();
        } catch (error) {
            expect(error).toBeInstanceOf(Error);
            return error as Error;
        }
        throw new Error("expected a refusal, but nothing was thrown");
    };
    const boxCage = (): Inputs.Base.SubdCage => base.subd.create.box({ width: 4, height: 4, length: 4 });
    const cylinderCage = (): Inputs.Base.SubdCage => base.subd.create.cylinder({ radius: 2, height: 4, aroundSpans: 8, heightSpans: 2 });
    const flatCage = (): Inputs.Base.SubdCage => base.subd.create.plane({ width: 4, length: 4, widthSpans: 2, lengthSpans: 2 });
    const limitVolumeOf = (cage: Inputs.Base.SubdCage): number => Math.abs(base.mesh.signedVolume({ mesh: base.mesh.fromIndexed({ mesh: base.subd.limit.toMesh({ cage, level: 5 }) }) }));
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
    const faceCountOf = (shape: TopoDS_Shape): number => occt.shapes.face.getFaces({ shape }).length;
    const isValid = (shape: TopoDS_Shape): boolean => occt.shapeFix.isValid({ shape });

    it("should make a closed valid solid of a box cage, one face per cage face, holding the volume of the smooth surface", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const solid = occt.shapes.solid.fromSubd({ cage });

        // Assert
        expect(isValid(solid)).toBe(true);
        expect(faceCountOf(solid)).toBe(cage.faces.length);
        expect(Math.abs(volumeOf(solid) / limitVolumeOf(cage) - 1)).toBeLessThan(0.005);
    });

    it("should make a closed valid solid of a cage with eight-sided caps, four faces for each corner of a cap", () => {
        // Arrange
        const cage = cylinderCage();
        const corners = cage.faces.reduce((sum, face) => sum + face.length, 0);

        // Act
        const solid = occt.shapes.solid.fromSubd({ cage });

        // Assert
        expect(isValid(solid)).toBe(true);
        expect(faceCountOf(solid)).toBe(corners);
        expect(Math.abs(volumeOf(solid) / limitVolumeOf(cage) - 1)).toBeLessThan(0.005);
    });

    it("should make a closed solid with position continuity of as many faces as the tangent one, its volume close to that one's but not the same", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const touching = occt.shapes.solid.fromSubd({ cage, continuity: Inputs.Base.patchContinuityEnum.position });
        const smooth = occt.shapes.solid.fromSubd({ cage });

        // Assert
        expect(isValid(touching)).toBe(true);
        expect(faceCountOf(touching)).toBe(faceCountOf(smooth));
        expect(Math.abs(volumeOf(touching) / volumeOf(smooth) - 1)).toBeLessThan(0.01);
        expect(volumeOf(touching)).not.toBeCloseTo(volumeOf(smooth), 3);
    });

    it("should make an open shell of a flat cage, one face per cage face", () => {
        // Arrange
        const cage = flatCage();

        // Act
        const shell = occt.shapes.shell.fromSubd({ cage });

        // Assert
        expect(occt.shapes.shell.isClosed({ shape: shell })).toBe(false);
        expect(isValid(shell)).toBe(true);
        expect(faceCountOf(shell)).toBe(cage.faces.length);
    });

    it("should make a closed shell of a box cage", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const shell = occt.shapes.shell.fromSubd({ cage });

        // Assert
        expect(occt.shapes.shell.isClosed({ shape: shell })).toBe(true);
    });

    it("should give a solid that a boolean can cut a hole through", () => {
        // Arrange
        const solid = occt.shapes.solid.fromSubd({ cage: boxCage() });
        const drill = occt.shapes.solid.createCylinder({ radius: 0.5, height: 10, center: [0, -5, 0], direction: [0, 1, 0] });

        // Act
        const drilled = occt.booleans.difference({ shape: solid, shapes: [drill], keepEdges: false });

        // Assert
        expect(isValid(drilled)).toBe(true);
        expect(volumeOf(drilled)).toBeLessThan(volumeOf(solid));
        expect(volumeOf(drilled)).toBeGreaterThan(volumeOf(solid) - Math.PI * 0.25 * 4);
    });

    it("should give a solid that offsets outward into a larger valid solid", () => {
        // Arrange
        const solid = occt.shapes.solid.fromSubd({ cage: boxCage() });

        // Act
        const grown = occt.operations.offset({ shape: solid, distance: 0.1, tolerance: 1e-3 });

        // Assert
        expect(isValid(grown)).toBe(true);
        expect(volumeOf(grown)).toBeGreaterThan(volumeOf(solid));
    });

    it("should write a solid of a cage to STEP as spline surfaces", () => {
        // Arrange
        const shape = occt.shapes.solid.fromSubd({ cage: boxCage() });

        // Act
        const step = occt.io.saveShapeSTEP({ shape, fileName: "cage.step", adjustYtoZ: false });

        // Assert
        expect(step).toContain("B_SPLINE_SURFACE_WITH_KNOTS");
    });

    it("should refuse a solid of a cage with a border, naming the cage", () => {
        // Arrange
        const cage = flatCage();

        // Act
        const error = thrownBy(() => occt.shapes.solid.fromSubd({ cage }));

        // Assert
        expect(error).toBeInstanceOf(InputError);
        expect((error as InputError).property).toBe("cage");
    });

    it("should refuse fewer levels than tangent continuity needs, naming levels", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const error = thrownBy(() => occt.shapes.shell.fromSubd({ cage, levels: 1 }));

        // Assert
        expect(error).toBeInstanceOf(InputError);
        expect((error as InputError).property).toBe("levels");
    });

    it("should refuse a tolerance that is not above 0, naming it", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const error = thrownBy(() => occt.shapes.shell.fromSubd({ cage, tolerance: 0 }));

        // Assert
        expect(error).toBeInstanceOf(InputError);
        expect((error as InputError).property).toBe("tolerance");
    });

    it("should leave the cage it was given unchanged", () => {
        // Arrange
        const cage = cylinderCage();
        const before = structuredClone(cage);

        // Act
        occt.shapes.solid.fromSubd({ cage });
        occt.shapes.shell.fromSubd({ cage, continuity: Inputs.Base.patchContinuityEnum.position });

        // Assert
        expect(cage).toStrictEqual(before);
    });
});
