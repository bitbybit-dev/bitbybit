import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { subdBridgeFaces } from "./bridging";
import { subdConnectPoints, subdSplitEdges } from "./cuts";
import { subdDissolveEdges } from "./dissolve";
import { draftOfCage, finishedCage } from "./draft";
import { subdExtrudeEdges } from "./edge-extrude";
import { subdExtrudeFaces, subdInsetFaces } from "./extrude";
import { subdToMesh } from "./limit";
import { subdInsertEdgeLoop } from "./loops";
import { subdCrease, subdTagFaces } from "./marks";
import { subdMovePoints } from "./moves";
import { subdSubdivideCage } from "./subdivided-cage";
import { subdMirror, subdSymmetrize } from "./symmetry";
import { subdThicken } from "./thicken";
import { subdDeleteFaces, subdMergePoints, subdWeldPoints } from "./welding";
import { gridCage, seamedTube, withHeightUvs } from "./__test__/subd-samples";
import type { EditRequest, SubdCage } from "./subd-types";

type Point2 = Inputs.Base.Point2;

const TESTING: EditRequest = { request: "Testing", property: "cage" };

const named = (cage: SubdCage): SubdCage => ({ ...cage, pointIds: cage.points.map((_, at) => `p${at}`), faceIds: cage.faces.map((_, at) => `f${at}`) });

const withPlanarUvs = (cage: SubdCage): SubdCage => ({ ...cage, uvs: { coordinates: cage.points.map(([x, y]) => [x, y]) } });

const uvAtCorner = (cage: SubdCage, face: number, corner: number): Point2 => {
    const uvs = cage.uvs!;
    return uvs.coordinates[(uvs.faces ?? cage.faces)[face]![corner]!]!;
};

const cornerUvsOf = (cage: SubdCage): Map<string, Point2> => new Map(cage.faces.flatMap((corners, face) => corners.map((point, corner): [string, Point2] => [`${cage.faceIds![face]!} ${cage.pointIds![point]!}`, uvAtCorner(cage, face, corner)])));

const uvsAtPoint = (cage: SubdCage, id: string): Point2[] => {
    const point = cage.pointIds!.indexOf(id);
    const found = cage.faces.flatMap((corners, face) => corners.flatMap((corner, at) => (corner === point ? [uvAtCorner(cage, face, at)] : [])));
    return [...new Map(found.map((uv) => [uv.join(), uv])).values()].sort((one, other) => one[0] - other[0]);
};

const widestUSpan = (cage: SubdCage): number => Math.max(...cage.faces.map((corners, face) => {
    const us = corners.map((_, corner) => uvAtCorner(cage, face, corner)[0]);
    return Math.max(...us) - Math.min(...us);
}));

const uvOf = (cage: SubdCage, id: string): Point2 => cage.uvs!.coordinates[cage.pointIds!.indexOf(id)]!;

const limitTexture = (mesh: Inputs.Base.IndexedMesh): string[] => Array.from({ length: mesh.positions.length / 3 }, (_, at) => [...mesh.positions.slice(at * 3, at * 3 + 3), ...mesh.uvs!.slice(at * 2, at * 2 + 2)].map((value) => value.toFixed(9)).join()).sort();

const POINT_NAMES: readonly ((at: number) => string)[] = [(at) => `p${at}`, (at) => `p${at - 1}-p${at + 1}`, (at) => `p${at - 2}.x`, (at) => `p${at - 3}.i-p${at}#1`];
const FACE_NAMES: readonly ((at: number) => string)[] = [(at) => `f${at}`, (at) => `f${at - 1}.k`, (at) => `f${at - 2}.s1`, (at) => `f${at - 3}.t#1`];

const misleadinglyNamed = (cage: SubdCage): SubdCage => ({
    ...cage,
    pointIds: cage.points.map((_, at) => POINT_NAMES[at % POINT_NAMES.length]!(at)),
    faceIds: cage.faces.map((_, at) => FACE_NAMES[at % FACE_NAMES.length]!(at)),
});

const everyCornerUv = (cage: SubdCage): Point2[][] => cage.faces.map((corners, face) => corners.map((_, corner) => uvAtCorner(cage, face, corner)));

const edgeOf = (cage: SubdCage, a: number, b: number): { a: string; b: string } => ({ a: cage.pointIds![a]!, b: cage.pointIds![b]! });

const facesOf = (cage: SubdCage, ...faces: number[]): string[] => faces.map((face) => cage.faceIds![face]!);

const pointsOf = (cage: SubdCage, ...points: number[]): string[] => points.map((point) => cage.pointIds![point]!);

