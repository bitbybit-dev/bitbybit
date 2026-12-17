import { describe, it, expect, beforeAll } from "vitest";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";

type Document = Models.OCCT.DesignPartDocument;
type Part = Models.OCCT.DesignBuiltPart<TopoDS_Shape>;

const base = new BaseBitByBit();
const { position, tangent, curvature } = Inputs.Base.surfaceContinuityEnum;

const chamferedUnder = (): Models.OCCT.DesignFeature => ({ id: "under", type: "chamfer", body: "plate", distance: 0.5, edges: { between: [{ of: "plate", role: "start" }, { of: "plate", role: "side" }], count: 4 } });

const PLATE_VOLUME = 40 * 20 * 10;

const plate = (...extra: Models.OCCT.DesignFeature[]): Document => ({
    schemaVersion: 1,
    features: [
        {
            id: "base",
            type: "sketch",
            on: { plane: "XY" },
            pen: [{ type: "hLine", length: 40 }, { type: "vLine", length: 20 }, { type: "hLine", length: -40 }, { type: "close" }],
        },
        { id: "plate", type: "extrude", profile: "base", distance: 10 },
        ...extra,
    ],
});

const bulge = (fields: Partial<Models.OCCT.DesignFreeformFaceFeature> = {}): Models.OCCT.DesignFreeformFaceFeature => ({
    id: "bulge",
    type: "freeformFace",
    body: "plate",
    face: { of: "plate", role: "end" },
    counts: [7, 7],
    moves: [{ at: [3, 3], by: [0, 0, 4] }],
    ...fields,
});

