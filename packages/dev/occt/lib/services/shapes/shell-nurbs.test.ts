import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shell } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Inputs from "../../api/inputs";
import { BaseBitByBit, InputError } from "@bitbybit-dev/base";

type Side = Inputs.Base.NurbsSeam["side"];

describe("OCCT shells of NURBS patches", () => {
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
    const steps = [0, 1, 2, 3];
    const patch = (origin: Inputs.Base.Point3, along: Inputs.Base.Vector3, across: Inputs.Base.Vector3): Inputs.Base.NurbsSurface => base.nurbs.surface.create({
        degreeU: 3,
        degreeV: 3,
        poles: steps.map(i => steps.map(j => base.vector.add({ first: origin, second: base.vector.add({ first: base.vector.mul({ vector: along, scalar: i / 3 }), second: base.vector.mul({ vector: across, scalar: j / 3 }) }) }) as Inputs.Base.Point3)),
    });
    const cubePatches = (): Inputs.Base.NurbsSurface[] => [
        patch([0, 0, 0], [10, 0, 0], [0, 10, 0]),
        patch([0, 0, 10], [10, 0, 0], [0, 10, 0]),
        patch([0, 0, 0], [10, 0, 0], [0, 0, 10]),
        patch([0, 10, 0], [10, 0, 0], [0, 0, 10]),
        patch([0, 0, 0], [0, 10, 0], [0, 0, 10]),
        patch([10, 0, 0], [0, 10, 0], [0, 0, 10]),
    ];
    const seam = (first: number, side: Side, second: number, otherSide: Side): Inputs.Base.NurbsSeam => ({ patch: first, side, otherPatch: second, otherSide });
    const cubeSeams = (): Inputs.Base.NurbsSeam[] => [
        seam(0, "vStart", 2, "vStart"),
        seam(0, "vEnd", 3, "vStart"),
        seam(0, "uStart", 4, "vStart"),
        seam(0, "uEnd", 5, "vStart"),
        seam(1, "vStart", 2, "vEnd"),
        seam(1, "vEnd", 3, "vEnd"),
        seam(1, "uStart", 4, "vEnd"),
        seam(1, "uEnd", 5, "vEnd"),
        seam(2, "uStart", 4, "uStart"),
        seam(2, "uEnd", 5, "uStart"),
        seam(3, "uStart", 4, "uEnd"),
        seam(3, "uEnd", 5, "uEnd"),
    ];
    const notASeam: unknown = null;
    const volumeOf = (shell: TopoDS_Shell): number => occt.shapes.solid.getSolidVolume({ shape: occt.shapes.solid.fromClosedShell({ shape: shell }) });

    describe("fromNurbsPatches", () => {
        it("should close six bicubic patches of a cube into a shell whose solid holds the cube's volume", () => {
            // Arrange
            const patches = cubePatches();

            // Act
            const shell = occt.shapes.shell.fromNurbsPatches({ patches, seams: cubeSeams() });

            // Assert
            expect(occt.shapes.shell.isClosed({ shape: shell })).toBe(true);
            expect(volumeOf(shell)).toBeCloseTo(1000, 6);
        });

        it("should make each seam one edge the two patches share, and each corner one vertex", () => {
            // Arrange
            const patches = cubePatches();

            // Act
            const shell = occt.shapes.shell.fromNurbsPatches({ patches, seams: cubeSeams() });

            // Assert
            expect(occt.shapes.face.getFaces({ shape: shell })).toHaveLength(6);
            expect(occt.shapes.edge.getEdges({ shape: shell })).toHaveLength(12);
            expect(kernel.CountSubShapes(shell, kernel.TopAbs_ShapeEnum.VERTEX, true)).toBe(8);
            expect(occt.shapeFix.isValid({ shape: shell })).toBe(true);
        });

        it("should hold more volume when the top patch domes up, its sides kept on the seams", () => {
            // Arrange
            const patches = cubePatches();
            const inner = [1, 2].flatMap(i => [1, 2].map((j): [number, number] => [i, j]));
            const domed = patches.map((surface, index) => index === 1 ? base.nurbs.surface.movePoles({ surface, poleIndexes: inner, translations: inner.map((): Inputs.Base.Vector3 => [0, 0, 3]) }) : surface);

            // Act
            const shell = occt.shapes.shell.fromNurbsPatches({ patches: domed, seams: cubeSeams() });

            // Assert
            expect(volumeOf(shell)).toBeGreaterThan(1010);
        });

        it("should leave patches given unchanged", () => {
            // Arrange
            const patches = cubePatches();
            const seams = cubeSeams();
            const before = structuredClone({ patches, seams });

            // Act
            occt.shapes.shell.fromNurbsPatches({ patches, seams });

            // Assert
            expect({ patches, seams }).toEqual(before);
        });

        it("should accept patches of which only some carry weights", () => {
            // Arrange
            const patches = cubePatches().map((surface, index) => index === 0 ? { ...surface, weights: surface.poles.map(row => row.map(() => 2)) } : surface);

            // Act
            const shell = occt.shapes.shell.fromNurbsPatches({ patches, seams: cubeSeams() });

            // Assert
            expect(volumeOf(shell)).toBeCloseTo(1000, 6);
        });

        it("should close a pillow of two patches joined side to side", () => {
            // Arrange
            const net = (bulge: number): Inputs.Base.Point3[][] => steps.map(i => steps.map((j): Inputs.Base.Point3 => [i * 3, j * 3, i % 3 === 0 || j % 3 === 0 ? 0 : bulge]));
            const top = base.nurbs.surface.create({ degreeU: 3, degreeV: 3, poles: net(2) });
            const bottom = base.nurbs.surface.create({ degreeU: 3, degreeV: 3, poles: net(-2) });
            const seams = (["uStart", "uEnd", "vStart", "vEnd"] as const).map(side => seam(0, side, 1, side));

            // Act
            const pillow = occt.shapes.shell.fromNurbsPatches({ patches: [top, bottom], seams });

            // Assert
            expect(occt.shapes.shell.isClosed({ shape: pillow })).toBe(true);
            expect(volumeOf(pillow)).toBeGreaterThan(0);
        });

        it("should leave a side in no seam as a free edge, and the shell open", () => {
            // Arrange
            const [bottom, , front] = cubePatches();
            const patches = [bottom!, front!];
            const seams = [seam(0, "vStart", 1, "vStart")];

            // Act
            const shell = occt.shapes.shell.fromNurbsPatches({ patches, seams });

            // Assert
            expect(occt.shapes.shell.isClosed({ shape: shell })).toBe(false);
            expect(occt.shapes.edge.getEdges({ shape: shell })).toHaveLength(7);
        });

        it("should refuse sides that do not meet within the tolerance, naming the seam", () => {
            // Arrange
            const patches = cubePatches();
            const lifted = patches.map((surface, index) => index === 1 ? { ...surface, poles: surface.poles.map(row => row.map(([x, y, z]): Inputs.Base.Point3 => [x, y, z + 1])) } : surface);

            // Act
            const refused = thrownBy(() => occt.shapes.shell.fromNurbsPatches({ patches: lifted, seams: cubeSeams() }));

            // Assert
            expect(refused.message).toMatch(/^shapes\.shell\.fromNurbsPatches: seam 4: patch 1 side vStart and patch 2 side vEnd part by 1(\.\d+)?, more than the tolerance 0\.0001$/);
        });

        it("should refuse a seam that joins a side to itself, naming itself", () => {
            // Arrange
            const patches = cubePatches();

            // Act
            const refused = thrownBy(() => occt.shapes.shell.fromNurbsPatches({ patches, seams: [seam(0, "uStart", 0, "uStart")] }));

            // Assert
            expect(refused.message).toBe("shapes.shell.fromNurbsPatches: seam 0 joins a side to itself");
        });

        it.each([
            ["no patch", { patches: [] }, "patches", "`patches` must be a list of at least one NURBS surface."],
            ["a patch of degree 0", { patches: [{ ...patch([0, 0, 0], [1, 0, 0], [0, 1, 0]), degreeU: 0 }] }, "patches", "`patches[0].degreeU` must be a whole number from 1 to 25; it is 0."],
            ["a patch that closes on itself", { patches: [{ ...patch([0, 0, 0], [1, 0, 0], [0, 1, 0]), periodicU: true, knotsU: [0, 1, 2, 3, 4], multiplicitiesU: [1, 1, 1, 1, 1] }] }, "patches", "`patches[0]` closes on itself along U"],
            ["a seam naming a patch not given", { seams: [seam(0, "uStart", 6, "uEnd")] }, "seams", "`seams[0]` is not a seam between the 6 patches given"],
            ["a seam naming no side", { seams: [{ ...seam(0, "uStart", 1, "uEnd"), side: "top" as Side }] }, "seams", "`seams[0]`"],
            ["a seam that is not one", { seams: [cubeSeams()[0], notASeam] as Inputs.Base.NurbsSeam[] }, "seams", "`seams[1]` is not a seam"],
            ["seams that are not a list", { seams: {} as Inputs.Base.NurbsSeam[] }, "seams", "`seams` is not a list of seams."],
            ["a tolerance of 0", { tolerance: 0 }, "tolerance", "`tolerance`"],
        ])("should refuse %s before the kernel runs", (_, change, property, says) => {
            // Arrange
            const inputs = { patches: cubePatches(), seams: cubeSeams(), ...change };

            // Act
            const refused = thrownBy(() => occt.shapes.shell.fromNurbsPatches(inputs));

            // Assert
            expect(refused).toBeInstanceOf(InputError);
            expect(refused).toEqual(expect.objectContaining({ property, message: expect.stringContaining(says) }));
        });
    });
});
