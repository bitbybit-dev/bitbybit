import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, it, expect, beforeAll, vi } from "vitest";
import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import type * as Inputs from "../../api/inputs";
import { releaseDesignCaches } from "../../release-design-caches";
import { handlesIn, namesOf, openWindow } from "../../../../__test__/embind-ledger";

type Document = Models.OCCT.DesignPartDocument;

const MAPS: Models.OCCT.DesignMaps = { size: [100, 100], baseColor: { asset: "grain" } };
const TOP = { of: "plate", role: "end" };
const BOTTOM = { of: "plate", role: "start" };
const FRONT = { of: "plate", role: "side", from: "base.bottom" };
const RIGHT = { of: "plate", role: "side", from: "base.right" };

const plate = (parts: Models.OCCT.DesignPart[], width = 40): Document => ({
    schemaVersion: 1,
    parameters: { width, depth: 20, height: 10 },
    assets: [{ id: "grain", uri: "textures/grain.png" }],
    features: [
        {
            id: "base", type: "sketch", on: { plane: "XY" }, start: [0, 0],
            pen: [{ type: "hLine", id: "bottom", length: "width" }, { type: "vLine", id: "right", length: "depth" }, { type: "hLine", id: "top", length: "-width" }, { type: "close", id: "left" }],
        },
        { id: "plate", type: "extrude", profile: "base", distance: "height" },
    ],
    parts,
});

function leftUnset<T extends object>(record: T, property: string): T {
    return { ...record, [property]: undefined };
}

const rounded = (frame: Inputs.Base.Frame | undefined): number[][] => frame === undefined ? [] : [frame.origin, frame.normal, frame.direction].map(vector => vector.map(value => Math.round(value * 1e9) / 1e9 + 0));

