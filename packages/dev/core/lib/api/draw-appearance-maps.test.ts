import { describe, it, expect } from "vitest";
import { baseLookOf, lookGroupsOf, lookedMeshOf, lookMeshesOf } from "./draw-appearance";
import type * as Models from "./models";

const square = (faceIndex: number, z: number) => ({
    faceIndex,
    vertexCoord: [0, 0, z, 1, 0, z, 1, 1, z, 0, 1, z],
    normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    triIndexes: [0, 1, 2, 0, 2, 3],
});

const oak: Models.OCCT.DesignBuiltMaps = { size: [1, 1], baseColor: { url: "oak.png", sha256: "ab12" } };
const steel: Models.OCCT.DesignBuiltMaps = { size: [2, 2], baseColor: { url: "steel.png" } };
const glow: Models.OCCT.DesignBuiltMaps = { size: [1, 1], emissive: { url: "glow.png" } };

const tidy = (uvs: Float32Array | undefined): number[] => [...(uvs ?? [])].map(value => Math.round(value * 1e6) / 1e6 + 0);

describe("the look of a shape drawn as one surface", () => {
    it("should take the appearance's own values over the fallback color, reading none of its face entries", () => {
        // Act
        const imaged = baseLookOf({ maps: oak, mapping: { mode: "box" }, roughness: 0.4, faces: [{ indexes: [0], color: "#00ff00" }] }, "#ff0000");
        const plain = baseLookOf({ faces: [] }, "#FF0000");

        // Assert
        expect(imaged).toStrictEqual({ color: "#ffffff", opacity: 1, roughness: 0.4, maps: oak, mapping: { mode: "box" } });
        expect(plain).toStrictEqual({ color: "#ff0000", opacity: 1 });
    });
});

describe("the looks of faces that draw images", () => {
    it("should draw a part's base color image white when the part gives no color, and tinted by the color it gives", () => {
        // Act
        const plain = lookGroupsOf({ maps: oak, faces: [] }, [0], "#ff0000");
        const tinted = lookGroupsOf({ color: "#808080", maps: oak, mapping: { mode: "box" }, faces: [] }, [0], "#ff0000");

        // Assert
        expect(plain[0]!.look).toStrictEqual({ color: "#ffffff", opacity: 1, maps: oak });
        expect(tinted[0]!.look).toStrictEqual({ color: "#808080", opacity: 1, maps: oak, mapping: { mode: "box" } });
    });

    it("should let a face entry with no images of its own keep the part's images and mapping under its own values", () => {
        // Arrange
        const appearance = { maps: oak, mapping: { mode: "box" as const }, faces: [{ indexes: [1], color: "#00ff00", roughness: 0.2 }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1], "#ff0000");

        // Assert
        expect(groups[1]!.look).toStrictEqual({ color: "#00ff00", roughness: 0.2, opacity: 1, maps: oak, mapping: { mode: "box" } });
    });

    it("should lay a face entry that names the material its faces wear over the fallback color, keeping none of the part's look", () => {
        // Arrange
        const appearance = { color: "#0000ff", metallic: 1, maps: oak, mapping: { mode: "box" as const }, faces: [{ indexes: [1], material: "paint", color: "#00FF00" }, { indexes: [2], material: "bare" }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1, 2], "#FF0000");

        // Assert
        expect(groups.map(group => group.look)).toStrictEqual([
            { color: "#0000ff", metallic: 1, opacity: 1, maps: oak, mapping: { mode: "box" } },
            { color: "#00ff00", opacity: 1 },
            { color: "#ff0000", opacity: 1 },
        ]);
    });

    it("should draw a face entry's own base color image white over a colored part, and its emissive image giving off white", () => {
        // Arrange
        const appearance = { color: "#0000ff", faces: [{ indexes: [1], maps: steel }, { indexes: [2], maps: glow }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1, 2], "#ff0000");

        // Assert
        expect(groups.map(group => group.look)).toStrictEqual([
            { color: "#0000ff", opacity: 1 },
            { color: "#ffffff", opacity: 1, maps: steel },
            { color: "#0000ff", opacity: 1, emissive: "#ffffff", maps: glow },
        ]);
    });

    it("should give a face entry with images of its own only the values the part gives, not those the part's images give it", () => {
        // Arrange
        const rich: Models.OCCT.DesignBuiltMaps = { size: [1, 1], baseColor: { url: "oak.png" }, orm: { url: "orm.png" }, emissive: { url: "glow.png" } };
        const appearance = { roughness: 0.3, maps: rich, mapping: { mode: "box" as const }, faces: [{ indexes: [1], maps: steel }, { indexes: [2], maps: glow }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1, 2], "#ff0000");

        // Assert
        expect(groups.map(group => group.look)).toStrictEqual([
            { color: "#ffffff", metallic: 1, roughness: 0.3, opacity: 1, emissive: "#ffffff", maps: rich, mapping: { mode: "box" } },
            { color: "#ffffff", roughness: 0.3, opacity: 1, maps: steel, mapping: { mode: "box" } },
            { color: "#ff0000", roughness: 0.3, opacity: 1, emissive: "#ffffff", maps: glow, mapping: { mode: "box" } },
        ]);
    });

    it("should read an occlusion-roughness-metalness image as it is when the look gives no metalness or roughness, and scale it by those it gives", () => {
        // Arrange
        const orm: Models.OCCT.DesignBuiltMaps = { size: [1, 1], orm: { url: "orm.png" } };

        // Act
        const plain = lookGroupsOf({ maps: orm, faces: [] }, [0], "#ff0000");
        const scaled = lookGroupsOf({ metallic: 0.5, maps: orm, faces: [] }, [0], "#ff0000");

        // Assert
        expect(plain[0]!.look).toStrictEqual({ color: "#ff0000", metallic: 1, roughness: 1, opacity: 1, maps: orm });
        expect(scaled[0]!.look).toStrictEqual({ color: "#ff0000", metallic: 0.5, roughness: 1, opacity: 1, maps: orm });
    });

    it("should group faces by their images as well as their values, and keep the key of a look that draws none", () => {
        // Arrange
        const appearance = { faces: [{ indexes: [0], maps: oak }, { indexes: [1], maps: steel }, { indexes: [2], maps: { ...oak, baseColor: { url: "oak.png", sha256: "AB12" } } }, { indexes: [4], maps: { ...oak, baseColor: { url: "elsewhere.png", sha256: "ab12" } } }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1, 2, 3, 4], "#ff0000");

        // Assert
        expect(groups.map(group => group.faces)).toStrictEqual([[3], [0, 2], [1], [4]]);
        expect(groups[0]!.key).toBe("#ff0000|||1||");
        expect(groups[1]!.key.startsWith("#ffffff|||1|||")).toBe(true);
    });
});

