import { describe, it, expect, beforeAll, vi } from "vitest";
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

    it("should report an aligned mapping whose edge reference finds more than one edge, and keep the rest of the part's look out", () => {
        // Arrange
        const document = plate([{ id: "plate", body: "plate", appearance: { color: "#8a5a3c", maps: MAPS, mapping: { mode: "planar", align: { between: [TOP, { of: "plate", role: "side" }], count: 4 } } } }]);

        // Act
        const result = occt.design.build({ document });

        // Assert
        expect(result.issues.map(issue => [issue.path, issue.message])).toEqual([["/parts/0/appearance/mapping/align", "one edge is needed here, and the reference finds 4"]]);
        expect(result.parts[0]?.appearance).toEqual({ faces: [] });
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