describe("the looks of a design's parts", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        const kernel: BitbybitOcctModule = await createBitbybitOcct();
        occt = new OCCTService(kernel, new OccHelper(kernel));
    }, 120_000);

    it("should lay a look's images in the frame at the middle of the edge its mapping aligns to, along the edge and facing as the face it lies on, and follow the edge when the part changes size", () => {
        // Arrange
        const parts = (): Models.OCCT.DesignPart[] => [
            { id: "long", body: "plate", appearance: { maps: MAPS, mapping: { mode: "planar", align: { between: [TOP, FRONT], count: 1 } } } },
            { id: "short", body: "plate", appearance: { maps: MAPS, mapping: { mode: "box", align: { between: [TOP, RIGHT], count: 1 } } } },
            { id: "front", body: "plate", appearance: { faces: [{ faces: FRONT, maps: MAPS, mapping: { mode: "planar", align: { between: [FRONT, BOTTOM], count: 1 } } }] } },
            { id: "veneer", body: "plate", appearance: { faces: [{ faces: TOP, material: "walnut", maps: MAPS, mapping: { mode: "planar", align: { between: [TOP, RIGHT], count: 1 } } }] } },
        ];
        const materials = [{ id: "walnut", appearance: { color: "#8a5a3c" } }];

        // Act
        const narrow = occt.design.build({ document: { ...plate(parts()), materials } });
        const wide = occt.design.build({ document: { ...plate(parts(), 60), materials } });

        // Assert
        const [long, short, front, veneer] = narrow.parts.map(part => part.appearance);
        expect(narrow.issues).toEqual([]);
        expect(long?.mapping?.mode).toBe("planar");
        expect(rounded(long?.mapping?.frame)).toEqual([[20, 0, 10], [0, 0, 1], [1, 0, 0]]);
        expect(rounded(short?.mapping?.frame)).toEqual([[40, 10, 10], [0, 0, 1], [0, 1, 0]]);
        expect(rounded(front?.faces[0]?.mapping?.frame)).toEqual([[20, 0, 0], [0, -1, 0], [1, 0, 0]]);
        expect(rounded(veneer?.faces[0]?.mapping?.frame)).toEqual([[40, 10, 10], [0, 0, 1], [0, 1, 0]]);
        expect(rounded(wide.parts[0]?.appearance?.mapping?.frame)).toEqual([[30, 0, 10], [0, 0, 1], [1, 0, 0]]);
    });

    it("should stand an unwrapped look by the edge it aligns to, right along the edge and up across the face it lies on", () => {
        // Arrange
        const align = (side: Models.OCCT.DesignFaceReference): Models.OCCT.DesignMapping => ({ mode: "unwrap", align: { between: [TOP, side], count: 1 } });
        const document = plate([
            { id: "long", body: "plate", appearance: { maps: MAPS, mapping: align(FRONT) } },
            { id: "short", body: "plate", appearance: { faces: [{ faces: TOP, maps: MAPS, mapping: align(RIGHT) }] } },
        ]);

        // Act
        const [long, short] = occt.design.build({ document }).parts.map(part => part.appearance);

        // Assert
        expect(rounded(long?.mapping?.frame)).toEqual([[20, 0, 10], [0, 1, 0], [1, 0, 0]]);
        expect(rounded(short?.faces[0]?.mapping?.frame)).toEqual([[40, 10, 10], [-1, 0, 0], [0, 1, 0]]);
    });

    it("should take the middle of an aligned edge halfway along its length, where a curve's parameter would put it elsewhere", () => {
        // Arrange
        const document: Document = {
            ...plate([{ id: "plate", body: "plate", appearance: { maps: MAPS, mapping: { mode: "planar", align: { between: [TOP, { of: "plate", role: "side", from: "base.top" }], count: 1 } } } }]),
            features: [
                {
                    id: "base", type: "sketch", on: { plane: "XY" }, start: [0, 0],
                    pen: [{ type: "hLine", id: "bottom", length: 40 }, { type: "vLine", id: "right", length: 20 }, { type: "quadratic", id: "top", control: [36, 40], to: [0, 20] }, { type: "close", id: "left" }],
                },
                { id: "plate", type: "extrude", profile: "base", distance: "height" },
            ],
        };

        // Act
        const result = occt.design.build({ document });

        // Assert
        expect(result.issues).toEqual([]);
        expect(result.parts[0]?.appearance?.mapping?.frame?.origin.map(value => Math.round(value * 1e3) / 1e3)).toEqual([21.675, 29.194, 10]);
    });

    it("should face as the face the edge lies on when the reference's first set finds several", () => {
        // Arrange
        const sideEdge = (point: Inputs.Base.Point3): Models.OCCT.DesignEdgeReference => ({ between: [{ of: "plate", role: "side" }, TOP], filter: { select: "nearest", point, count: 1 }, count: 1 });
        const document = plate([
            { id: "front", body: "plate", appearance: { maps: MAPS, mapping: { mode: "planar", align: sideEdge([20, 0, 10]) } } },
            { id: "back", body: "plate", appearance: { maps: MAPS, mapping: { mode: "planar", align: sideEdge([20, 20, 10]) } } },
        ]);

        // Act
        const result = occt.design.build({ document });

        // Assert
        expect(result.issues).toEqual([]);
        expect(result.parts.map(part => rounded(part.appearance?.mapping?.frame)[1])).toEqual([[0, -1, 0], [0, 1, 0]]);
    });

    it("should report an aligned mapping whose edge reference finds more than one edge, and lay the part's images in its mode without it", () => {
        // Arrange
        const document = plate([{ id: "plate", body: "plate", appearance: { color: "#8a5a3c", maps: MAPS, mapping: { mode: "planar", align: { between: [TOP, { of: "plate", role: "side" }], count: 4 } } } }]);

        // Act
        const result = occt.design.build({ document });

        // Assert
        expect(result.issues.map(issue => [issue.path, issue.message])).toEqual([["/parts/0/appearance/mapping/align", "one edge is needed here, and the reference finds 4"]]);
        expect(result.parts[0]?.appearance).toMatchObject({ color: "#8a5a3c", maps: { size: [100, 100] }, mapping: { mode: "planar" }, faces: [] });
        expect(result.parts[0]?.appearance?.mapping).toEqual({ mode: "planar" });
    });

    it("should keep a look and its other seams when one seam of its unwrap mapping finds other edges than it counts, and say which", () => {
        // Arrange
        const seams: Models.OCCT.DesignEdgeReference[] = [{ between: [TOP, RIGHT], count: 3 }, { between: [TOP, FRONT], count: 1 }];
        const document = plate([{ id: "plate", body: "plate", appearance: { color: "#8a5a3c", roughness: 0.4, maps: MAPS, mapping: { mode: "unwrap", seams } } }]);

        // Act
        const result = occt.design.build({ document });

        // Assert
        expect(result.issues.map(issue => issue.path.startsWith("/parts/0/appearance/mapping/seams/0"))).toEqual([true]);
        expect(result.parts[0]?.appearance).toMatchObject({ color: "#8a5a3c", roughness: 0.4, maps: { size: [100, 100] }, mapping: { mode: "unwrap", seams: [expect.any(Number)] } });
    });

    it("should number the edges an unwrap mapping cuts as the shape's edges are numbered, each once in ascending order, with hints to find them again, and give none it was not given", () => {
        // Arrange
        const seams: Models.OCCT.DesignEdgeReference[] = [{ between: [TOP, FRONT], count: 1 }, { between: [TOP, { of: "plate", role: "side" }], count: 4 }];
        const document = plate([
            { id: "cut", body: "plate", appearance: { maps: MAPS, mapping: { mode: "unwrap", seams } } },
            { id: "found", body: "plate", appearance: { maps: MAPS, mapping: { mode: "unwrap" } } },
            { id: "whole", body: "plate", appearance: { maps: MAPS, mapping: { mode: "unwrap", seams: [] } } },
        ]);

        // Act
        const result = occt.design.build({ document });
        const hinted = occt.design.withHints({ document });

        // Assert
        const [cut, found, whole] = result.parts;
        const edges = occt.shapes.edge.getEdges({ shape: cut!.shape });
        const atTheTop = edges.flatMap((edge, index) => {
            const { min, max } = occt.operations.boundingBoxOfShape({ shape: edge });
            return min[2] > 9.9 && max[2] < 10.1 ? [index] : [];
        });
        expect(result.issues).toEqual([]);
        expect(atTheTop).toHaveLength(4);
        expect(cut?.appearance?.mapping).toStrictEqual({ mode: "unwrap", seams: atTheTop });
        expect(found?.appearance?.mapping).toStrictEqual({ mode: "unwrap" });
        expect(whole?.appearance?.mapping).toStrictEqual({ mode: "unwrap", seams: [] });
        expect(hinted.parts?.[0]?.appearance?.mapping?.seams?.map(({ between }) => between.map(reference => reference.hint?.v))).toEqual([[1, 1], [1, 1]]);
    });

    it("should write hints under the faces an aligned mapping names, so a rebuild can find its edge again", () => {
        // Arrange
        const document = plate([{ id: "plate", body: "plate", appearance: { maps: MAPS, mapping: { mode: "planar", align: { between: [TOP, FRONT], count: 1 } } } }]);

        // Act
        const hinted = occt.design.withHints({ document });

        // Assert
        const between = hinted.parts?.[0]?.appearance?.mapping?.align?.between;
        expect(between?.map(reference => reference.hint?.v)).toEqual([1, 1]);
        expect(between?.map(reference => reference.hint?.faces.length)).toEqual([1, 1]);
    });

    it("should lay a decal where its faces come nearest its origin, facing out of the face there, and follow the face when the part changes size", () => {
        // Arrange
        const parts = (): Models.OCCT.DesignPart[] => [{
            id: "plate", body: "plate",
            appearance: { decals: [
                { id: "logo", asset: "grain", on: TOP, origin: [10, 5, 50], direction: [1, 0, 0], size: [8, "height / 2"], rotation: 30, opacity: 0.5 },
                { id: "badge", asset: "grain", on: FRONT, origin: ["width / 2", -30, 5], size: [6, 4] },
                { id: "band", asset: "grain", on: { of: "plate", role: "side" }, origin: [20, -30, 5], size: [6, 4] },
            ] },
        }];

        // Act
        const thin = occt.design.build({ document: plate(parts()) });
        const tall = occt.design.build({ document: { ...plate(parts()), parameters: { width: 40, depth: 20, height: 16 } } });

        // Assert
        const [logo, badge, band] = thin.parts[0]?.appearance?.decals ?? [];
        expect(thin.issues).toEqual([]);
        expect(logo).toMatchObject({ id: "logo", image: { url: "textures/grain.png" }, size: [8, 5], rotation: 30, opacity: 0.5 });
        expect(logo?.faces).toHaveLength(1);
        expect(rounded(logo?.frame)).toEqual([[10, 5, 10], [0, 0, 1], [1, 0, 0]]);
        expect(rounded(badge?.frame)).toEqual([[20, 0, 5], [0, -1, 0], [1, 0, 0]]);
        expect(band?.faces).toHaveLength(4);
        expect(rounded(band?.frame)).toEqual([[20, 0, 5], [0, -1, 0], [1, 0, 0]]);
        expect(rounded(tall.parts[0]?.appearance?.decals?.[0]?.frame)).toEqual([[10, 5, 16], [0, 0, 1], [1, 0, 0]]);
        expect(tall.parts[0]?.appearance?.decals?.[0]?.size).toEqual([8, 8]);
    });

    it("should carry a decal's text in place of an image, every value it leaves out filled in and its font as the asset's file, and lay it as an image decal is laid", () => {
        // Arrange
        const font = "ab".repeat(32);
        const document: Document = {
            ...plate([{ id: "plate", body: "plate", appearance: { decals: [
                { id: "label", on: TOP, origin: [10, 5, 50], direction: [1, 0, 0], size: [8, 4], rotation: 30, text: leftUnset({ text: "Oak", font: "serif", align: "left" }, "color") },
                { id: "plain", on: TOP, origin: [30, 5, 50], direction: [1, 0, 0], size: [8, 4], text: { text: "Pine" } },
            ] } }]),
            assets: [{ id: "grain", uri: "textures/grain.png" }, { id: "serif", uri: "fonts/serif.ttf", mediaType: "font/ttf", sha256: font }],
        };
        const defaults = { color: "#000000", background: "#ffffff", backgroundOpacity: 0, align: "center", lineSpacing: 1.4, letterSpacing: 0, padding: 0.1, strokeWidth: 0.12, resolution: 1024 };

        // Act
        const result = occt.design.build({ document });

        // Assert
        const [label, plain] = result.parts[0]?.appearance?.decals ?? [];
        expect(result.issues).toEqual([]);
        expect(label).toStrictEqual({ id: "label", text: { ...defaults, text: "Oak", align: "left", font: { url: "fonts/serif.ttf", sha256: font } }, faces: label?.faces, frame: label?.frame, size: [8, 4], rotation: 30 });
        expect(plain?.text).toStrictEqual({ ...defaults, text: "Pine" });
        expect(rounded(label?.frame)).toEqual([[10, 5, 10], [0, 0, 1], [1, 0, 0]]);
        expect(label?.faces).toHaveLength(1);
    });

    it("should bend a decal's frame to the face of a cylinder where it comes nearest the origin", () => {
        // Arrange
        const document: Document = {
            schemaVersion: 1,
            assets: [{ id: "label", uri: "textures/label.png" }],
            features: [
                { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "circle", id: "rim", centre: [0, 0], radius: 10 }] },
                { id: "can", type: "extrude", profile: "base", distance: 30 },
            ],
            parts: [{ id: "can", body: "can", appearance: { decals: [{ id: "label", asset: "label", on: { of: "can", role: "side" }, origin: [0, 40, 15], direction: [-1, 0, 0], size: [12, 8] }] } }],
        };

        // Act
        const result = occt.design.build({ document });

        // Assert
        expect(result.issues).toEqual([]);
        expect(rounded(result.parts[0]?.appearance?.decals?.[0]?.frame)).toEqual([[0, 10, 15], [0, 1, 0], [-1, 0, 0]]);
    });

    it("should report a decal whose direction runs along the face's normal, a face not square to a world axis with no direction, and an opacity past 1, and keep the other decals", () => {
        // Arrange
        const document = plate([{
            id: "plate", body: "plate",
            appearance: { decals: [
                { id: "along", asset: "grain", on: TOP, direction: [0, 0, 2], size: [4, 4] },
                { id: "faded", asset: "grain", on: TOP, size: [4, 4], opacity: 1.5 },
                { id: "kept", asset: "grain", on: TOP, size: [4, 4] },
            ] },
        }]);

        // Act
        const result = occt.design.build({ document });

        // Assert
        expect(result.issues.map(issue => [issue.path, issue.message])).toEqual([
            ["/parts/0/appearance/decals/0/direction", "the direction runs along the face's normal where the decal sits"],
            ["/parts/0/appearance/decals/1/opacity", "opacity is from 0 to 1, not 1.5"],
        ]);
        expect(result.parts[0]?.appearance?.decals?.map(decal => decal.id)).toEqual(["kept"]);
    });

    describe("built again", () => {
        const sides = (): Models.OCCT.DesignFaceReference => ({ of: "plate", role: "side", filter: { select: "nearest", point: [20, 0, "height / 2"], count: 2 } });
        const looked = (origin: Models.OCCT.DesignPoint = [20, -5, 5]): Document => ({
            ...plate([{
                id: "plate", body: "plate",
                appearance: {
                    color: { expr: "if(shown == 'red', '#ff0000', '#00ff00')" },
                    faces: [{ faces: { of: "plate", role: "side", filter: { select: "inSphere", center: [20, 0, 5], radius: 1 } }, color: "#0000ff" }],
                    decals: [{ id: "logo", asset: "grain", on: sides(), origin, size: [4, 4], opacity: "if(shown == 'red', 1, 0)" }],
                },
            }]),
            parameters: { width: 40, depth: 20, height: 10, shown: { type: "text", value: "red" } },
        });
        const spies = (): { nearest: MockInstance; inSphere: MockInstance; frame: MockInstance } => ({
            nearest: vi.spyOn(occt.select.faces, "nearest"),
            inSphere: vi.spyOn(occt.select.faces, "inSphere"),
            frame: vi.spyOn(occt.shapes.face, "frameNearestPoint"),
        });

        beforeEach(() => {
            releaseDesignCaches(occt);
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("should place its decals and find its painted faces without asking the kernel when only the looks change, and give each build lists of its own", () => {
            // Arrange
            const document = looked();
            const first = occt.design.build({ document });
            const asked = spies();

            // Act
            const second = occt.design.build({ document, parameters: { shown: "green" } });

            // Assert
            const [before, after] = [first.parts[0]!.appearance!, second.parts[0]!.appearance!];
            expect(asked.nearest).not.toHaveBeenCalled();
            expect(asked.inSphere).not.toHaveBeenCalled();
            expect(asked.frame).not.toHaveBeenCalled();
            expect([before.color, after.color]).toEqual(["#ff0000", "#00ff00"]);
            expect([before.decals![0]!.opacity, after.decals![0]!.opacity]).toEqual([1, 0]);
            expect(before.decals![0]!.faces).toHaveLength(2);
            expect(after.decals![0]!.faces).toEqual(before.decals![0]!.faces);
            expect(after.decals![0]!.frame).toEqual(before.decals![0]!.frame);
            expect(after.faces[0]!.indexes).toEqual(before.faces[0]!.indexes);
            expect(after.decals![0]!.faces).not.toBe(before.decals![0]!.faces);
            expect(after.decals![0]!.frame).not.toBe(before.decals![0]!.frame);
        });

        it("should find a decal's place again when its origin moves, on the faces it found before", () => {
            // Arrange
            occt.design.build({ document: looked() });
            const asked = spies();

            // Act
            const moved = occt.design.build({ document: looked([12, -5, 5]) });

            // Assert
            expect(asked.nearest).not.toHaveBeenCalled();
            expect(asked.frame).toHaveBeenCalledTimes(2);
            expect(rounded(moved.parts[0]?.appearance?.decals?.[0]?.frame)).toEqual([[12, 0, 5], [0, -1, 0], [1, 0, 0]]);
        });

        it("should answer a filter over other faces, and place a decal on them, as if asked for the first time", () => {
            // Arrange
            const painted = (role: string): Document => plate([{
                id: "plate", body: "plate",
                appearance: {
                    faces: [{ faces: { of: "plate", role, filter: { select: "nearest", point: [20, 10, 5], count: 1 } }, color: "#0000ff" }],
                    decals: [{ id: "logo", asset: "grain", on: { of: "plate", role }, origin: [20, 10, 5], direction: [1, 0, 0], size: [4, 4] }],
                },
            }]);
            const made = (document: Document): unknown => {
                const appearance = occt.design.build({ document }).parts[0]!.appearance!;
                return [appearance.faces[0]!.indexes, rounded(appearance.decals![0]!.frame)];
            };

            // Act
            const together = [painted("end"), painted("start")].map(made);

            // Assert
            releaseDesignCaches(occt);
            expect(together[1]).toEqual(made(painted("start")));
            expect(together[1]).not.toEqual(together[0]);
        });

        it("should ask again when another filter reads the same settings", () => {
            // Arrange
            const drilled = (select: string): Document => {
                const document = plate([{ id: "plate", body: "plate", appearance: { faces: [{ faces: { of: "bore", role: "wall", filter: { select, min: 100, max: 1000 } }, color: "#0000ff" }] } }]);
                return { ...document, features: [...document.features, { id: "bore", type: "hole", body: "plate", on: TOP, origin: [20, 10, 10], at: [{ id: "one", x: 0, y: 0 }], diameter: 4 }] };
            };

            // Act
            const [bySize, byRadius] = ["bySize", "byRadius"].map(select => occt.design.build({ document: drilled(select) }).parts[0]!.appearance?.faces?.map(({ indexes }) => indexes.length) ?? []);

            // Assert
            expect(bySize).toEqual([1]);
            expect(byRadius).toEqual([]);
        });

        it("should find the faces again when the body they are on changes", () => {
            // Arrange
            occt.design.build({ document: looked() });
            const asked = spies();

            // Act
            const wider = occt.design.build({ document: looked(), parameters: { depth: 30 } });

            // Assert
            expect(asked.nearest).toHaveBeenCalledTimes(1);
            expect(asked.inSphere).toHaveBeenCalledTimes(1);
            expect(rounded(wider.parts[0]?.appearance?.decals?.[0]?.frame)).toEqual([[20, 0, 5], [0, -1, 0], [1, 0, 0]]);
        });

        it("should find the faces again when an expression in the filter gives another value", () => {
            // Arrange
            const document = looked();
            document.parameters = { ...document.parameters, at: 20 };
            document.parts![0]!.appearance!.decals![0]!.on = { of: "plate", role: "side", filter: { select: "nearest", point: ["at", 0, 5], count: 1 } };
            const front = occt.design.build({ document });

            // Act
            const right = occt.design.build({ document, parameters: { at: 400 } });

            // Assert
            expect(front.parts[0]!.appearance!.decals![0]!.faces).toHaveLength(1);
            expect(right.parts[0]!.appearance!.decals![0]!.faces).not.toEqual(front.parts[0]!.appearance!.decals![0]!.faces);
        });
    });

    it("should free every kernel object it reads to place a decal", () => {
        // Arrange
        const document = plate([{ id: "plate", body: "plate", appearance: { decals: [{ id: "logo", asset: "grain", on: { of: "plate", role: "side" }, origin: [20, -5, 5], size: [4, 4] }] } }]);
        const opened = openWindow();

        // Act
        try {
            handlesIn(occt.design.build({ document })).forEach(handle => { handle.delete(); });
        } finally {
            opened.close();
        }
        releaseDesignCaches(occt);

        // Assert
        expect(namesOf(opened.made().filter(handle => !handle.isDeleted()))).toEqual([]);
    });

    it("should free the edge it read when the face beside it cannot be read, a failure only a stand-in kernel call reaches", () => {
        // Arrange
        const document = plate([{ id: "plate", body: "plate", appearance: { maps: MAPS, mapping: { mode: "planar", align: { between: [TOP, FRONT], count: 1 } } } }]);
        const unreadable = vi.spyOn(occt.shapes.face, "getFace").mockImplementation(() => {
            throw new Error("the face cannot be read");
        });
        const opened = openWindow();

        // Act & Assert
        try {
            expect(() => occt.design.build({ document })).toThrow("the face cannot be read");
        } finally {
            opened.close();
            unreadable.mockRestore();
        }
        releaseDesignCaches(occt);
        expect(namesOf(opened.made().filter(handle => !handle.isDeleted()))).toEqual([]);
    });

    it("should free every kernel object it reads to align a mapping", () => {
        // Arrange
        const document = plate([{ id: "plate", body: "plate", appearance: { maps: MAPS, mapping: { mode: "planar", align: { between: [TOP, FRONT], count: 1 } } } }]);
        const opened = openWindow();

        // Act
        try {
            handlesIn(occt.design.build({ document })).forEach(handle => { handle.delete(); });
        } finally {
            opened.close();
        }
        releaseDesignCaches(occt);

        // Assert
        expect(namesOf(opened.made().filter(handle => !handle.isDeleted()))).toEqual([]);
    });
});
