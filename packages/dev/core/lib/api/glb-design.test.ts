import { describe, it, expect } from "vitest";
import { lookUvsOf } from "./draw-look-maps";
import { designGlbOf, designImageUrlsOf } from "./glb-design";
import type { GlbDesign, GlbDesignComponent, GlbDesignPart, GlbDesignVariant } from "./glb-design-types";
import type { LookMeshSource } from "./draw-appearance";
import { accessorValues, readGlb, viewBytes } from "./__test__/glb-reading";
import type * as Models from "./models";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 7, 7]);
const KTX2 = new Uint8Array([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a, 5]);
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

const top = { faceIndex: 0, vertexCoord: [0, 0, 0, 10, 0, 0, 10, 20, 0, 0, 20, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2, 0, 2, 3] };
const side = { faceIndex: 1, vertexCoord: [0, 0, 0, 0, 20, 0, 0, 20, 5, 0, 0, 5], normalCoord: [-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0], triIndexes: [0, 1, 2, 0, 2, 3] };
const plateMesh: LookMeshSource = { faceList: [top, side] };

const placed = (path: string, x: number, parent?: string): GlbDesignComponent => ({ path, name: path.split("/").pop()!, part: "plate", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1], ...(parent === undefined ? {} : { parent }) });

const design = (parts: GlbDesignPart[], more: Partial<GlbDesign> = {}): GlbDesign => ({
    parts,
    units: { length: "mm" },
    up: "y",
    meshes: new Map(parts.map(part => [part.id, plateMesh])),
    ...more,
});

const rounded = (values: readonly number[]): number[] => values.map(value => Math.round(value * 1e6) / 1e6 + 0);