const ACROSS_SEAM = { origin: [0, 0, 0] as [number, number, number], normal: [0, 0, 1] as [number, number, number] };

describe("where an edit's points and faces come from", () => {
    it.each<[string, (cage: SubdCage) => SubdCage]>([
        ["extrudes faces", (cage) => subdExtrudeFaces(cage, facesOf(cage, 5, 6), 0.4, undefined, 0.8, undefined)],
        ["insets faces", (cage) => subdInsetFaces(cage, facesOf(cage, 5, 7), 0.1, undefined)],
        ["extrudes edges", (cage) => subdExtrudeEdges(cage, [edgeOf(cage, 5, 0), edgeOf(cage, 0, 1)], 0.5, undefined, undefined)],
        ["inserts a loop up the tube", (cage) => subdInsertEdgeLoop(cage, edgeOf(cage, 0, 6), 0.3)],
        ["inserts a loop along the tube", (cage) => subdInsertEdgeLoop(cage, edgeOf(cage, 5, 0), 0.3)],
        ["splits edges", (cage) => subdSplitEdges(cage, [edgeOf(cage, 0, 6), edgeOf(cage, 6, 11), edgeOf(cage, 7, 8)], 0.25)],
        ["connects points", (cage) => subdConnectPoints(cage, pointsOf(cage, 5, 6, 13))],
        ["mirrors", (cage) => subdMirror(cage, ACROSS_SEAM, 1e-6)],
        ["symmetrizes", (cage) => subdSymmetrize(cage, { origin: [0, 0, 1], normal: [0, 0, 1] }, 1e-6)],
        ["thickens", (cage) => subdThicken(cage, 0.1, "inside", 10, undefined, undefined)],
        ["thickens with a loop near the rim", (cage) => subdThicken(cage, 0.1, "both", 2, undefined, undefined, 0.2)],
        ["bridges faces", (cage) => subdBridgeFaces(cage, facesOf(cage, 0)[0], facesOf(cage, 3)[0], undefined)],
        ["dissolves an edge", (cage) => subdDissolveEdges(cage, [edgeOf(cage, 6, 7)])],
        ["subdivides", (cage) => subdSubdivideCage(cage, 1)],
    ])("should lay the same texture whatever the points and faces are called when an edit %s", (_, edit) => {
        // Arrange
        const tube = seamedTube(6, 2);

        // Act
        const plain = edit(named(tube));
        const misled = edit(misleadinglyNamed(tube));

        // Assert
        expect(misled.faces).toEqual(plain.faces);
        expect(everyCornerUv(misled)).toEqual(everyCornerUv(plain));
    });

    it("should give a point on a split edge that ends in another edge's point the coordinate halfway along its own edge", () => {
        // Arrange
        const triangle = named({ points: [[0, 0, 0], [4, 0, 0], [0, 4, 0]], faces: [[0, 1, 2]] });
        const halved = subdSplitEdges(withPlanarUvs(triangle), [{ a: "p0", b: "p1" }, { a: "p1", b: "p2" }], 0.5);

        // Act
        const cut = subdSplitEdges(subdConnectPoints(halved, ["p0-p1", "p2"]), [{ a: "p0-p1", b: "p2" }], 0.5);

        // Assert
        expect(uvsAtPoint(cut, "p0-p1-p2")).toEqual([[1, 2]]);
    });

    it("should read every part of a face cut twice in one edit from the face it was cut from", () => {
        // Arrange
        const hexagon = withPlanarUvs(named({ points: [[0, 0, 0], [2, 0, 0], [3, 1, 0], [2, 2, 0], [0, 2, 0], [-1, 1, 0]], faces: [[0, 1, 2, 3, 4, 5]] }));

        // Act
        const cut = subdConnectPoints(hexagon, ["p0", "p2", "p5"]);

        // Assert
        expect(cut.faceIds).toHaveLength(3);
        everyCornerUv(cut).forEach((corners, face) => expect(corners).toEqual(cut.faces[face]!.map((point) => cut.points[point]!.slice(0, 2))));
    });
});

