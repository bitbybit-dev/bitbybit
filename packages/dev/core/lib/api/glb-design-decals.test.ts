import { describe, it, expect } from "vitest";
import { decalMeshesOf } from "./draw-decals";
import { decalTextPngOf } from "./decal-text";
import { designGlbOf, designImageUrlsOf, designKtx2SourcesOf } from "./glb-design";
import type { GlbDesign, GlbDesignPart, GlbDesignVariant } from "./glb-design-types";
import type { LookMeshSource } from "./draw-appearance";
import { accessorValues, readGlb, viewBytes } from "./__test__/glb-reading";
import type { ReadGlb } from "./__test__/glb-reading-types";
import type * as Models from "./models";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9]);
const LOGO = "https://cdn.example.com/logo.png";
const BADGE = "https://cdn.example.com/badge.jpg";
const SERIF = "https://cdn.example.com/serif.ttf";
const images = new Map([[LOGO, PNG], [BADGE, JPEG]]);
const LETTERING: Models.OCCT.DesignBuiltDecalText = { text: "7", color: "#1a1a1a", background: "#ffffff", backgroundOpacity: 0, align: "center", lineSpacing: 1.4, letterSpacing: 0, padding: 0.1, strokeWidth: 0.12, resolution: 32 };

const top = { faceIndex: 0, vertexCoord: [0, 0, 0, 10, 0, 0, 10, 20, 0, 0, 20, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2, 0, 2, 3] };
const plateMesh: LookMeshSource = { faceList: [top] };

const decal = (more: Partial<Models.OCCT.DesignBuiltDecal> = {}): Models.OCCT.DesignBuiltDecal => ({
    id: "logo",
    image: { url: LOGO },
    faces: [0],
    frame: { origin: [5, 10, 0], normal: [0, 0, 1], direction: [1, 0, 0] },
    size: [4, 2],
    ...more,
});
const label = (more: Partial<Models.OCCT.DesignBuiltDecal> = {}): Models.OCCT.DesignBuiltDecal => {
    const { image: _image, ...placed } = decal({ id: "label", text: LETTERING, ...more });
    return placed;
};
const plateWith = (decals: Models.OCCT.DesignBuiltDecal[]): GlbDesignPart => ({ id: "plate", name: "Plate", appearance: { faces: [], decals } });
const variantWith = (name: string, decals: Models.OCCT.DesignBuiltDecal[]): GlbDesignVariant => ({ name, parts: [{ id: "plate", appearance: { faces: [], decals } }] });
const design = (own: Models.OCCT.DesignBuiltDecal[], variants: GlbDesignVariant[], more: Partial<GlbDesign> = {}): GlbDesign => ({
    parts: [plateWith(own)],
    units: { length: "mm" },
    up: "y",
    meshes: new Map([["plate", plateMesh]]),
    images,
    variants,
    ...more,
});

const DRAWN = { metallicFactor: 0, roughnessFactor: 0.5 };
const shownMaterial = (name: string, texture: number, opacity = 1): object => ({ name, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, opacity], baseColorTexture: { index: texture }, ...DRAWN }, alphaMode: "BLEND" });

const wornBy = ({ json }: ReadGlb): string[][] => json.meshes![0]!.primitives.slice(1).map(primitive => {
    const nameOf = (material: number): string => json.materials![material]!.name!;
    const mappings = primitive.extensions!["KHR_materials_variants"]!.mappings;
    const variants = (json.extensions!["KHR_materials_variants"] as { variants: unknown[] }).variants;
    return [nameOf(primitive.material), ...variants.map((_, variant) => nameOf(mappings.find(mapping => mapping.variants.includes(variant))!.material))];
});

