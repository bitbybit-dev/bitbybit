import { describe, it, expect, beforeAll, vi } from "vitest";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Models from "../../api/models";
import type * as Inputs from "../../api/inputs";
import { InputError } from "@bitbybit-dev/base";
import { releaseDesignCaches } from "../../release-design-caches";
import { handlesIn, namesOf, openWindow } from "../../../../__test__/embind-ledger";

const PLATE_ID = "33333333-3333-4333-8333-333333333333";
const POST_ID = "44444444-4444-4444-8444-444444444444";
const ACROSS_X: Inputs.Base.Frame = { origin: [10, 0, 0], normal: [1, 0, 0], direction: [0, 1, 0] };
const MIRRORED_ABOUT_10: Inputs.Base.TransformMatrix = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 20, 0, 0, 1];
const CLOSE = 6;

const square = (id: string, width: number, depth: number, start: [number, number] = [0, 0]): Models.OCCT.DesignSketchFeature => ({
    id,
    type: "sketch",
    on: { plane: "XY" },
    start,
    pen: [{ type: "hLine", length: width }, { type: "vLine", length: depth }, { type: "hLine", length: -width }, { type: "close" }],
});

const plate: Models.OCCT.DesignPartDocument = {
    schemaVersion: 1,
    id: PLATE_ID,
    features: [square("base", 40, 20), { id: "plate", type: "extrude", profile: "base", distance: 10 }],
    parts: [{ id: "plate", body: "plate", appearance: { color: "#336699", faces: [{ faces: { of: "plate", role: "end", count: 1 }, color: "#ff0000" }] } }],
};

const post: Models.OCCT.DesignPartDocument = {
    schemaVersion: 1,
    id: POST_ID,
    features: [square("base", 4, 4, [-2, -2]), { id: "post", type: "extrude", profile: "base", distance: 6 }],
    parts: [{ id: "post", body: "post" }],
};

const onTop = (id: string, x: number, y: number, direction: Inputs.Base.Vector3 = [1, 0, 0]): Models.OCCT.DesignComponent => ({
    id,
    source: { document: POST_ID, part: "post" },
    at: { origin: [x, y, 10], normal: [0, 0, 1], direction },
});

const stand: Models.OCCT.DesignAssemblyDocument = {
    schemaVersion: 1,
    kind: "assembly",
    components: [
        { id: "plate", source: { document: PLATE_ID, part: "plate" } },
        onTop("front", 10, 5),
        onTop("back", 10, 15),
        onTop("turned", 11, 10, [0, 1, 0]),
        onTop("behind", 3, 10),
        onTop("ahead", 30, 10),
    ],
};