describe("texture coordinates carried through cage edits", () => {
    it("should keep the coordinates as given, in a copy of their own, when an edit only moves points, creases edges or tags faces", () => {
        // Arrange
        const tube = seamedTube(6, 2);

        // Act
        const edited = [subdMovePoints(tube, ["p0", "p7"], [0, 0, 0.5]), subdCrease(tube, [{ a: "p0", b: "p6" }], 3), subdTagFaces(tube, "band", ["f0"])];

        // Assert
        edited.forEach((cage) => {
            expect(cage.uvs).toStrictEqual(tube.uvs);
            expect(cage.uvs).not.toBe(tube.uvs);
        });
    });

    it("should continue a seam through the point an edge loop adds on it, so no face spans the texture", () => {
        // Arrange
        const tube = seamedTube(6, 2);

        // Act
        const looped = subdInsertEdgeLoop(tube, { a: "p0", b: "p6" }, 0.25);

        // Assert
        const height = looped.points[looped.pointIds!.indexOf("p0-p6")]![2];
        expect(uvsAtPoint(looped, "p0-p6")).toEqual([[0, height / 2], [1, height / 2]]);
        expect(widestUSpan(looped)).toBeLessThan(0.5);
        expect(looped.uvs!.faces).toHaveLength(looped.faces.length);
    });

    it("should keep the coordinate of every face corner an edge loop keeps, the corners of the faces it splits included", () => {
        // Arrange
        const tube = seamedTube(6, 3);
        const before = cornerUvsOf(named(tube));

        // Act
        const after = cornerUvsOf(subdInsertEdgeLoop(tube, { a: "p0", b: "p6" }, 0.4));

        // Assert
        before.forEach((uv, key) => {
            const [face, point] = key.split(" ");
            expect(after.get(key) ?? after.get(`${face!}.l ${point!}`), key).toEqual(uv);
        });
    });

    it("should give the side faces of a face extruded beside a seam the coordinates of the face's own side", () => {
        // Arrange
        const tube = seamedTube(6, 2);

        // Act
        const extruded = subdExtrudeFaces(tube, ["f5"], 0.5, undefined, 1, undefined);

        // Assert
        const sides = extruded.faceIds!.flatMap((id, face) => (id.startsWith("f5.s") ? [face] : []));
        expect(sides).toHaveLength(4);
        sides.forEach((face) => extruded.faces[face]!.forEach((_, corner) => expect(uvAtCorner(extruded, face, corner)[0]).toBeGreaterThanOrEqual(5 / 6)));
    });

    it("should give a face that takes a merged point the coordinate it has in the face around it sharing the most points", () => {
        // Arrange
        const tube = seamedTube(6, 1);

        // Act
        const merged = subdMergePoints(tube, ["p0", "p5"]);

        // Assert
        expect(merged.pointIds).not.toContain("p5");
        expect(widestUSpan(merged)).toBeLessThan(0.5);
    });

    it("should write one coordinate per point once deleting faces leaves no seam", () => {
        // Arrange
        const tube = seamedTube(4, 1);

        // Act
        const opened = subdDeleteFaces(tube, ["f3"]);

        // Assert
        expect(opened.uvs).toStrictEqual({ coordinates: [[0, 0], [0.25, 0], [0.5, 0], [0.75, 0], [0, 1], [0.25, 1], [0.5, 1], [0.75, 1]] });
    });

    it("should subdivide coordinates across a seam into a cage whose limit texture is the original's one level finer", () => {
        // Arrange
        const tube = seamedTube(6, 2);

        // Act
        const finer = subdSubdivideCage(tube, 1);

        // Assert
        expect(limitTexture(subdToMesh(finer, 1))).toEqual(limitTexture(subdToMesh(tube, 2)));
        expect(widestUSpan(finer)).toBeLessThan(0.5);
    });

    it("should give the subdivided cage's points the coordinates of the subdivided texture", () => {
        // Arrange
        const grid = withPlanarUvs(gridCage(3));

        // Act
        const finer = subdSubdivideCage(grid, 1);

        // Assert
        expect(finer.uvs!.faces).toBeUndefined();
        expect(uvOf(finer, "p5")).toEqual([1, 1]);
        expect(uvOf(finer, "p5-p6")).toEqual([1, 1.5]);
        expect(uvOf(finer, "f4.c")).toEqual([1.5, 1.5]);
    });

    it("should give a point copied a second time the coordinate of the point it copies, not that of the earlier copy its name was taken from", () => {
        // Arrange
        const once = withHeightUvs(subdExtrudeFaces(gridCage(2), ["f0"], 1, undefined, 1, undefined));

        // Act
        const twice = subdExtrudeFaces(once, ["f1"], 1, undefined, 1, undefined);

        // Assert
        expect(uvOf(twice, "p1.x#1")).toEqual(uvOf(once, "p1"));
        expect(uvOf(twice, "p1.x")).toEqual(uvOf(once, "p1.x"));
        expect(uvOf(once, "p1.x")).not.toEqual(uvOf(once, "p1"));
    });

    it("should give a point whose id names no point it comes from the coordinate of the nearest corner of its face", () => {
        // Arrange
        const [, draft] = draftOfCage(withPlanarUvs(gridCage(1)));

        // Act
        const cage = finishedCage({ ...draft, points: [...draft.points, [0.1, 0.9, 0]], pointIds: [...draft.pointIds, "loose"], faces: [[0, 2, 3, 4]] }, TESTING);

        // Assert
        expect(uvOf(cage, "loose")).toEqual([0, 1]);
    });

    it("should read a point whose id names nothing in a face whose id names nothing from the face it overlaps most", () => {
        // Arrange
        const [, draft] = draftOfCage(withPlanarUvs(gridCage(2)));

        // Act
        const cage = finishedCage({ ...draft, points: [...draft.points, [1.9, 1.9, 0]], pointIds: [...draft.pointIds, "loose"], faces: [...draft.faces.slice(0, 3), [4, 7, 9, 5]], faceIds: [...draft.faceIds.slice(0, 3), "odd"] }, TESTING);

        // Assert
        expect(uvOf(cage, "loose")).toEqual([2, 2]);
    });

    it("should give a point named between two points that share no face the coordinate of the nearer one", () => {
        // Arrange
        const [, draft] = draftOfCage(withPlanarUvs(gridCage(2)));

        // Act
        const cage = finishedCage({ ...draft, points: [...draft.points, [1.2, 1.2, 0]], pointIds: [...draft.pointIds, "p0-p8"], pointOrigins: new Map([["p0-p8", { kind: "edge", a: 0, b: 8 }]]), faces: draft.faces.map((corners) => corners.map((point) => (point === 4 ? 9 : point))) }, TESTING);

        // Assert
        expect(cage.pointIds).not.toContain("p4");
        expect(uvOf(cage, "p0-p8")).toEqual([2, 2]);
    });
});

