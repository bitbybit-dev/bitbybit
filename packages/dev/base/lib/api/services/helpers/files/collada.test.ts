import { describe, expect, it } from "vitest";
import { partsOfMeshFile } from "./mesh-file-parts";
import type { MeshFilePart } from "./mesh-file-types";

const POSITIONS = "0 0 0 2 0 0 2 1 0 0 1 0";
const TRIANGLES = "<triangles count=\"1\" material=\"skin\"><input semantic=\"VERTEX\" source=\"#v\" offset=\"0\"/><p>0 1 2</p></triangles>";

interface Written {
    faces?: string;
    nodes?: string;
    asset?: string;
    more?: string;
    positions?: string;
    vertices?: string;
}

const collada = ({ faces = TRIANGLES, nodes = "<node name=\"plate\"><instance_geometry url=\"#g\"/></node>", asset = "", more = "", positions = `<float_array id="a">${POSITIONS}</float_array>`, vertices = "" }: Written = {}): Uint8Array =>
    new TextEncoder().encode(`<?xml version="1.0"?>
        <!-- Copyright of the maker -->
        <COLLADA version="1.4.1"><asset>${asset}</asset>${more}
        <library_geometries><geometry id="g"><mesh>
            <source id="p">${positions}</source>
            <source id="n"><float_array>0 0 1 0 0 -1</float_array></source>
            <vertices id="v"><input semantic="POSITION" source="#p"/>${vertices}</vertices>${faces}
        </mesh></geometry></library_geometries>
        <library_visual_scenes><visual_scene id="other"><node><instance_geometry url="#g"/></node></visual_scene><visual_scene id="s">${nodes}</visual_scene></library_visual_scenes>
        <scene><instance_visual_scene url="#s"/></scene></COLLADA>`);

const cornersOf = ({ mesh }: MeshFilePart): number[][] => mesh.indices.map(at => mesh.positions.slice(at * 3, at * 3 + 3).map(value => Math.round(value * 1e6) / 1e6 + 0));

const cornersIn = (written: Written): number[][] => partsOfMeshFile(collada(written)).flatMap(cornersOf);

const spread = (stride: string, offset = "0"): string => `<float_array>${POSITIONS}</float_array><technique_common><accessor stride="${stride}" offset="${offset}"/></technique_common>`;

const inputs = (faces: string, count = "", runs = "<p>0 1 2 3</p>"): string => `<${faces}><input semantic="VERTEX" source="#v" offset="0"/>${count}${runs}</${faces}>`;

