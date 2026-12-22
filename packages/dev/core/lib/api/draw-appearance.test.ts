import { describe, it, expect } from "vitest";
import * as Inputs from "./inputs";
import { coloredMeshOf, contrastColor, defaultEdgeColor, designDrawPlanOf, DesignMeshCache, designMeshCacheKeyOf, designMeshesOf, designMeshingTextOf, designMeshKeyOf, designOptionsKeyOf, designPartKeyOf, designSignatureOf, edgeColorsOf, edgeSegmentsOf, lookGroupsOf, lookGroupsOfColors, lookedMeshOf, lookMeshesOf, meshesByKeyOf, meshNumbersOf, partPlacementsOf, samePlacements, type DesignDrawMemory, type DesignLookOptions, type DesignMesh, type DesignPlanOptions, type PartPlacement } from "./draw-appearance";

const square = (faceIndex: number, z: number) => ({
    faceIndex,
    vertexCoord: [0, 0, z, 1, 0, z, 1, 1, z, 0, 1, z],
    normalCoord: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    triIndexes: [0, 1, 2, 0, 2, 3],
});

describe("the looks the faces of a shape wear", () => {
    it("should give every face the fallback color when there is no appearance", () => {
        // Act
        const groups = lookGroupsOf(undefined, [0, 1, 2], "#FF0000");

        // Assert
        expect(groups).toEqual([{ key: "#ff0000|||1||", look: { color: "#ff0000", opacity: 1 }, faces: [0, 1, 2] }]);
    });

    it("should put the base look first and give listed faces their entry's values over it", () => {
        // Arrange
        const appearance = { color: "#ffffff", metallic: 0.2, roughness: 0.4, faces: [{ indexes: [1], color: "#000000" }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1, 2], "#ff0000");

        // Assert
        expect(groups.map(group => group.faces)).toEqual([[0, 2], [1]]);
        expect(groups[1]!.look).toEqual({ color: "#000000", metallic: 0.2, roughness: 0.4, opacity: 1 });
    });

    it("should let the last entry that lists a face decide its look", () => {
        // Arrange
        const appearance = { faces: [{ indexes: [0, 1], color: "#00ff00" }, { indexes: [1], color: "#0000ff" }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1], "#ff0000");

        // Assert
        expect(groups.map(group => [group.look.color, group.faces])).toEqual([["#00ff00", [0]], ["#0000ff", [1]]]);
    });

    it("should merge entries that give the same look into one group", () => {
        // Arrange
        const appearance = { faces: [{ indexes: [0], color: "#00FF00" }, { indexes: [2], color: "#00ff00" }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1, 2], "#ff0000");

        // Assert
        expect(groups.map(group => group.faces)).toEqual([[1], [0, 2]]);
    });

    it("should leave out faces the mesh does not have and looks no face wears", () => {
        // Arrange
        const appearance = { faces: [{ indexes: [0, 1], color: "#00ff00" }, { indexes: [9], color: "#0000ff" }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1], "#ff0000");

        // Assert
        expect(groups).toHaveLength(1);
        expect(groups[0]!.faces).toEqual([0, 1]);
    });
});

describe("the glow of the faces of a shape", () => {
    it("should give a look the glow of its entry over the base's, and part looks that differ only in glow", () => {
        // Arrange
        const appearance = { color: "#ffffff", emissive: "#3CF2FF", emissiveStrength: 2, faces: [{ indexes: [1], emissiveStrength: 4 }, { indexes: [2], emissive: "#ff0000" }] };

        // Act
        const groups = lookGroupsOf(appearance, [0, 1, 2], "#808080");

        // Assert
        expect(groups.map(group => [group.faces, group.look.emissive, group.look.emissiveStrength])).toEqual([
            [[0], "#3cf2ff", 2],
            [[1], "#3cf2ff", 4],
            [[2], "#ff0000", 2],
        ]);
    });

    it("should give a look no glow when nothing gives it one", () => {
        // Act
        const [group] = lookGroupsOf({ color: "#ffffff", faces: [] }, [0], "#808080");

        // Assert
        expect(group!.look).toEqual({ color: "#ffffff", opacity: 1 });
    });
});

