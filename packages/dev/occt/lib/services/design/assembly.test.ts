import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper } from "../../occ-helper";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import { InputError } from "@bitbybit-dev/base";
import { runAssembly } from "./assembly";
import { itemKeyOf } from "./identity";
import { libraryOf } from "./library";
import { DesignCache } from "./cache";
import { BaseBitByBit } from "@bitbybit-dev/base";
import { sha256 } from "./digest";
import { releaseDesignCaches } from "../../release-design-caches";
import { handlesIn, namesOf, openWindow } from "../../../../__test__/embind-ledger";

const base = new BaseBitByBit();

type Part = Models.OCCT.DesignPartDocument;
type Assembly = Models.OCCT.DesignAssemblyDocument;

const PLATE_ID = "11111111-1111-4111-8111-111111111111";
const POST_ID = "22222222-2222-4222-8222-222222222222";
const PAIR_ID = "33333333-3333-4333-8333-333333333333";
const RIG_ID = "44444444-4444-4444-8444-444444444444";
const STACK_ID = "55555555-5555-4555-8555-555555555555";
const TOWER_ID = "66666666-6666-4666-8666-666666666666";

const square = (id: string, width: number | string, depth: number | string): Models.OCCT.DesignSketchFeature => ({
    id,
    type: "sketch",
    on: { plane: "XY" },
    pen: [{ type: "hLine", length: width }, { type: "vLine", length: depth }, { type: "hLine", length: typeof width === "number" ? -width : `-(${width})` }, { type: "close" }],
});

const plate: Part = {
    schemaVersion: 1,
    id: PLATE_ID,
    features: [square("base", 40, 20), { id: "plate", type: "extrude", profile: "base", distance: 10 }],
    parts: [{
        id: "plate",
        name: "Plate",
        body: "plate",
        appearance: { color: "#336699" },
        properties: { partNumber: "PL-40" },
        connectors: [
            { id: "top", on: { of: "plate", role: "end" }, origin: [20, 10, 10] },
            { id: "corner", on: { of: "plate", role: "end" }, origin: [5, 5, 10] },
            { id: "bottom", on: { of: "plate", role: "start" }, origin: [20, 10, 0] },
        ],
    }],
};

const post: Part = {
    schemaVersion: 1,
    id: POST_ID,
    parameters: { height: { value: 6, min: 1 }, size: 4 },
    configurations: [{ id: "short", values: { height: 3 } }],
    features: [
        { id: "base", type: "sketch", on: { plane: "XY" }, start: ["-size / 2", "-size / 2"], pen: [{ type: "hLine", length: "size" }, { type: "vLine", length: "size" }, { type: "hLine", length: "-size" }, { type: "close" }] },
        { id: "post", type: "extrude", profile: "base", distance: "height" },
    ],
    parts: [{ id: "post", name: "Post", body: "post", properties: { partNumber: "PO-{height}" }, connectors: [{ id: "bottom", on: { of: "post", role: "start" } }, { id: "top", on: { of: "post", role: "end" } }] }],
};

const pair: Assembly = {
    schemaVersion: 1,
    kind: "assembly",
    id: PAIR_ID,
    parameters: { tall: 9, capped: true },
    components: [
        { id: "plate", source: { document: PLATE_ID, part: "plate" } },
        { id: "middle", name: "Middle post", source: { document: POST_ID, part: "post" } },
        { id: "corner", source: { document: POST_ID, part: "post", parameters: { height: "tall" } }, properties: { position: "C{tall}" } },
        { id: "stacked", source: { document: POST_ID, part: "post" }, suppressed: "!capped" },
    ],
    joints: [
        { id: "middleOnPlate", type: "fastened", component: "middle", connector: "bottom", to: { component: "plate", connector: "top" } },
        { id: "cornerOnPlate", type: "revolute", component: "corner", connector: "bottom", to: { component: "plate", connector: "corner" }, angle: 45, limits: { angle: [0, 90] } },
        { id: "stackedOnMiddle", type: "slider", component: "stacked", connector: "bottom", to: { component: "middle", connector: "top" }, offset: 1, limits: { offset: [0, 5] } },
    ],
    connectors: [{ id: "foot", component: "plate", connector: "bottom" }, { id: "peak", component: "stacked", connector: "top" }],
};

const ONE_PLATE_ID = "77777777-7777-4777-8777-777777777777";

const colouredPlate = (faces: Models.OCCT.DesignFaceAppearance[], edges: Models.OCCT.DesignEdgeAppearance[]): Part => ({
    ...plate,
    parts: [{ id: "plate", name: "Plate", body: "plate", appearance: { color: "#336699", edgeColor: "#111111", faces, edges } }],
});

const onePlate: Assembly = {
    schemaVersion: 1,
    kind: "assembly",
    id: ONE_PLATE_ID,
    components: [{ id: "plate", source: { document: PLATE_ID, part: "plate" } }],
};

const glbBaseColours = (glb: Uint8Array): number[][] => {
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    const json: unknown = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + view.getUint32(12, true))));
    const materials = typeof json === "object" && json !== null && "materials" in json && Array.isArray(json.materials) ? json.materials : [];
    return materials.flatMap((material: unknown) => {
        const factor = typeof material === "object" && material !== null && "pbrMetallicRoughness" in material
            && typeof material.pbrMetallicRoughness === "object" && material.pbrMetallicRoughness !== null && "baseColorFactor" in material.pbrMetallicRoughness
            ? material.pbrMetallicRoughness.baseColorFactor : undefined;
        return Array.isArray(factor) ? [factor.map((value: unknown) => typeof value === "number" ? Math.round(value * 1000) / 1000 : Number.NaN)] : [];
    });
};

const glbMaterials = (glb: Uint8Array): Record<string, unknown>[] => {
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    const json: unknown = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + view.getUint32(12, true))));
    const materials = typeof json === "object" && json !== null && "materials" in json && Array.isArray(json.materials) ? json.materials : [];
    return materials.filter((material: unknown): material is Record<string, unknown> => typeof material === "object" && material !== null);
};

const rounded = (value: unknown): unknown => {
    if (Array.isArray(value)) {
        return value.map(rounded);
    }
    if (typeof value === "number") {
        return Math.round(value * 1000) / 1000;
    }
    if (typeof value === "object" && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, rounded(entry)]));
    }
    return value;
};

const linear = (channel: number): number => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

const PLATE = `plate-${itemKeyOf(PLATE_ID, "plate", {})}`;
const POST_6 = `post-${itemKeyOf(POST_ID, "post", { height: 6, size: 4 })}`;
const POST_9 = `post-${itemKeyOf(POST_ID, "post", { height: 9, size: 4 })}`;