describe("the meshes of looks that draw images", () => {
    it("should carry no texture coordinates when no look draws images", () => {
        // Arrange
        const mesh = { faceList: [square(0, 0), square(1, 1)] };
        const groups = lookGroupsOf({ faces: [{ indexes: [1], color: "#00ff00" }] }, [0, 1], "#ff0000");

        // Act
        const looked = lookedMeshOf(mesh, groups);
        const perLook = lookMeshesOf(mesh, groups);

        // Assert
        expect("uvs" in looked).toBe(false);
        expect(perLook.some(look => "uvs" in look)).toBe(false);
    });

    it("should lay each textured face on its own and leave zeros on plain faces, in the order the looks merge them", () => {
        // Arrange
        const mesh = { faceList: [square(0, 0), square(1, 5)] };
        const groups = lookGroupsOf({ faces: [{ indexes: [0], maps: oak, mapping: { mode: "box" } }] }, [0, 1], "#ff0000");

        // Act
        const looked = lookedMeshOf(mesh, groups);
        const perLook = lookMeshesOf(mesh, groups);

        // Assert
        expect(groups.map(group => group.faces)).toStrictEqual([[1], [0]]);
        expect(tidy(looked.uvs)).toStrictEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, -1, 0, -1]);
        expect(perLook.map(look => tidy(look.uvs))).toStrictEqual([[], [0, 0, 1, 0, 1, -1, 0, -1]]);
    });

    it("should lay the coordinates for a left-handed scene in both merges when asked", () => {
        // Arrange
        const mesh = { faceList: [square(0, 0)] };
        const groups = lookGroupsOf({ maps: oak, faces: [] }, [0], "#ff0000");

        // Act
        const looked = lookedMeshOf(mesh, groups, { reverseWinding: true, leftHanded: true });
        const perLook = lookMeshesOf(mesh, groups, { leftHanded: true });

        // Assert
        expect(tidy(looked.uvs)).toStrictEqual([0, 0, -1, 0, -1, -1, 0, -1]);
        expect(perLook.map(look => tidy(look.uvs))).toStrictEqual([[0, 0, -1, 0, -1, -1, 0, -1]]);
    });

    it("should give the back of the faces the coordinates of their front", () => {
        // Arrange
        const mesh = { faceList: [square(0, 0)] };
        const groups = lookGroupsOf({ maps: oak, faces: [] }, [0], "#ff0000");

        // Act
        const front = lookedMeshOf(mesh, groups);
        const back = lookedMeshOf(mesh, groups, { flipNormals: true, reverseWinding: true });

        // Assert
        expect(tidy(back.uvs)).toStrictEqual(tidy(front.uvs));
        expect(back.normals[2]).toBe(-1);
    });

    it("should leave out the coordinates of a look whose faces hold no triangles, as it leaves out the look", () => {
        // Arrange
        const empty = { faceIndex: 1, vertexCoord: [], normalCoord: [], triIndexes: [] };
        const mesh = { faceList: [square(0, 0), empty] };
        const groups = lookGroupsOf({ faces: [{ indexes: [1], maps: oak }] }, [0, 1], "#ff0000");

        // Act
        const looked = lookedMeshOf(mesh, groups);

        // Assert
        expect(looked.looks.map(span => span.group.faces)).toStrictEqual([[0]]);
        expect("uvs" in looked).toBe(false);
    });
});
