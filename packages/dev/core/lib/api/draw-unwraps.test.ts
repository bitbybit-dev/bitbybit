import { describe, it, expect, vi } from "vitest";
import { DesignMeshCache, designDrawPlanOf, designMeshKeyOf, designMeshesOf, lookGroupsOf, lookedMeshOf, lookMeshesOf, meshNumbersOf } from "./draw-appearance";
import { holdsLookUnwraps, lookUnwrapsInputsOf, lookUnwrapsOf } from "./draw-unwraps";
import type { DesignMesh, DesignPlanOptions, LookMeshSource } from "./draw-appearance";
import { designGlbOf, designUnwrapsOf } from "./glb-design";
import type { GlbDesign, GlbDesignPart, GlbDesignVariant } from "./glb-design-types";
import { isLookMapping } from "./draw-look-maps-checks";
import { lookMapsKeyOf } from "./draw-look-maps-keys";
import { accessorValues, readGlb } from "./__test__/glb-reading";
import type * as Models from "./models";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const square = (faceIndex: number, z: number) => ({
    faceIndex,
    vertexCoord: [0, 0, z, 1, 0, z, 1, 1, z, 0, 1, z],
    normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    triIndexes: [0, 1, 2, 0, 2, 3],
});

const oak: Models.OCCT.DesignBuiltMaps = { size: [2, 4], baseColor: { url: "oak.png" } };
const steel: Models.OCCT.DesignBuiltMaps = { size: [1, 1], baseColor: { url: "steel.png" } };
const unwrap: Models.OCCT.DesignBuiltMapping = { mode: "unwrap" };

const LAID = [[10, 0, 11, 0, 11, 1, 10, 1], [11, 0, 12, 0, 12, 1, 11, 1]];
const WIDTH = 14;

const tidy = (uvs: ArrayLike<number> | undefined): number[] => Array.from(uvs ?? [], value => Math.round(value * 1e6) / 1e6 + 0);

const laidMesh = (id: string | undefined, faces = [0, 1], uvs = LAID): LookMeshSource => ({ faceList: [square(0, 0), square(1, 1)], unwraps: [{ id, faces, uvs, width: WIDTH }] });

describe("the sets of faces a look's images need laid flat together", () => {
    it("should ask for none when no look is laid by unwrap, and none for an unwrap mapping without images", () => {
        // Act
        const sets = lookUnwrapsOf([undefined, { faces: [] }, { maps: oak, mapping: { mode: "box" }, faces: [] }, { mapping: unwrap, faces: [{ indexes: [1], color: "#00ff00" }] }]);

        // Assert
        expect(sets).toStrictEqual([]);
        expect(lookUnwrapsInputsOf([undefined, { maps: oak, faces: [] }])).toStrictEqual({});
    });

    it("should ask for every face together when only the part draws images, an entry that changes nothing but its color staying with them", () => {
        // Arrange
        const appearance: Models.OCCT.DesignBuiltAppearance = { maps: oak, mapping: unwrap, faces: [{ indexes: [3], color: "#00ff00" }] };

        // Act
        const sets = lookUnwrapsOf([appearance]);

        // Assert
        expect(sets).toStrictEqual([{ id: "[null,null,null]" }]);
    });

    it("should ask for the faces of each other image apart, in ascending order, and leave them out of the part's own", () => {
        // Arrange
        const appearance: Models.OCCT.DesignBuiltAppearance = { maps: oak, mapping: { mode: "unwrap", seams: [4, 7] }, faces: [{ indexes: [5, 2], maps: steel, mapping: unwrap }, { indexes: [9], maps: steel, mapping: { mode: "box" } }, { indexes: [2], color: "#00ff00" }] };

        // Act
        const sets = lookUnwrapsOf([appearance]);

        // Assert
        expect(sets).toStrictEqual([
            { id: "[null,[5,9],[4,7]]", exceptFaces: [5, 9], seams: [4, 7] },
            { id: "[[5],null,null]", faces: [5] },
        ]);
    });

    it("should hand on the frame each look's images stand upright in, and tell sets that stand another way apart, wherever the frames are", () => {
        // Arrange
        const zUp = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } satisfies NonNullable<Models.OCCT.DesignBuiltMapping["frame"]>;
        const standing = (frame: NonNullable<Models.OCCT.DesignBuiltMapping["frame"]>): Models.OCCT.DesignBuiltAppearance => ({ maps: oak, mapping: { mode: "unwrap", frame }, faces: [] });
        const face: Models.OCCT.DesignBuiltAppearance = { faces: [{ indexes: [3], maps: oak, mapping: { mode: "unwrap", seams: [1], frame: zUp } }] };

        // Act
        const sets = lookUnwrapsOf([{ maps: oak, mapping: unwrap, faces: [] }, standing(zUp), standing({ ...zUp, origin: [5, 5, 5] }), standing({ ...zUp, direction: [0, 1, 0] }), face]);

        // Assert
        expect(sets.map(({ id, faces, seams, frame }) => [id, faces, seams, frame?.normal, frame?.direction])).toStrictEqual([
            ["[null,null,null]", undefined, undefined, undefined, undefined],
            ["[null,null,null,[[0,0,1],[1,0,0]]]", undefined, undefined, [0, 0, 1], [1, 0, 0]],
            ["[null,null,null,[[0,0,1],[0,1,0]]]", undefined, undefined, [0, 0, 1], [0, 1, 0]],
            ["[[3],null,[1],[[0,0,1],[1,0,0]]]", [3], [1], [0, 0, 1], [1, 0, 0]],
        ]);
    });

    it("should ask once for what several appearances share, whatever images they draw, and list what each shape needs in the order of the shapes", () => {
        // Arrange
        const first: Models.OCCT.DesignBuiltAppearance = { maps: oak, mapping: unwrap, faces: [] };
        const second: Models.OCCT.DesignBuiltAppearance = { maps: steel, mapping: unwrap, faces: [] };

        // Act
        const shared = lookUnwrapsOf([first, second]);
        const inputs = lookUnwrapsInputsOf([undefined, first]);

        // Assert
        expect(shared).toStrictEqual([{ id: "[null,null,null]" }]);
        expect(inputs).toStrictEqual({ unwraps: [[], [{ id: "[null,null,null]" }]] });
    });

    it("should name the set each look is laid with, and none for a look laid another way", () => {
        // Arrange
        const appearance: Models.OCCT.DesignBuiltAppearance = { maps: oak, mapping: unwrap, faces: [{ indexes: [1], color: "#00ff00" }, { indexes: [2], maps: steel, mapping: { mode: "box" } }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1, 2], "#ff0000");

        // Assert
        expect(groups.map(group => [group.faces, group.unwrap])).toStrictEqual([[[0], "[null,[2],null]"], [[1], "[null,[2],null]"], [[2], undefined]]);
        expect("unwrap" in groups[2]!).toBe(false);
    });

    it("should take seams of whole numbers in a mapping, refuse others, and tell looks cut along other edges apart", () => {
        // Act
        const checks = [[], [0, 3], [0.5], "0", null].map(seams => isLookMapping({ mode: "unwrap", seams }));
        const keys = [undefined, [], [1], [2]].map(seams => lookMapsKeyOf({ maps: oak, mapping: seams === undefined ? unwrap : { ...unwrap, seams } }));

        // Assert
        expect(checks).toStrictEqual([true, true, false, false, false]);
        expect(new Set(keys).size).toBe(keys.length);
    });
});