describe("the looks of a mesh made from an assembly document", () => {
    it("should read the last two hex digits of a color group as its opacity", () => {
        // Act
        const groups = lookGroupsOfColors({ "#ff000080": [0], "#00ff00ff": [1] }, [0, 1, 2], "#808080");

        // Assert
        expect(groups.map(group => [group.look.color, group.look.opacity, group.faces])).toEqual([
            ["#808080", 1, [2]],
            ["#ff0000", 128 / 255, [0]],
            ["#00ff00", 1, [1]],
        ]);
    });

    it("should take a six digit color as it is, fully opaque", () => {
        // Act
        const groups = lookGroupsOfColors({ "#123456": [0] }, [0], "#808080");

        // Assert
        expect(groups).toHaveLength(1);
        expect(groups[0]!.look).toEqual({ color: "#123456", opacity: 1 });
    });
});

describe("the colors of the edges of a shape", () => {
    it("should give every edge the fallback color when there is no appearance", () => {
        // Act
        const colors = edgeColorsOf(undefined, [0, 1, 2], "#FFFFFF");

        // Assert
        expect(colors).toEqual(["#ffffff", "#ffffff", "#ffffff"]);
    });

    it("should give the appearance's edge color over the fallback and listed edges their entry's color", () => {
        // Arrange
        const appearance = { color: "#000000", edgeColor: "#333333", faces: [], edges: [{ indexes: [1, 3], color: "#FF0000" }] };

        // Act
        const colors = edgeColorsOf(appearance, [0, 1, 2, 3], "#ffffff");

        // Assert
        expect(colors).toEqual(["#333333", "#ff0000", "#333333", "#ff0000"]);
    });

    it("should let the last entry that lists an edge decide it, an entry without a color giving the edge color", () => {
        // Arrange
        const appearance = { faces: [], edges: [{ indexes: [0, 1], color: "#00ff00" }, { indexes: [1, 2], color: "#0000ff" }, { indexes: [0] }] };

        // Act
        const colors = edgeColorsOf(appearance, [0, 1, 2], "#ffffff");

        // Assert
        expect(colors).toEqual(["#ffffff", "#0000ff", "#0000ff"]);
    });

    it("should color only the edges the mesh has, in the order it has them", () => {
        // Arrange
        const appearance = { faces: [], edges: [{ indexes: [9, 4], color: "#00ff00" }] };

        // Act
        const colors = edgeColorsOf(appearance, [4, 2], "#ffffff");

        // Assert
        expect(colors).toEqual(["#00ff00", "#ffffff"]);
    });
});

describe("an edge color that stands out from the faces", () => {
    it("should move a light color toward black and a dark one toward white", () => {
        // Act
        const onWhite = contrastColor("#ffffff", 0.4);
        const onBlack = contrastColor("#000000", 0.4);
        const onRed = contrastColor("#ff0000", 0.5);

        // Assert
        expect(onWhite).toBe("#999999");
        expect(onBlack).toBe("#666666");
        expect(onRed).toBe("#ff8080");
    });

    it("should keep the color at no contrast and reach black or white at full contrast, clamping beyond", () => {
        // Act
        const none = contrastColor("#8A8E95", 0);
        const full = contrastColor("#e0e0e0", 1);
        const beyond = contrastColor("#202020", 3);
        const below = contrastColor("#202020", -1);

        // Assert
        expect(none).toBe("#8a8e95");
        expect(full).toBe("#000000");
        expect(beyond).toBe("#ffffff");
        expect(below).toBe("#202020");
    });

    it("should read three and eight digit colors and refuse what is not a hex color", () => {
        // Act
        const short = contrastColor("#fff", 1);
        const withAlpha = contrastColor("#00000080", 1);
        const named = (): string => contrastColor("red", 0.5);

        // Assert
        expect(short).toBe("#000000");
        expect(withAlpha).toBe("#ffffff");
        expect(named).toThrow("The color red is not a hex color");
    });

    it("should give the options' edge color unless a contrast is given", () => {
        // Act
        const plain = defaultEdgeColor("#ffffff", "#123456", undefined);
        const contrasted = defaultEdgeColor("#ffffff", "#123456", 0.4);

        // Assert
        expect(plain).toBe("#123456");
        expect(contrasted).toBe("#999999");
    });

    it("should give edges drawn without faces the wire color when one is given, and leave edges beside faces alone", () => {
        // Act
        const alone = defaultEdgeColor("#ffffff", "#123456", 0.4, "#abcdef", false);
        const besideFaces = defaultEdgeColor("#ffffff", "#123456", undefined, "#abcdef", true);
        const unset = defaultEdgeColor("#ffffff", "#123456", undefined, undefined, false);

        // Assert
        expect(alone).toBe("#abcdef");
        expect(besideFaces).toBe("#123456");
        expect(unset).toBe("#123456");
    });
});