describe("the texture coordinates of welded points", () => {
    const squares = (second: Point2[]): SubdCage => named({
        points: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0], [1, 0, 0], [1, 0, 1], [2, 0, 1], [2, 0, 0]],
        faces: [[0, 1, 2, 3], [4, 5, 6, 7]],
        uvs: { coordinates: [[0, 0], [0, 1], [1, 1], [1, 0], ...second] },
    });
    const cornersOf = (cage: SubdCage, face: number): Point2[] => cage.faces[face]!.map((_, corner) => uvAtCorner(cage, face, corner));

    it("should keep each face's own coordinates where the faces welded together read different parts of the image", () => {
        // Arrange
        const whole: Point2[] = [[0, 0], [0, 1], [1, 1], [1, 0]];

        // Act
        const welded = subdWeldPoints(squares(whole), undefined, 1e-7);

        // Assert
        expect(welded.points).toHaveLength(6);
        expect(cornersOf(welded, 0)).toEqual(whole);
        expect(cornersOf(welded, 1)).toEqual(whole);
        expect(uvsAtPoint(welded, "p3")).toEqual([[0, 0], [1, 0]]);
    });

    it("should join the coordinates that agree, leaving one per point where the image runs on across the weld", () => {
        // Act
        const welded = subdWeldPoints(squares([[1, 0], [1, 1], [2, 1], [2, 0]]), undefined, 1e-7);

        // Assert
        expect(welded.uvs).toEqual({ coordinates: [[0, 0], [0, 1], [1, 1], [1, 0], [2, 1], [2, 0]] });
    });

    it("should follow the corners a face keeps when a weld takes one of its corners or a whole face", () => {
        // Arrange
        const strip = named({
            points: [[0, 0, 0], [1, 0, 0], [1.01, 1, 0], [0, 1, 0], [1, 1, 0], [1, 1.01, 0]],
            faces: [[1, 2, 4], [0, 1, 4, 5, 3]],
            uvs: { coordinates: [[0, 0], [1, 0], [9, 9], [0, 1], [1, 1], [8, 8]] },
        });

        // Act
        const welded = subdWeldPoints(strip, ["p2", "p4", "p5"], 0.1);

        // Assert
        expect(welded.faceIds).toEqual(["f1"]);
        expect(cornersOf(welded, 0)).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
    });

    it("should hand the coordinates back as they were given when no point is welded", () => {
        // Arrange
        const cage = squares([[0, 0], [0, 1], [1, 1], [1, 0]]);

        // Act
        const welded = subdWeldPoints(cage, ["p0", "p7"], 1e-7);

        // Assert
        expect(welded.uvs).toEqual(cage.uvs);
    });
});