describe("a design is written as a glb file", () => {
    it("should give each part one mesh, shared by the nodes of its placements, under a root standing the design up in metres", () => {
        // Arrange
        const parts: GlbDesignPart[] = [{ id: "plate", name: "Plate", appearance: { color: "#ff0000", faces: [] } }];
        const components: GlbDesignComponent[] = [placed("left", 0), { path: "frame", name: "frame", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, placed("frame/right", 50, "frame")];

        // Act
        const { json } = readGlb(designGlbOf(design(parts, { components, up: "z", name: "Bench" })));

        // Assert
        expect(json.scenes).toStrictEqual([{ nodes: [0] }]);
        expect(json.nodes).toStrictEqual([
            { name: "Bench", rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], scale: [0.001, 0.001, 0.001], children: [1, 2] },
            { name: "left", mesh: 0 },
            { name: "frame", children: [3] },
            { name: "right", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 0, 0, 1], mesh: 0 },
        ]);
        expect(json.meshes!.map(mesh => [mesh.name, mesh.primitives.length])).toStrictEqual([["Plate", 1]]);
    });

    it("should give each part one node when the design has no components, and scale a design in centimetres without turning one that stands on Y", () => {
        // Arrange
        const parts: GlbDesignPart[] = [{ id: "plate", name: "Plate" }, { id: "wire", name: "Wire" }];
        const meshes = new Map<string, LookMeshSource>([["plate", plateMesh], ["wire", { faceList: [] }]]);

        // Act
        const { json } = readGlb(designGlbOf(design(parts, { meshes, units: { length: "cm" } })));

        // Assert
        expect(json.nodes).toStrictEqual([{ name: "design", scale: [0.01, 0.01, 0.01], children: [1, 2] }, { name: "Plate", mesh: 0 }, { name: "Wire" }]);
    });

    it("should write a primitive per look, the positions, normals and triangles as the faces give them, the bounds of the positions and 16-bit indices", () => {
        // Arrange
        const parts: GlbDesignPart[] = [{ id: "plate", name: "Plate", appearance: { color: "#ff0000", faces: [{ indexes: [1], color: "#0000ff" }] } }];

        // Act
        const glb = readGlb(designGlbOf(design(parts)));
        const [red, blue] = glb.json.meshes![0]!.primitives;

        // Assert
        expect([red!.attributes, blue!.attributes].map(attributes => Object.keys(attributes))).toStrictEqual([["POSITION", "NORMAL"], ["POSITION", "NORMAL"]]);
        expect([accessorValues(glb, red!.attributes["POSITION"]!), accessorValues(glb, blue!.attributes["NORMAL"]!), accessorValues(glb, blue!.indices)]).toStrictEqual([top.vertexCoord, side.normalCoord, side.triIndexes]);
        expect(glb.json.accessors![blue!.attributes["POSITION"]!]).toStrictEqual({ bufferView: 3, componentType: 5126, count: 4, type: "VEC3", min: [0, 0, 0], max: [0, 20, 5] });
        expect(glb.json.accessors![red!.indices]!.componentType).toBe(5123);
    });

    it("should write 32-bit indices once the vertices of a look pass what 16 bits count", () => {
        // Arrange
        const points = 65536;
        const many = { faceIndex: 0, vertexCoord: new Array<number>(points * 3).fill(0), normalCoord: [], triIndexes: [0, 1, points - 1] };
        const parts: GlbDesignPart[] = [{ id: "plate", name: "Plate" }];

        // Act
        const glb = readGlb(designGlbOf(design(parts, { meshes: new Map([["plate", { faceList: [many] }]]) })));
        const primitive = glb.json.meshes![0]!.primitives[0]!;

        // Assert
        expect([glb.json.accessors![primitive.indices]!.componentType, accessorValues(glb, primitive.indices)]).toStrictEqual([5125, [0, 1, points - 1]]);
    });

    it("should write one material per distinct look, its color linear, the defaults where it gives no metalness or roughness, and blend below full opacity", () => {
        // Arrange
        const parts: GlbDesignPart[] = [
            { id: "plate", name: "Plate", material: { id: "steel", name: "Steel" }, appearance: { color: "#ff0000", metallic: 1, roughness: 0.25, faces: [{ indexes: [1], color: "#808080", opacity: 0.5 }] } },
            { id: "lid", name: "Lid", appearance: { color: "#ff0000", metallic: 1, roughness: 0.25, faces: [{ indexes: [1], material: "walnut", color: "#00ff00" }] } },
        ];

        // Act
        const { json } = readGlb(designGlbOf(design(parts)));

        // Assert
        expect(json.materials!.map(material => [material.name, rounded(material.pbrMetallicRoughness.baseColorFactor), material.pbrMetallicRoughness.metallicFactor, material.pbrMetallicRoughness.roughnessFactor, material.alphaMode])).toStrictEqual([
            ["Steel", [1, 0, 0, 1], 1, 0.25, undefined],
            ["Plate faces 1", [0.215861, 0.215861, 0.215861, 0.5], 1, 0.25, "BLEND"],
            ["walnut", [0, 1, 0, 1], 0.4, 0.8, undefined],
        ]);
        expect(json.meshes!.map(mesh => mesh.primitives.map(primitive => primitive.material))).toStrictEqual([[0, 1], [0, 2]]);
    });

    it("should write an emissive color linear, a strength above one through its extension and one below it into the color", () => {
        // Arrange
        const parts: GlbDesignPart[] = [{ id: "plate", name: "Plate", appearance: { color: "#ffffff", emissive: "#ff8000", emissiveStrength: 4, faces: [{ indexes: [1], emissiveStrength: 0.5 }] } }];

        // Act
        const { json } = readGlb(designGlbOf(design(parts)));

        // Assert
        expect(json.materials!.map(material => [rounded(material.emissiveFactor!), material.extensions])).toStrictEqual([
            [[1, 0.215861, 0], { KHR_materials_emissive_strength: { emissiveStrength: 4 } }],
            [[0.5, 0.10793, 0], undefined],
        ]);
        expect([json.extensionsUsed, json.extensionsRequired]).toStrictEqual([["KHR_materials_emissive_strength"], undefined]);
    });
});

