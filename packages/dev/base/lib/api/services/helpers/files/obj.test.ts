import { describe, expect, it } from "vitest";
import { partsOfMeshFile } from "./mesh-file-parts";
import type { MeshFilePart } from "./mesh-file-types";

const POINTS = "v 0 0 0\nv 2 0 0 0.5 0.5 0.5\nv 2 1 0\nv 0 1 0\n";

const partsOf = (text: string): MeshFilePart[] => partsOfMeshFile(new TextEncoder().encode(text));

const cornersOf = ({ mesh }: MeshFilePart): number[][] => mesh.indices.map(at => mesh.positions.slice(at * 3, at * 3 + 3));

const areasOf = (part: MeshFilePart): number[] => {
    const corners = cornersOf(part);
    return Array.from({ length: corners.length / 3 }, (_, at) => {
        const [[ax, ay], [bx, by], [cx, cy]] = corners.slice(at * 3, at * 3 + 3) as [[number, number], [number, number], [number, number]];
        return ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
    });
};

describe("the parts of an OBJ file", () => {
    it("should be named by their object and group, in the file's own axes", () => {
        // Act
        const parts = partsOf(`# made by hand\n${POINTS}o arm\nf 1 2 3\ng plate\nf 1 3 4\no hand\nf 1 2 4\n`);

        // Assert
        expect(parts.map(({ names }) => names)).toEqual([["arm"], ["arm", "plate"], ["hand"]]);
        expect(cornersOf(parts[0]!)).toEqual([[0, 0, 0], [2, 0, 0], [2, 1, 0]]);
    });

    it("should fan out faces of any size, over lines that go on", () => {
        // Act
        const [part] = partsOf(`${POINTS}f 1 2 \\\r\n3 4\r\n`);

        // Assert
        expect(part!.mesh.indices).toHaveLength(6);
        expect(new Set(cornersOf(part!).map(String))).toEqual(new Set(["0,0,0", "2,0,0", "2,1,0", "0,1,0"]));
    });

    it.each([0, 1, 2, 3, 4, 5])("should cover a face that is not convex once, and nothing outside it, from its corner %i on", first => {
        // Arrange
        const corners = [1, 2, 3, 4, 5, 6];
        const face = [...corners.slice(first), ...corners.slice(0, first)].join(" ");

        // Act
        const [part] = partsOf(`v 0 0 0\nv 4 0 0\nv 4 1 0\nv 1 1 0\nv 1 4 0\nv 0 4 0\nf ${face}\n`);

        // Assert
        const areas = areasOf(part!);
        expect(areas).toHaveLength(4);
        expect(areas.every(area => area > 0)).toBe(true);
        expect(areas.reduce((sum, area) => sum + area)).toBeCloseTo(7, 9);
        expect(part!.mesh.normals!.filter((_, at) => at % 3 === 2).every(z => z > 0.99)).toBe(true);
    });

    it("should fan a convex face out from its first corner, with a point along an edge too", () => {
        // Act
        const [part] = partsOf(`v 0 0 0\nv 1 0 0\nv 2 0 0\nv 2 2 0\nv 0 2 0\nvn 0 0 1\nf ${[4, 5, 1, 2, 3].map(point => `${point}//1`).join(" ")}\n`);

        // Assert
        expect(cornersOf(part!)).toEqual([[2, 2, 0], [0, 2, 0], [0, 0, 0], [2, 2, 0], [0, 0, 0], [1, 0, 0], [2, 2, 0], [1, 0, 0], [2, 0, 0]]);
    });

    it("should count from the last point back when a number is below 0", () => {
        // Act
        const [part] = partsOf(`${POINTS}f -4 -3 -2\nv 9 9 9\n`);

        // Assert
        expect(cornersOf(part!)).toEqual([[0, 0, 0], [2, 0, 0], [2, 1, 0]]);
    });

    it("should be read past a comment behind its points, normals and faces, and keep a name that holds the sign of one", () => {
        // Act
        const [part] = partsOf("v 0 0 0 # start\nv 2 0 0#\nv 2 1 0 # 9 9\nvn 0 0 -1 # down\ng plate #2\nf 1//1 2//1 3//1 # 4\n");

        // Assert
        expect(part!.names).toEqual(["plate #2"]);
        expect(cornersOf(part!)).toEqual([[0, 0, 0], [2, 0, 0], [2, 1, 0]]);
        expect(part!.mesh.normals).toEqual([0, 0, -1, 0, 0, -1, 0, 0, -1]);
    });

    it("should keep its shape and the numbers it is written with far away from the middle of the file", () => {
        // Act
        const [part] = partsOf("v 500000.1 0 0\nv 500000.11 0 0\nv 500000.11 0.01 0\nf 1 2 3\n");

        // Assert
        expect(cornersOf(part!)).toEqual([[500000.1, 0, 0], [500000.11, 0, 0], [500000.11, 0.01, 0]]);
        expect(part!.mesh.normals).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    });

    it("should be shaded by the normals its faces name, and by its shape when one corner has none", () => {
        // Arrange
        const normals = "vn 0 0 -1\n";

        // Act
        const [given, missing] = [`${POINTS}${normals}f 1//1 2//1 3/7/1\n`, `${POINTS}${normals}f 1//1 2//1 3\n`].map(text => partsOf(text)[0]!.mesh.normals);

        // Assert
        expect([given, missing]).toEqual([[0, 0, -1, 0, 0, -1, 0, 0, -1], [0, 0, 1, 0, 0, 1, 0, 0, 1]]);
    });

    it("should be read soon where a line of numbers ends in a long comment with a carriage return in it", () => {
        // Arrange
        const text = `v 0 0 0 ${"#".repeat(150_000)}\rx\nv 2 0 0 # the #2 corner\nv 2 1 0\nf 1 2 3\n`;
        const start = performance.now();

        // Act
        const parts = partsOf(text);

        // Assert
        expect(parts.flatMap(cornersOf)).toEqual([[0, 0, 0], [2, 0, 0], [2, 1, 0]]);
        expect(performance.now() - start).toBeLessThan(3000);
    });

    it.each(["g\n", "o \n", "vp 0.5 1\n", "mg 1 2\n", "maplib a.map\n", "lod 2\n"])("should be known by its first lines with %j among them", opening => {
        // Act
        const parts = partsOf(`${opening}${POINTS}f 1 2 3\n`);

        // Assert
        expect(parts.flatMap(cornersOf)).toEqual([[0, 0, 0], [2, 0, 0], [2, 1, 0]]);
    });

    it.each([
        ["a point it does not have", `${POINTS}f 1 2 5\n`, "uses point 4 of the 4 it has"],
        ["the point 0, as it counts from 1", `${POINTS}f 0 1 2\n`, "uses point -1 of the 4 it has"],
        ["a point cut short", `${POINTS}v 1 2\nf 1 2 3\n`, "is not three finite numbers"],
        ["no face", POINTS, "holds no triangles"],
        ["other words", "once upon a time\nthere was a robot\n", "it has to be a glb, an STL, a Collada file or an OBJ"],
    ])("should be refused with %s", (_, text, message) => {
        // Act
        const act = (): unknown => partsOf(text);

        // Assert
        expect(act).toThrow(message);
    });
});