describe("the parts of a Collada file", () => {
    it("should be named by the nodes above them, in the scene the file shows", () => {
        // Act
        const parts = partsOfMeshFile(collada({ nodes: "<node name=\"arm\"><node id=\"hand\"><instance_geometry url=\"#g\"/></node></node>" }));

        // Assert
        expect(parts.map(({ names }) => names)).toEqual([["arm", "hand"]]);
        expect(parts.flatMap(cornersOf)).toEqual([[0, 0, 0], [2, 0, 0], [2, 1, 0]]);
    });

    it("should keep the file's own axes whichever it calls up, and be in meters", () => {
        // Act
        const corners = cornersIn({ asset: "<unit name=\"millimeter\" meter=\"0.001\"/><up_axis>Y_UP</up_axis>" });

        // Assert
        expect(corners).toEqual([[0, 0, 0], [0.002, 0, 0], [0.002, 0.001, 0]]);
    });

    it.each([
        ["a move and then a turn", "<translate>10 0 0</translate><rotate>0 0 2 90</rotate>", [[10, 0, 0], [10, 2, 0], [9, 2, 0]]],
        ["a turn and then a move", "<rotate>0 0 1 90</rotate><translate>10 0 0</translate>", [[0, 10, 0], [0, 12, 0], [-1, 12, 0]]],
        ["a scale", "<scale>2 3 1</scale>", [[0, 0, 0], [4, 0, 0], [4, 3, 0]]],
        ["a matrix written row by row", "<matrix>1 0 0 5 0 1 0 6 0 0 1 7 0 0 0 1</matrix>", [[5, 6, 7], [7, 6, 7], [7, 7, 7]]],
    ])("should stand where %s puts them", (_, move, placed) => {
        // Act
        const corners = cornersIn({ nodes: `<node>${move}<instance_geometry url="#g"/></node>` });

        // Assert
        expect(corners).toEqual(placed);
    });

    it("should be placed by every node above them, those of a library too", () => {
        // Act
        const corners = cornersIn({
            more: "<library_nodes><node id=\"kept\"><translate>0 0 1</translate><instance_geometry url=\"#g\"/></node></library_nodes>",
            nodes: "<node><translate>0 5 0</translate><instance_node url=\"#kept\"/></node>",
        });

        // Assert
        expect(corners).toEqual([[0, 5, 1], [2, 5, 1], [2, 6, 1]]);
    });

    it("should face the same way once a node turns them over", () => {
        // Act
        const corners = cornersIn({ nodes: "<node><scale>-1 1 1</scale><instance_geometry url=\"#g\"/></node>" });

        // Assert
        expect(corners).toEqual([[0, 0, 0], [-2, 1, 0], [-2, 0, 0]]);
    });

    const SQUARE = [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 0, 0], [2, 1, 0], [0, 1, 0]];

    it.each([
        ["faces of any size", inputs("polylist", "<vcount>3 4</vcount>", "<p>0 1 2 0 1 2 3</p>"), [...SQUARE.slice(0, 3), ...SQUARE]],
        ["faces written one by one", inputs("polygons", "", "<p>0 1 2 3</p><p>0 1 2</p>"), [...SQUARE, ...SQUARE.slice(0, 3)]],
        ["fans", inputs("trifans"), SQUARE],
        ["strips", inputs("tristrips", "", "<p>0 1 3 2</p><p>0 1 2</p>"), [[0, 0, 0], [2, 0, 0], [0, 1, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0], [0, 0, 0], [2, 0, 0], [2, 1, 0]]],
    ])("should be read from %s", (_, faces, corners) => {
        // Act
        const read = partsOfMeshFile(collada({ faces }));

        // Assert
        const sorted = (list: number[][]): string[] => list.map(corner => corner.join(" ")).sort();
        expect(sorted(read.flatMap(cornersOf))).toEqual(sorted(corners));
        expect(read.flatMap(({ mesh }) => mesh.normals ?? []).filter((_value, at) => at % 3 === 2).every(z => z > 0.99)).toBe(true);
    });

    it.each([
        ["faces of any size", inputs("polylist", "<vcount>2 6 3</vcount>", "<p>0 1 1 2 3 4 5 0 0 1 2</p>")],
        ["faces written one by one", inputs("polygons", "", "<p>0 1</p><p>1 2 3 4 5 0</p><p>0 1 2</p>")],
    ])("should cover a face that is not convex once in %s", (_, faces) => {
        // Arrange
        const positions = "<float_array>0 0 0 4 0 0 4 1 0 1 1 0 1 4 0 0 4 0</float_array>";

        // Act
        const corners = cornersIn({ faces, positions });

        // Assert
        const areas = Array.from({ length: corners.length / 3 }, (_value, at) => {
            const [[ax, ay], [bx, by], [cx, cy]] = corners.slice(at * 3, at * 3 + 3) as [[number, number], [number, number], [number, number]];
            return ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
        });
        expect(areas).toHaveLength(5);
        expect(areas.every(area => area > 0)).toBe(true);
        expect(areas.reduce((sum, area) => sum + area)).toBeCloseTo(7 + 2, 9);
    });

    it("should be shaded by the normals a corner names apart from its point", () => {
        // Arrange
        const faces = "<triangles><input semantic=\"NORMAL\" source=\"#n\" offset=\"1\"/><input semantic=\"VERTEX\" source=\"#v\" offset=\"0\"/><p>0 1 1 1 2 1 0 0 2 0 3 0</p></triangles>";

        // Act
        const [part] = partsOfMeshFile(collada({ faces }));

        // Assert
        expect(part!.mesh.normals!.filter((_, at) => at % 3 === 2)).toEqual([-1, -1, -1, 1, 1, 1]);
        expect(part!.mesh.indices).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it("should be shaded by the normals of its points, and read numbers that lie further apart", () => {
        // Arrange
        const positions = "<float_array>9 0 0 0 7 2 0 0 7 2 1 0 7</float_array><technique_common><accessor stride=\"4\" offset=\"1\"/></technique_common>";

        // Act
        const [part] = partsOfMeshFile(collada({ positions, vertices: "<input semantic=\"NORMAL\" source=\"#far\"/>", more: "", faces: `<source id="far"><float_array>0 0 1 0 0 1 0 0 1</float_array></source>${TRIANGLES}` }));

        // Assert
        expect(cornersOf(part!)).toEqual([[0, 0, 0], [2, 0, 0], [2, 1, 0]]);
        expect(part!.mesh.normals).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    });

    it("should have the plain color of the material their node gives them", () => {
        // Arrange
        const more = "<library_effects><effect id=\"e\"><profile_COMMON><technique><phong><diffuse><color>1 0.5 0 1</color></diffuse></phong></technique></profile_COMMON></effect></library_effects><library_materials><material id=\"orange\"><instance_effect url=\"#e\"/></material></library_materials>";
        const nodes = "<node><instance_geometry url=\"#g\"><bind_material><technique_common><instance_material symbol=\"skin\" target=\"#orange\"/></technique_common></bind_material></instance_geometry></node>";

        // Act
        const looks = [collada({ more, nodes }), collada({ more })].map(file => partsOfMeshFile(file)[0]!.look?.color);

        // Assert
        expect(looks).toEqual(["#ff8000", undefined]);
    });

    it.each([
        ["nodes that hold themselves", { nodes: "<node id=\"loop\"><instance_node url=\"#loop\"/></node>" }, "nodes that hold themselves"],
        ["a point it does not have", { faces: inputs("triangles", "", "<p>0 1 9</p>") }, "uses point 9 of the 4 it has"],
        ["words for numbers", { faces: inputs("triangles", "", "<p>0 one 2</p>") }, "something else than finite numbers in <p>"],
        ["a node that looks at a point", { nodes: "<node><lookat>0 0 0 1 1 1 0 0 1</lookat><instance_geometry url=\"#g\"/></node>" }, "places a node by <lookat>"],
        ["a matrix cut short", { nodes: "<node><matrix>1 0 0</matrix><instance_geometry url=\"#g\"/></node>" }, "a matrix that has not 16 numbers"],
        ["faces with holes", { faces: "<polygons><input semantic=\"VERTEX\" source=\"#v\" offset=\"0\"/><ph><p>0 1 2</p><h>0 1 2</h></ph></polygons>" }, "faces with holes"],
        ["points that come in twos", { positions: spread("2") }, "by a stride of 2; it must be a whole number from 3"],
        ["points that never go on", { positions: spread("0") }, "by a stride of 0"],
        ["points a hair apart", { positions: spread("0.00000001") }, "by a stride of 0.00000001"],
        ["points that start before the first", { positions: spread("3", "-1") }, "from an offset of -1"],
        ["more corners than it writes", { faces: inputs("polylist", "<vcount>3 100000000</vcount>", "<p>0 1 2 3</p>") }, "faces of 100000003 corners together, where it writes 4"],
        ["faces of no size", { faces: inputs("polylist", "<vcount>-1 5</vcount>", "<p>0 1 2 3</p>") }, "a face of -1 corners"],
        ["faces of part of a corner", { faces: inputs("polylist", "<vcount>3.5</vcount>", "<p>0 1 2 3</p>") }, "a face of 3.5 corners"],
        ["corners that start before the first", { faces: "<trifans><input semantic=\"VERTEX\" source=\"#v\" offset=\"-1\"/><p>0 1 2 3</p></trifans>" }, "from an offset of -1"],
        ["lines alone", { faces: inputs("lines") }, "holds no triangles"],
    ])("should be refused with %s", (_, written, message) => {
        // Act
        const act = (): unknown => partsOfMeshFile(collada(written));

        // Assert
        expect(act).toThrow(message);
    });

    it("should be drawn as often as its nodes ask, until that makes far more than the file holds", () => {
        // Arrange
        const many = inputs("polylist", `<vcount>${"4 ".repeat(1000)}</vcount>`, `<p>${"0 1 2 3 ".repeat(1000)}</p>`);
        const nodes = (count: number): string => `<node>${"<instance_geometry url=\"#g\"/>".repeat(count)}</node>`;

        // Act
        const act = (): unknown => partsOfMeshFile(collada({ faces: many, nodes: nodes(1600) }));

        // Assert
        expect(partsOfMeshFile(collada({ faces: many, nodes: nodes(3) }))).toHaveLength(3);
        expect(act).toThrow("places its meshes so often that they make more triangles than are read");
    });

    it("should be refused when a small file places a tiny mesh more often than can be built", () => {
        // Arrange
        const twice = (level: number): string => `<node id="n${level}">${`<instance_node url="#n${level + 1}"/>`.repeat(4)}</node>`;
        const nodes = `${[0, 1, 2, 3, 4, 5, 6].map(twice).join("")}<node id="n7">${"<instance_geometry url=\"#g\"/>".repeat(20)}</node>`;

        // Act
        const act = (): unknown => partsOfMeshFile(collada({ nodes }));

        // Assert
        expect(act).toThrow("places its meshes so often that they make more triangles than are read");
    });

    it("should be read soon where nodes stand a long list of meshes without triangles, moved often, over and over", () => {
        // Arrange
        const more = `<library_nodes><node id="busy">${"<translate>0 0 0</translate>".repeat(2000)}${"<instance_geometry url=\"#none\"/>".repeat(2000)}</node></library_nodes>`;
        const nodes = `<node><instance_geometry url="#g"/>${"<instance_node url=\"#busy\"/>".repeat(20_000)}</node>`;
        const file = collada({ more, nodes });
        const start = performance.now();

        // Act
        const parts = partsOfMeshFile(file);

        // Assert
        expect(parts).toHaveLength(1);
        expect(performance.now() - start).toBeLessThan(3000);
    });

    it("should be read soon where many faces share points with a long list of inputs, and many materials an effect", () => {
        // Arrange
        const more = `<library_effects><effect id="e">${"<extra/>".repeat(12_000)}<diffuse><color>1 0.5 0 1</color></diffuse></effect></library_effects><library_materials>${"<material id=\"m\"><instance_effect url=\"#e\"/></material>".repeat(12_000)}</library_materials>`;
        const file = collada({ more, faces: TRIANGLES.repeat(12_000), vertices: "<input semantic=\"OTHER\" source=\"#p\"/>".repeat(12_000) });
        const start = performance.now();

        // Act
        const parts = partsOfMeshFile(file);

        // Assert
        expect(parts).toHaveLength(12_000);
        expect(performance.now() - start).toBeLessThan(3000);
    });

    it("should keep its shape far away from the middle of the file", () => {
        // Act
        const [part] = partsOfMeshFile(collada({ nodes: "<node><translate>500000.25 0 0</translate><scale>0.01 0.01 0.01</scale><instance_geometry url=\"#g\"/></node>" }));

        // Assert
        expect(cornersOf(part!)).toEqual([[500000.25, 0, 0], [500000.27, 0, 0], [500000.27, 0.01, 0]]);
        expect(part!.mesh.normals).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    });

    it("should be refused when the file is cut off", () => {
        // Act
        const act = (): unknown => partsOfMeshFile(collada().slice(0, 600));

        // Assert
        expect(act).toThrow(/^The Collada file ends /u);
    });
});