describe("design assemblies", () => {
    let kernel: BitbybitOcctModule;
    let och: OccHelper;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        och = new OccHelper(kernel);
        occt = new OCCTService(kernel, och);
    }, 120_000);

    const placedBox = (built: Models.OCCT.DesignBuildResult<TopoDS_Shape>, path: string): { min: number[]; max: number[] } => {
        const component = built.components!.find(entry => entry.path === path)!;
        const part = built.parts.find(entry => entry.id === component.part)!;
        const moved = occt.transforms.transformByMatrix({ shape: part.shape, transformation: component.world });
        const box = occt.analysis.measure.tightBoundingBox({ shape: moved });
        return { min: box.min.map(value => Number(value.toFixed(6))), max: box.max.map(value => Number(value.toFixed(6))) };
    };

    describe("replicating components onto connector sets", () => {
        const drilled: Part = {
            ...plate,
            features: [...plate.features, { id: "holes", type: "hole", body: "plate", on: { of: "plate", role: "end" }, origin: [20, 10, 10], at: [{ id: "left", x: -10, y: 0 }, { id: "right", x: 10, y: 0 }], diameter: 4 }],
            parts: [{ ...plate.parts![0]!, connectors: [...plate.parts![0]!.connectors!, { id: "bolt", on: { of: "plate", role: "end" }, axis: { of: "holes", role: "wall" } }] }],
        };
        const pinned = (replicate: Models.OCCT.DesignReplicate, extra: Partial<Assembly> = {}): Assembly => ({
            schemaVersion: 1,
            kind: "assembly",
            components: [{ id: "plate", source: { document: PLATE_ID, part: "plate" } }, { id: "pins", name: "Pin", source: { document: POST_ID, part: "post" }, replicate }],
            ...extra,
        });

        it("should place a component once on every member of a set, each fastened as a joint would, and count each in the bill of materials", () => {
            // Act
            const built = occt.design.build({ document: pinned({ connector: "bottom", to: { component: "plate", connector: "bolt" } }), documents: [drilled, post] });

            // Assert
            expect(built.components!.map(component => [component.path, component.name])).toEqual([["plate", "plate"], ["pins.left", "Pin left"], ["pins.right", "Pin right"]]);
            expect(placedBox(built, "pins.left")).toEqual({ min: [8, 8, 10], max: [12, 12, 16] });
            expect(placedBox(built, "pins.right")).toEqual({ min: [28, 8, 10], max: [32, 12, 16] });
            expect(built.joints!.map(joint => [joint.path, joint.type, joint.component, joint.to])).toEqual([["pins.left", "fastened", "pins.left", "plate"], ["pins.right", "fastened", "pins.right", "plate"]]);
            expect(built.bom!.map(line => [line.part, line.quantity])).toEqual([[PLATE, 1], [POST_6, 2]]);
        });

        it("should place one occurrence on a connector named alone, and lift it by its offset", () => {
            // Act
            const built = occt.design.build({ document: pinned({ connector: "bottom", to: { component: "plate", connector: "bolt.right" }, offset: 2 }), documents: [drilled, post] });

            // Assert
            expect(built.components!.map(component => component.path)).toEqual(["plate", "pins"]);
            expect(placedBox(built, "pins")).toEqual({ min: [28, 8, 12], max: [32, 12, 18] });
        });

        it("should count every replica toward the occurrence limit, before building anything", () => {
            // Arrange
            const idOf = (level: number): string => `00000000-0000-4000-8000-${String(level).padStart(12, "0")}`;
            const levels: Assembly[] = Array.from({ length: 15 }, (_, level) => ({
                schemaVersion: 1,
                kind: "assembly",
                id: idOf(level),
                components: ["a", "b"].map(id => ({ id, source: level === 0 ? { document: POST_ID, part: "post" } : { document: idOf(level - 1) } })),
                connectors: [{ id: "foot", component: "a", connector: level === 0 ? "bottom" : "foot" }],
            }));
            const towers: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "plate", source: { document: PLATE_ID, part: "plate" } }, { id: "towers", source: { document: idOf(14) }, replicate: { connector: "foot", to: { component: "plate", connector: "bolt" } } }] };

            // Act
            const attempt = (): unknown => occt.design.build({ document: towers, documents: [drilled, post, ...levels] });

            // Assert
            expect(attempt).toThrow("/components: the assembly places more than 100000 occurrences through its levels");
        });

        it("should refuse a replicate onto what is not a set, by a connector the part lacks, with a frame, or joined to by name", () => {
            // Act
            const issuesOf = (document: Assembly): string[] => occt.design.validate({ document, documents: [drilled, post] }).map(issue => `${issue.path}: ${issue.message}`);
            const noSet = issuesOf(pinned({ connector: "bottom", to: { component: "plate", connector: "nut" } }));
            const noOwn = issuesOf(pinned({ connector: "side", to: { component: "plate", connector: "bolt" } }));
            const framed = issuesOf({ ...pinned({ connector: "bottom", to: { component: "plate", connector: "bolt" } }), components: [{ id: "plate", source: { document: PLATE_ID, part: "plate" } }, { id: "pins", source: { document: POST_ID, part: "post" }, at: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, replicate: { connector: "bottom", to: { component: "plate", connector: "bolt" } } }] });
            const joined = issuesOf(pinned({ connector: "bottom", to: { component: "plate", connector: "bolt" } }, { joints: [{ id: "onPin", type: "fastened", component: "plate", connector: "bottom", to: { component: "pins", connector: "top" } }] }));

            // Assert
            expect(noSet).toEqual(["/components/1/replicate/to/connector: \"nut\" is neither a connector nor a set of connectors of \"plate\": its connectors are top, corner, bottom, bolt.left, bolt.right"]);
            expect(noOwn).toEqual(["/components/1/replicate/connector: \"side\" is not a connector of the part \"pins\" places: its connectors are bottom, top"]);
            expect(framed).toEqual(["/components/1/replicate: a replicated component is placed on its set, not at a frame: give it at or replicate"]);
            expect(joined).toEqual(["/joints/0/to/component: \"pins\" is replicated, so it has no one place to be joined to"]);
        });
    });

    describe("patterning components", () => {
        const ROW_ID = "77777777-7777-4777-8777-777777777777";
        const AROUND_Z = { origin: [0, 0, 0] as [number, number, number], direction: [0, 0, 1] as [number, number, number] };
        const OUT_ON_X = { origin: [10, 0, 0] as [number, number, number], normal: [0, 0, 1] as [number, number, number], direction: [1, 0, 0] as [number, number, number] };
        const ring = (pattern: Models.OCCT.DesignComponentPattern, extra: Partial<Assembly> = {}): Assembly => ({
            schemaVersion: 1,
            kind: "assembly",
            components: [{ id: "posts", name: "Post", source: { document: POST_ID, part: "post" }, at: OUT_ON_X, pattern }],
            ...extra,
        });

        it("should turn copies evenly through a whole turn about the axis, name each by its number and count each in the bill of materials", () => {
            // Act
            const built = occt.design.build({ document: ring({ polar: { axis: AROUND_Z, count: 4 } }), documents: [post] });

            // Assert
            expect(built.components!.map(component => [component.path, component.name])).toEqual([["posts.1", "Post 1"], ["posts.2", "Post 2"], ["posts.3", "Post 3"], ["posts.4", "Post 4"]]);
            expect(["posts.1", "posts.2", "posts.3", "posts.4"].map(path => placedBox(built, path))).toEqual([
                { min: [8, -2, 0], max: [12, 2, 6] },
                { min: [-2, 8, 0], max: [2, 12, 6] },
                { min: [-12, -2, 0], max: [-8, 2, 6] },
                { min: [-2, -12, 0], max: [2, -8, 6] },
            ]);
            expect(built.bom!.map(line => [line.part, line.quantity])).toEqual([[POST_6, 4]]);
        });

        it("should spread copies over a part of a turn with both ends included, starting where start turns the first", () => {
            // Act
            const built = occt.design.build({ document: ring({ polar: { axis: AROUND_Z, count: 3, angle: 90, start: 45 } }), documents: [post] });

            // Assert
            expect(["posts.1", "posts.2", "posts.3"].map(path => placedBox(built, path))).toEqual([
                { min: [4.242641, 4.242641, 0], max: [9.899495, 9.899495, 6] },
                { min: [-2, 8, 0], max: [2, 12, 6] },
                { min: [-9.899495, 4.242641, 0], max: [-4.242641, 9.899495, 6] },
            ]);
        });

        it("should step copies along a direction of any length, as many as a parameter says, so a new value adds or removes occurrences", () => {
            // Arrange
            const document = ring({ linear: { direction: [0, 2, 0], spacing: "gap", count: "n" } }, { parameters: { n: 3, gap: 10 } });

            // Act
            const three = occt.design.build({ document, documents: [post] });
            const five = occt.design.build({ document, documents: [post], parameters: { n: 5 } });

            // Assert
            expect(["posts.1", "posts.2", "posts.3"].map(path => placedBox(three, path).min)).toEqual([[8, -2, 0], [8, 8, 0], [8, 18, 0]]);
            expect(five.components!.map(component => component.path)).toEqual(["posts.1", "posts.2", "posts.3", "posts.4", "posts.5"]);
            expect(five.bom!.map(line => line.quantity)).toEqual([5]);
        });

        it("should pattern a component inside a sub-assembly and carry every copy where the sub-assembly is placed", () => {
            // Arrange
            const row: Assembly = { ...ring({ polar: { axis: AROUND_Z, count: 2 } }), id: ROW_ID };
            const top: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "row", source: { document: ROW_ID }, at: { origin: [100, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } }] };

            // Act
            const built = occt.design.build({ document: top, documents: [post, row] });

            // Assert
            expect(built.components!.map(component => [component.path, component.parent])).toEqual([["row", undefined], ["row/posts.1", "row"], ["row/posts.2", "row"]]);
            expect(placedBox(built, "row/posts.1")).toEqual({ min: [108, -2, 0], max: [112, 2, 6] });
            expect(placedBox(built, "row/posts.2")).toEqual({ min: [88, -2, 0], max: [92, 2, 6] });
        });

        it("should count every copy toward the occurrence limit, before building anything", () => {
            // Arrange
            const row: Assembly = { ...ring({ polar: { axis: AROUND_Z, count: 1000 } }), id: ROW_ID };
            const rows: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "rows", source: { document: ROW_ID }, pattern: { linear: { direction: [0, 0, 1], spacing: 10, count: 200 } } }] };

            // Act
            const attempt = (): unknown => occt.design.build({ document: rows, documents: [post, row] });

            // Assert
            expect(attempt).toThrow("/components: the assembly places more than 100000 occurrences through its levels");
        });

        it("should turn each copy by the angle and move it by the rise along the axis from the one before, past a whole turn too, as a spiral stair's treads", () => {
            // Act
            const stair = occt.design.build({ document: ring({ helical: { axis: AROUND_Z, count: 5, angle: 90, rise: 3 } }), documents: [post] });
            const down = occt.design.build({ document: ring({ helical: { axis: { origin: [0, 0, 0], direction: [0, 0, 2] }, count: 2, angle: -90, rise: -2, start: 90 } }), documents: [post] });

            // Assert
            expect(stair.components!.map(component => [component.path, component.name])).toEqual([["posts.1", "Post 1"], ["posts.2", "Post 2"], ["posts.3", "Post 3"], ["posts.4", "Post 4"], ["posts.5", "Post 5"]]);
            expect(["posts.1", "posts.2", "posts.3", "posts.4", "posts.5"].map(path => placedBox(stair, path))).toEqual([
                { min: [8, -2, 0], max: [12, 2, 6] },
                { min: [-2, 8, 3], max: [2, 12, 9] },
                { min: [-12, -2, 6], max: [-8, 2, 12] },
                { min: [-2, -12, 9], max: [2, -8, 15] },
                { min: [8, -2, 12], max: [12, 2, 18] },
            ]);
            expect(stair.bom!.map(line => line.quantity)).toEqual([5]);
            expect(["posts.1", "posts.2"].map(path => placedBox(down, path))).toEqual([
                { min: [-2, 8, 0], max: [2, 12, 6] },
                { min: [8, -2, -2], max: [12, 2, 4] },
            ]);
        });

        it("should fail a helical pattern with copies standing on one another, or whose axis has no length, saying where", () => {
            // Act
            const still = occt.design.build({ document: ring({ helical: { axis: AROUND_Z, count: 2, angle: "a", rise: 0 } }, { parameters: { a: 0 } }), documents: [post] });
            const fullTurn = occt.design.build({ document: ring({ helical: { axis: AROUND_Z, count: 3, angle: 360, rise: 0 } }), documents: [post] });
            const halfTurns = occt.design.build({ document: ring({ helical: { axis: AROUND_Z, count: 3, angle: -180, rise: 0 } }), documents: [post] });
            const quarterTurns = occt.design.build({ document: ring({ helical: { axis: AROUND_Z, count: 4, angle: 90, rise: 0 } }), documents: [post] });
            const single = occt.design.build({ document: ring({ helical: { axis: AROUND_Z, count: 1, angle: 0, rise: 0 } }), documents: [post] });
            const pointless = occt.design.build({ document: ring({ helical: { axis: { origin: [0, 0, 0], direction: [0, 0, 0] }, count: 2, angle: 10, rise: 1 } }), documents: [post] });

            // Assert
            expect(still.report[0]!.messages).toEqual(["/components/0/pattern/helical: with rise 0, an angle of 0 puts copy 2 where copy 1 stands"]);
            expect(fullTurn.report[0]!.messages).toEqual(["/components/0/pattern/helical: with rise 0, an angle of 360 puts copy 2 where copy 1 stands"]);
            expect(halfTurns.report[0]!.messages).toEqual(["/components/0/pattern/helical: with rise 0, an angle of -180 puts copy 3 where copy 1 stands"]);
            expect(quarterTurns.report[0]!.status).toBe("ok");
            expect(single.components!.map(component => component.path)).toEqual(["posts.1"]);
            expect(pointless.report[0]!.messages[0]).toMatch(/^\/components\/0\/pattern\/helical\/axis\/direction: /);
        });

        it("should refuse a helical pattern without its angle or rise, or with keys it does not have", () => {
            // Act
            const issuesOf = (pattern: unknown): string[] => occt.design.validate({ document: ring(pattern as Models.OCCT.DesignComponentPattern), documents: [post] }).map(issue => `${issue.path}: ${issue.message}`);
            const noRise = issuesOf({ helical: { axis: AROUND_Z, count: 2, angle: 10 } });
            const extra = issuesOf({ helical: { axis: AROUND_Z, count: 2, angle: 10, rise: 1, spacing: 2 } });

            // Assert
            expect(noRise).toEqual(["/components/0/pattern/helical/rise: a number or an expression is expected"]);
            expect(extra[0]).toMatch(/^\/components\/0\/pattern\/helical\/spacing: "spacing" is not a property here/);
        });

        it("should fail a pattern whose computed count or angle cannot be used, saying where", () => {
            // Act
            const noCopies = occt.design.build({ document: ring({ polar: { axis: AROUND_Z, count: "n" } }, { parameters: { n: 0 } }), documents: [post] });
            const noTurn = occt.design.build({ document: ring({ polar: { axis: AROUND_Z, count: 2, angle: "a" } }, { parameters: { a: 0 } }), documents: [post] });

            // Assert
            expect(noCopies.report.map(entry => [entry.id, entry.status])).toEqual([["posts", "failed"]]);
            expect(noCopies.report[0]!.messages[0]).toMatch(/^\/components\/0\/pattern\/polar\/count: /);
            expect(noTurn.report[0]!.messages).toEqual(["/components/0/pattern/polar/angle: the angle is not 0 and at most 360 either way, not 0"]);
        });

        it("should refuse a pattern with both kinds, a count that is not a whole number from 1, a replicate beside it, and a patterned component moved, joined to, replicated onto or published", () => {
            // Arrange
            const drilled: Part = {
                ...plate,
                features: [...plate.features, { id: "holes", type: "hole", body: "plate", on: { of: "plate", role: "end" }, origin: [20, 10, 10], at: [{ id: "left", x: -10, y: 0 }, { id: "right", x: 10, y: 0 }], diameter: 4 }],
                parts: [{ ...plate.parts![0]!, connectors: [...plate.parts![0]!.connectors!, { id: "bolt", on: { of: "plate", role: "end" }, axis: { of: "holes", role: "wall" } }] }],
            };
            const issuesOf = (document: Assembly): string[] => occt.design.validate({ document, documents: [drilled, post] }).map(issue => `${issue.path}: ${issue.message}`);
            const polar = { polar: { axis: AROUND_Z, count: 2 } };
            const plateFirst = (extra: Partial<Assembly>): Assembly => ({ ...ring(polar), components: [{ id: "plate", source: { document: PLATE_ID, part: "plate" } }, { id: "posts", source: { document: POST_ID, part: "post" }, pattern: polar }], ...extra });

            // Act
            const both = issuesOf(ring(Object.assign({}, polar, { linear: { direction: [1, 0, 0] as [number, number, number], spacing: 5, count: 2 } })));
            const zero = issuesOf(ring({ polar: { axis: AROUND_Z, count: 0 } }));
            const half = issuesOf(ring({ linear: { direction: [1, 0, 0], spacing: 5, count: 2.5 } }));
            const replicated = issuesOf({ ...plateFirst({}), components: [{ id: "plate", source: { document: PLATE_ID, part: "plate" } }, { id: "posts", source: { document: POST_ID, part: "post" }, pattern: polar, replicate: { connector: "bottom", to: { component: "plate", connector: "bolt" } } }] });
            const moved = issuesOf(plateFirst({ joints: [{ id: "onPlate", type: "fastened", component: "posts", connector: "bottom", to: { component: "plate", connector: "top" } }] }));
            const joinedTo = issuesOf(plateFirst({ joints: [{ id: "onPost", type: "fastened", component: "plate", connector: "bottom", to: { component: "posts", connector: "top" } }] }));
            const onto = issuesOf({ ...plateFirst({}), components: [{ id: "posts", source: { document: POST_ID, part: "post" }, pattern: polar }, { id: "pins", source: { document: POST_ID, part: "post" }, replicate: { connector: "bottom", to: { component: "posts", connector: "top" } } }] });
            const published = issuesOf(plateFirst({ connectors: [{ id: "tip", component: "posts", connector: "top" }] }));

            // Assert
            expect(both).toEqual(["/components/0/pattern: a pattern is one of { polar }, { helical } or { linear }"]);
            expect(zero).toEqual(["/components/0/pattern/polar/count: a count is a whole number from 1 to 1000, not 0"]);
            expect(half).toEqual(["/components/0/pattern/linear/count: a count is a whole number from 1 to 1000, not 2.5"]);
            expect(replicated).toEqual(["/components/1/pattern: a component is placed by replicate or by a pattern, not both"]);
            expect(moved).toEqual(["/joints/0/component: \"posts\" is patterned, so no joint can move it: place it at a frame, or join the assembly it sits in"]);
            expect(joinedTo).toEqual(["/joints/0/to/component: \"posts\" is patterned, so it has no one place to be joined to"]);
            expect(onto).toEqual(["/components/1/replicate/to/component: \"posts\" is patterned: replicate onto a component placed once"]);
            expect(published).toEqual(["/connectors/0/component: \"posts\" is patterned, so it has no one connector to publish"]);
        });
    });

    describe("scripts in the documents it places", () => {
        const LUGGED_ID = "88888888-8888-4888-8888-888888888888";
        const LUG_CODE = "return occt.shapes.solid.createBox(inputs);";
        const assets = { lugScript: LUG_CODE };
        const lugged: Part = {
            schemaVersion: 1,
            id: LUGGED_ID,
            parameters: { revision: { type: "text", value: "A" } },
            assets: [{ id: "lugScript", uri: "lug.js", sha256: sha256(new TextEncoder().encode(LUG_CODE)) }],
            features: [
                square("base", 40, 20),
                { id: "plate", type: "extrude", profile: "base", distance: 10 },
                { id: "lug", type: "script", script: "lugScript", params: { plate: { body: "plate" }, list: [{ body: "plate" }] } },
            ],
            parts: [{ id: "plate", body: "plate", properties: { revision: "{revision}" } }, { id: "lug", body: "lug" }],
        };
        const placing = (...components: Models.OCCT.DesignComponent[]): Assembly => ({ schemaVersion: 1, kind: "assembly", components });
        const keptAfter = <T>(act: () => T): { answer: T; kept: string[] } => {
            const opened = openWindow();
            let answer: T;
            try {
                answer = act();
                handlesIn(answer).forEach(handle => { handle.delete(); });
            } finally {
                opened.close();
            }
            releaseDesignCaches(occt);
            return { answer, kept: namesOf(opened.made().filter(handle => !handle.isDeleted())) };
        };

        beforeEach(() => {
            releaseDesignCaches(occt);
        });

        it("should hand back the script a placed document waits for, under the document's position, and place the part its outcome makes on the next build", () => {
            // Arrange
            const document = placing({ id: "plate", source: { document: LUGGED_ID, part: "plate" } }, { id: "lug", source: { document: LUGGED_ID, part: "lug" } });
            const documents = [plate, lugged];
            const first = occt.design.build({ document, documents, assets });
            const box = occt.shapes.solid.createBox({ width: 6, length: 6, height: 6, center: [0, 0, 3] });
            const outcomes = (first.pending ?? []).map(waiting => ({ hash: waiting.hash, shape: box }));

            // Act
            const second = occt.design.build({ document, documents, assets, outcomes });

            // Assert
            expect(first.pending?.map(waiting => [waiting.id, waiting.path, waiting.script, Object.keys(waiting.inputs)])).toEqual([["lug", "/documents/1/features/2", "lugScript", ["plate", "list"]]]);
            expect(first.report.map(entry => [entry.id, entry.status, entry.messages])).toEqual([["plate", "ok", []], ["lug", "pending", ["/components/1/source/part: the part \"lug\" waits for the outcome of a script: \"lug\" at /documents/1/features/2"]]]);
            expect(second.pending).toBeUndefined();
            expect(second.report.map(entry => [entry.id, entry.status])).toEqual([["plate", "ok"], ["lug", "ok"]]);
            expect(occt.shapes.solid.getSolidVolume({ shape: second.parts.find(part => part.id.startsWith("lug-"))!.shape })).toBeCloseTo(216, 6);
            [first, second, box].forEach(made => handlesIn(made).forEach(handle => { handle.delete(); }));
        });

        it("should skip a component joined to one whose part waits for a script, saying it waits, and report the part's own failure as a failure", () => {
            // Arrange
            const joinable: Part = {
                ...lugged,
                parts: [
                    { id: "plate", body: "plate", connectors: [{ id: "bottom", on: { of: "plate", role: "start" } }] },
                    { id: "lug", body: "lug", connectors: [{ id: "top", on: { of: "lug", role: "top" } }] },
                    { id: "missing", body: "missing" },
                ],
                features: [
                    ...lugged.features,
                    { id: "missing", type: "extrude", profile: "base", distance: 1 },
                    { id: "bevel", type: "chamfer", body: "missing", distance: 0.2, edges: { between: [{ of: "missing", role: "rim" }, { of: "missing", role: "side" }], count: 4 } },
                ],
            };
            const document: Assembly = {
                ...placing({ id: "cap", source: { document: LUGGED_ID, part: "plate" } }, { id: "lug", source: { document: LUGGED_ID, part: "lug" } }, { id: "lost", source: { document: LUGGED_ID, part: "missing" } }),
                joints: [{ id: "capOnLug", type: "fastened", component: "cap", connector: "bottom", to: { component: "lug", connector: "top" } }],
            };

            // Act
            const { answer, kept } = keptAfter(() => occt.design.build({ document, documents: [joinable], assets }));

            // Assert
            expect(answer.report.map(entry => [entry.id, entry.status, entry.messages])).toEqual([
                ["lug", "pending", ["/components/1/source/part: the part \"lug\" waits for the outcome of a script: \"lug\" at /documents/0/features/2"]],
                ["cap", "skipped", ["the component \"lug\" waits for a script"]],
                ["lost", "failed", [expect.stringMatching(/^\/components\/2\/source\/part: the part "missing" was not built: feature "bevel" failed: /)]],
            ]);
            expect([answer.pending?.map(waiting => waiting.path), kept]).toEqual([["/documents/0/features/2"], []]);
        });

        describe("a sub-assembly whose part waits for a script", () => {
            const SUB_ID = "77777777-7777-4777-8777-777777777777";
            const connected: Part = {
                ...lugged,
                parts: [
                    { id: "plate", body: "plate", connectors: [{ id: "bottom", on: { of: "plate", role: "start" } }] },
                    { id: "lug", body: "lug", connectors: [{ id: "top", on: { of: "lug", role: "top" } }] },
                ],
            };
            const sub: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                id: SUB_ID,
                components: [{ id: "plate", source: { document: LUGGED_ID, part: "plate" } }, { id: "lug", source: { document: LUGGED_ID, part: "lug" } }],
                connectors: [{ id: "tip", component: "lug", connector: "top" }, { id: "foot", component: "plate", connector: "bottom" }],
            };
            const reportOf = (built: Models.OCCT.DesignBuildResult<TopoDS_Shape>): [string, string, string[]][] => built.report.map(entry => [entry.id, entry.status, entry.messages]);
            const lugWaits = "/components/1/source/part: the part \"lug\" waits for the outcome of a script: \"lug\" at /documents/0/features/2";

            it("should skip a component joined to the connector the sub-assembly publishes from that part, saying it waits, as one joined to the part itself is", () => {
                // Arrange
                const document: Assembly = {
                    ...placing({ id: "sub", source: { document: SUB_ID } }, { id: "cap", source: { document: LUGGED_ID, part: "plate" } }),
                    joints: [{ id: "capOnTip", type: "fastened", component: "cap", connector: "bottom", to: { component: "sub", connector: "tip" } }],
                };

                // Act
                const { answer, kept } = keptAfter(() => occt.design.build({ document, documents: [connected, sub], assets }));

                // Assert
                expect(reportOf(answer)).toEqual([
                    ["sub/plate", "ok", []],
                    ["sub/lug", "pending", [lugWaits]],
                    ["sub", "ok", []],
                    ["cap", "skipped", ["the connector \"tip\" of \"sub\" waits for a script"]],
                ]);
                expect([answer.pending?.map(waiting => waiting.path), kept]).toEqual([["/documents/0/features/2"], []]);
            });

            it("should report the sub-assembly pending when it is joined by that connector, skipping what is inside it and what is joined to it as waiting", () => {
                // Arrange
                const document: Assembly = {
                    ...placing({ id: "base", source: { document: LUGGED_ID, part: "plate" } }, { id: "sub", source: { document: SUB_ID } }, { id: "cap", source: { document: LUGGED_ID, part: "plate" } }),
                    joints: [
                        { id: "subOnBase", type: "fastened", component: "sub", connector: "tip", to: { component: "base", connector: "bottom" } },
                        { id: "capOnSub", type: "fastened", component: "cap", connector: "bottom", to: { component: "sub", connector: "foot" } },
                    ],
                };

                // Act
                const { answer, kept } = keptAfter(() => occt.design.build({ document, documents: [connected, sub], assets }));

                // Assert
                expect(reportOf(answer)).toEqual([
                    ["base", "ok", []],
                    ["sub/plate", "skipped", ["the assembly \"sub\" waits for a script"]],
                    ["sub/lug", "pending", [lugWaits]],
                    ["sub", "pending", ["/joints/0/connector: the connector \"tip\" waits for a script"]],
                    ["cap", "skipped", ["the component \"sub\" waits for a script"]],
                ]);
                expect([answer.pending?.map(waiting => waiting.path), kept]).toEqual([["/documents/0/features/2"], []]);
            });
        });

        it("should list a script once when two builds of a placed document wait for the same outcome, keeping none of the shapes either was given", () => {
            // Arrange
            const document = placing(
                { id: "first", source: { document: LUGGED_ID, part: "plate", parameters: { revision: "A" } } },
                { id: "second", source: { document: LUGGED_ID, part: "plate", parameters: { revision: "B" } } },
            );

            // Act
            const { answer, kept } = keptAfter(() => occt.design.build({ document, documents: [lugged], assets }));

            // Assert
            expect(answer.parts.map(part => part.properties["revision"])).toEqual(["A", "B"]);
            expect([answer.pending?.map(waiting => waiting.path), kept]).toEqual([["/documents/0/features/2"], []]);
        });

        it("should free the shapes the scripts of the placed documents were given when placing a component throws", () => {
            // Arrange
            const document = placing({ id: "plates", source: { document: LUGGED_ID, part: "plate" }, pattern: { linear: { direction: [1, 0, 0], spacing: 50, count: 2 } } });
            const products = vi.spyOn(occt.transforms, "multiplyTransforms").mockImplementation(() => { throw new Error("no product"); });

            // Act
            const { answer, kept } = keptAfter(() => {
                try {
                    return occt.design.build({ document, documents: [lugged], assets });
                } catch (error) {
                    return error instanceof Error ? error.message : "not an error";
                } finally {
                    products.mockRestore();
                }
            });

            // Assert
            expect(answer).toBe("no product");
            expect(kept).toEqual([]);
        });
    });

    describe("building", () => {
        it("should hand a trap in a placed document's feature on, tagged with the feature's path under the document's position, asking the trapped kernel to free nothing, not even the parts built before it", () => {
            // Arrange
            const ROUNDED_ID = "99999999-9999-4999-8999-999999999999";
            const rounded: Part = {
                schemaVersion: 1,
                id: ROUNDED_ID,
                features: [
                    square("base", 10, 10),
                    { id: "block", type: "extrude", profile: "base", distance: 5 },
                    { id: "round", type: "fillet", body: "block", radius: 1, edges: { between: [{ of: "block", role: "end" }, { of: "block", role: "side" }], count: 4 } },
                ],
                parts: [{ id: "block", body: "block" }],
            };
            const document: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "plate", source: { document: PLATE_ID, part: "plate" } }, { id: "block", source: { document: ROUNDED_ID, part: "block" } }] };
            const trap = new WebAssembly.RuntimeError("unreachable");
            const shapes: unknown = Reflect.get(kernel.TopoDS_Shape, "prototype");
            const prototype = shapes as { delete: () => void };
            const deleteShape = prototype.delete;
            const sprung: boolean[] = [];
            const deletes = vi.spyOn(prototype, "delete").mockImplementation(function (this: unknown): void {
                if (sprung.length > 0) {
                    throw new WebAssembly.RuntimeError("a shape deleted after the trap");
                }
                Reflect.apply(deleteShape, this, []);
            });
            const rounding = vi.spyOn(occt.fillets, "filletEdgesWithHistory").mockImplementation(() => {
                sprung.push(true);
                throw trap;
            });
            const opened = openWindow();

            // Act
            let thrown: unknown;
            try {
                occt.design.build({ document, documents: [plate, rounded] });
            } catch (error) {
                thrown = error;
            } finally {
                opened.close();
                deletes.mockRestore();
                rounding.mockRestore();
            }
            opened.made().filter(handle => !handle.isDeleted()).forEach(handle => { handle.delete(); });
            releaseDesignCaches(occt);

            // Assert
            expect(thrown).toBe(trap);
            expect([Reflect.get(trap, "code"), Reflect.get(trap, "details")]).toEqual(["occt.design.crashed", { feature: "round", path: "/documents/1/features/2" }]);
        });

        it("should join posts by their connectors, build each part once per parameter set, and count them in the bill of materials", () => {
            // Act
            const built = occt.design.build({ document: pair, documents: [plate, post] });

            // Assert
            expect(built.report.map(entry => [entry.id, entry.status])).toEqual([["plate", "ok"], ["middle", "ok"], ["corner", "ok"], ["stacked", "ok"]]);
            expect(built.parts.map(part => [part.id, part.name, part.document, part.parameters])).toEqual([
                [PLATE, "Plate", PLATE_ID, {}],
                [POST_6, "Post", POST_ID, { height: 6, size: 4 }],
                [POST_9, "Post", POST_ID, { height: 9, size: 4 }],
            ]);
            expect(placedBox(built, "middle")).toEqual({ min: [18, 8, 10], max: [22, 12, 16] });
            expect(placedBox(built, "stacked")).toEqual({ min: [18, 8, 17], max: [22, 12, 23] });
            const corner = placedBox(built, "corner");
            expect(corner.min[2]).toBeCloseTo(10, 6);
            expect(corner.max[2]).toBeCloseTo(19, 6);
            expect(corner.max[0]! - corner.min[0]!).toBeCloseTo(4 * Math.SQRT2, 6);
            expect(built.bom).toEqual([
                { part: PLATE, name: "Plate", quantity: 1, properties: { partNumber: "PL-40" } },
                { part: POST_6, name: "Post", quantity: 2, properties: { partNumber: "PO-6" } },
                { part: POST_9, name: "Post", quantity: 1, properties: { partNumber: "PO-9" } },
            ]);
            expect(built.components!.find(entry => entry.path === "corner")!.properties).toEqual({ position: "C9" });
            expect(built.components!.find(entry => entry.path === "middle")!.name).toBe("Middle post");
        });

        it("should report the units and up axis of the document built, millimetres and y when it leaves them out", () => {
            // Act
            const plain = occt.design.build({ document: pair, documents: [plate, post] });
            const stated = occt.design.build({ document: { ...pair, units: { length: "in" }, up: "z" }, documents: [{ ...plate, units: { length: "in" } }, { ...post, units: { length: "in" } }] });

            // Assert
            expect([plain.units, plain.up]).toEqual([{ length: "mm", angle: "deg" }, "y"]);
            expect([stated.units, stated.up]).toEqual([{ length: "in", angle: "deg" }, "z"]);
        });

        it("should name each item by its part and a key over the declared values it reads, whatever the order of the components, the configuration that set them or the edits outside them", () => {
            // Arrange
            const reordered: Assembly = { ...pair, components: [pair.components[3]!, pair.components[2]!, pair.components[0]!, pair.components[1]!] };
            const explicit: Assembly = { ...pair, components: pair.components.map(component => component.id === "middle" ? { ...component, source: { ...component.source, parameters: { height: 6 } } } : component) };
            const renamed: Part = { ...post, meta: { name: "Renamed post" }, parameters: { ...post.parameters, unused: 1 } };
            const short: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "a", source: { document: POST_ID, part: "post", configuration: "short" } }, { id: "b", source: { document: POST_ID, part: "post", parameters: { height: 3 } } }] };
            const unread: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "a", source: { document: POST_ID, part: "post", parameters: { unused: 1 } } }, { id: "b", source: { document: POST_ID, part: "post", parameters: { unused: 2 } } }] };
            const idsOf = (built: Models.OCCT.DesignBuildResult<TopoDS_Shape>): Record<string, string | undefined> => Object.fromEntries(built.components!.map(component => [component.path, component.part]));

            // Act
            const built = occt.design.build({ document: pair, documents: [plate, post] });
            const again = occt.design.build({ document: reordered, documents: [plate, post] });
            const same = occt.design.build({ document: explicit, documents: [plate, post] });
            const edited = occt.design.build({ document: pair, documents: [plate, renamed] });
            const configured = occt.design.build({ document: short, documents: [post] });
            const unreadValues = occt.design.build({ document: unread, documents: [renamed] });

            // Assert
            expect(idsOf(built)).toEqual({ plate: PLATE, middle: POST_6, corner: POST_9, stacked: POST_6 });
            expect(idsOf(again)).toEqual(idsOf(built));
            expect(idsOf(same)).toEqual(idsOf(built));
            expect(same.bom!.map(line => line.quantity)).toEqual([1, 2, 1]);
            expect(idsOf(edited)).toEqual(idsOf(built));
            expect(configured.parts.map(part => [part.name, part.parameters])).toEqual([["Post", { height: 3, size: 4 }]]);
            expect(configured.bom!.map(line => line.quantity)).toEqual([2]);
            expect(unreadValues.parts.map(part => part.id)).toEqual([POST_6]);
        });

        it("should build two revisions of one document placed together as two parts, each named by its version", () => {
            // Arrange
            const thicker: Part = { ...plate, features: [plate.features[0]!, { id: "plate", type: "extrude", profile: "base", distance: 12 }] };
            const both: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "old", source: { document: PLATE_ID, part: "plate", version: occt.design.versionOf({ document: plate }) } }, { id: "new", source: { document: PLATE_ID, part: "plate", version: occt.design.versionOf({ document: thicker }) } }] };

            // Act
            const built = occt.design.build({ document: both, documents: [plate, thicker] });

            // Assert
            expect(built.parts.map(part => part.id)).toEqual([`${PLATE}-${occt.design.versionOf({ document: plate }).slice(0, 8)}`, `${PLATE}-${occt.design.versionOf({ document: thicker }).slice(0, 8)}`]);
            expect(placedBox(built, "old").max[2]).toBe(10);
            expect(placedBox(built, "new").max[2]).toBe(12);
            expect(built.bom!.map(line => line.quantity)).toEqual([1, 1]);
        });

        it("should key an item by values written as constant expressions and by values only its connectors read, and not by a name that only looks like one", () => {
            // Arrange
            const configured: Part = { ...post, configurations: [{ id: "short", values: { height: "3" } }, { id: "tall", values: { height: "2 * 5" } }] };
            const railed: Part = { ...post, parameters: { ...post.parameters, pos: 0 }, parts: [{ ...post.parts![0]!, connectors: [{ id: "slot", on: { of: "post", role: "end" }, origin: ["pos", 0, 0] }] }] };
            const named: Part = { ...post, parameters: { ...post.parameters, extrude: 1 } };

            // Act
            const keyOf = (document: Part, parameters: Record<string, number> = {}, configuration?: string): string => occt.design.build({ document, parameters, ...(configuration === undefined ? {} : { configuration }) }).parts[0]!.itemKey;
            const short = occt.design.build({ document: configured, configuration: "short" }).parts[0]!;
            const tall = occt.design.build({ document: configured, configuration: "tall" }).parts[0]!;

            // Assert
            expect([short.parameters, tall.parameters]).toEqual([{ height: 3, size: 4 }, { height: 10, size: 4 }]);
            expect(short.itemKey).not.toBe(tall.itemKey);
            expect(keyOf(railed, { pos: 10 })).not.toBe(keyOf(railed, { pos: 50 }));
            expect(keyOf(named, { extrude: 1 })).toBe(keyOf(named, { extrude: 2 }));
        });

        it.each(["features", "description"])("should list two parts apart in the bill of materials when only their property %s tells them apart", property => {
            // Arrange
            const drilled: Part = { ...plate, parameters: { count: 3 }, parts: [{ ...plate.parts![0]!, properties: { [property]: "{count} holes" } }] };
            const both: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "a", source: { document: PLATE_ID, part: "plate" } }, { id: "b", source: { document: PLATE_ID, part: "plate", parameters: { count: 5 } } }] };

            // Act
            const built = occt.design.build({ document: both, documents: [drilled] });

            // Assert
            expect(built.bom!.map(line => [line.quantity, line.properties])).toEqual([[1, { [property]: "3 holes" }], [1, { [property]: "5 holes" }]]);
        });

        it("should give a part a build key that tells revisions apart where the item key does not", () => {
            // Arrange
            const revised: Part = { ...post, features: [post.features[0]!, { id: "post", type: "extrude", profile: "base", distance: "height + 1" }] };

            // Act
            const first = occt.design.build({ document: post }).parts[0]!;
            const second = occt.design.build({ document: revised }).parts[0]!;

            // Assert
            expect(second.itemKey).toBe(first.itemKey);
            expect(second.buildKey).not.toBe(first.buildKey);
            expect(second.shapeHash).not.toBe(first.shapeHash);
        });

        it("should report two different parts that share a part number, so its template tells them apart", () => {
            // Arrange
            const numbered: Part = { ...post, parts: [{ ...post.parts![0]!, properties: { partNumber: "PO" } }] };
            const both: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "a", source: { document: POST_ID, part: "post" } }, { id: "b", source: { document: POST_ID, part: "post", parameters: { height: 9 } } }] };

            // Act
            const built = occt.design.build({ document: both, documents: [numbered] });

            // Assert
            expect(built.issues).toEqual([{ path: "/components/1/source/part", message: `"${POST_9}" and "${POST_6}" are different parts with the part number "PO": its template needs the values that tell them apart` }]);
        });

        it("should move a component by the values its joint lets move, within the joint's limits, and report each joint with its axis in world coordinates", () => {
            // Arrange
            const moving: Assembly = {
                ...pair,
                parameters: { tall: 9, capped: true, turn: 90, lift: 3 },
                joints: pair.joints!.map(joint => joint.id === "cornerOnPlate" ? { ...joint, angle: "turn" } : joint.id === "stackedOnMiddle" ? { ...joint, offset: "lift" } : joint),
            };
            const rounded = (values: number[]): number[] => values.map(value => Number(value.toFixed(6)) + 0);

            // Act
            const built = occt.design.build({ document: moving, documents: [plate, post] });
            const tooFar = occt.design.build({ document: moving, documents: [plate, post], parameters: { turn: 120 } });
            const tooHigh = occt.design.build({ document: moving, documents: [plate, post], parameters: { lift: 6 } });

            // Assert
            expect(built.joints!.map(joint => [joint.path, joint.type, joint.component, joint.to, joint.angle, joint.offset, joint.limits])).toEqual([
                ["middleOnPlate", "fastened", "middle", "plate", 0, 0, {}],
                ["cornerOnPlate", "revolute", "corner", "plate", 90, 0, { angle: [0, 90] }],
                ["stackedOnMiddle", "slider", "stacked", "middle", 0, 3, { offset: [0, 5] }],
            ]);
            expect(rounded(built.joints![2]!.frame.origin)).toEqual([20, 10, 16]);
            expect(rounded(built.joints![2]!.frame.normal)).toEqual([0, 0, 1]);
            expect(placedBox(built, "stacked")).toEqual({ min: [18, 8, 19], max: [22, 12, 25] });
            expect(placedBox(built, "corner")).toEqual({ min: [3, 3, 10], max: [7, 7, 19] });
            expect(tooFar.report.find(entry => entry.id === "corner")).toMatchObject({ status: "failed", messages: ["/joints/1/angle: 120 is outside the joint's limits, 0 to 90"] });
            expect(tooHigh.report.find(entry => entry.id === "stacked")).toMatchObject({ status: "failed", messages: ["/joints/2/offset: 6 is outside the joint's limits, 0 to 5"] });
        });

        it("should skip the components joined to one whose joint was refused, and those joined to them, saying why", () => {
            // Arrange
            const chained: Assembly = {
                ...pair,
                parameters: { ...pair.parameters, turn: 120 },
                components: [...pair.components, { id: "topper", source: { document: POST_ID, part: "post" } }, { id: "flag", source: { document: POST_ID, part: "post" } }],
                joints: [
                    ...pair.joints!.map(joint => joint.id === "cornerOnPlate" ? { ...joint, angle: "turn" } : joint),
                    { id: "topperOnCorner", type: "fastened", component: "topper", connector: "bottom", to: { component: "corner", connector: "top" } },
                    { id: "flagOnTopper", type: "fastened", component: "flag", connector: "bottom", to: { component: "topper", connector: "top" } },
                ],
            };

            // Act
            const built = occt.design.build({ document: chained, documents: [plate, post] });

            // Assert
            expect(built.report.map(entry => [entry.id, entry.status, entry.messages])).toEqual([
                ["plate", "ok", []],
                ["middle", "ok", []],
                ["corner", "failed", ["/joints/1/angle: 120 is outside the joint's limits, 0 to 90"]],
                ["stacked", "ok", []],
                ["topper", "skipped", ["the component \"corner\" failed earlier"]],
                ["flag", "skipped", ["the component \"topper\" failed earlier"]],
            ]);
            expect(built.components!.map(component => component.path)).toEqual(["plate", "middle", "stacked"]);
        });

        it("should refuse limits whose expressions put the least above the most", () => {
            // Arrange
            const crossed: Assembly = {
                ...pair,
                parameters: { tall: 9, capped: true, low: 10, high: 0 },
                joints: pair.joints!.map(joint => joint.id === "cornerOnPlate" ? { ...joint, angle: 5, limits: { angle: ["low", "high"] } } : joint),
            };

            // Act
            const built = occt.design.build({ document: crossed, documents: [plate, post] });

            // Assert
            expect(built.report.find(entry => entry.id === "corner")).toMatchObject({ status: "failed", messages: ["/joints/1/limits/angle: the least, 10, is more than the most, 0"] });
        });

        it("should turn and slide a cylindrical joint at once", () => {
            // Arrange
            const twisting: Assembly = {
                ...pair,
                joints: pair.joints!.map(joint => joint.id === "stackedOnMiddle" ? { ...joint, type: "cylindrical", angle: 30, offset: 2, limits: { angle: [-45, 45], offset: [0, 5] } } : joint),
            };

            // Act
            const built = occt.design.build({ document: twisting, documents: [plate, post] });

            // Assert
            const stacked = placedBox(built, "stacked");
            expect(stacked.min[2]).toBeCloseTo(18, 6);
            expect(stacked.max[2]).toBeCloseTo(24, 6);
            expect(stacked.max[0]! - stacked.min[0]!).toBeCloseTo(4 * (Math.cos(Math.PI / 6) + Math.sin(Math.PI / 6)), 6);
            expect(built.joints![2]).toMatchObject({ type: "cylindrical", angle: 30, offset: 2, limits: { angle: [-45, 45], offset: [0, 5] } });
        });

        it("should name a sub-assembly's joints below it and give their axes where the sub-assembly is placed", () => {
            // Arrange
            const rig: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                id: RIG_ID,
                components: [{ id: "right", source: { document: PAIR_ID }, at: { origin: [100, 0, 0], normal: [0, 0, 1], direction: [0, 1, 0] } }],
            };
            const rounded = (values: number[]): number[] => values.map(value => Number(value.toFixed(6)) + 0);

            // Act
            const built = occt.design.build({ document: rig, documents: [plate, post, pair] });

            // Assert
            expect(built.joints!.map(joint => [joint.path, joint.component, joint.to])).toEqual([
                ["right/middleOnPlate", "right/middle", "right/plate"],
                ["right/cornerOnPlate", "right/corner", "right/plate"],
                ["right/stackedOnMiddle", "right/stacked", "right/middle"],
            ]);
            expect(rounded(built.joints![2]!.frame.origin)).toEqual([90, 20, 16]);
            expect(rounded(built.joints![2]!.frame.direction)).toEqual(rounded([...built.joints![0]!.frame.direction]));
        });

        it("should hand back the structure the assembly builders take, so the assembly exports to STEP with one product per part", () => {
            // Arrange
            const built = occt.design.build({ document: pair, documents: [plate, post] });

            // Act
            const document = occt.assembly.manager.buildAssemblyDocument({ structure: built.structure! });
            const parts = occt.assembly.query.getDocumentParts({ document });
            const step = occt.assembly.manager.exportDocumentToStep({ document, fileName: "pair.step", author: "", organization: "", compress: false, tryDownload: false });
            const reread = occt.io.loadSTEPorIGES({ filetext: new TextDecoder().decode(step), fileName: "pair.step", adjustZtoY: false })!;

            // Assert
            expect(built.structure!.parts.map(part => [part.id, part.name])).toEqual([[PLATE, "Plate"], [POST_6, "Post"], [POST_9, "Post"]]);
            expect(built.structure!.parts[0]!.colorRgba).toEqual({ r: 0x33 / 255, g: 0x66 / 255, b: 0x99 / 255, a: 1 });
            expect(built.structure!.nodes.map(node => [node.id, node.type, node.parentId, node.partId])).toEqual([["/", "assembly", undefined, undefined], ["plate", "instance", "/", PLATE], ["middle", "instance", "/", POST_6], ["corner", "instance", "/", POST_9], ["stacked", "instance", "/", POST_6]]);
            expect(parts.length).toBeGreaterThanOrEqual(3);
            expect(occt.shapes.solid.getSolids({ shape: reread })).toHaveLength(4);
        });

        it("should hand the colours of listed faces and edges to the structure, leaving out those that repeat the part's", () => {
            // Arrange
            const topEdges: Models.OCCT.DesignEdgeReference = { between: [{ of: "plate", role: "end" }, { of: "plate", role: "side" }], count: 4 };
            const bottomEdges: Models.OCCT.DesignEdgeReference = { between: [{ of: "plate", role: "start" }, { of: "plate", role: "side" }], count: 4 };
            const coloured = colouredPlate([
                { faces: { of: "plate", role: "end" }, color: "#ff0000" },
                { faces: { of: "plate", role: "start" }, color: "#336699" },
                { faces: { of: "plate", role: "start" }, opacity: 0.5 },
            ], [{ edges: topEdges, color: "#00ff00" }, { edges: bottomEdges }]);

            // Act
            const built = occt.design.build({ document: onePlate, documents: [coloured] });

            // Assert
            const part = built.parts[0]!;
            const [top, bottom] = part.appearance!.faces.map(entry => entry.indexes);
            expect(built.structure!.parts[0]).toEqual(expect.objectContaining({
                colorRgba: { r: 0x33 / 255, g: 0x66 / 255, b: 0x99 / 255, a: 1 },
                edgeColorRgba: { r: 0x11 / 255, g: 0x11 / 255, b: 0x11 / 255, a: 1 },
                faceColors: [{ indexes: top, colorRgba: { r: 1, g: 0, b: 0, a: 1 } }, { indexes: bottom, colorRgba: { r: 0x33 / 255, g: 0x66 / 255, b: 0x99 / 255, a: 0.5 } }],
                edgeColors: [{ indexes: part.appearance!.edges![0]!.indexes, colorRgba: { r: 0, g: 1, b: 0, a: 1 } }],
            }));
            expect(part.appearance!.edges![0]!.indexes).toHaveLength(4);
        });

        it("should hand a part's finish and its faces' to the structure, the emission capped at 1", () => {
            // Arrange
            const finished: Part = {
                ...plate,
                parts: [{ id: "plate", name: "Plate", body: "plate", appearance: {
                    color: "#336699", metallic: 0.3, roughness: 0.6, emissive: "#ff8000", emissiveStrength: 2,
                    faces: [{ faces: { of: "plate", role: "end" }, metallic: 0.9 }, { faces: { of: "plate", role: "start" }, color: "#336699" }],
                } }],
            };

            // Act
            const built = occt.design.build({ document: onePlate, documents: [finished] });

            // Assert
            const top = built.parts[0]!.appearance!.faces[0]!.indexes;
            const glow = { r: 1, g: 0x80 / 255, b: 0 };
            expect(built.structure!.parts[0]).toEqual(expect.objectContaining({
                colorRgba: { r: 0x33 / 255, g: 0x66 / 255, b: 0x99 / 255, a: 1 },
                metallic: 0.3,
                roughness: 0.6,
                emissiveRgb: glow,
                faceColors: [{ indexes: top, colorRgba: { r: 0x33 / 255, g: 0x66 / 255, b: 0x99 / 255, a: 1 }, metallic: 0.9, roughness: 0.6, emissiveRgb: glow }],
            }));
        });

        it("should hand a face that wears its own material that material's look alone, none of the part's finish", () => {
            // Arrange
            const painted: Part = {
                ...plate,
                materials: [{ id: "paint", appearance: { color: "#ff0000" } }],
                parts: [{ id: "plate", name: "Plate", body: "plate", appearance: { color: "#336699", metallic: 0.3, roughness: 0.6, faces: [{ faces: { of: "plate", role: "end" }, material: "paint" }] } }],
            };

            // Act
            const built = occt.design.build({ document: onePlate, documents: [painted] });

            // Assert
            const top = built.parts[0]!.appearance!.faces[0]!.indexes;
            expect(built.structure!.parts[0]).toEqual(expect.objectContaining({ faceColors: [{ indexes: top, colorRgba: { r: 1, g: 0, b: 0, a: 1 } }] }));
        });

        it("should hand a face whose material gives no colour the default white with that material's finish, not the part's colour", () => {
            // Arrange
            const brushed: Part = {
                ...plate,
                materials: [{ id: "brushed", appearance: { metallic: 0.8 } }],
                parts: [{ id: "plate", name: "Plate", body: "plate", appearance: { color: "#336699", faces: [{ faces: { of: "plate", role: "end" }, material: "brushed" }] } }],
            };

            // Act
            const built = occt.design.build({ document: onePlate, documents: [brushed] });

            // Assert
            const top = built.parts[0]!.appearance!.faces[0]!.indexes;
            expect(built.structure!.parts[0]).toEqual(expect.objectContaining({ faceColors: [{ indexes: top, colorRgba: { r: 1, g: 1, b: 1, a: 1 }, metallic: 0.8 }] }));
        });

        it("should leave a face whose material gives no colour to look like the rest of a part that has no colour either", () => {
            // Arrange
            const brushed: Part = {
                ...plate,
                materials: [{ id: "brushed", appearance: { metallic: 0.8 } }],
                parts: [{ id: "plate", name: "Plate", body: "plate", appearance: { faces: [{ faces: { of: "plate", role: "end" }, material: "brushed" }] } }],
            };

            // Act
            const built = occt.design.build({ document: onePlate, documents: [brushed] });

            // Assert
            expect(Object.keys(built.structure!.parts[0]!).sort()).toEqual(["id", "name", "shape"]);
        });

        it("should leave out the finish of a part that has no colour to carry it", () => {
            // Arrange
            const colourless: Part = { ...plate, parts: [{ id: "plate", name: "Plate", body: "plate", appearance: { metallic: 0.3, faces: [] } }] };

            // Act
            const built = occt.design.build({ document: onePlate, documents: [colourless] });

            // Assert
            expect(Object.keys(built.structure!.parts[0]!).sort()).toEqual(["id", "name", "shape"]);
        });

        it("should carry a part's finish into its glTF material", () => {
            // Arrange
            const finished: Part = { ...plate, parts: [{ id: "plate", name: "Plate", body: "plate", appearance: { color: "#336699", metallic: 0.25, roughness: 0.75, emissive: "#ff8000", emissiveStrength: 0.5, faces: [] } }] };
            const built = occt.design.build({ document: onePlate, documents: [finished] });

            // Act
            const document = occt.assembly.manager.buildAssemblyDocument({ structure: built.structure! });
            const glb = occt.assembly.manager.exportDocumentToGltf({ document, meshDeflection: 0.1, meshAngle: 0.5, internalVerticesMode: false, controlSurfaceDeflection: false, mergeFaces: false, forceUVExport: false, fileName: "plate.glb", tryDownload: false });

            // Assert
            expect(glbMaterials(glb).map(material => rounded({ pbr: material["pbrMetallicRoughness"], emissive: material["emissiveFactor"] }))).toContainEqual({
                pbr: { baseColorFactor: rounded([linear(0x33 / 255), linear(0x66 / 255), linear(0x99 / 255), 1]), metallicFactor: 0.25, roughnessFactor: 0.75 },
                emissive: rounded([0.5, 0.5 * linear(0x80 / 255), 0]),
            });
        });

        it("should keep a variant's id across an edit to its source that keeps its values, with a new shape hash", () => {
            // Arrange
            const thicker: Part = { ...plate, features: [plate.features[0]!, { id: "plate", type: "extrude", profile: "base", distance: 12 }] };

            // Act
            const before = occt.design.build({ document: onePlate, documents: [plate] });
            const after = occt.design.build({ document: onePlate, documents: [thicker] });

            // Assert
            expect(after.parts[0]!.id).toBe(before.parts[0]!.id);
            expect(after.parts[0]!.shapeHash).not.toBe(before.parts[0]!.shapeHash);
        });

        it("should give a part without listed colours or properties none, and no structure keys for them", () => {
            // Arrange
            const bare: Part = { ...post, parts: [{ ...post.parts![0]!, properties: {} }] };

            // Act
            const built = occt.design.build({ document: pair, documents: [plate, bare] });

            // Assert
            expect(Object.keys(built.structure!.parts[0]!).sort()).toEqual(["colorRgba", "id", "name", "properties", "shape"]);
            expect(Object.keys(built.structure!.parts[1]!).sort()).toEqual(["id", "name", "shape"]);
        });

        it("should give the assembly a root in its structure that carries its name and properties, and write them into STEP with the parts'", () => {
            // Arrange
            const numbered: Assembly = { ...pair, meta: { name: "Post pair" }, properties: { partNumber: "PAIR-{tall}", stocked: true } };
            const built = occt.design.build({ document: numbered, documents: [plate, post] });

            // Act
            const document = occt.assembly.manager.buildAssemblyDocument({ structure: built.structure! });
            const step = new TextDecoder().decode(occt.assembly.manager.exportDocumentToStep({ document, fileName: "pair.step", author: "", organization: "", compress: false, tryDownload: false }));

            // Assert
            expect(built.properties).toEqual({ partNumber: "PAIR-9", stocked: true });
            expect(built.structure!.nodes[0]).toEqual({ id: "/", type: "assembly", name: "Post pair", properties: { partNumber: "PAIR-9", stocked: true } });
            expect(built.structure!.parts[0]!.properties).toEqual({ partNumber: "PL-40" });
            expect(step).toMatch(/DESCRIPTIVE_REPRESENTATION_ITEM\('partNumber','PAIR-9'\)/);
            expect(step).toMatch(/DESCRIPTIVE_REPRESENTATION_ITEM\('stocked','true'\)/);
            expect(step).toMatch(/DESCRIPTIVE_REPRESENTATION_ITEM\('partNumber','PL-40'\)/);
            document.delete();
        });

        it("should refuse the reserved property name bomTreatment", () => {
            // Act
            const issues = occt.design.validate({ document: { ...pair, properties: { bomTreatment: "phantom" } }, documents: [plate, post] });

            // Assert
            expect(issues).toEqual([{ path: "/properties/bomTreatment", message: "\"bomTreatment\" is reserved for a later version of the format" }]);
        });

        it("should colour the listed faces in the document, its glTF and the STEP read back", () => {
            // Arrange
            const coloured = colouredPlate([{ faces: { of: "plate", role: "end" }, color: "#ff0000" }], []);
            const built = occt.design.build({ document: onePlate, documents: [coloured] });
            const top = built.parts[0]!.appearance!.faces[0]!.indexes;
            const others = [0, 1, 2, 3, 4, 5].filter(face => !top.includes(face));

            // Act
            const document = occt.assembly.manager.buildAssemblyDocument({ structure: built.structure! });
            const meshed = occt.docToMesh({ document, precision: 0.1, adjustYtoZ: false });
            const step = occt.assembly.manager.exportDocumentToStep({ document, fileName: "plate.step", author: "", organization: "", compress: false, tryDownload: false });
            const reread = occt.assembly.manager.loadStepToDoc({ stepData: step });
            const rereadMeshed = occt.docToMesh({ document: reread, precision: 0.1, adjustYtoZ: false });
            const glb = occt.assembly.manager.exportDocumentToGltf({ document, meshDeflection: 0.1, meshAngle: 0.5, internalVerticesMode: false, controlSurfaceDeflection: false, mergeFaces: false, forceUVExport: false, fileName: "plate.glb", tryDownload: false });

            // Assert
            expect(meshed.colorGroups).toEqual({ "#ff0000ff": top, "#336699ff": others });
            expect(rereadMeshed.colorGroups).toEqual(meshed.colorGroups);
            expect(glbBaseColours(glb)).toContainEqual([1, 0, 0, 1]);
        });

        it("should place sub-assemblies at frames and count their parts through every level", () => {
            // Arrange
            const rig: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                id: RIG_ID,
                components: [
                    { id: "left", source: { document: PAIR_ID, parameters: { tall: 12 } } },
                    { id: "right", source: { document: PAIR_ID }, at: { origin: [100, 0, 0], normal: [0, 0, 1], direction: [0, 1, 0] } },
                ],
            };

            // Act
            const built = occt.design.build({ document: rig, documents: [plate, post, pair] });

            // Assert
            expect(built.components!.map(entry => [entry.path, entry.parent, entry.assembly === true])).toEqual([
                ["left", undefined, true], ["left/plate", "left", false], ["left/middle", "left", false], ["left/corner", "left", false], ["left/stacked", "left", false],
                ["right", undefined, true], ["right/plate", "right", false], ["right/middle", "right", false], ["right/corner", "right", false], ["right/stacked", "right", false],
            ]);
            expect(placedBox(built, "right/plate")).toEqual({ min: [80, 0, 0], max: [100, 40, 10] });
            expect(placedBox(built, "right/middle")).toEqual({ min: [88, 18, 10], max: [92, 22, 16] });
            expect(built.bom!.map(line => [line.part, line.quantity, line.properties["partNumber"]])).toEqual([[PLATE, 2, "PL-40"], [POST_6, 4, "PO-6"], [expect.stringMatching(/^post-[0-9a-f]{16}$/), 1, "PO-12"], [POST_9, 1, "PO-9"]]);
            expect(built.structure!.nodes.filter(node => node.type === "assembly").map(node => node.id)).toEqual(["/", "left", "right"]);
            expect(built.structure!.nodes.find(node => node.id === "right/plate")!.parentId).toBe("right");
        });

        it("should export nested, turned sub-assemblies to STEP with every solid where its world matrix puts it", () => {
            // Arrange
            const rig: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                id: RIG_ID,
                components: [
                    { id: "left", source: { document: PAIR_ID, parameters: { tall: 12 } }, at: { origin: [0, -50, 5], normal: [1, 0, 0], direction: [0, 1, 0] } },
                    { id: "right", source: { document: PAIR_ID }, at: { origin: [100, 0, 0], normal: [0, 0, 1], direction: [0, 1, 0] } },
                ],
            };
            const built = occt.design.build({ document: rig, documents: [plate, post, pair] });
            const text = (box: { min: number[]; max: number[] }): string => [...box.min, ...box.max].map(value => String(Number(value.toFixed(3)))).join(",");
            const expected = built.components!.filter(component => component.part !== undefined).map(component => text(placedBox(built, component.path))).sort();

            // Act
            const document = occt.assembly.manager.buildAssemblyDocument({ structure: built.structure! });
            const step = occt.assembly.manager.exportDocumentToStep({ document, fileName: "rig.step", author: "", organization: "", compress: false, tryDownload: false });
            const reread = occt.io.loadSTEPorIGES({ filetext: new TextDecoder().decode(step), fileName: "rig.step", adjustZtoY: false })!;
            const found = occt.shapes.solid.getSolids({ shape: reread }).map(solid => {
                const box = occt.analysis.measure.tightBoundingBox({ shape: solid });
                return text({ min: box.min, max: box.max });
            }).sort();

            // Assert
            expect(expected).toHaveLength(8);
            expect(found).toEqual(expected);
        });

        it("should leave out a suppressed component and skip what is fastened to it, building the rest", () => {
            // Arrange
            const thin: Assembly = {
                ...pair,
                parameters: { ...pair.parameters, bare: true },
                components: pair.components.map(component => component.id === "middle" ? { ...component, suppressed: "bare" } : component),
            };

            // Act
            const built = occt.design.build({ document: thin, documents: [plate, post] });

            // Assert
            expect(built.report.map(entry => [entry.id, entry.status])).toEqual([["plate", "ok"], ["middle", "suppressed"], ["corner", "ok"], ["stacked", "skipped"]]);
            expect(built.report[3]!.messages).toEqual(["the component \"middle\" was suppressed"]);
            expect(built.bom!.map(line => [line.part, line.quantity, line.properties["partNumber"]])).toEqual([[PLATE, 1, "PL-40"], [POST_9, 1, "PO-9"]]);
        });

        it("should fasten sub-assemblies by the connectors they publish, through every level, and fasten parts to them", () => {
            // Arrange
            const stack: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                id: STACK_ID,
                components: [
                    { id: "lower", source: { document: PAIR_ID } },
                    { id: "upper", source: { document: PAIR_ID } },
                ],
                joints: [{ id: "stacking", type: "fastened", component: "upper", connector: "foot", to: { component: "lower", connector: "peak" } }],
                connectors: [{ id: "summit", component: "upper", connector: "peak" }],
            };
            const tower: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                id: TOWER_ID,
                components: [
                    { id: "base", source: { document: STACK_ID }, at: { origin: [100, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } },
                    { id: "flag", source: { document: POST_ID, part: "post" } },
                ],
                joints: [{ id: "flagOnTop", type: "fastened", component: "flag", connector: "bottom", to: { component: "base", connector: "summit" } }],
            };

            // Act
            const built = occt.design.build({ document: tower, documents: [plate, post, pair, stack] });

            // Assert
            expect(built.report.filter(entry => entry.status !== "ok")).toEqual([]);
            expect(placedBox(built, "base/lower/plate")).toEqual({ min: [100, 0, 0], max: [140, 20, 10] });
            expect(placedBox(built, "base/upper/plate")).toEqual({ min: [100, 0, 23], max: [140, 20, 33] });
            expect(placedBox(built, "base/upper/middle")).toEqual({ min: [118, 8, 33], max: [122, 12, 39] });
            expect(placedBox(built, "flag")).toEqual({ min: [118, 8, 46], max: [122, 12, 52] });
            expect(built.bom!.map(line => [line.part, line.quantity])).toEqual([[PLATE, 2], [POST_6, 5], [POST_9, 2]]);
        });

        it("should leave out a sub-assembly that cannot be placed with everything inside it, and the parts only it used", () => {
            // Arrange
            const uncapped: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                id: STACK_ID,
                components: [
                    { id: "lower", source: { document: PAIR_ID } },
                    { id: "upper", source: { document: PAIR_ID, parameters: { capped: false, tall: 12 } } },
                ],
                joints: [{ id: "stacking", type: "fastened", component: "upper", connector: "peak", to: { component: "lower", connector: "peak" } }],
            };
            const missingTarget: Assembly = { ...uncapped, parameters: { bare: true }, components: [{ ...uncapped.components[0]!, suppressed: "bare" }, { ...uncapped.components[1]!, source: { document: PAIR_ID } }] };

            // Act
            const built = occt.design.build({ document: uncapped, documents: [plate, post, pair] });
            const early = occt.design.build({ document: missingTarget, documents: [plate, post, pair] });

            // Assert
            expect(built.report.find(entry => entry.id === "upper")).toMatchObject({ status: "failed", messages: ["/joints/0/connector: the connector \"peak\" was not placed in this build"] });
            expect(built.report.filter(entry => entry.id.startsWith("upper/")).map(entry => [entry.id, entry.status, entry.messages.at(-1)])).toEqual([
                ["upper/plate", "skipped", "the assembly \"upper\" failed"],
                ["upper/middle", "skipped", "the assembly \"upper\" failed"],
                ["upper/corner", "skipped", "the assembly \"upper\" failed"],
                ["upper/stacked", "suppressed", undefined],
            ]);
            expect(built.components!.map(component => component.path)).toEqual(["lower", "lower/plate", "lower/middle", "lower/corner", "lower/stacked"]);
            expect(built.parts.map(part => part.id)).toEqual([PLATE, POST_6, POST_9]);
            expect(built.structure!.parts.map(part => part.id)).toEqual([PLATE, POST_6, POST_9]);
            expect(early.report.map(entry => [entry.id, entry.status])).toEqual([["lower", "suppressed"], ["upper", "skipped"]]);
            expect(early.report[1]!.messages).toEqual(["the component \"lower\" was suppressed"]);
            expect(early.components).toEqual([]);
            expect(early.parts).toEqual([]);
        });

        it("should fail a component whose source refuses its values or whose frame has no direction across its normal, saying where, and pass on its source's problems", () => {
            // Arrange
            const TWIN_ID = "77777777-7777-4777-8777-777777777777";
            const twin: Part = {
                schemaVersion: 1,
                id: TWIN_ID,
                features: [
                    square("base", 10, 10),
                    { id: "block", type: "extrude", profile: "base", distance: 5 },
                    { id: "cap", type: "extrude", profile: "base", distance: 1 },
                    { id: "round", type: "fillet", body: "cap", radius: 50, edges: { between: [{ of: "cap", role: "end" }, { of: "cap", role: "side" }], count: 4 } },
                ],
                parts: [{ id: "block", body: "block" }, { id: "cap", body: "cap" }],
            };
            const odd: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                components: [
                    { id: "low", source: { document: POST_ID, part: "post", parameters: { height: 0 } } },
                    { id: "upright", source: { document: POST_ID, part: "post" }, at: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [0, 0, -2] } },
                    { id: "block", source: { document: TWIN_ID, part: "block" } },
                ],
            };

            // Act
            const built = occt.design.build({ document: odd, documents: [post, twin] });

            // Assert
            expect(built.report.map(entry => [entry.id, entry.status])).toEqual([["low", "failed"], ["upright", "failed"], ["block", "ok"]]);
            expect(built.report[0]!.messages[0]).toMatch(/^\/components\/0\/source\/parameters: \/parameters\/height: /);
            expect(built.report[1]!.messages).toEqual(["/components/1/at/direction: the direction lies along the normal: the x axis needs a direction across it"]);
            expect(built.issues.map(issue => issue.path)).toEqual(["/documents/1/parts/1/body"]);
            expect(built.issues[0]!.message).toBe("the body \"cap\" failed, so the part was not built");
        });

        it("should fail a component whose part its values switch off, with no issue from the part's document, and place the part where its values keep it", () => {
            // Arrange
            const CAPPED_ID = "88888888-8888-4888-8888-888888888888";
            const capped: Part = {
                schemaVersion: 1,
                id: CAPPED_ID,
                parameters: { capped: false },
                features: [square("base", 10, 10), { id: "block", type: "extrude", profile: "base", distance: 5 }, { id: "cap", type: "extrude", profile: "base", distance: 1, suppressed: "!capped" }],
                parts: [{ id: "block", body: "block" }, { id: "cap", body: "cap" }],
            };
            const assembly: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                components: [
                    { id: "bare", source: { document: CAPPED_ID, part: "cap" } },
                    { id: "lid", source: { document: CAPPED_ID, part: "cap", parameters: { capped: true } } },
                ],
            };

            // Act
            const built = occt.design.build({ document: assembly, documents: [capped] });

            // Assert
            expect(built.report.map(entry => [entry.id, entry.status])).toEqual([["bare", "failed"], ["lid", "ok"]]);
            expect(built.report[0]!.messages).toEqual(["/components/0/source/part: the part \"cap\" was not built"]);
            expect(built.issues).toEqual([]);
        });

        it("should refuse an assembly that would place more occurrences than the limit, before building anything", () => {
            // Arrange
            const idOf = (level: number): string => `00000000-0000-4000-8000-${String(level).padStart(12, "0")}`;
            const levels: Assembly[] = Array.from({ length: 16 }, (_, level) => ({
                schemaVersion: 1,
                kind: "assembly",
                id: idOf(level),
                components: ["a", "b"].map(id => ({ id, source: level === 0 ? { document: POST_ID, part: "post" } : { document: idOf(level - 1) } })),
            }));

            // Act
            const attempt = (): unknown => occt.design.build({ document: levels[15]!, documents: [post, ...levels] });

            // Assert
            expect(attempt).toThrow("/components: the assembly places more than 100000 occurrences through its levels");
        });

        it("should reuse every feature of an assembly on its next build, even one with more outcomes than the cache holds", () => {
            // Arrange
            class CountingCache extends DesignCache {
                hits = 0;
                override take(hash: string): ReturnType<DesignCache["take"]> {
                    const found = super.take(hash);
                    this.hits += found === undefined ? 0 : 1;
                    return found;
                }
            }
            const variants: Assembly = {
                schemaVersion: 1,
                kind: "assembly",
                components: Array.from({ length: 140 }, (_, index) => ({ id: `p${index}`, source: { document: POST_ID, part: "post", parameters: { height: index + 1, size: 1 + index / 100 } } })),
            };
            const cache = new CountingCache(256);
            const library = libraryOf<Models.OCCT.DesignDocument>([post]).library;
            runAssembly(variants, {}, library, { occt, occ: kernel, och, base, cache });
            const before = cache.hits;

            // Act
            runAssembly(variants, {}, library, { occt, occ: kernel, och, base, cache });

            // Assert
            expect(before).toBe(0);
            expect(cache.hits).toBe(280);
            expect(cache.size).toBe(280);
        });

        it("should build the documents it places without their sketches, so an outcome supplied for a part leaves nothing else to make", () => {
            // Arrange
            class KeepingCache extends DesignCache {
                kept = 0;
                override keep(hash: string, outcome: Parameters<DesignCache["keep"]>[1]): void {
                    this.kept++;
                    super.keep(hash, outcome);
                }
            }
            const one: Assembly = { schemaVersion: 1, kind: "assembly", components: [{ id: "p", source: { document: POST_ID, part: "post" } }] };
            const library = libraryOf<Models.OCCT.DesignDocument>([post]).library;
            const first = runAssembly(one, {}, library, { occt, occ: kernel, och, base, cache: new DesignCache(0) });
            const part = first.parts[0]!;
            const cache = new KeepingCache(256);

            // Act
            const again = runAssembly(one, {}, library, { occt, occ: kernel, och, base, cache, sketches: true, outcomes: [{ hash: part.shapeHash, shape: part.shape, names: part.faceNames }] });

            // Assert
            expect(cache.kept).toBe(1);
            expect(again.parts.map(each => each.shapeHash)).toEqual([part.shapeHash]);
        });

        it("should free the parts it built when something other than a document problem stops an assembly", () => {
            // Arrange
            const variants: Assembly = { schemaVersion: 1, kind: "assembly", components: [1, 2, 3].map(height => ({ id: `p${height}`, source: { document: POST_ID, part: "post", parameters: { height } } })) };
            const clones: TopoDS_Shape[] = [];
            const prototype = kernel.TopoDS_Shape.prototype as { clone: () => TopoDS_Shape };
            const clone = prototype.clone;
            prototype.clone = function (this: TopoDS_Shape): TopoDS_Shape {
                const made = clone.call(this);
                clones.push(made);
                return made;
            };
            let volumes = 0;
            const measure = vi.spyOn(kernel, "VolumePropertiesOfEach").mockImplementation((): Float64Array<ArrayBuffer> => {
                volumes++;
                if (volumes === 3) {
                    throw new Error("the kernel gave up");
                }
                return new Float64Array([1, 0, 0, 0]);
            });

            // Act
            let thrown: unknown;
            try {
                runAssembly(variants, {}, libraryOf<Models.OCCT.DesignDocument>([post]).library, { occt, occ: kernel, och, base, cache: new DesignCache(256) });
            } catch (error) {
                thrown = error;
            } finally {
                prototype.clone = clone;
                measure.mockRestore();
            }

            // Assert
            expect((thrown as Error).message).toBe("the kernel gave up");
            expect(clones.length).toBeGreaterThanOrEqual(2);
            expect(clones.every(shape => shape.isDeleted())).toBe(true);
        });

        it("should trim the cache once an assembly is built, keeping what it used and freeing what it no longer does", () => {
            // Arrange
            const of = (heights: number[]): Assembly => ({ schemaVersion: 1, kind: "assembly", components: heights.map(height => ({ id: `p${height}`, source: { document: POST_ID, part: "post", parameters: { height, size: height } } })) });
            const cache = new DesignCache(4);
            const library = libraryOf<Models.OCCT.DesignDocument>([post]).library;
            runAssembly(of([1, 2, 3]), {}, library, { occt, occ: kernel, och, base, cache });

            // Act
            runAssembly(of([4, 5, 6]), {}, library, { occt, occ: kernel, och, base, cache });

            // Assert
            expect(cache.size).toBe(6);
        });

        it("should refuse a document that is not given, has changed since its version, or is written as code", () => {
            // Arrange
            const pinned: Assembly = { ...pair, components: [{ id: "plate", source: { document: PLATE_ID, part: "plate", version: occt.design.versionOf({ document: plate }) } }], joints: [], connectors: [] };
            const edited: Part = { ...plate, parts: [{ ...plate.parts![0]!, name: "Edited plate" }] };
            const described: Part = { ...plate, meta: { description: "Described", revision: "r7" } };

            // Act
            const missing = (): unknown => occt.design.build({ document: pair, documents: [plate] });
            const changed = (): unknown => occt.design.build({ document: pinned, documents: [edited] });
            const kept = occt.design.build({ document: pinned, documents: [plate] });
            const keptAfterMeta = occt.design.build({ document: pinned, documents: [described] });
            const code = (): unknown => occt.design.toTypeScript({ document: pair, documents: [plate, post] });

            // Assert
            expect(missing).toThrow(InputError);
            expect(missing).toThrow(`/components/1/source/document: "${POST_ID}" is not among the documents given`);
            expect(changed).toThrow(`/components/0/source/version: the document "${PLATE_ID}" has changed since this version`);
            expect(kept.report.map(entry => entry.status)).toEqual(["ok"]);
            expect(keptAfterMeta.report.map(entry => entry.status)).toEqual(["ok"]);
            expect(code).toThrow("An assembly document is not written as TypeScript yet");
        });
    });
});