describe("sections of a design build", () => {
    let kernel: BitbybitOcctModule;
    let occt: OCCTService;

    beforeAll(async () => {
        kernel = await createBitbybitOcct();
        occt = new OCCTService(kernel);
    }, 120_000);

    const armedTrap = (): { trap: WebAssembly.RuntimeError; spring: () => never; disarm: () => void } => {
        const trap = new WebAssembly.RuntimeError("unreachable");
        const shapes: unknown = Reflect.get(kernel.TopoDS_Shape, "prototype");
        const prototype = shapes as { delete: () => void };
        const deleteShape = prototype.delete;
        let sprung = false;
        const deletes = vi.spyOn(prototype, "delete").mockImplementation(function (this: unknown): void {
            if (sprung) {
                throw new WebAssembly.RuntimeError("a shape deleted after the trap");
            }
            Reflect.apply(deleteShape, this, []);
        });
        return {
            trap,
            spring: (): never => {
                sprung = true;
                throw trap;
            },
            disarm: (): void => deletes.mockRestore(),
        };
    };

    const placedBox = (shape: TopoDS_Shape, world?: Inputs.Base.TransformMatrix): Inputs.OCCT.BoundingBoxPropsDto => {
        const placed = world === undefined ? shape : occt.transforms.transformByMatrix({ shape, transformation: world });
        const box = occt.operations.boundingBoxOfShape({ shape: placed });
        if (placed !== shape) {
            placed.delete();
        }
        return box;
    };

    const freed = (section: Models.OCCT.DesignSection<TopoDS_Shape>): void => {
        section.parts.forEach(part => { part.shape.delete(); });
    };

    it("should keep none of the pieces it cut from a part when a later cut of the same part throws", () => {
        // Arrange
        const built = occt.design.build({ document: stand, documents: [plate, post] });
        const postShape = built.parts.find(part => part.name === "post")!.shape;
        const split = occt.operations.splitByFrame.bind(occt.operations);
        const postFrames: Inputs.Base.Frame[] = [];
        const cutting = vi.spyOn(occt.operations, "splitByFrame").mockImplementation(inputs => {
            if (inputs.shape === postShape) {
                postFrames.push(inputs.frame);
                if (postFrames.length === 2) {
                    throw new Error("no second piece");
                }
            }
            return split(inputs);
        });
        const opened = openWindow();

        // Act
        let thrown: unknown;
        try {
            occt.design.section({ build: built, frame: ACROSS_X, cut: true });
        } catch (error) {
            thrown = error;
        } finally {
            opened.close();
            cutting.mockRestore();
        }
        handlesIn(built).forEach(handle => { handle.delete(); });
        releaseDesignCaches(occt);

        // Assert
        expect(thrown).toEqual(new Error("no second piece"));
        expect(namesOf(opened.made().filter(handle => !handle.isDeleted()))).toEqual([]);
    });

    it("should hand a trap while cutting on unchanged, asking the trapped kernel to free nothing, not even the caps it made before", () => {
        // Arrange
        const built = occt.design.build({ document: stand, documents: [plate, post] });
        const slice = occt.operations.sliceByFrames.bind(occt.operations);
        const cutting = armedTrap();
        const slicing = vi.spyOn(occt.operations, "sliceByFrames").mockImplementationOnce(slice).mockImplementationOnce(cutting.spring);
        const opened = openWindow();

        // Act
        let thrown: unknown;
        try {
            occt.design.section({ build: built, frame: ACROSS_X });
        } catch (error) {
            thrown = error;
        } finally {
            opened.close();
            cutting.disarm();
            slicing.mockRestore();
        }
        opened.made().filter(handle => !handle.isDeleted()).forEach(handle => { handle.delete(); });
        handlesIn(built).forEach(handle => { handle.delete(); });
        releaseDesignCaches(occt);

        // Assert
        expect(thrown).toBe(cutting.trap);
    });

    it("should cap a part document where the plane passes through it, in the part's colour without its face colours", () => {
        // Arrange
        const built = occt.design.build({ document: plate });

        // Act
        const section = occt.design.section({ build: built, frame: ACROSS_X });

        // Assert
        const [cap] = section.parts;
        expect(section.parts.map(part => [part.kind, part.from])).toEqual([["cap", "plate"]]);
        expect(section.components).toBeUndefined();
        expect(cap?.area).toBeCloseTo(200, CLOSE);
        expect(cap?.appearance).toEqual({ color: "#336699", faces: [] });
        expect(placedBox(cap!.shape).min[0]).toBeCloseTo(10, CLOSE);
        expect(placedBox(cap!.shape).max[0]).toBeCloseTo(10, CLOSE);
        freed(section);
    });

    it("should leave what names faces and edges of the whole part out of the look of its caps and pieces, and keep it on a part behind the plane", () => {
        // Arrange
        const built = occt.design.build({ document: stand, documents: [plate, post] });
        const maps: Models.OCCT.DesignBuiltMaps = { size: [10, 10], baseColor: { url: "https://example.com/oak.jpg" } };
        const appearance: Models.OCCT.DesignBuiltAppearance = {
            maps,
            mapping: { mode: "unwrap", seams: [0, 1] },
            faces: [],
            decals: [{ id: "badge", image: { url: "https://example.com/badge.png" }, faces: [0], frame: ACROSS_X, size: [2, 2] }],
            uvPatches: [{ indexes: [0], patch: { degreeU: 1, degreeV: 1, poles: [[[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]]], knotsU: [0, 1], multiplicitiesU: [2, 2], knotsV: [0, 1], multiplicitiesV: [2, 2] } }],
        };
        const dressed = { ...built, parts: built.parts.map(part => ({ ...part, appearance })) };

        // Act
        const section = occt.design.section({ build: dressed, frame: ACROSS_X, cut: true });

        // Assert
        const looksOf = (kind: Models.OCCT.DesignSectionKind): unknown[] => section.parts.filter(part => part.kind === kind).map(part => part.appearance);
        expect(new Set(section.parts.map(part => part.kind))).toEqual(new Set(["cap", "piece", "whole"]));
        [...looksOf("cap"), ...looksOf("piece")].forEach(look => expect(look).toStrictEqual({ maps, mapping: { mode: "unwrap" }, faces: [] }));
        looksOf("whole").forEach(look => expect(look).toStrictEqual(appearance));
        freed(section);
    });

    it("should share one cap between the placements that meet a part the same way, and place every cap where the plane is", () => {
        // Arrange
        const built = occt.design.build({ document: stand, documents: [plate, post] });

        // Act
        const section = occt.design.section({ build: built, frame: ACROSS_X });

        // Assert
        const placed = (path: string): Models.OCCT.DesignSectionComponent[] => section.components!.filter(component => component.path === path);
        const capOf = (path: string): Models.OCCT.DesignSectionPart<TopoDS_Shape> => section.parts.find(part => part.id === placed(path)[0]?.part)!;
        expect(section.parts.map(part => part.kind)).toEqual(["cap", "cap", "cap"]);
        expect(capOf("front")).toBe(capOf("back"));
        expect(capOf("turned")).not.toBe(capOf("front"));
        expect([capOf("plate").area, capOf("front").area, capOf("turned").area].map(area => Number(area?.toFixed(CLOSE)))).toEqual([200, 24, 24]);
        expect([placed("behind"), placed("ahead")]).toEqual([[], []]);
        expect(section.components!.map(component => placedBox(capOf(component.path).shape, component.world).min[0])).toEqual(section.components!.map(() => expect.closeTo(10, CLOSE)));
        freed(section);
    });

    it("should give, when asked to cut, the pieces behind the plane and the parts wholly behind it, those keeping their own hash", () => {
        // Arrange
        const built = occt.design.build({ document: stand, documents: [plate, post] });
        const postPart = built.parts.find(part => part.name === "post")!;

        // Act
        const section = occt.design.section({ build: built, frame: ACROSS_X, cut: true });

        // Assert
        const kept = section.parts.filter(part => part.kind !== "cap");
        expect(kept.map(part => [part.kind, Number(part.volume?.toFixed(CLOSE))])).toEqual([["piece", 2000], ["piece", 48], ["piece", 24], ["whole", 96]]);
        expect(kept.find(part => part.kind === "whole")?.shapeHash).toBe(postPart.shapeHash);
        expect(section.components!.filter(component => component.part === kept[3]?.id).map(component => component.path)).toEqual(["behind"]);
        expect(section.components!.some(component => component.path === "ahead")).toBe(false);
        freed(section);
    });

    it("should keep the side the world plane keeps through a mirrored placement", () => {
        // Arrange
        const built = occt.design.build({ document: plate });
        const mirrored = { parts: built.parts, components: [{ path: "mirror", part: "plate", world: MIRRORED_ABOUT_10 }] };

        // Act
        const section = occt.design.section({ build: mirrored, frame: ACROSS_X, cut: true });

        // Assert
        const piece = section.parts.find(part => part.kind === "piece")!;
        expect(piece.volume).toBeCloseTo(6000, CLOSE);
        expect(placedBox(piece.shape, MIRRORED_ABOUT_10).max[0]).toBeCloseTo(10, CLOSE);
        freed(section);
    });

    it("should make nothing again for the same cut, giving the same parts and hashes after the first were freed", () => {
        // Arrange
        const built = occt.design.build({ document: stand, documents: [plate, post] });
        const first = occt.design.section({ build: built, frame: ACROSS_X, cut: true });
        const firstParts = first.parts.map(part => [part.id, part.shapeHash, part.area ?? part.volume]);
        freed(first);
        const slice = vi.spyOn(occt.operations, "sliceByFrames");
        const split = vi.spyOn(occt.operations, "splitByFrame");

        // Act
        const second = occt.design.section({ build: built, frame: ACROSS_X, cut: true });

        // Assert
        expect(second.parts.map(part => [part.id, part.shapeHash, part.area ?? part.volume])).toEqual(firstParts);
        expect(slice).not.toHaveBeenCalled();
        expect(split).not.toHaveBeenCalled();
        freed(second);
        slice.mockRestore();
        split.mockRestore();
    });

    it("should give nothing for a plane that misses every part, and a cap with nothing behind it for the part it just enters", () => {
        // Arrange
        const built = occt.design.build({ document: plate });

        // Act
        const beyond = occt.design.section({ build: built, frame: { ...ACROSS_X, origin: [-5, 0, 0] }, cut: true });
        const before = occt.design.section({ build: built, frame: { ...ACROSS_X, origin: [45, 0, 0] }, cut: true });

        // Assert
        expect(beyond.parts).toEqual([]);
        expect(before.parts.map(part => [part.kind, Number(part.volume?.toFixed(CLOSE))])).toEqual([["whole", 8000]]);
        freed(before);
    });

    it("should cap only solids, cutting a part that mixes a solid with a sheet through its solid and a sheet alone into its half", () => {
        // Arrange
        const sheet = occt.shapes.face.createRectangleFace({ width: 40, length: 20, center: [20, 0, 10], direction: [0, 1, 0] });
        const box = occt.shapes.solid.createBox({ width: 4, length: 4, height: 4, center: [10, 0, 0] });
        const mixed = occt.shapes.compound.makeCompound({ shapes: [sheet, box] });
        const parts = [{ id: "sheet", shape: sheet, shapeHash: "sheet" }, { id: "mixed", shape: mixed, shapeHash: "mixed" }];

        // Act
        const section = occt.design.section({ build: { parts }, frame: ACROSS_X, cut: true });

        // Assert
        expect(section.parts.map(part => [part.from, part.kind, part.area ?? part.volume])).toEqual([
            ["sheet", "piece", undefined],
            ["mixed", "cap", expect.closeTo(16, CLOSE)],
            ["mixed", "piece", expect.closeTo(32, CLOSE)],
        ]);
        expect(occt.shapes.face.getFaceArea({ shape: occt.shapes.face.getFaces({ shape: section.parts[0]!.shape })[0]! })).toBeCloseTo(200, CLOSE);
        freed(section);
    });

    it("should refuse a frame without a normal, a part without its shape hash and a component placing a part the build lacks", () => {
        // Arrange
        const built = occt.design.build({ document: plate });
        const [part] = built.parts;

        // Act
        const attempts = [
            () => occt.design.section({ build: built, frame: { ...ACROSS_X, normal: [0, 0, 0] } }),
            () => occt.design.section({ build: { parts: [{ id: "plate", shape: part!.shape, shapeHash: "" }] }, frame: ACROSS_X }),
            () => occt.design.section({ build: { parts: built.parts, components: [{ path: "lost", part: "nothing", world: MIRRORED_ABOUT_10 }] }, frame: ACROSS_X }),
        ].map(attempt => { try { attempt(); return undefined; } catch (error) { return error; } });

        // Assert
        expect(attempts.every(error => error instanceof InputError)).toBe(true);
        expect(attempts.map(error => (error as InputError).message)).toEqual([
            "`frame` is not a frame: its `normal` has no length.",
            "`build.parts` at position 0 needs an `id`, a `shape` and the `shapeHash` the build gave it.",
            "`build.components` at position 0 places the part \"nothing\", which `build.parts` lacks.",
        ]);
    });
});
