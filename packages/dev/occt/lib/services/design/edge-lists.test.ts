import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";

type Document = Models.OCCT.DesignPartDocument;
type EdgeReference = Models.OCCT.DesignEdgeReference;

const wall = (side: string): Models.OCCT.DesignFaceReference => ({ of: "block", role: "side", from: `base.${side}` });
const top: Models.OCCT.DesignFaceReference = { of: "block", role: "end" };
const between = (first: Models.OCCT.DesignFaceReference, second: Models.OCCT.DesignFaceReference, count = 1): EdgeReference => ({ between: [first, second], count });

const block = (...extra: Models.OCCT.DesignFeature[]): Document => ({
    schemaVersion: 1,
    parameters: { height: 10 },
    features: [
        { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", id: "front", length: 30 }, { type: "vLine", id: "right", length: 20 }, { type: "hLine", id: "back", length: -30 }, { type: "close", id: "left" }] },
        { id: "block", type: "extrude", profile: "base", distance: "height" },
        ...extra,
    ],
});

const MIXED: EdgeReference[] = [between(top, wall("front")), between(wall("back"), wall("left"))];

describe("design fillets and chamfers of several edge references", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const built = (document: Document): Models.OCCT.DesignBuildResult<TopoDS_Shape> => occt.design.build({ document });
    const volume = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidVolume({ shape });
    const edgeAt = (shape: TopoDS_Shape, middle: Inputs.Base.Point3): number => occt.select.edges.nearest({ shape, point: middle, count: 1 })[0]!;
    const named = (part: Models.OCCT.DesignBuiltPart<TopoDS_Shape>, name: string): number => part.faceNames.filter(names => names.includes(name)).length;

    it.each(["fillet", "chamfer"] as const)("should work the edges of every reference in one %s, as the kernel does given them together", type => {
        // Arrange
        const plain = built(block()).parts[0]!.shape;
        const indexes = [edgeAt(plain, [15, 0, 10]), edgeAt(plain, [0, 20, 5])];
        const together = type === "fillet" ? occt.fillets.filletEdges({ shape: plain, radius: 2, indexes }) : occt.fillets.chamferEdges({ shape: plain, distance: 2, indexes });

        // Act
        const result = built(block({ id: "eased", body: "block", edges: MIXED, ...(type === "fillet" ? { type, radius: 2 } : { type, distance: 2 }) }));

        // Assert
        expect(result.report[2]!.messages).toEqual([]);
        expect(volume(result.parts[0]!.shape)).toBeCloseTo(volume(together), 6);
        expect(named(result.parts[0]!, type === "fillet" ? "eased:round" : "eased:bevel")).toBe(2);
    });

    it("should work an edge two references name once", () => {
        // Arrange
        const once = built(block({ id: "eased", type: "fillet", body: "block", radius: 2, edges: between(top, { of: "block", role: "side" }, 4) }));

        // Act
        const twice = built(block({ id: "eased", type: "fillet", body: "block", radius: 2, edges: [between(top, { of: "block", role: "side" }, 4), between(top, wall("front"))] }));

        // Assert
        expect(twice.report[2]!.status).toBe("ok");
        expect(volume(twice.parts[0]!.shape)).toBeCloseTo(volume(once.parts[0]!.shape), 6);
    });

    it("should name the reference in the list whose edges are lost", () => {
        // Act
        const result = built(block({ id: "eased", type: "fillet", body: "block", radius: 2, edges: [MIXED[0]!, between(top, wall("back"), 2)] }));

        // Assert
        expect(result.report[2]!.messages).toEqual([expect.stringMatching(/^\/features\/2\/edges\/1: the reference expects 2 edge and finds 1 \(\d+\)$/)]);
    });

    it.each([
        { title: "an empty list", edges: [], problem: "/features/2/edges: edges is an edge reference or a list of one or more" },
        { title: "a reference in the list without a count", edges: [MIXED[0], { between: [top, wall("back")] }], problem: "/features/2/edges/1/count: a count is a whole number of at least 1" },
        { title: "a list inside the list", edges: [[MIXED[0]]], problem: "/features/2/edges/0: an edge reference is { between: [faces, faces], filter?, count }" },
    ])("should refuse $title", ({ edges, problem }) => {
        // Act
        const issues = occt.design.validate({ document: block({ id: "eased", type: "chamfer", body: "block", distance: 1, edges: edges as EdgeReference[] }) });

        // Assert
        expect(issues.map(issue => `${issue.path}: ${issue.message}`)).toEqual([problem]);
    });

    it("should probe a fillet over all the references, counting their edges together", () => {
        // Act
        const probe = occt.design.probeFillet({ document: block({ id: "eased", type: "fillet", body: "block", radius: 2, edges: MIXED }), feature: "eased", maxAttempts: 1 });

        // Assert
        expect(probe).toMatchObject({ builds: true, count: 2, messages: [] });
        expect(probe.edges).toHaveLength(2);
        expect(probe.between.map(faces => faces.length)).toEqual([2, 2]);
    });

    it("should count an edge two references name once in a probe, as it works it once", () => {
        // Act
        const probe = occt.design.probeFillet({ document: block({ id: "eased", type: "fillet", body: "block", radius: 2, edges: [between(top, { of: "block", role: "side" }, 4), between(top, wall("front"))] }), feature: "eased", maxAttempts: 1 });

        // Assert
        expect(probe).toMatchObject({ builds: true, count: 4, messages: [] });
        expect(probe.edges).toHaveLength(4);
    });

    it("should say which reference of the list a probe could not follow, and still probe the others", () => {
        // Act
        const probe = occt.design.probeFillet({ document: block({ id: "eased", type: "fillet", body: "block", radius: 2, edges: [MIXED[0]!, between(top, wall("back"), 3)] }), feature: "eased", maxAttempts: 1 });

        // Assert
        expect(probe.messages).toEqual([expect.stringContaining("/features/2/edges/1: the reference expects 3 edge and finds 1")]);
        expect(probe.edges).toHaveLength(2);
    });

    it("should write a hint into every reference of the list", () => {
        // Act
        const hinted = occt.design.withHints({ document: block({ id: "eased", type: "fillet", body: "block", radius: 2, edges: MIXED }) });

        // Assert
        const { edges } = hinted.features[2] as Models.OCCT.DesignFilletFeature;
        expect((edges as EdgeReference[]).flatMap(reference => reference.between.map(faces => faces.hint?.faces.length))).toEqual([1, 1, 1, 1]);
    });

    describe("naming picked edges", () => {
        it("should give the fewest references that together name the picks when no one does, and the build should find them", () => {
            // Arrange
            const plain = built(block()).parts[0]!.shape;
            const picks = [edgeAt(plain, [15, 0, 10]), edgeAt(plain, [15, 20, 10]), edgeAt(plain, [0, 10, 10]), edgeAt(plain, [30, 10, 10]), edgeAt(plain, [0, 20, 5])];

            // Act
            const found = occt.design.referenceFor({ document: block(), body: "block", edges: picks });

            // Assert
            const result = built(block({ id: "eased", type: "fillet", body: "block", radius: 2, edges: found.references as EdgeReference[] }));
            expect(found).not.toHaveProperty("reference");
            expect(found.refused).toContain("no two named sets of faces have exactly the 5 picked edges between them");
            expect(found.references!.map(reference => reference.count).sort()).toEqual([1, 4]);
            expect(found).toMatchObject({ nudged: ["height"], lost: [] });
            expect(result.report[2]!.status).toBe("ok");
            expect(named(result.parts[0]!, "eased:round")).toBeGreaterThanOrEqual(5);
        });

        it("should take the largest set of edges one reference names before any part of it", () => {
            // Arrange
            const gear: Document = {
                schemaVersion: 1,
                features: [
                    { id: "outline", type: "sketch", on: { plane: "XY" }, pen: [{ type: "gear", id: "teeth", centre: [0, 0], module: 2, teeth: 8 }] },
                    { id: "block", type: "extrude", profile: "outline", distance: 4 },
                ],
            };
            const { edges } = occt.analysis.signatures({ shape: built(gear).parts[0]!.shape });
            const rim = edges.filter(edge => Math.abs(edge.midpoint[2] - 4) < 1e-6);
            const tipsBelow = edges.filter(edge => Math.abs(edge.midpoint[2]) < 1e-6 && Math.hypot(edge.midpoint[0], edge.midpoint[1]) > 9.9);

            // Act
            const found = occt.design.referenceFor({ document: gear, body: "block", edges: [...rim, ...tipsBelow].map(edge => edge.index), nudge: false });

            // Assert
            expect(found.references!.map(reference => reference.count)).toEqual([rim.length, 8]);
        });

        it("should say how many edges were picked when one of them has no name of its own", () => {
            // Arrange
            const rod: Document = { schemaVersion: 1, features: [
                { id: "outline", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", length: 30 }, { type: "vLine", length: 20 }, { type: "hLine", length: -30 }, { type: "close" }] },
                { id: "block", type: "extrude", profile: "outline", distance: 10 },
                { id: "bore", type: "sketch", on: { plane: "XY" }, pen: [{ type: "circle", centre: [15, 10], radius: 3 }] },
                { id: "hole", type: "extrude", profile: "bore", through: true, body: "block", join: "cut" },
            ] };
            const { edges } = occt.analysis.signatures({ shape: built(rod).parts[0]!.shape });
            const seam = edges.find(edge => Math.hypot(edge.midpoint[0] - 15, edge.midpoint[1] - 10) < 3.1 && Math.abs(edge.midpoint[2] - 5) < 1e-6)!;
            const corner = edges.find(edge => Math.hypot(edge.midpoint[0], edge.midpoint[1]) < 1e-6)!;

            // Act
            const found = occt.design.referenceFor({ document: rod, body: "block", edges: [corner.index, seam.index], nudge: false });

            // Assert
            expect(found).not.toHaveProperty("references");
            expect(found.refused).toContain("exactly the 2 picked edges between them");
        });

        it("should take an edge picked twice as picked once", () => {
            // Arrange
            const front = edgeAt(built(block()).parts[0]!.shape, [15, 0, 10]);

            // Act
            const found = occt.design.referenceFor({ document: block(), body: "block", edges: [front, front], nudge: false });

            // Assert
            expect(found.reference).toMatchObject({ count: 1 });
        });

        it("should keep giving one reference when one names the picks", () => {
            // Arrange
            const plain = built(block()).parts[0]!.shape;

            // Act
            const found = occt.design.referenceFor({ document: block(), body: "block", edges: [edgeAt(plain, [15, 0, 10])], nudge: false });

            // Assert
            expect(found.reference).toMatchObject({ count: 1 });
            expect(found).not.toHaveProperty("references");
        });
    });
});
