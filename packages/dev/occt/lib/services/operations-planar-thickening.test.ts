import { describe, it, expect, beforeAll } from "vitest";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape } from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../occ-helper";
import { OCCTService } from "../occ-service";
import { wasReadFromKernel } from "../kernel-exception-reads";
import * as Inputs from "../api/inputs";

type Point = Inputs.Base.Point3;

const UNIT_CUBE_FACES = 6;
const FRUSTUM_SIDES = 6;
const BOTTOM_RADIUS = 1;
const TOP_RADIUS = 0.6;
const FRUSTUM_HEIGHT = 1;
const HOLE_RADIUS = 0.12;

describe("OCCT planar shells thickened with mitred joints", () => {
    let kernel: BitbybitOcctModule;
    let occHelper: OccHelper;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occHelper = new OccHelper(kernel);
        occt = new OCCTService(kernel, occHelper);
    }, 120_000);

    const unitCube = (): TopoDS_Shape => occt.shapes.solid.createBox({ width: 1, length: 1, height: 1, center: [0.5, 0.5, 0.5] });
    const facesOf = (shape: TopoDS_Shape): TopoDS_Face[] => occt.shapes.face.getFaces({ shape });
    const solidsOf = (shape: TopoDS_Shape): TopoDS_Shape[] => occt.shapes.solid.getSolids({ shape });
    const sumOf = (numbers: number[]): number => occHelper.base.vector.sum({ vector: numbers });
    const volumeOf = (shape: TopoDS_Shape): number => sumOf(solidsOf(shape).map(solid => occt.shapes.solid.getSolidVolume({ shape: solid })));
    const centreOf = (face: TopoDS_Face): Point => occt.shapes.face.pointOnUV({ shape: face, paramU: 0.5, paramV: 0.5 });
    const normalOf = (face: TopoDS_Face): Point => occt.shapes.face.normalOnUV({ shape: face, paramU: 0.5, paramV: 0.5 });
    const distance = (startPoint: Point, endPoint: Point): number => occHelper.base.point.distance({ startPoint, endPoint });
    const cornerOf = (radius: number, degrees: number, height: number): Point => {
        const angle = occHelper.base.math.degToRad({ number: degrees });
        return [radius * Math.cos(angle), height, radius * Math.sin(angle)];
    };
    const openBox = (): TopoDS_Shape => {
        const box = unitCube();
        const top = occt.select.faces.facing({ shape: box, direction: [0, 1, 0], angle: 0 });
        return occt.shapes.compound.makeCompound({ shapes: facesOf(box).filter((_, index) => !top.includes(index)) });
    };
    const perforatedPanel = (turn: number): TopoDS_Face => {
        const outline = occt.shapes.wire.createPolygonWire({ points: [cornerOf(BOTTOM_RADIUS, turn + 30, 0), cornerOf(BOTTOM_RADIUS, turn - 30, 0), cornerOf(TOP_RADIUS, turn - 30, FRUSTUM_HEIGHT), cornerOf(TOP_RADIUS, turn + 30, FRUSTUM_HEIGHT)] });
        const plain = occt.shapes.face.createFaceFromWire({ shape: outline, planar: true });
        const hole = occt.shapes.wire.createCircleWire({ radius: HOLE_RADIUS, center: centreOf(plain), direction: normalOf(plain) });
        return occt.shapes.face.createFaceFromWires({ shapes: [outline, hole], planar: true });
    };
    const perforatedFrustum = (): TopoDS_Shape => occt.shapes.compound.makeCompound({ shapes: [0, 60, 120, 180, 240, 300].map(perforatedPanel) });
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

    describe("thickenPlanarShell", () => {
        it("should thicken a closed cube inward into one valid solid holding the cube less its inset cavity", () => {
            // Arrange
            const thickness = 0.1;

            // Act
            const solid = occt.operations.thickenPlanarShell({ shape: unitCube(), thickness });

            // Assert
            expect(occt.shapes.shape.getShapeType({ shape: solid })).toBe(Inputs.OCCT.shapeTypeEnum.solid);
            expect(occt.shapeFix.isValid({ shape: solid })).toBe(true);
            expect(volumeOf(solid)).toBeCloseTo(1 - Math.pow(1 - 2 * thickness, 3), 10);
        });

        it("should give each face its own thickness, so the cavity is the cube inset by each face's own", () => {
            // Arrange
            const cube = unitCube();
            const thicknesses = facesOf(cube).map((_, index) => 0.05 + 0.05 * index);
            const across = [0, 1, 2].map(axis => 1 - sumOf(facesOf(cube).map((face, index) => {
                const centre = centreOf(face);
                return centre[axis] === 0 || centre[axis] === 1 ? thicknesses[index]! : 0;
            })));

            // Act
            const solid = occt.operations.thickenPlanarShell({ shape: cube, thicknesses });

            // Assert
            expect(occt.shapeFix.isValid({ shape: solid })).toBe(true);
            expect(volumeOf(solid)).toBeCloseTo(1 - across[0]! * across[1]! * across[2]!, 10);
        });

        it("should thicken an open box against its faces' normals, walling its free edges square", () => {
            // Arrange
            const thickness = 0.1;

            // Act
            const { shape, report } = occt.operations.thickenPlanarShellWithReport({ shape: openBox(), thickness, side: Inputs.OCCT.planarThickenSideEnum.reversed });

            // Assert
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumeOf(shape)).toBeCloseTo(1 - (1 - 2 * thickness) * (1 - 2 * thickness) * (1 - thickness), 10);
            expect(report.faces).toHaveLength(UNIT_CUBE_FACES - 1);
            expect(sumOf(report.faces.map(face => face.walls))).toBe(4);
            expect(report.faces.every(face => face.thickness === thickness && face.tunnels === 0 && face.closedHoles.length === 0)).toBe(true);
        });

        it("should thicken a perforated hexagonal frustum into pieces each the panel's prismatoid less its tunnel, and sew them into one solid of their volume", () => {
            // Arrange
            const thickness = 0.05;
            const panel = perforatedPanel(0);
            const slantedSide = distance(cornerOf(BOTTOM_RADIUS, -30, 0), cornerOf(TOP_RADIUS, -30, FRUSTUM_HEIGHT));
            const between = occHelper.base.vector.angleBetween({ first: normalOf(panel), second: normalOf(perforatedPanel(60)) });
            const mitreReach = thickness * Math.tan(occHelper.base.math.degToRad({ number: between / 2 }));
            const pieceVolume = thickness * (occt.shapes.face.getFaceArea({ shape: panel }) - mitreReach * slantedSide);

            // Act
            const pieces = occt.operations.thickenPlanarShell({ shape: perforatedFrustum(), thickness, side: Inputs.OCCT.planarThickenSideEnum.reversed, output: Inputs.OCCT.planarThickenOutputEnum.pieces });
            const { shape, report } = occt.operations.thickenPlanarShellWithReport({ shape: perforatedFrustum(), thickness, side: Inputs.OCCT.planarThickenSideEnum.reversed });

            // Assert
            const pieceSolids = solidsOf(pieces);
            expect(pieceSolids).toHaveLength(FRUSTUM_SIDES);
            expect(pieceSolids.every(piece => occt.shapeFix.isValid({ shape: piece }))).toBe(true);
            expect(pieceSolids.map(piece => occt.shapes.solid.getSolidVolume({ shape: piece }))).toEqual(pieceSolids.map(() => expect.closeTo(pieceVolume, 10)));
            expect(solidsOf(shape)).toHaveLength(1);
            expect(occt.shapeFix.isValid({ shape })).toBe(true);
            expect(volumeOf(shape)).toBeCloseTo(volumeOf(pieces), 10);
            expect(report.openCorners).toBe(0);
            expect(report.faces.map(face => [face.mitres, face.walls, face.tunnels])).toEqual(pieceSolids.map(() => [2, 2, 1]));
            const surfaces = facesOf(shape).map(face => occt.analysis.surfaces.surfaceType({ shape: face }));
            expect(new Set(surfaces)).toEqual(new Set([Inputs.OCCT.surfaceTypeEnum.plane, Inputs.OCCT.surfaceTypeEnum.cylinder]));
        });

        it("should close a hole whose tunnel would cut a mitre when asked, and report it", () => {
            // Arrange
            const cube = unitCube();
            const top = occt.select.faces.facing({ shape: cube, direction: [0, 1, 0], angle: 0 })[0]!;
            const nearEdge = occt.shapes.wire.createCircleWire({ radius: 0.05, center: [0.5, 1, 0.06], direction: [0, 1, 0] });
            const faces = facesOf(cube).map((face, index) => index === top ? occt.shapes.face.createFaceFromWires({ shapes: [occt.shapes.wire.getWire({ shape: face, index: 0 }), nearEdge], planar: true }) : face);

            // Act
            const { report } = occt.operations.thickenPlanarShellWithReport({ shape: occt.shapes.compound.makeCompound({ shapes: faces }), thickness: 0.1, side: Inputs.OCCT.planarThickenSideEnum.reversed, cuttingHoles: Inputs.OCCT.planarThickenCuttingHolesEnum.close });

            // Assert
            expect(report.faces[top]).toMatchObject({ tunnels: 0, closedHoles: [0] });
        });

        it("should refuse a face that is not planar, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => occt.operations.thickenPlanarShell({ shape: occt.shapes.solid.createCylinder({ radius: 1, height: 1, center: [0, 0, 0], direction: [0, 1, 0] }), thickness: 0.1 }));

            // Assert
            expect(refused.message).toBe("operations.thickenPlanarShell: face 0 is not planar");
            expect(wasReadFromKernel(refused)).toBe(true);
        });

        it("should refuse a thickness that leaves a face nothing, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => occt.operations.thickenPlanarShell({ shape: unitCube(), thickness: 0.6 }));

            // Assert
            expect(refused.message).toBe("operations.thickenPlanarShell: face 0 is too small for its thickness, 0.6: its inner face would be empty or cross itself");
        });

        it("should refuse a list of thicknesses that is not one a face, in the kernel's words", () => {
            // Act
            const refused = refusalOf(() => occt.operations.thickenPlanarShellWithReport({ shape: unitCube(), thicknesses: [0.1] }));

            // Assert
            expect(refused.message).toBe("operations.thickenPlanarShellWithReport: there must be one thickness a face, or none");
        });

        it("should refuse to thicken an open shell inward, naming the face with a free edge", () => {
            // Act
            const refused = refusalOf(() => occt.operations.thickenPlanarShell({ shape: openBox(), thickness: 0.1 }));

            // Assert
            expect(refused.message).toMatch(/^operations\.thickenPlanarShell: inward thickening needs a closed shell, and face \d has a free edge$/);
        });

        it("should refuse a hole whose tunnel would cut a mitre, naming the face, the hole and the neighbour", () => {
            // Arrange
            const cube = unitCube();
            const top = occt.select.faces.facing({ shape: cube, direction: [0, 1, 0], angle: 0 })[0]!;
            const nearEdge = occt.shapes.wire.createCircleWire({ radius: 0.05, center: [0.5, 1, 0.06], direction: [0, 1, 0] });
            const faces = facesOf(cube).map((face, index) => index === top ? occt.shapes.face.createFaceFromWires({ shapes: [occt.shapes.wire.getWire({ shape: face, index: 0 }), nearEdge], planar: true }) : face);

            // Act
            const refused = refusalOf(() => occt.operations.thickenPlanarShell({ shape: occt.shapes.compound.makeCompound({ shapes: faces }), thickness: 0.1, side: Inputs.OCCT.planarThickenSideEnum.reversed }));

            // Assert
            expect(refused.message).toMatch(new RegExp(`^operations\\.thickenPlanarShell: face ${top}: hole 0 would cut the mitre with face \\d$`));
        });

        it("should refuse a thickness below 0 with its allowed range, which leaves 0 out", () => {
            // Act
            const refused = refusalOf(() => occt.operations.thickenPlanarShell({ shape: unitCube(), thickness: -1 }));

            // Assert
            expect(refused.message).toBe("operations.thickenPlanarShell: thickness must be above 0 and at most 1000000000");
        });
    });
});