describe("the faces of each look merged into flat arrays", () => {
    it("should offset each face's indices by the vertices before it and record where its triangles are", () => {
        // Arrange
        const mesh = { faceList: [square(0, 0), square(1, 5), square(2, 9)] };
        const groups = lookGroupsOf({ faces: [{ indexes: [2], color: "#000000" }] }, [0, 1, 2], "#ffffff");

        // Act
        const [white, black] = lookMeshesOf(mesh, groups);

        // Assert
        expect(Array.from(white!.indices)).toEqual([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
        expect(white!.positions[14]).toBe(5);
        expect(white!.faceRanges).toEqual([{ face: 0, start: 0, count: 6 }, { face: 1, start: 6, count: 6 }]);
        expect(Array.from(black!.indices)).toEqual([0, 1, 2, 0, 2, 3]);
        expect(black!.positions[2]).toBe(9);
        expect(black!.faceRanges).toEqual([{ face: 2, start: 0, count: 6 }]);
    });

    it("should give an empty mesh to a look whose faces the mesh does not have", () => {
        // Arrange
        const groups = [{ key: "k", look: { color: "#ffffff", opacity: 1 }, faces: [4] }];

        // Act
        const [look] = lookMeshesOf({ faceList: [square(0, 0)] }, groups);

        // Assert
        expect(look!.indices).toHaveLength(0);
        expect(look!.positions).toHaveLength(0);
        expect(look!.faceRanges).toEqual([]);
    });

    it("should not change the mesh it was given", () => {
        // Arrange
        const face = square(0, 0);
        const groups = lookGroupsOf(undefined, [0], "#ffffff");

        // Act
        lookMeshesOf({ faceList: [face] }, groups);
        lookMeshesOf({ faceList: [face] }, groups);

        // Assert
        expect(face.triIndexes).toEqual([0, 1, 2, 0, 2, 3]);
    });
});

describe("the faces of every look merged into one mesh", () => {
    const blackMiddleFace = lookGroupsOf({ faces: [{ indexes: [1], color: "#000000" }] }, [0, 1, 2], "#ffffff");
    const threeSquares = { faceList: [square(0, 0), square(1, 5), square(2, 9)] };

    it("should put the looks one after another and say where each look and each face sits in the whole mesh", () => {
        // Act
        const looked = lookedMeshOf(threeSquares, blackMiddleFace);

        // Assert
        expect(Array.from(looked.indices)).toEqual([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
        expect(Array.from(looked.positions.subarray(12, 15))).toEqual([0, 0, 9]);
        expect(Array.from(looked.positions.subarray(24, 27))).toEqual([0, 0, 5]);
        expect(looked.looks.map(look => [look.group.look.color, look.vertexStart, look.vertexCount, look.indexStart, look.indexCount])).toEqual([["#ffffff", 0, 8, 0, 12], ["#000000", 8, 4, 12, 6]]);
        expect(looked.faceRanges).toEqual([{ face: 0, start: 0, count: 6 }, { face: 2, start: 6, count: 6 }, { face: 1, start: 12, count: 6 }]);
    });

    it("should hold the same numbers as the meshes of each look put one after another", () => {
        // Arrange
        const perLook = lookMeshesOf(threeSquares, blackMiddleFace);

        // Act
        const looked = lookedMeshOf(threeSquares, blackMiddleFace);

        // Assert
        expect(Array.from(looked.positions)).toEqual(perLook.flatMap(look => Array.from(look.positions)));
        expect(Array.from(looked.normals)).toEqual(perLook.flatMap(look => Array.from(look.normals)));
    });

    it("should wind every triangle the other way when asked, and keep the normals the faces give", () => {
        // Act
        const looked = lookedMeshOf(threeSquares, blackMiddleFace, { reverseWinding: true });

        // Assert
        expect(Array.from(looked.indices)).toEqual([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6, 8, 10, 9, 8, 11, 10]);
        expect(Array.from(looked.normals.subarray(0, 6))).toEqual([0, 0, 1, 0, 0, 1]);
        expect(looked.faceRanges.map(range => range.start)).toEqual([0, 6, 12]);
    });

    it("should give the back of the faces when asked, the normals turned round and every triangle wound the other way, look by look", () => {
        // Act
        const back = lookedMeshOf(threeSquares, blackMiddleFace, { flipNormals: true, reverseWinding: true });
        const [white] = lookMeshesOf(threeSquares, blackMiddleFace, { flipNormals: true });

        // Assert
        expect(Array.from(back.indices.subarray(0, 6))).toEqual([0, 2, 1, 0, 3, 2]);
        expect(Array.from(back.normals.subarray(0, 6))).toEqual([-0, -0, -1, -0, -0, -1]);
        expect(back.looks.map(look => look.group.look.color)).toEqual(["#ffffff", "#000000"]);
        expect(Array.from(white!.normals.subarray(0, 3))).toEqual([-0, -0, -1]);
        expect(Array.from(white!.indices.subarray(0, 3))).toEqual([0, 1, 2]);
    });

    it("should leave out a look whose faces hold no triangles or that the mesh does not have", () => {
        // Arrange
        const withoutTriangles = { ...square(1, 5), triIndexes: [] };
        const groups = [
            { key: "kept", look: { color: "#ffffff", opacity: 1 }, faces: [0] },
            { key: "missing", look: { color: "#ff0000", opacity: 1 }, faces: [4] },
            { key: "empty", look: { color: "#00ff00", opacity: 1 }, faces: [1] },
        ];

        // Act
        const looked = lookedMeshOf({ faceList: [square(0, 0), withoutTriangles] }, groups);

        // Assert
        expect(looked.looks.map(look => look.group.key)).toEqual(["kept"]);
        expect(looked.positions).toHaveLength(12);
        expect(looked.faceRanges).toEqual([{ face: 0, start: 0, count: 6 }]);
    });
});

describe("the faces of a mesh merged with a color for every vertex", () => {
    const twoSquares = { faceList: [square(0, 0), square(1, 5)] };
    const red = [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0];
    const blue = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];

    it("should keep the faces in the mesh's order with their own colors, and say where each face sits", () => {
        // Act
        const colored = coloredMeshOf(twoSquares, [red, blue], { colorSize: 3 });

        // Assert
        expect(Array.from(colored.indices)).toEqual([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
        expect(Array.from(colored.positions.subarray(12, 15))).toEqual([0, 0, 5]);
        expect(Array.from(colored.colors ?? [])).toEqual([...red, ...blue]);
        expect(colored.faceRanges).toEqual([{ face: 0, start: 0, count: 6 }, { face: 1, start: 6, count: 6 }]);
    });

    it("should wind every triangle the other way and turn the normals round when asked, keeping the colors", () => {
        // Act
        const back = coloredMeshOf(twoSquares, [red, blue], { colorSize: 3, flipNormals: true, reverseWinding: true });

        // Assert
        expect(Array.from(back.indices.subarray(0, 6))).toEqual([0, 2, 1, 0, 3, 2]);
        expect(Array.from(back.normals.subarray(0, 3))).toEqual([-0, -0, -1]);
        expect(Array.from(back.colors ?? [])).toEqual([...red, ...blue]);
    });

    it("should take four numbers per vertex unless asked for three, and give no colors when a face's colors do not fit it", () => {
        // Arrange
        const opaque = (rgb: number[]): number[] => [0, 1, 2, 3].flatMap(vertex => [...rgb.slice(vertex * 3, vertex * 3 + 3), 1]);

        // Act
        const withAlpha = coloredMeshOf(twoSquares, [opaque(red), opaque(blue)]);
        const missing = coloredMeshOf(twoSquares, [red], { colorSize: 3 });

        // Assert
        expect(withAlpha.colors).toHaveLength(32);
        expect(missing.colors).toBeUndefined();
        expect(missing.positions).toHaveLength(24);
    });
});

describe("the edges of a mesh as segments", () => {
    it("should cut each edge into segments between consecutive points and record where they are", () => {
        // Arrange
        const mesh = { edgeList: [
            { edgeIndex: 0, vertexCoord: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] },
            { edgeIndex: 1, vertexCoord: [[2, 2, 2], [3, 3, 3]] },
        ] };

        // Act
        const segments = edgeSegmentsOf(mesh);

        // Assert
        expect(Array.from(segments.positions)).toEqual([0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 2, 2, 2, 3, 3, 3]);
        expect(segments.edgeRanges).toEqual([{ edge: 0, start: 0, count: 2 }, { edge: 1, start: 2, count: 1 }]);
    });

    it("should skip a missing point and give a one-point edge no segment", () => {
        // Arrange
        const mesh = { edgeList: [
            { edgeIndex: 0, vertexCoord: [[0, 0, 0], undefined, [1, 0, 0]] },
            { edgeIndex: 1, vertexCoord: [[5, 5, 5]] },
        ] };

        // Act
        const segments = edgeSegmentsOf(mesh);

        // Assert
        expect(Array.from(segments.positions)).toEqual([0, 0, 0, 1, 0, 0]);
        expect(segments.edgeRanges).toEqual([{ edge: 0, start: 0, count: 1 }, { edge: 1, start: 1, count: 0 }]);
    });
});

describe("where each built part is placed", () => {
    const moved = (x: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];

    it("should group the placements of each part in the order of the components and skip sub-assemblies", () => {
        // Arrange
        const source = {
            parts: [{ id: "bolt" }, { id: "plate" }],
            components: [
                { path: "bolt0", part: "bolt", world: moved(1) },
                { path: "frame", world: moved(0) },
                { path: "plate", part: "plate", world: moved(0) },
                { path: "frame/bolt1", part: "bolt", world: moved(2) },
            ],
        };

        // Act
        const placements = partPlacementsOf(source);

        // Assert
        expect([...placements.keys()]).toEqual(["bolt", "plate"]);
        expect(placements.get("bolt")!.map(placement => [placement.path, placement.world[12]])).toEqual([["bolt0", 1], ["frame/bolt1", 2]]);
    });

    it("should place every part of a build without components once, at the origin", () => {
        // Act
        const placements = partPlacementsOf({ parts: [{ id: "a" }, { id: "b" }] });

        // Assert
        expect(placements.get("a")).toEqual([{ path: "a", world: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }]);
        expect(placements.get("b")).toHaveLength(1);
    });

    it("should call placements the same when only their matrices differ", () => {
        // Arrange
        const first = new Map<string, PartPlacement[]>([["bolt", [{ path: "bolt0", world: moved(1) }]]]);
        const movedOnly = new Map<string, PartPlacement[]>([["bolt", [{ path: "bolt0", world: moved(7) }]]]);
        const otherPath = new Map<string, PartPlacement[]>([["bolt", [{ path: "bolt1", world: moved(1) }]]]);
        const otherPart = new Map<string, PartPlacement[]>([["nut", [{ path: "bolt0", world: moved(1) }]]]);
        const more = new Map<string, PartPlacement[]>([["bolt", [{ path: "bolt0", world: moved(1) }, { path: "bolt1", world: moved(1) }]]]);

        // Act
        const results = [movedOnly, otherPath, otherPart, more].map(second => samePlacements(first, second));

        // Assert
        expect(results).toEqual([true, false, false, false]);
    });
});

describe("what decides how a design build looks", () => {
    const options: DesignLookOptions = { drawFaces: true, drawEdges: true, faceColour: "#ff0000", faceOpacity: 1, edgeColour: "#ffffff", edgeWidth: 2, edgeOpacity: 1 };
    const parts = new Map([["a", { appearance: { color: "#123456", faces: [] } }], ["b", {}]]);

    it("should stay the same for the same looks and options and change with either", () => {
        // Act
        const first = designSignatureOf(parts, ["a", "b"], options);
        const again = designSignatureOf(new Map(parts), ["a", "b"], { ...options });
        const otherLook = designSignatureOf(new Map([["a", { appearance: { color: "#654321", faces: [] } }], ["b", {}]]), ["a", "b"], options);
        const otherOptions = (["drawFaces", "drawEdges", "faceColour", "faceOpacity", "edgeColour", "edgeContrast", "wireColour", "edgeWidth", "edgeOpacity"] as const)
            .map(key => designSignatureOf(parts, ["a", "b"], { ...options, [key]: key === "edgeContrast" ? 0.5 : typeof options[key] === "boolean" ? !options[key] : typeof options[key] === "number" ? 0.25 : "#000000" }));

        // Assert
        expect(again).toBe(first);
        expect(otherLook).not.toBe(first);
        expect(new Set([first, ...otherOptions]).size).toBe(otherOptions.length + 1);
    });

    it("should change when a part's shape does, and key its mesh by its shape hash or, without one, its handle", () => {
        // Act
        const first = designSignatureOf(new Map([["a", { shapeHash: "one" }]]), ["a"], options);
        const edited = designSignatureOf(new Map([["a", { shapeHash: "two" }]]), ["a"], options);
        const keys = [designMeshKeyOf({ shapeHash: "one", shape: { hash: 7 } }), designMeshKeyOf({ shape: { hash: 7 } }), designMeshKeyOf({})];

        // Assert
        expect(edited).not.toBe(first);
        expect(keys).toEqual(["one", "handle:7", "handle:undefined"]);
    });

    it("should key one part's own look by its appearance and shape, and the options that decide every part's apart", () => {
        // Act
        const part = designPartKeyOf({ appearance: { color: "#123456", faces: [] }, shapeHash: "one", shape: { hash: 7 } });
        const keys = [
            designPartKeyOf({ appearance: { color: "#123456", faces: [] }, shapeHash: "one", shape: { hash: 8 } }),
            designPartKeyOf({ appearance: { color: "#654321", faces: [] }, shapeHash: "one" }),
            designPartKeyOf({ appearance: { color: "#123456", faces: [] }, shapeHash: "two" }),
        ];
        const lookOptions = designOptionsKeyOf(options);
        const otherOptions = (["drawFaces", "drawEdges", "faceColour", "faceOpacity", "edgeColour", "edgeContrast", "wireColour", "edgeWidth", "edgeOpacity"] as const)
            .map(key => designOptionsKeyOf({ ...options, [key]: key === "edgeContrast" ? 0.5 : typeof options[key] === "boolean" ? !options[key] : typeof options[key] === "number" ? 0.25 : "#000000" }));

        // Assert
        expect(keys[0]).toBe(part);
        expect(keys.slice(1).every(key => key !== part)).toBe(true);
        expect(designOptionsKeyOf({ ...options })).toBe(lookOptions);
        expect(new Set([lookOptions, ...otherOptions]).size).toBe(otherOptions.length + 1);
    });

    it("should change with the analysis range, and with the iso curve color only while iso curves are drawn", () => {
        // Act
        const plain = designOptionsKeyOf(options);
        const ranged = [designOptionsKeyOf({ ...options, analysisMin: 0 }), designOptionsKeyOf({ ...options, analysisMax: 1 })];
        const hiddenIsoColour = designOptionsKeyOf({ ...options, isoCurvesColour: "#00ff00" });
        const drawnIso = [designOptionsKeyOf({ ...options, drawIsoCurves: true, isoCurvesColour: "#00ff00" }), designOptionsKeyOf({ ...options, drawIsoCurves: true, isoCurvesColour: "#0000ff" })];

        // Assert
        expect(new Set([plain, ...ranged]).size).toBe(3);
        expect(hiddenIsoColour).toBe(plain);
        expect(new Set([plain, ...drawnIso]).size).toBe(3);
    });

    it("should change with the coordinate system the drawing is seen in", () => {
        // Act
        const keys = [undefined, Inputs.Base.coordinateSystemEnum.leftHanded, Inputs.Base.coordinateSystemEnum.rightHanded].map(shownIn => designOptionsKeyOf({ ...options, shownIn }));

        // Assert
        expect(new Set(keys).size).toBe(3);
    });

    it("should follow the parts in the order they are placed", () => {
        // Act
        const forward = designSignatureOf(parts, ["a", "b"], options);
        const backward = designSignatureOf(parts, ["b", "a"], options);

        // Assert
        expect(backward).not.toBe(forward);
    });
});

describe("the meshes a drawer keeps across design builds", () => {
    const meshOf = (faces: number): DesignMesh => ({
        faceList: Array.from({ length: faces }, (_unused, faceIndex) => square(faceIndex, 0)),
        edgeList: [{ edgeIndex: 0, vertexCoord: [[0, 0, 0], [1, 0, 0]] }],
    });

    it("should weigh a mesh by its vertex, normal and index numbers and its edge points", () => {
        // Act
        const numbers = meshNumbersOf(meshOf(2));

        // Assert
        expect(numbers).toBe(2 * (12 + 12 + 6) + 6);
    });

    it("should weigh the uvs and the surface analysis values a mesh's faces carry as well", () => {
        // Arrange
        const texturedAndAnalyzed: DesignMesh = {
            faceList: [{ ...square(0, 0), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), analysisValues: new Float32Array([1, 2, 3, 4]) }, { ...square(1, 0), uvs: new Float32Array(0) }],
            edgeList: [],
        };

        // Act
        const numbers = meshNumbersOf(texturedAndAnalyzed);

        // Assert
        expect(numbers).toBe(12 + 12 + 6 + 8 + 4 + 12 + 12 + 6);
    });

    it("should weigh the points of the iso curves a mesh carries as well", () => {
        // Arrange
        const withIsoCurves: DesignMesh = { ...meshOf(1), isoCurveList: [[[0, 0, 0], [1, 0, 0], [2, 0, 0]], [[0, 1, 0], [1, 1, 0]]] };

        // Act
        const numbers = meshNumbersOf(withIsoCurves);

        // Assert
        expect(numbers).toBe(12 + 12 + 6 + 6 + 15);
    });

    it("should write the meshing apart when a surface analysis or iso curves are asked for, and alike when neither is", () => {
        // Arrange
        const meshing = { precision: 0.05, angularDeflection: 0.3, relativeDeflection: false, allowQualityDecrease: true, forceFaceDeflection: false };

        // Act
        const plain = designMeshingTextOf(meshing);
        const notAsked = [
            designMeshingTextOf({ ...meshing, surfaceAnalysis: "none", drawIsoCurves: false, isoCurvesU: 4, isoCurvesV: 4 }),
            designMeshingTextOf({ ...meshing, drawFaces: false, surfaceAnalysis: "gaussian" }),
        ];
        const asked = [
            designMeshingTextOf({ ...meshing, surfaceAnalysis: "gaussian" }),
            designMeshingTextOf({ ...meshing, surfaceAnalysis: "mean" }),
            designMeshingTextOf({ ...meshing, surfaceAnalysis: "mean", draftDirection: [1, 0, 0] }),
            designMeshingTextOf({ ...meshing, surfaceAnalysis: "draftAngle", draftDirection: [0, 0, 1] }),
            designMeshingTextOf({ ...meshing, surfaceAnalysis: "draftAngle", draftDirection: [0, 1, 0] }),
            designMeshingTextOf({ ...meshing, drawIsoCurves: true, isoCurvesU: 4, isoCurvesV: 4 }),
            designMeshingTextOf({ ...meshing, drawIsoCurves: true, isoCurvesU: 6, isoCurvesV: 4 }),
        ];

        // Assert
        expect(notAsked).toEqual([plain, plain]);
        expect(asked[2]).toBe(asked[1]);
        expect(new Set([plain, ...asked]).size).toBe(asked.length);
    });

    it("should key a part's mesh by its shape hash and the meshing options, and keep none for a part without a shape hash", () => {
        // Act
        const keys = [
            designMeshCacheKeyOf({ shapeHash: "a" }, "fine"),
            designMeshCacheKeyOf({ shapeHash: "a" }, "coarse"),
            designMeshCacheKeyOf({ shape: { hash: 7 } }, "fine"),
        ];

        // Assert
        expect(keys).toEqual(["a|fine", "a|coarse", undefined]);
    });

    it("should forget the least recently used mesh beyond its capacity, counting a read as a use", () => {
        // Arrange
        const cache = new DesignMeshCache(2);
        const [first, second, third] = [meshOf(1), meshOf(1), meshOf(1)];
        cache.set("a", first);
        cache.set("b", second);

        // Act
        const read = cache.get("a");
        cache.set("c", third);

        // Assert
        expect(read).toBe(first);
        expect([cache.get("a"), cache.get("b"), cache.get("c")]).toEqual([first, undefined, third]);
        expect(cache.size).toBe(2);
    });

    it("should forget the oldest meshes beyond its budget, keep none heavier than the budget, and count a replaced mesh once", () => {
        // Arrange
        const cache = new DesignMeshCache(10, 110);
        const [light, later] = [meshOf(1), meshOf(1)];
        cache.set("a", light);
        cache.set("b", meshOf(2));

        // Act
        cache.set("b", meshOf(2));
        const replaced = cache.weight;
        cache.set("c", meshOf(4));
        cache.set("d", later);
        const kept = [cache.get("a"), cache.get("c"), cache.get("d")];
        const weight = cache.weight;
        cache.clear();

        // Assert
        expect(replaced).toBe(36 + 66);
        expect(kept).toEqual([undefined, undefined, later]);
        expect(weight).toBe(66 + 36);
        expect([cache.size, cache.weight]).toEqual([0, 0]);
    });
});

describe("a design build laid out for drawing", () => {
    const options: DesignPlanOptions = { drawFaces: true, drawEdges: true, faceColour: "#ff0000", faceOpacity: 1, edgeColour: "#ffffff", edgeWidth: 2, edgeOpacity: 1, precision: 0.01 };
    const moved = (x: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
    const build = (x: number, extra: { path: string; part: string; world: number[] }[] = []) => ({
        parts: [{ id: "bolt", shapeHash: "b1" }, { id: "plate", shape: { hash: 9 } }, { id: "spare", shapeHash: "s1" }],
        components: [{ path: "plate", part: "plate", world: moved(0) }, { path: "bolt0", part: "bolt", world: moved(x) }, ...extra],
    });
    const meshOf = (faces: number): DesignMesh => ({
        faceList: Array.from({ length: faces }, (_unused, faceIndex) => square(faceIndex, 0)),
        edgeList: [],
    });
    const memoryOf = (plan: ReturnType<typeof designDrawPlanOf>, meshes: ReadonlyMap<string, DesignMesh>, precision = options.precision): DesignDrawMemory<DesignMesh> => ({ precision, signature: plan.signature, placements: plan.placements, meshes });

    it("should give each placed part the key its own look has, and a signature the same as the parts and options give", () => {
        // Arrange
        const built = build(1);

        // Act
        const plan = designDrawPlanOf(built, options, undefined);

        // Assert
        expect([...plan.partKeys]).toStrictEqual(plan.placed.map(id => [id, designPartKeyOf(plan.parts.get(id)!)]));
        expect(plan.signature).toBe(designSignatureOf(plan.parts, plan.placed, options));
    });

    it("should place the parts the components place, in their order, leave out a component's part the build lacks, and key each one's mesh", () => {
        // Act
        const plan = designDrawPlanOf(build(1, [{ path: "ghost0", part: "ghost", world: moved(3) }]), options, undefined);

        // Assert
        expect(plan.placed).toEqual(["plate", "bolt"]);
        expect([...plan.placements.keys()]).toEqual(["plate", "bolt", "ghost"]);
        expect([...plan.meshKeys]).toEqual([["plate", "handle:9"], ["bolt", "b1"]]);
        expect(plan.parts.get("spare")).toEqual({ id: "spare", shapeHash: "s1" });
        expect(plan.signature).toBe(designSignatureOf(plan.parts, ["plate", "bolt"], options));
        expect(plan.posesOnly).toBe(false);
    });

    it("should only move the parts when the drawing it replaces looks the same and places the same parts at the same paths", () => {
        // Arrange
        const first = designDrawPlanOf(build(1), options, undefined);
        const memory = memoryOf(first, new Map());

        // Act
        const results = [
            designDrawPlanOf(build(5), options, memory).posesOnly,
            designDrawPlanOf(build(5), { ...options, precision: 0.1 }, memory).posesOnly,
            designDrawPlanOf(build(5), { ...options, faceColour: "#00ff00" }, memory).posesOnly,
            designDrawPlanOf(build(5, [{ path: "bolt1", part: "bolt", world: moved(2) }]), options, memory).posesOnly,
        ];

        // Assert
        expect(results).toEqual([true, false, false, false]);
    });

    it("should take each mesh from the drawing it replaces, then the cache, and mesh the rest in one call that fills the cache", async () => {
        // Arrange
        const plan = designDrawPlanOf({
            parts: [{ id: "kept", shapeHash: "k" }, { id: "cached", shapeHash: "c" }, { id: "fresh", shapeHash: "f" }, { id: "loose", shape: { hash: 4 } }],
        }, options, undefined);
        const [kept, cached, fresh, loose] = [meshOf(1), meshOf(2), meshOf(3), meshOf(4)];
        const cache = new DesignMeshCache<DesignMesh>();
        cache.set("c|fine", cached);
        cache.set("k|fine", meshOf(5));
        const asked: string[][] = [];

        // Act
        const meshes = await designMeshesOf(plan, options, memoryOf(plan, new Map([["k", kept]])), "fine", cache, parts => {
            asked.push(parts.map(part => part.id));
            return Promise.resolve([fresh, loose]);
        });

        // Assert
        expect([...meshes]).toEqual([["kept", kept], ["cached", cached], ["fresh", fresh], ["loose", loose]]);
        expect(asked).toEqual([["fresh", "loose"]]);
        expect([cache.get("f|fine"), cache.size]).toEqual([fresh, 3]);
    });

    it("should ignore the meshes of a drawing made at another precision, and mesh nothing when every part has one", async () => {
        // Arrange
        const plan = designDrawPlanOf({ parts: [{ id: "kept", shapeHash: "k" }] }, options, undefined);
        const [old, cached] = [meshOf(1), meshOf(2)];
        const cache = new DesignMeshCache<DesignMesh>();
        cache.set("k|fine", cached);
        let calls = 0;

        // Act
        const meshes = await designMeshesOf(plan, options, memoryOf(plan, new Map([["k", old]]), 0.5), "fine", cache, () => {
            calls++;
            return Promise.resolve([]);
        });

        // Assert
        expect(meshes.get("kept")).toBe(cached);
        expect(calls).toBe(0);
    });

    it("should keep a plan's meshes by their mesh keys, leaving out a part without one", () => {
        // Arrange
        const plan = designDrawPlanOf(build(1), options, undefined);
        const mesh = meshOf(1);

        // Act
        const byKey = meshesByKeyOf(plan, new Map([["bolt", mesh]]));

        // Assert
        expect([...byKey]).toEqual([["b1", mesh]]);
    });
});