describe("freeform faces in design documents", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel, new OccHelper(kernel));
    }, 120_000);

    const facesNamed = (part: Part, name: string): number[] => part.faceNames.flatMap((names, index) => names.includes(name) ? [index] : []);
    const volume = (part: Part): number => occt.shapes.solid.getSolidVolume({ shape: part.shape });
    const areas = (part: Part): number[] => {
        const faces = occt.shapes.face.getFaces({ shape: part.shape });
        try {
            return occt.shapes.face.getFacesAreas({ shapes: faces });
        } finally {
            faces.forEach(face => face.delete());
        }
    };
    const normalOnEdge = (part: Part, paramU: number, paramV: number): number[] => {
        const face = occt.shapes.face.getFace({ shape: part.shape, index: facesNamed(part, "bulge:face")[0]! });
        try {
            return occt.shapes.face.normalOnUV({ shape: face, paramU, paramV });
        } finally {
            face.delete();
        }
    };
    const netOf = (part: Part): number[] => {
        const face = occt.shapes.face.getFace({ shape: part.shape, index: facesNamed(part, "bulge:face")[0]! });
        try {
            const { surface } = occt.shapes.face.nurbsSurfaceOf({ shape: face, convert: true });
            return [surface.degreeU, surface.degreeV, surface.poles.length, surface.poles[0]!.length];
        } finally {
            face.delete();
        }
    };
    const failure = (document: Document): string[] => occt.design.build({ document }).report.find(entry => entry.status === "failed")?.messages ?? [];
    const surfaceOf = (part: Part): Inputs.Base.NurbsSurface => {
        const face = occt.shapes.face.getFace({ shape: part.shape, index: facesNamed(part, "bulge:face")[0]! });
        try {
            return occt.shapes.face.nurbsSurfaceOf({ shape: face, convert: true }).surface;
        } finally {
            face.delete();
        }
    };
    const statuses = (built: Models.OCCT.DesignBuildResult<TopoDS_Shape>): Record<string, string> => Object.fromEntries(built.report.map(entry => [entry.id, `${entry.status}${entry.cached ? " cached" : ""}`]));

    it("should bulge a box's end face into a valid solid, keeping every face and its names and naming the face for the feature", () => {
        // Arrange
        const document = plate(bulge());
        const written = JSON.stringify(document);

        // Act
        const built = occt.design.build({ document });
        const plain = occt.design.build({ document: plate() });

        // Assert
        const part = built.parts[0]!;
        const [reshaped, before] = [part, plain.parts[0]!].map(each => areas(each));
        const bulged = facesNamed(part, "bulge:face")[0]!;
        expect(reshaped!.filter((_, index) => index !== bulged)).toEqual(before!.filter((_, index) => index !== bulged).map(area => expect.closeTo(area, 9)));
        expect(reshaped![bulged]).toBeGreaterThan(before![bulged]!);
        expect(built.report.map(entry => entry.status)).toEqual(["ok", "ok", "ok"]);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(volume(part)).toBeGreaterThan(PLATE_VOLUME);
        expect(occt.analysis.measure.tightBoundingBox({ shape: part.shape }).size[2]).toBeGreaterThan(10.5);
        expect(part.faceNames).toHaveLength(6);
        expect(facesNamed(part, "bulge:face")).toEqual(facesNamed(part, "plate:end"));
        expect(facesNamed(part, "plate:side")).toHaveLength(4);
        expect(JSON.stringify(document)).toBe(written);
    });

    it("should keep the shape when the net is only raised and refined, to the degrees and counts asked for or degree 3", () => {
        // Arrange
        const asked = plate(bulge({ moves: [], degree: [3, 4], counts: [9, 6] }));
        const defaults = plate({ id: "bulge", type: "freeformFace", body: "plate", face: { of: "plate", role: "end" }, moves: [] });

        // Act
        const built = [asked, defaults].map(document => occt.design.build({ document }));

        // Assert
        built.forEach(each => {
            expect(each.report.map(entry => entry.status)).toEqual(["ok", "ok", "ok"]);
            expect(volume(each.parts[0]!)).toBeCloseTo(PLATE_VOLUME, 6);
        });
        expect(netOf(built[0]!.parts[0]!)).toEqual([3, 4, 9, 6]);
        expect(netOf(built[1]!.parts[0]!)).toEqual([3, 3, 4, 4]);
    });

    it("should reshape the wall of a cylinder, which closes on itself around its axis, holding only the wall's two ends", () => {
        // Arrange
        const cylinder = Math.PI * 10 * 10 * 20;
        const document: Document = {
            schemaVersion: 1,
            features: [
                { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "circle", centre: [0, 0], radius: 10 }] },
                { id: "pin", type: "extrude", profile: "base", distance: 20 },
                bulge({ body: "pin", face: { of: "pin", role: "side" }, counts: [2, 5], moves: [{ at: [2, 2], by: [3, 3, 0] }] }),
            ],
        };

        // Act
        const built = occt.design.build({ document });

        // Assert
        const part = built.parts[0]!;
        expect(built.report.map(entry => entry.status)).toEqual(["ok", "ok", "ok"]);
        expect(occt.shapeFix.isValid({ shape: part.shape })).toBe(true);
        expect(Math.abs(volume(part) - cylinder)).toBeGreaterThan(1);
        expect(facesNamed(part, "bulge:face")).toEqual(facesNamed(part, "pin:side"));
    });

    it("should keep the face's slope along its edges at tangent continuity, and let it tilt at position continuity", () => {
        // Arrange
        const tangent = plate(bulge({ moves: [{ at: [2, 3], by: [0, 0, 4] }] }));
        const position = plate(bulge({ continuity: "position", moves: [{ at: [1, 3], by: [0, 0, 4] }] }));

        // Act
        const smooth = occt.design.build({ document: tangent }).parts[0]!;
        const creased = occt.design.build({ document: position }).parts[0]!;

        // Assert
        [[0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1]].forEach(([paramU, paramV]) => {
            expect(Math.abs(normalOnEdge(smooth, paramU!, paramV!)[2]!)).toBeCloseTo(1, 6);
        });
        expect(Math.abs(normalOnEdge(creased, 0, 0.5)[2]!)).toBeLessThan(0.99);
    });

    it("should carry its moves over when the face upstream changes size", () => {
        // Arrange
        const wider: Document = { ...plate(bulge()), parameters: { width: 60 } };
        wider.features[0] = { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", length: "width" }, { type: "vLine", length: 20 }, { type: "hLine", length: "-width" }, { type: "close" }] };

        // Act
        const built = occt.design.build({ document: wider });

        // Assert
        const part = built.parts[0]!;
        expect(built.report.map(entry => entry.status)).toEqual(["ok", "ok", "ok"]);
        expect(volume(part)).toBeGreaterThan(60 * 20 * 10);
        expect(facesNamed(part, "bulge:face")).toEqual(facesNamed(part, "plate:end"));
    });

    it("should keep the face's shape exactly when points are added after a move, the moves carried through the net it was refined through", () => {
        // Arrange
        const first = occt.design.build({ document: plate(bulge()), nets: true });
        const rest = first.nets![0]!.surface;
        const offsets = rest.poles.map((row, at) => row.map((_, column): Inputs.Base.Point3 => at === 3 && column === 3 ? [0, 0, 4] : [0, 0, 0]));
        const carried = base.nurbs.surface.refine({ surface: { ...rest, poles: offsets }, poleCountU: 10, poleCountV: 10 });
        const moves = carried.poles.flatMap((row, at) => row.flatMap((by, column) => by.some(value => Math.abs(value) > 1e-12) ? [{ at: [at, column] as [number, number], by }] : []));
        const through = plate(bulge({ refinedThrough: [{ degree: [3, 3], counts: [7, 7] }], counts: [10, 10], moves }));
        const straight = plate(bulge({ counts: [10, 10], moves: [] }));

        // Act
        const built = occt.design.build({ document: through, nets: true });
        const direct = occt.design.build({ document: straight, nets: true });

        // Assert
        expect(built.report.map(entry => entry.status)).toEqual(["ok", "ok", "ok"]);
        expect(moves.length).toBeGreaterThan(1);
        const [before, after] = [first, built].map(each => surfaceOf(each.parts[0]!));
        expect(after!.poles).toHaveLength(10);
        const [lowU, highU] = [before!.knotsU[0]!, before!.knotsU[before!.knotsU.length - 1]!];
        const [lowV, highV] = [before!.knotsV[0]!, before!.knotsV[before!.knotsV.length - 1]!];
        [0, 0.2, 0.45, 0.5, 0.8, 1].forEach(alongU => [0, 0.3, 0.5, 0.7, 1].forEach(alongV => {
            const u = lowU + (highU - lowU) * alongU;
            const v = lowV + (highV - lowV) * alongV;
            const [expected, actual] = [before!, after!].map(surface => base.nurbs.surface.pointAt({ surface, u, v }));
            actual!.forEach((value, axis) => expect(value).toBeCloseTo(expected![axis]!, 9));
        }));
        expect(volume(built.parts[0]!)).toBeCloseTo(volume(first.parts[0]!), 6);
        expect(built.nets![0]!.surface.knotsU).not.toEqual(direct.nets![0]!.surface.knotsU);
    });

    it("should refuse a move of a control point its side's continuity holds, or one past the net", () => {
        // Arrange
        const held = plate(bulge({ moves: [{ at: [1, 3], by: [0, 0, 4] }] }));
        const curvature = plate(bulge({ sides: { vEnd: "curvature" }, moves: [{ at: [3, 4], by: [0, 0, 4] }] }));
        const past = plate(bulge({ moves: [{ at: [7, 3], by: [0, 0, 4] }] }));

        // Act
        const messages = [held, curvature, past].map(failure);

        // Assert
        expect(messages).toEqual([
            ["/features/2/moves/0/at: the control point at row 1, column 3 is held by the continuity of a side of the face: move a point further in, raise the counts for more points, or ask less continuity of that side"],
            ["/features/2/moves/0/at: the control point at row 3, column 4 is held by the continuity of a side of the face: move a point further in, raise the counts for more points, or ask less continuity of that side"],
            ["/features/2/moves/0/at/0: the row is 7, and the refined net's rows run from 0 to 6"],
        ]);
    });

    it("should refuse a face that a hole trims", () => {
        // Arrange
        const drilled = plate(
            { id: "holes", type: "hole", body: "plate", on: { of: "plate", role: "end" }, origin: [20, 10, 10], at: [{ id: "middle", x: 0, y: 0 }], diameter: 4 },
            { ...bulge(), face: { of: "plate", role: "end", count: 1 } },
        );

        // Act
        const messages = failure(drilled);

        // Assert
        expect(messages).toEqual(["/features/3/face: this face does not cover its whole surface, as a hole or a cut trims it; a freeform face's edges run along the sides of its surface"]);
    });

    describe("listing the nets freeform face features move", () => {
        it("should list a feature's net as its moves find it, raised and refined, which its moves turn into the built face's surface", () => {
            // Arrange
            const document = plate(bulge());

            // Act
            const built = occt.design.build({ document, nets: true });

            // Assert
            const nets = built.nets!;
            expect(nets.map(net => net.id)).toEqual(["bulge"]);
            const { surface, held } = nets[0]!;
            expect([surface.degreeU, surface.degreeV, surface.poles.length, surface.poles[0]!.length]).toEqual([3, 3, 7, 7]);
            const moved = base.nurbs.surface.movePoles({ surface, poleIndexes: [[3, 3]], translations: [[0, 0, 4]] });
            const made = surfaceOf(built.parts[0]!);
            expect(made.poles.length).toBe(7);
            made.poles.forEach((row, at) => row.forEach((pole, column) => pole.forEach((value, axis) => expect(value).toBeCloseTo(moved.poles[at]![column]![axis]!, 9))));
            expect(held).toEqual(base.nurbs.surface.lockedPoles({ surface, uStart: tangent, uEnd: tangent, vStart: tangent, vEnd: tangent }));
            expect(held.flat().filter(Boolean)).toHaveLength(7 * 7 - 3 * 3);
        });

        it("should list a feature's net when the caller supplies the part's outcome, making the face again from the body under it", () => {
            // Arrange
            const document = plate(bulge());
            const made = occt.design.build({ document, nets: true });
            const part = made.parts[0]!;
            const flat = occt.design.build({ document: plate() }).parts[0]!;
            const opening = new OCCTService(kernel, new OccHelper(kernel));

            // Act
            const supplied = opening.design.build({ document, nets: true, outcomes: [{ hash: part.shapeHash, shape: flat.shape, names: flat.faceNames }] });

            // Assert
            expect(supplied.report.map(entry => [entry.id, entry.status])).toEqual([["base", "ok"], ["plate", "ok"], ["bulge", "ok"]]);
            expect(supplied.nets).toEqual(made.nets);
            expect(volume(flat)).toBeCloseTo(PLATE_VOLUME, 6);
            expect(volume(supplied.parts[0]!)).toBeCloseTo(volume(part), 6);
            expect(volume(part)).toBeGreaterThan(PLATE_VOLUME + 1);
        });

        it("should say when a face's outer side is against its surface's normal, so the outward normal of the top and of the bottom points away from the plate", () => {
            // Arrange
            const document = plate(bulge({ id: "top", moves: [] }), bulge({ id: "bottom", face: { of: "plate", role: "start" }, moves: [] }));
            const middle = (knots: number[]): number => (knots[0]! + knots[knots.length - 1]!) / 2;

            // Act
            const built = occt.design.build({ document, nets: true });

            // Assert
            const outward = built.nets!.map(({ id, surface, reversed }) => {
                const { normal } = base.nurbs.surface.frameAt({ surface, u: middle(surface.knotsU), v: middle(surface.knotsV) });
                return [id, Math.sign(normal[2] * (reversed ? -1 : 1))];
            });
            expect(outward).toEqual([["top", 1], ["bottom", -1]]);
            expect(built.nets!.map(net => net.reversed)).toContain(true);
        });

        it("should hold the points each side's own continuity holds, at the feature's degrees and counts", () => {
            // Arrange
            const document = plate(bulge({ continuity: "position", sides: { vEnd: "curvature" }, degree: [3, 4], counts: [6, 8] }));

            // Act
            const built = occt.design.build({ document, nets: true });

            // Assert
            const { surface, held } = built.nets![0]!;
            expect([surface.degreeU, surface.degreeV, surface.poles.length, surface.poles[0]!.length]).toEqual([3, 4, 6, 8]);
            expect(held).toEqual(base.nurbs.surface.lockedPoles({ surface, uStart: position, uEnd: position, vStart: position, vEnd: curvature }));
            expect(held.map(row => row.filter(Boolean).length)).toEqual([8, 4, 4, 4, 4, 8]);
        });

        it("should list the net of a feature whose move it refuses", () => {
            // Arrange
            const document = plate(bulge({ moves: [{ at: [1, 3], by: [0, 0, 4] }] }));

            // Act
            const built = occt.design.build({ document, nets: true });

            // Assert
            expect(statuses(built)["bulge"]).toBe("failed");
            expect(built.nets!.map(net => net.id)).toEqual(["bulge"]);
            expect(built.nets![0]!.held[1]![3]).toBe(true);
        });

        it("should list the nets again when a later build takes the features' outcomes from the cache, asked or not the first time", () => {
            // Arrange
            const document = plate(bulge({ moves: [{ at: [3, 2], by: [0, 0, 2] }] }), chamferedUnder());
            const unasked = plate(bulge({ moves: [{ at: [2, 4], by: [0, 0, 3] }] }), chamferedUnder());

            // Act
            const first = occt.design.build({ document, nets: true });
            const again = occt.design.build({ document, nets: true });
            const plain = occt.design.build({ document: unasked });
            const asked = occt.design.build({ document: unasked, nets: true });

            // Assert
            expect([statuses(first)["bulge"], statuses(first)["under"]]).toEqual(["ok", "ok"]);
            expect(statuses(again)).toEqual({ base: "ok cached", plate: "ok cached", bulge: "ok cached", under: "ok cached" });
            expect(again.nets).toEqual(first.nets);
            expect(statuses(asked)["under"]).toBe("ok cached");
            expect(asked.nets!.map(net => net.id)).toEqual(["bulge"]);
            expect(plain.nets).toBeUndefined();
            expect(asked.nets![0]!.surface.poles).toHaveLength(7);
        });

        it("should hand each build nets of its own, so changing one changes no later build's", () => {
            // Arrange
            const document = plate(bulge({ moves: [{ at: [3, 3], by: [0, 0, 2] }] }));
            const first = occt.design.build({ document, nets: true });
            const listed = structuredClone(first.nets);

            // Act
            first.nets![0]!.surface.poles[3]![3]![2] = 99;
            first.nets![0]!.held[0]![0] = false;
            const again = occt.design.build({ document, nets: true });

            // Assert
            expect(statuses(again)["bulge"]).toBe("ok cached");
            expect(again.nets).toEqual(listed);
        });

        it("should leave the nets out when they are not asked for", () => {
            // Act
            const built = occt.design.build({ document: plate(bulge()) });

            // Assert
            expect("nets" in built).toBe(false);
        });
    });
});