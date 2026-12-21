import { describe, it, expect } from "vitest";
import { vertexTangents } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-tangents";
import { designGlbOf } from "./glb-design";
import type { GlbDesign, GlbDesignPart, GlbDesignVariant } from "./glb-design-types";
import type { LookMeshSource } from "./draw-appearance";
import { accessorValues, readGlb } from "./__test__/glb-reading";
import type { ReadGlb } from "./__test__/glb-reading-types";
import type * as Models from "./models";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9]);
const COLOR = "https://cdn.example.com/oak/color.png";
const NORMAL = "https://cdn.example.com/oak/normal.jpg";
const images = new Map([[COLOR, PNG], [NORMAL, JPEG]]);

const top = { faceIndex: 0, vertexCoord: [0, 0, 0, 10, 0, 0, 10, 20, 0, 0, 20, 0], normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], triIndexes: [0, 1, 2, 0, 2, 3] };
const side = { faceIndex: 1, vertexCoord: [0, 0, 0, 0, 20, 0, 0, 20, 5, 0, 0, 5], normalCoord: [-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0], triIndexes: [0, 1, 2, 0, 2, 3] };
const plateMesh: LookMeshSource = { faceList: [top, side] };

const colored: Models.OCCT.DesignBuiltMaps = { size: [40, 40], baseColor: { url: COLOR } };
const bumped: Models.OCCT.DesignBuiltMaps = { size: [40, 40], baseColor: { url: COLOR }, normal: { url: NORMAL } };

const plate = (maps: Models.OCCT.DesignBuiltMaps): GlbDesignPart => ({ id: "plate", name: "Plate", appearance: { maps, mapping: { mode: "box" }, faces: [] } });
const variant = (maps: Models.OCCT.DesignBuiltMaps): GlbDesignVariant => ({ name: "Turned", parts: [{ id: "plate", appearance: { maps, mapping: { mode: "box" }, faces: [] } }] });

const design = (parts: GlbDesignPart[], variants?: GlbDesignVariant[]): GlbDesign => ({
    parts,
    units: { length: "mm" },
    up: "y",
    meshes: new Map(parts.map(part => [part.id, plateMesh])),
    images,
    ...(variants === undefined ? {} : { variants }),
});

const tidy = (values: readonly number[]): number[] => values.map(value => Math.round(value * 1e5) / 1e5 + 0);

const firstPrimitive = (glb: ReadGlb): Record<string, number> => glb.json.meshes![0]!.primitives[0]!.attributes;

const tangentsFrom = (glb: ReadGlb, texCoord: string): number[] => {
    const attributes = firstPrimitive(glb);
    const indices = accessorValues(glb, glb.json.meshes![0]!.primitives[0]!.indices);
    return vertexTangents(accessorValues(glb, attributes["POSITION"]!), accessorValues(glb, attributes["NORMAL"]!), accessorValues(glb, attributes[texCoord]!), indices);
};

describe("the looks of a design that draw normal maps carry tangents in its glb file", () => {
    it("should give a primitive whose look draws a normal map single-precision tangents, one per vertex, as mesh.tangents works them out from its texture coordinates", () => {
        // Act
        const glb = readGlb(designGlbOf(design([plate(bumped)])));
        const attributes = firstPrimitive(glb);

        // Assert
        expect(Object.keys(attributes)).toStrictEqual(["POSITION", "NORMAL", "TEXCOORD_0", "TANGENT"]);
        expect(glb.json.accessors![attributes["TANGENT"]!]).toStrictEqual({ bufferView: glb.json.accessors![attributes["TANGENT"]!]!.bufferView, componentType: 5126, count: 8, type: "VEC4" });
        const tangents = accessorValues(glb, attributes["TANGENT"]!);
        expect(tidy(tangents)).toStrictEqual(tidy(tangentsFrom(glb, "TEXCOORD_0")));
        expect(tangents.filter((_, at) => at % 4 === 3)).toStrictEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    });

    it("should write no tangents for a look that draws no normal map", () => {
        // Act
        const glb = readGlb(designGlbOf(design([plate(colored)])));

        // Assert
        expect(Object.keys(firstPrimitive(glb))).toStrictEqual(["POSITION", "NORMAL", "TEXCOORD_0"]);
    });

    it("should work tangents out from the texture coordinates a variant's normal map reads when only that variant draws one", () => {
        // Act
        const glb = readGlb(designGlbOf(design([plate(colored)], [variant({ ...bumped, rotation: 90 })])));

        // Assert
        const attributes = firstPrimitive(glb);
        expect(Object.keys(attributes)).toStrictEqual(["POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1", "TANGENT"]);
        expect(tidy(accessorValues(glb, attributes["TANGENT"]!))).toStrictEqual(tidy(tangentsFrom(glb, "TEXCOORD_1")));
        expect(tidy(accessorValues(glb, attributes["TANGENT"]!))).not.toStrictEqual(tidy(tangentsFrom(glb, "TEXCOORD_0")));
    });

    it("should write tangents once for normal maps the design and a variant read from the same coordinates, and none for maps read from two", () => {
        // Act
        const shared = readGlb(designGlbOf(design([plate(bumped)], [variant({ ...bumped, normal: { url: NORMAL, strength: 0.5 } })])));
        const apart = readGlb(designGlbOf(design([plate(bumped)], [variant({ ...bumped, rotation: 90 })])));

        // Assert
        expect(Object.keys(firstPrimitive(shared))).toStrictEqual(["POSITION", "NORMAL", "TEXCOORD_0", "TANGENT"]);
        expect(Object.keys(firstPrimitive(apart))).toStrictEqual(["POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1"]);
    });
});