describe("each variant of a design written as a glb wears its own decals", () => {
    it("should show a decal in the looks that have it and hide it in the others, by a material every reader cuts out whole", () => {
        // Arrange
        const badge = decal({ id: "badge", image: { url: BADGE }, size: [6, 6] });

        // Act
        const glb = readGlb(designGlbOf(design([decal()], [variantWith("Race", [badge]), variantWith("Plain", []), variantWith("Both", [decal(), badge])])));

        // Assert
        expect(wornBy(glb)).toStrictEqual([["logo", "hidden decal", "hidden decal", "logo"], ["hidden decal", "badge", "hidden decal", "badge"]]);
        expect(glb.json.materials!.slice(1)).toStrictEqual([
            shownMaterial("logo", 0),
            { name: "hidden decal", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0], baseColorTexture: { index: 0 }, ...DRAWN }, alphaMode: "MASK" },
            shownMaterial("badge", 1),
        ]);
        const [, logo, other] = glb.json.meshes![0]!.primitives;
        expect([logo!, other!].map(primitive => accessorValues(glb, primitive.attributes["POSITION"]!))).toStrictEqual([decal(), badge].map(each => [...decalMeshesOf(plateMesh, [each], false)[0]!.positions]));
    });

    it("should draw another image or opacity in the same place on the same triangles, and a decal a variant moves on triangles of its own", () => {
        // Arrange
        const variants = [variantWith("Badge", [decal({ image: { url: BADGE } })]), variantWith("Faded", [decal({ opacity: 0.25 })]), variantWith("Moved", [decal({ rotation: 90 })])];

        // Act
        const glb = readGlb(designGlbOf(design([decal({ rotation: 0 })], variants)));

        // Assert
        const { json } = glb;
        expect(json.meshes![0]!.primitives.slice(1).map(primitive => [primitive.material, primitive.extensions!["KHR_materials_variants"]!.mappings])).toStrictEqual([
            [1, [{ material: 2, variants: [0] }, { material: 3, variants: [1] }, { material: 4, variants: [2] }]],
            [4, [{ material: 4, variants: [0, 1] }, { material: 1, variants: [2] }]],
        ]);
        expect(json.materials!.slice(1, 4)).toStrictEqual([shownMaterial("logo", 0), shownMaterial("logo", 1), shownMaterial("logo", 0, 0.25)]);
    });

    it("should keep two decals in one place apart, in the order they are drawn", () => {
        // Arrange
        const plate = decal({ id: "plate", image: { url: BADGE } });
        const number = decal({ id: "number" });

        // Act
        const glb = readGlb(designGlbOf(design([plate, number], [variantWith("Same", [plate, number]), variantWith("Blank", [plate])])));

        // Assert
        expect(wornBy(glb)).toStrictEqual([["plate", "plate", "plate"], ["number", "number", "hidden decal"]]);
    });

    it("should take a decal of no opacity as hidden, and leave out one hidden in the design and in every variant with its image and its font", () => {
        // Arrange
        const never = decal({ id: "never", image: { url: BADGE }, opacity: 0, size: [1, 1] });
        const unread = label({ opacity: 0, size: [2, 2], text: { ...LETTERING, font: { url: SERIF } } });
        const given = design([decal({ opacity: 0 }), never, unread], [variantWith("Race", [decal(), never, unread])]);

        // Act
        const glb = readGlb(designGlbOf(given));

        // Assert
        expect(wornBy(glb)).toStrictEqual([["hidden decal", "logo"]]);
        expect(glb.json.images!.map(image => image.name)).toStrictEqual(["logo.png"]);
        expect(designImageUrlsOf(given)).toStrictEqual([LOGO]);
    });

    it("should write no primitive for a decal of no opacity in a design without variants", () => {
        // Act
        const { json } = readGlb(designGlbOf(design([decal({ opacity: 0 })], [])));

        // Assert
        expect(json.meshes![0]!.primitives).toHaveLength(1);
        expect([json.materials!.length, json.images]).toStrictEqual([1, undefined]);
    });

    it("should draw a text decal only a variant has, once for every look it is in", () => {
        // Act
        const glb = readGlb(designGlbOf(design([], [variantWith("Race", [label()]), variantWith("Rain", [label()])])));

        // Assert
        expect(wornBy(glb)).toStrictEqual([["hidden decal", "label", "label"]]);
        expect(glb.json.images!.map(image => viewBytes(glb, image.bufferView))).toStrictEqual([decalTextPngOf(LETTERING, [4, 2], undefined)]);
    });

    it("should list the images and the fonts the variants' decals need, and refuse a variant's font without bytes", () => {
        // Arrange
        const numbered = label({ text: { ...LETTERING, font: { url: SERIF } } });
        const given = design([decal()], [variantWith("Race", [decal({ id: "badge", image: { url: BADGE } }), numbered])]);

        // Act
        const urls = designImageUrlsOf(given);
        const sources = designKtx2SourcesOf(given);

        // Assert
        expect(urls).toStrictEqual([LOGO, BADGE, SERIF]);
        expect(sources).toStrictEqual([{ image: { url: LOGO }, use: "decal" }, { image: { url: BADGE }, use: "decal" }]);
        expect(() => designGlbOf(given)).toThrow(`The font ${SERIF} has no bytes to read`);
    });

    it("should leave the design it is given and its images as they are", () => {
        // Arrange
        const given = design([decal({ opacity: 0 }), label()], [variantWith("Race", [label()])]);
        const looksOf = ({ parts, variants }: GlbDesign): string => JSON.stringify([parts, variants]);
        const before = looksOf(given);

        // Act
        designGlbOf(given);

        // Assert
        expect(looksOf(given)).toBe(before);
        expect([...given.images!.keys()]).toStrictEqual([LOGO, BADGE]);
    });
});