describe("the texture coordinates of faces laid flat together", () => {
    const appearance: Models.OCCT.DesignBuiltAppearance = { maps: oak, mapping: unwrap, faces: [{ indexes: [1], color: "#00ff00" }] };
    const groups = lookGroupsOf(appearance, [0, 1], "#ff0000");
    const id = "[null,null,null]";

    it("should come from the mesh's own layout, placed as the look says, in both merges", () => {
        // Arrange
        const expected = [[5, 0, 5.5, 0, 5.5, 0.25, 5, 0.25], [5.5, 0, 6, 0, 6, 0.25, 5.5, 0.25]];

        // Act
        const apart = lookMeshesOf(laidMesh(id), groups);
        const together = lookedMeshOf(laidMesh(id), groups);

        // Assert
        expect(apart.map(mesh => tidy(mesh.uvs))).toStrictEqual(expected);
        expect(tidy(together.uvs)).toStrictEqual(expected.flat());
    });

    it("should run the other way across for a left-handed scene, from the far side of the layout", () => {
        // Act
        const together = lookedMeshOf(laidMesh(id), groups, { leftHanded: true });

        // Assert
        expect(tidy(together.uvs)).toStrictEqual([2, 0, 1.5, 0, 1.5, 0.25, 2, 0.25, 1.5, 0, 1, 0, 1, 0.25, 1.5, 0.25]);
    });

    it("should be those of box for a face the mesh holds no layout of, or one that does not fit its points", () => {
        // Arrange
        const boxed = lookedMeshOf({ faceList: laidMesh(id).faceList }, lookGroupsOf({ ...appearance, mapping: { mode: "box" } }, [0, 1], "#ff0000"));
        const meshes = [{ faceList: laidMesh(id).faceList }, laidMesh("other"), laidMesh(undefined), laidMesh(id, [7, 8]), laidMesh(id, [0, 1], [[0, 0], [0, 0]])];

        // Act
        const laid = meshes.map(mesh => tidy(lookedMeshOf(mesh, groups).uvs));

        // Assert
        expect(boxed.uvs).toHaveLength(16);
        laid.forEach(uvs => expect(uvs).toStrictEqual(tidy(boxed.uvs)));
    });

    it("should leave a look laid another way as it was, though the mesh holds a layout of its faces", () => {
        // Arrange
        const boxLook = lookGroupsOf({ ...appearance, mapping: { mode: "box" } }, [0, 1], "#ff0000").map(group => ({ ...group, unwrap: id }));

        // Act
        const uvs = tidy(lookedMeshOf(laidMesh(id), boxLook).uvs);

        // Assert
        expect(uvs).toStrictEqual(tidy(lookedMeshOf({ faceList: laidMesh(id).faceList }, boxLook).uvs));
    });
});

