import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import { InputError } from "@bitbybit-dev/base";

describe("OCCT holes that start at their frame", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const plate = (): TopoDS_Shape => occt.shapes.solid.createBoxFromCorner({ corner: [0, 0, 0], width: 20, height: 10, length: 20 });
    const facingUp = (height: number, x = 10, z = 10): Inputs.Base.Frame => ({ origin: [x, height, z], normal: [0, 1, 0], direction: [1, 0, 0] });
    const facingDown = (height: number): Inputs.Base.Frame => ({ origin: [10, height, 10], normal: [0, -1, 0], direction: [1, 0, 0] });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolids({ shape }).reduce((sum, solid) => sum + occt.shapes.solid.getSolidVolume({ shape: solid }), 0);
    const removedBy = (drilled: TopoDS_Shape, whole = 4000): number => (whole - volumeOf(drilled)) / Math.PI;

    describe("holes", () => {
        it("should leave what stands above the frame, where a hole opens it by default", () => {
            // Arrange
            const holes = { shape: plate(), frames: [facingUp(6)], diameter: 4, depth: 4 };

            // Act
            const opened = occt.features.holes(holes);
            const started = occt.features.holes({ ...holes, startsAtFrame: true });

            // Assert
            expect(removedBy(opened)).toBeCloseTo(4 * 8, 6);
            expect(removedBy(started)).toBeCloseTo(4 * 4, 6);
            expect(occt.shapeFix.isValid({ shape: started })).toBe(true);
            expect(occt.shapes.shape.getShapeType({ shape: started })).toBe(Inputs.OCCT.shapeTypeEnum.solid);
        });

        it.each([
            { from: "the top face", frame: (): Inputs.Base.Frame => facingUp(10), removed: 4 * 10 },
            { from: "the middle, down", frame: (): Inputs.Base.Frame => facingUp(6), removed: 4 * 6 },
            { from: "the middle, up", frame: (): Inputs.Base.Frame => facingDown(6), removed: 4 * 4 },
            { from: "above the plate", frame: (): Inputs.Base.Frame => facingUp(50), removed: 4 * 10 },
            { from: "above the plate, away from it", frame: (): Inputs.Base.Frame => facingDown(50), removed: 0 },
            { from: "the top face, away from the plate", frame: (): Inputs.Base.Frame => facingDown(10), removed: 0 },
        ])("should go from $from through what lies on its way when the depth is 0", ({ frame, removed }) => {
            // Arrange
            const frames = [frame()];

            // Act
            const drilled = occt.features.holes({ shape: plate(), frames, diameter: 4, depth: 0, startsAtFrame: true });

            // Assert
            expect(removedBy(drilled)).toBeCloseTo(removed, 6);
            expect(occt.shapeFix.isValid({ shape: drilled })).toBe(true);
        });

        it.each([30, 1e6, 1e300])("should go through like a hole of depth 0 when the depth, %s, is past all there is to drill", depth => {
            // Arrange
            const holes = { shape: plate(), frames: [facingUp(6)], diameter: 4, tipAngle: 118, startsAtFrame: true };

            // Act
            const drilled = occt.features.holes({ ...holes, depth });

            // Assert
            expect(removedBy(drilled)).toBeCloseTo(4 * 6, 6);
            expect(occt.shapeFix.isValid({ shape: drilled })).toBe(true);
        });

        it("should leave the cone of a drill point below a blind hole and none at the end of one that goes through", () => {
            // Arrange
            const tip = 2 / Math.tan(59 * Math.PI / 180);
            const holes = { shape: plate(), frames: [facingUp(10)], diameter: 4, tipAngle: 118, startsAtFrame: true };

            // Act
            const blind = occt.features.holes({ ...holes, depth: 5 });
            const through = occt.features.holes({ ...holes, depth: 0 });

            // Assert
            expect(removedBy(blind)).toBeCloseTo(4 * 5 + 4 * tip / 3, 6);
            expect(removedBy(through)).toBeCloseTo(4 * 10, 6);
        });

        it("should give what the default gives where nothing stands above the frames, crossing holes included", () => {
            // Arrange
            const side: Inputs.Base.Frame = { origin: [0, 5, 10], normal: [-1, 0, 0], direction: [0, 1, 0] };
            const holes = { shape: plate(), frames: [facingUp(10), facingUp(10, 4, 4), side], diameter: 4, depth: 0 };

            // Act
            const byDefault = occt.features.holes(holes);
            const started = occt.features.holes({ ...holes, startsAtFrame: true });

            // Assert
            expect(volumeOf(started)).toBeCloseTo(volumeOf(byDefault), 6);
            expect(occt.shapes.face.getFaces({ shape: started })).toHaveLength(occt.shapes.face.getFaces({ shape: byDefault }).length);
        });

        it("should keep the lip a slanted face leaves above the frame, which the default clears", () => {
            // Arrange
            const slanted: Inputs.Base.Frame = { origin: [10, 10, 10], normal: [1, 1, 0], direction: [0, 0, 1] };
            const holes = { shape: plate(), frames: [slanted], diameter: 4, depth: 5 };

            // Act
            const cleared = occt.features.holes(holes);
            const started = occt.features.holes({ ...holes, startsAtFrame: true });

            // Assert
            expect(removedBy(cleared)).toBeCloseTo(4 * 5, 6);
            expect(volumeOf(started)).toBeGreaterThan(volumeOf(cleared) + 1);
            expect(occt.shapeFix.isValid({ shape: started })).toBe(true);
        });

        it("should refuse no frames as it does by default", () => {
            // Arrange
            const shape = plate();

            // Act
            const drill = (): unknown => occt.features.holes({ shape, frames: [], startsAtFrame: true });

            // Assert
            expect(drill).toThrow(new InputError("`frames` is empty, and a hole is drilled at each frame: give at least one.", "frames"));
        });

        it.each([
            { property: "diameter", sizes: { diameter: 1e-9, depth: 4 } },
            { property: "depth", sizes: { diameter: 4, depth: 1e-9 } },
        ])("should name the $property that is too small to drill", ({ property, sizes }) => {
            // Arrange
            const shape = plate();

            // Act
            const drill = (): unknown => occt.features.holes({ shape, frames: [facingUp(6)], ...sizes, startsAtFrame: true });

            // Assert
            expect(drill).toThrow(new InputError(`\`${property}\` is 1e-9, too small to drill: give more than 0.000001.`, property));
        });
    });

    describe("holesWithHistory", () => {
        const step = (): TopoDS_Shape => occt.booleans.union({ shapes: [plate(), occt.shapes.solid.createBoxFromCorner({ corner: [0, 10, 0], width: 4, height: 30, length: 20 })], keepEdges: false });

        it.each([
            { what: "starts on a face and leads away from the plate", make: plate, frame: (): Inputs.Base.Frame => facingDown(10), depth: 0, faces: 6 },
            { what: "starts on the lower step and leads up beside the higher one", make: step, frame: (): Inputs.Base.Frame => facingDown(10), depth: 0, faces: 8 },
            { what: "ends just where it would enter the plate", make: plate, frame: (): Inputs.Base.Frame => facingUp(16), depth: 6, faces: 6 },
            { what: "runs along the outside of a side, touching it", make: plate, frame: (): Inputs.Base.Frame => facingUp(12, 22), depth: 0, faces: 6 },
            { what: "touches a side from the middle of its height", make: plate, frame: (): Inputs.Base.Frame => facingUp(6, 22), depth: 3, faces: 6 },
        ])("should leave the shape and its faces as they are where a hole $what", ({ make, frame, depth, faces }) => {
            // Arrange
            const shape = make();
            const other = facingUp(10, 15, 4);

            // Act
            const alone = occt.features.holesWithHistory({ shape, frames: [frame()], diameter: 4, depth, startsAtFrame: true });
            const beside = occt.features.holesWithHistory({ shape, frames: [frame(), other], diameter: 4, depth: depth || 5, startsAtFrame: true });

            // Assert
            expect(volumeOf(alone.shape)).toBeCloseTo(volumeOf(shape), 6);
            expect(occt.shapes.face.getFaces({ shape: alone.shape })).toHaveLength(faces);
            expect(alone.histories.map(({ faces: walls }) => walls.flat().length)).toEqual([faces, 0]);
            expect(removedBy(beside.shape, volumeOf(shape))).toBeCloseTo(4 * (depth || 5), 6);
            expect(beside.histories.map(({ faces: walls }) => walls.flat().length)).toEqual([faces, 0, 2]);
        });

        it("should keep a hole wider than what it cuts, which leaves only its flat end", () => {
            // Arrange
            const pin = occt.shapes.solid.createCylinder({ radius: 2, height: 10, center: [0, 0, 0], direction: [0, 1, 0] });

            // Act
            const { shape, histories } = occt.features.holesWithHistory({ shape: pin, frames: [{ origin: [0, 10, 0], normal: [0, 1, 0], direction: [1, 0, 0] }], diameter: 10, depth: 3, startsAtFrame: true });

            // Assert
            expect(volumeOf(shape)).toBeCloseTo(Math.PI * 4 * 7, 6);
            expect(histories[1]!.faces.flat()).toHaveLength(1);
        });

        it("should list the walls of each hole in the order of the frames, and none for a hole that misses", () => {
            // Arrange
            const frames = [facingUp(6), facingUp(10, 50, 50), facingUp(10, 4, 4)];

            // Act
            const { shape, histories } = occt.features.holesWithHistory({ shape: plate(), frames, diameter: 4, depth: 0, startsAtFrame: true });
            const [ofPlate, ...ofHoles] = histories;
            const centreOfWall = (index: number): Inputs.Base.Point3 => occt.shapes.face.getFaceCenterOfMass({ shape: occt.shapes.face.getFace({ shape, index }) });

            // Assert
            expect(ofPlate!.faces).toHaveLength(6);
            expect(ofHoles.map(({ faces }) => faces.flat().length)).toEqual([2, 0, 1]);
            expect(ofHoles[0]!.faces.flat().map(index => centreOfWall(index)[0])).toEqual([expect.closeTo(10, 6), expect.closeTo(10, 6)]);
            expect(centreOfWall(ofHoles[2]!.faces.flat()[0]!)).toEqual([expect.closeTo(4, 6), expect.closeTo(5, 6), expect.closeTo(4, 6)]);
        });
    });

    describe("counterboredHoles", () => {
        it("should sink the counterbore from the frame, inside the plate or at its face", () => {
            // Arrange
            const holes = { shape: plate(), diameter: 4, depth: 0, counterboreDiameter: 8, counterboreDepth: 3, startsAtFrame: true };

            // Act
            const atFace = occt.features.counterboredHoles({ ...holes, frames: [facingUp(10)] });
            const inside = occt.features.counterboredHolesWithHistory({ ...holes, frames: [facingUp(8)] });

            // Assert
            expect(removedBy(atFace)).toBeCloseTo(16 * 3 + 4 * 7, 6);
            expect(removedBy(inside.shape)).toBeCloseTo(16 * 3 + 4 * 5, 6);
        });

        it("should go through where the counterbore alone is deeper than what lies below the frame", () => {
            // Arrange
            const frames = [facingUp(2)];

            // Act
            const drilled = occt.features.counterboredHoles({ shape: plate(), frames, diameter: 4, depth: 0, counterboreDiameter: 8, counterboreDepth: 3, startsAtFrame: true });

            // Assert
            expect(removedBy(drilled)).toBeCloseTo(16 * 2, 6);
        });

        it("should refuse a counterbore no wider than the hole, and one as deep as it", () => {
            // Arrange
            const holes = { shape: plate(), frames: [facingUp(10)], diameter: 4, startsAtFrame: true };

            // Act
            const narrow = (): unknown => occt.features.counterboredHoles({ ...holes, counterboreDiameter: 4 });
            const deep = (): unknown => occt.features.counterboredHoles({ ...holes, depth: 5, counterboreDiameter: 8, counterboreDepth: 5 });

            // Assert
            expect(narrow).toThrow(new InputError("`counterboreDiameter` is 4, no wider than the hole of diameter 4: make it wider, or drill plain holes.", "counterboreDiameter"));
            expect(deep).toThrow(new InputError("`depth` is 5, and the counterbore alone goes 5 deep: make the hole deeper than its mouth.", "depth"));
        });
    });

    describe("countersunkHoles", () => {
        it("should sink the cone from the frame, as wide as asked there, inside the plate or at its face", () => {
            // Arrange
            const holes = { shape: plate(), diameter: 4, depth: 0, countersinkDiameter: 8, countersinkAngle: 90, startsAtFrame: true };
            const cone = (16 + 8 + 4) * 2 / 3;

            // Act
            const atFace = occt.features.countersunkHoles({ ...holes, frames: [facingUp(10)] });
            const inside = occt.features.countersunkHolesWithHistory({ ...holes, frames: [facingUp(8)] });

            // Assert
            expect(removedBy(atFace)).toBeCloseTo(cone + 4 * 8, 6);
            expect(removedBy(inside.shape)).toBeCloseTo(cone + 4 * 6, 6);
        });

        it("should refuse a countersink no wider than the hole, and a hole no deeper than its cone", () => {
            // Arrange
            const holes = { shape: plate(), frames: [facingUp(10)], diameter: 4, startsAtFrame: true };

            // Act
            const narrow = (): unknown => occt.features.countersunkHoles({ ...holes, countersinkDiameter: 3 });
            const shallow = (): unknown => occt.features.countersunkHoles({ ...holes, depth: 1, countersinkDiameter: 8, countersinkAngle: 90 });

            // Assert
            expect(narrow).toThrow(expect.objectContaining({ name: "InputError", property: "countersinkDiameter" }));
            expect(shallow).toThrow(expect.objectContaining({ name: "InputError", property: "depth", message: expect.stringContaining("the countersink alone goes 2") as string }));
        });
    });
});