describe("the images of a design's looks are embedded in its glb file", () => {
    const wood: Models.OCCT.DesignBuiltMaps = {
        size: [40, 40],
        rotation: 30,
        baseColor: { url: "https://cdn.example.com/oak/color.png?v=1", sha256: "AA11" },
        normal: { url: "https://cdn.example.com/oak/normal.jpg", strength: 0.5 },
        orm: { url: "https://cdn.example.com/oak/orm.ktx2", strength: 0.75 },
        emissive: { url: "data:image/webp;base64,UklGRg" },
    };
    const images = new Map([
        ["https://cdn.example.com/oak/color.png?v=1", PNG],
        ["https://cdn.example.com/copy/color.png", PNG],
        ["https://cdn.example.com/oak/normal.jpg", JPEG],
        ["https://cdn.example.com/oak/orm.ktx2", KTX2],
        ["data:image/webp;base64,UklGRg", WEBP],
    ]);
    const parts: GlbDesignPart[] = [
        { id: "plate", name: "Plate", appearance: { maps: wood, mapping: { mode: "box" }, faces: [] } },
        { id: "lid", name: "Lid", appearance: { maps: { size: [10, 10], baseColor: { url: "https://cdn.example.com/copy/color.png", sha256: "aa11" } }, faces: [] } },
    ];

    it("should list each image a design draws once", () => {
        // Act
        const urls = designImageUrlsOf({ parts: [...parts, ...parts] });

        // Assert
        expect(urls).toStrictEqual(["https://cdn.example.com/oak/color.png?v=1", "https://cdn.example.com/oak/normal.jpg", "https://cdn.example.com/oak/orm.ktx2", "data:image/webp;base64,UklGRg", "https://cdn.example.com/copy/color.png"]);
    });

    it("should embed each image once by its digest, its kind read from its bytes, the ones glTF reads only through an extension required", () => {
        // Act
        const glb = readGlb(designGlbOf(design(parts, { images })));

        // Assert
        expect(glb.json.images!.map(image => [image.mimeType, image.name, Array.from(viewBytes(glb, image.bufferView))])).toStrictEqual([
            ["image/png", "color.png", Array.from(PNG)],
            ["image/jpeg", "normal.jpg", Array.from(JPEG)],
            ["image/ktx2", "orm.ktx2", Array.from(KTX2)],
            ["image/webp", undefined, Array.from(WEBP)],
        ]);
        expect(glb.json.textures).toStrictEqual([{ sampler: 0, source: 0 }, { sampler: 0, source: 1 }, { sampler: 0, extensions: { KHR_texture_basisu: { source: 2 } } }, { sampler: 0, extensions: { EXT_texture_webp: { source: 3 } } }]);
        expect([glb.json.extensionsUsed, glb.json.extensionsRequired]).toStrictEqual([["KHR_texture_basisu", "EXT_texture_webp"], ["KHR_texture_basisu", "EXT_texture_webp"]]);
        expect(glb.json.samplers).toStrictEqual([{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]);
    });

    it("should put each image in its slot, the occlusion-roughness-metalness image in two, with the strengths glTF reads", () => {
        // Act
        const [plate, lid] = readGlb(designGlbOf(design(parts, { images }))).json.materials!;

        // Assert
        expect([plate!.pbrMetallicRoughness.baseColorTexture, plate!.pbrMetallicRoughness.metallicRoughnessTexture, plate!.occlusionTexture, plate!.normalTexture, plate!.emissiveTexture, lid!.pbrMetallicRoughness.baseColorTexture]).toStrictEqual([
            { index: 0 }, { index: 2 }, { index: 2, strength: 0.75 }, { index: 1, scale: 0.5 }, { index: 3 }, { index: 0 },
        ]);
        expect([plate!.pbrMetallicRoughness.baseColorFactor, plate!.pbrMetallicRoughness.metallicFactor, plate!.pbrMetallicRoughness.roughnessFactor]).toStrictEqual([[1, 1, 1, 1], 1, 1]);
    });

    it("should write the texture coordinates the looks lay, placed by their maps, as a right-handed scene draws them", () => {
        // Act
        const glb = readGlb(designGlbOf(design(parts, { images })));
        const primitive = glb.json.meshes![0]!.primitives[0]!;

        // Assert
        expect(rounded(accessorValues(glb, primitive.attributes["TEXCOORD_0"]!))).toStrictEqual(rounded([...lookUvsOf([{ look: { maps: wood, mapping: { mode: "box" } }, faces: [top, side] }], false)!]));
    });

    it("should align every buffer view to four bytes inside one buffer as long as the binary chunk", () => {
        // Act
        const glb = readGlb(designGlbOf(design(parts, { images })));

        // Assert
        expect(glb.json.bufferViews!.every(view => view.byteOffset % 4 === 0 && view.byteOffset + view.byteLength <= glb.binary.length)).toBe(true);
        expect([glb.json.buffers, glb.binaryChunkType, glb.header.magic, glb.header.version]).toStrictEqual([[{ byteLength: glb.binary.length }], 0x004e4942, 0x46546c67, 2]);
    });
});

describe("a design that cannot be written whole is refused", () => {
    const parts: GlbDesignPart[] = [{ id: "plate", name: "Plate", appearance: { maps: { size: [1, 1], baseColor: { url: "a.gif" } }, faces: [] } }];

    it.each([
        ["a part without a mesh", design(parts, { meshes: new Map() }), "The part Plate has no mesh to write"],
        ["a component placing a part the design does not have", design(parts, { components: [{ path: "x", name: "x", part: "post", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }], images: new Map([["a.gif", PNG]]) }), "The component x places the part post, which the design does not have"],
        ["a mesh whose triangles point past its points", design(parts, { meshes: new Map([["plate", { faceList: [{ faceIndex: 3, vertexCoord: [0, 0, 0], normalCoord: [], triIndexes: [0, 1, 2] }] }]]) }), "Face 3 cannot be drawn"],
        ["an image without bytes", design(parts), "The image a.gif has no bytes to write"],
        ["an image of a kind glTF does not read", design(parts, { images: new Map([["a.gif", GIF]]) }), "The image a.gif is not a PNG, JPEG, WebP or KTX2 image"],
    ])("should refuse %s", (_, refused, message) => {
        // Act & Assert
        expect(() => designGlbOf(refused)).toThrow(message);
    });
});

describe("the material variants of a design are written as glb material variants", () => {
    const OAK = "https://cdn.example.com/oak.png";
    const WALNUT = "https://cdn.example.com/walnut.jpg";
    const oak: Models.OCCT.DesignBuiltMaps = { size: [40, 40], baseColor: { url: OAK } };
    const images = new Map([[OAK, PNG], [WALNUT, JPEG]]);
    const plate: GlbDesignPart = { id: "plate", name: "Plate", material: { id: "oak", name: "Oak" }, appearance: { maps: oak, mapping: { mode: "box" }, faces: [] } };
    const variants: GlbDesignVariant[] = [
        { name: "Walnut", parts: [{ id: "plate", material: { id: "walnut", name: "Walnut" }, appearance: { maps: { ...oak, baseColor: { url: WALNUT } }, mapping: { mode: "box" }, faces: [] } }] },
        { name: "Oak", parts: [] },
        { name: "Two-tone", parts: [{ id: "plate", material: { id: "oak", name: "Oak" }, appearance: { maps: oak, mapping: { mode: "box" }, faces: [{ indexes: [1], color: "#336699" }] } }] },
    ];

    it("should name every variant at the root and map each primitive's material for every variant, splitting the faces a variant dresses apart", () => {
        // Act
        const { json } = readGlb(designGlbOf(design([plate], { images, variants })));
        const plain = readGlb(designGlbOf(design([plate], { images }))).json;

        // Assert
        expect(json.extensions).toStrictEqual({ KHR_materials_variants: { variants: [{ name: "Walnut" }, { name: "Oak" }, { name: "Two-tone" }] } });
        expect([json.extensionsUsed, json.extensionsRequired]).toStrictEqual([["KHR_materials_variants"], undefined]);
        expect(json.materials!.map(material => material.name)).toStrictEqual(["Oak", "Walnut", "Plate faces 1"]);
        expect(json.meshes![0]!.primitives.map(primitive => [primitive.material, primitive.extensions])).toStrictEqual([
            [0, { KHR_materials_variants: { mappings: [{ material: 1, variants: [0] }, { material: 0, variants: [1, 2] }] } }],
            [0, { KHR_materials_variants: { mappings: [{ material: 1, variants: [0] }, { material: 0, variants: [1] }, { material: 2, variants: [2] }] } }],
        ]);
        expect([plain.extensions, plain.extensionsUsed, plain.meshes![0]!.primitives.map(primitive => primitive.extensions)]).toStrictEqual([undefined, undefined, [undefined]]);
    });

    it("should give a variant that lays its images differently texture coordinates of its own, which its material reads, and the same look read from other coordinates a material of its own", () => {
        // Arrange
        const turnedMaps = { ...oak, rotation: 90 };
        const turnedLook = { maps: turnedMaps, mapping: { mode: "box" as const }, faces: [] };
        const turned: GlbDesignVariant = { name: "Turned", parts: [{ id: "plate", appearance: turnedLook }] };
        const lid: GlbDesignPart = { id: "lid", name: "Lid", appearance: turnedLook };

        // Act
        const glb = readGlb(designGlbOf(design([plate, lid], { images, variants: [turned] })));

        // Assert
        const [platePrimitive, lidPrimitive] = glb.json.meshes!.map(mesh => mesh.primitives[0]!);
        expect([Object.keys(platePrimitive!.attributes), Object.keys(lidPrimitive!.attributes)]).toStrictEqual([["POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1"], ["POSITION", "NORMAL", "TEXCOORD_0"]]);
        expect(rounded(accessorValues(glb, platePrimitive!.attributes["TEXCOORD_1"]!))).toStrictEqual(rounded([...lookUvsOf([{ look: turnedLook, faces: [top, side] }], false)!]));
        expect(glb.json.materials!.map(material => [material.name, material.pbrMetallicRoughness.baseColorTexture])).toStrictEqual([["Oak", { index: 0 }], ["Plate", { index: 0, texCoord: 1 }], ["Lid", { index: 0 }]]);
        expect([platePrimitive!.extensions, lidPrimitive!.extensions]).toStrictEqual([{ KHR_materials_variants: { mappings: [{ material: 1, variants: [0] }] } }, { KHR_materials_variants: { mappings: [{ material: 2, variants: [0] }] } }]);
    });

    it("should list the images the variants draw after the design's own", () => {
        // Act
        const urls = designImageUrlsOf({ parts: [plate], variants });

        // Assert
        expect(urls).toStrictEqual([OAK, WALNUT]);
    });
});
