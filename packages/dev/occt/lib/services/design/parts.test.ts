import { describe, it, expect, beforeAll } from "vitest";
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