describe("the meshes of design parts whose looks are laid by unwrap", () => {
    const options: DesignPlanOptions = { drawFaces: true, drawEdges: true, faceColour: "#ff0000", faceOpacity: 1, edgeColour: "#ffffff", edgeWidth: 2, edgeOpacity: 1, precision: 0.01 };
    const unwrapped: Models.OCCT.DesignBuiltAppearance = { maps: oak, mapping: unwrap, faces: [] };
    const partOf = (appearance: Models.OCCT.DesignBuiltAppearance): { id: string; shapeHash: string; appearance: Models.OCCT.DesignBuiltAppearance } => ({ id: "box", shapeHash: "b1", appearance });
    const plain: DesignMesh = { faceList: [square(0, 0), square(1, 1)], edgeList: [] };
    const laid: DesignMesh = { ...laidMesh("[null,null,null]"), edgeList: [] };

    it("should be told apart by the sets they hold, not by the images drawn, and weighed with them", () => {
        // Act
        const keys = [{ faces: [] }, unwrapped, { ...unwrapped, maps: steel }].map(appearance => designMeshKeyOf(partOf(appearance)));

        // Assert
        expect(keys).toStrictEqual(["b1", "b1|[null,null,null]", "b1|[null,null,null]"]);
        expect([holdsLookUnwraps(plain, { faces: [] }), holdsLookUnwraps(plain, unwrapped), holdsLookUnwraps(laid, unwrapped)]).toStrictEqual([true, false, true]);
        expect(meshNumbersOf(laid) - meshNumbersOf(plain)).toBe(16);
    });

    it("should be made again when the kept mesh lacks a set the look needs, and kept for every look after", async () => {
        // Arrange
        const cache = new DesignMeshCache<DesignMesh>();
        const make = vi.fn<() => Promise<DesignMesh[]>>().mockResolvedValueOnce([plain]).mockResolvedValueOnce([laid]);
        const drawn = async (appearance: Models.OCCT.DesignBuiltAppearance): Promise<DesignMesh | undefined> => {
            const plan = designDrawPlanOf({ parts: [partOf(appearance)] }, options, undefined);
            return (await designMeshesOf(plan, options, undefined, "fine", cache, make)).get("box");
        };

        // Act
        const meshes = [await drawn({ faces: [] }), await drawn(unwrapped), await drawn({ ...unwrapped, maps: steel }), await drawn({ faces: [] })];

        // Assert
        expect(meshes).toStrictEqual([plain, laid, laid, laid]);
        expect(make).toHaveBeenCalledTimes(2);
    });
});

describe("a glb of looks laid by unwrap", () => {
    const part: GlbDesignPart = { id: "box", name: "Box", appearance: { maps: oak, mapping: unwrap, faces: [] } };
    const seamed: GlbDesignVariant = { name: "Seamed", parts: [{ id: "box", appearance: { maps: oak, mapping: { mode: "unwrap", seams: [2] }, faces: [] } }] };
    const split: GlbDesignVariant = { name: "Split", parts: [{ id: "box", appearance: { maps: oak, mapping: unwrap, faces: [{ indexes: [1], maps: steel, mapping: { mode: "box" } }] } }] };

    it("should list the sets its parts need in the design and in every variant, each once", () => {
        // Act
        const sets = designUnwrapsOf({ parts: [{ id: "bare", name: "Bare" }, part], variants: [seamed, split, { name: "Same", parts: [part] }] });

        // Assert
        expect(sets.map(list => list.map(each => each.id))).toStrictEqual([[], ["[null,null,null]", "[null,null,[2]]", "[null,[1],null]"]]);
    });

    it("should write the coordinates of each layout apart, though the images are placed alike", () => {
        // Arrange
        const mesh: LookMeshSource = { faceList: [square(0, 0)], unwraps: [{ id: "[null,null,null]", faces: [0], uvs: [LAID[0]!], width: WIDTH }, { id: "[null,null,[2]]", faces: [0], uvs: [LAID[1]!], width: WIDTH }] };
        const design: GlbDesign = { parts: [part], units: { length: "mm" }, up: "y", meshes: new Map([["box", mesh]]), images: new Map([["oak.png", PNG]]), variants: [seamed] };

        // Act
        const glb = readGlb(designGlbOf(design));

        // Assert
        const { attributes } = glb.json.meshes![0]!.primitives[0]!;
        expect(tidy(accessorValues(glb, attributes["TEXCOORD_0"]!))).toStrictEqual([5, 0, 5.5, 0, 5.5, 0.25, 5, 0.25]);
        expect(tidy(accessorValues(glb, attributes["TEXCOORD_1"]!))).toStrictEqual([5.5, 0, 6, 0, 6, 0.25, 5.5, 0.25]);
    });
});
