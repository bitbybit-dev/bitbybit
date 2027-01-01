import { beforeAll, describe, expect, it } from "vitest";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { OCCTService } from "../../occ-service";

type Feature = Models.OCCT.DesignFeature;
type Hole = Models.OCCT.DesignHoleFeature;
type Sketch = Models.OCCT.DesignSketchFeature;
type Built = ReturnType<OCCTService["design"]["build"]>;

const PLATE = 100 * 40 * 10;
const BORE = Math.PI * 9;
const NO_POINTS = "the sketch \"base\" has no points: a hole on a sketch is drilled at the sketch's points";

const plate: readonly Feature[] = [
    { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", id: "front", length: 100 }, { type: "vLine", id: "right", length: 40 }, { type: "hLine", id: "back", length: -100 }, { type: "close", id: "left" }] },
    { id: "plate", type: "extrude", profile: "base", distance: 10 },
];

const places: Sketch = {
    id: "places", type: "sketch", on: { face: { of: "plate", role: "end" }, origin: [0, 0, 10], direction: [1, 0, 0] },
    points: [{ id: "first", at: [20, 15] }, { id: "second", at: [58, 17] }],
    constraints: [{ type: "fixed", of: ["first"] }, { type: "horizontal", of: ["first", "second"] }, { type: "distance", of: ["first", "second"], value: "apart" }],
};

const bore: Hole = { id: "bore", type: "hole", body: "plate", on: { sketch: "places" }, diameter: 6, depth: 4 };

const documentOf = (...features: Feature[]): Models.OCCT.DesignPartDocument => ({ schemaVersion: 1, up: "z", parameters: { apart: 40 }, features: [...plate, ...features] });

describe("holes drilled at the points of a sketch", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const removedBy = ({ parts }: Built): number => PLATE - occt.shapes.solid.getSolidVolume({ shape: parts[0]!.shape });

    const bottomsOf = ({ parts }: Built, name = "bore:wall"): number[][] => {
        const { shape, faceNames } = parts[0]!;
        return occt.analysis.signatures({ shape }).faces
            .filter(face => face.type.valueOf() === "plane" && faceNames[face.index]!.some(own => own.split("@")[0] === name))
            .map(face => face.centre.map(coordinate => Number(coordinate.toFixed(6)) + 0))
            .sort(([a], [b]) => a! - b!);
    };

    const issuesOf = (...features: Feature[]): Models.OCCT.DesignIssue[] => occt.design.validate({ document: documentOf(...features) });

    it("should drill every point where the constraints put it, each wall named by its point, for every value of a parameter", () => {
        // Act
        const drawn = occt.design.build({ document: documentOf(places, bore) });
        const closer = occt.design.build({ document: documentOf(places, bore), parameters: { apart: 30 } });

        // Assert
        expect(drawn.report.map(({ status }) => status)).toStrictEqual(["ok", "ok", "ok", "ok"]);
        expect(removedBy(drawn)).toBeCloseTo(2 * BORE * 4, 6);
        expect(bottomsOf(drawn)).toStrictEqual([[20, 15, 6], [60, 15, 6]]);
        expect(bottomsOf(drawn, "bore:wall:second")).toStrictEqual([[60, 15, 6]]);
        expect(bottomsOf(closer)).toStrictEqual([[20, 15, 6], [50, 15, 6]]);
    });

    it("should drill only the points it lists, so that two sizes of holes share one sketch", () => {
        // Act
        const result = occt.design.build({ document: documentOf(places, { ...bore, on: { sketch: "places", points: ["second"] } }, { ...bore, id: "small", on: { sketch: "places", points: ["first"] }, diameter: 4 }) });

        // Assert
        expect(bottomsOf(result)).toStrictEqual([[60, 15, 6]]);
        expect(bottomsOf(result, "small:wall")).toStrictEqual([[20, 15, 6]]);
        expect(removedBy(result)).toBeCloseTo((BORE + Math.PI * 4) * 4, 6);
    });

    it("should let a feature after it name a wall by its point", () => {
        // Act
        const result = occt.design.build({ document: documentOf(places, { ...bore, depth: 0 }, { id: "edge", type: "chamfer", body: "plate", distance: 1, edges: { between: [{ of: "bore", role: "wall", from: "first" }, { of: "plate", role: "end" }], count: 1 } }) });

        // Assert
        expect(result.report.at(-1)).toMatchObject({ status: "ok", messages: [] });
        expect(removedBy(result)).toBeCloseTo(2 * BORE * 10 + Math.PI * (3 + 1 / 3), 6);
    });

    it("should drill from a sketch on a plane as from that plane, along its normal when flipped", () => {
        // Arrange
        const inside: Sketch = { id: "places", type: "sketch", on: { plane: "XY", offset: 6 }, points: [{ id: "only", at: [20, 15] }] };

        // Act
        const down = occt.design.build({ document: documentOf(inside, { ...bore, depth: 0 }) });
        const up = occt.design.build({ document: documentOf(inside, { ...bore, depth: 0, flip: true }) });

        // Assert
        expect(removedBy(down)).toBeCloseTo(BORE * 6, 6);
        expect(removedBy(up)).toBeCloseTo(BORE * 4, 6);
    });

    it("should leave the body alone when holes of a sketch on its face are flipped away from it", () => {
        // Act
        const result = occt.design.build({ document: documentOf(places, { ...bore, flip: true }) });

        // Assert
        expect(result.report.at(-1)).toMatchObject({ status: "ok", messages: ["its holes removed nothing from the body: none of them reaches it, so move them or turn them round with flip"] });
        expect(removedBy(result)).toBeCloseTo(0, 6);
    });

    it("should open the mouth clear of the body only when the sketch lies on a face of that body", () => {
        // Arrange
        const ridge: Feature[] = [
            { id: "rib", type: "sketch", on: { plane: "XY", offset: 10 }, start: [15, 10], pen: [{ type: "hLine", length: 10 }, { type: "vLine", length: 10 }, { type: "hLine", length: -10 }, { type: "close" }] },
            { id: "ridge", type: "extrude", profile: "rib", distance: 5, body: "plate" },
        ];
        const onPlane: Sketch = { ...places, on: { plane: "XY", offset: 10 } };

        // Act
        const fromFace = occt.design.build({ document: documentOf(places, ...ridge, bore) });
        const fromPlane = occt.design.build({ document: documentOf(onPlane, ...ridge, bore) });

        // Assert
        expect(removedBy(fromPlane) + 500).toBeCloseTo(2 * BORE * 4, 6);
        expect(removedBy(fromFace) + 500).toBeGreaterThan(2 * BORE * 4 + 1);
    });

    it("should start exactly at the sketch once the face it lies on has moved away from it or is gone", () => {
        // Arrange
        const turned: Feature = { id: "turned", type: "transform", body: "plate", rotate: [180, 0, 0], pivot: [0, 20, 10] };
        const raised: Feature = { id: "raised", type: "transform", body: "plate", translate: [0, 0, 5] };
        const slid: Feature = { id: "slid", type: "transform", body: "plate", translate: [5, 0, 0] };
        const covered: Feature = { id: "covered", type: "extrude", profile: "base", distance: 15, body: "plate" };

        // Act
        const results = [turned, raised, slid].map(move => occt.design.build({ document: documentOf(places, move, bore) }));
        const buried = occt.design.build({ document: documentOf(places, covered, bore) });

        // Assert
        expect(results.map(result => Number(removedBy(result).toFixed(4)))).toStrictEqual([0, 2 * BORE * 4, 2 * BORE * 4].map(volume => Number(volume.toFixed(4))));
        expect(removedBy(buried) + PLATE / 2).toBeCloseTo(2 * BORE * 4, 6);
    });

    it("should follow its sketch when a pattern repeats it and the build before it is still at hand", () => {
        // Arrange
        const row: Feature = { id: "row", type: "linearPattern", body: "plate", features: ["bore"], direction: [0, 1, 0], spacing: 12, count: 2 };
        occt.design.build({ document: documentOf(places, bore) });

        // Act
        const repeated = occt.design.build({ document: documentOf(places, bore, row) });
        const moved = occt.design.build({ document: documentOf(places, bore, row), parameters: { apart: 50 } });

        // Assert
        expect(removedBy(repeated)).toBeCloseTo(4 * BORE * 4, 6);
        expect(bottomsOf(moved).map(([x, y]) => `${x} ${y}`).sort()).toStrictEqual(["20 15", "20 27", "70 15", "70 27"]);
    });

    it("should make one connector per point for a screw in each", () => {
        // Arrange
        const document: Models.OCCT.DesignPartDocument = { ...documentOf(places, { ...bore, depth: 0 }), parts: [{ id: "plate", name: "Plate", body: "plate", connectors: [{ id: "holes", on: { of: "plate", role: "end" }, axis: { of: "bore", role: "wall" } }] }] };

        // Act
        const { parts } = occt.design.build({ document });

        // Assert
        expect(parts[0]!.connectors.map(({ id }) => id)).toStrictEqual(["holes.first", "holes.second"]);
    });

    it("should list the points with the built sketch and keep them out of its shape", () => {
        // Act
        const { sketches } = occt.design.build({ document: documentOf(places, bore), sketches: true });

        // Assert
        expect(sketches!.map(({ id, points }) => [id, points])).toStrictEqual([
            ["base", undefined],
            ["places", [{ id: "first", position: [20, 15, 10] }, { id: "second", position: [60, 15, 10] }]],
        ]);
        expect(occt.shapes.edge.getEdges({ shape: sketches![1]!.shape })).toStrictEqual([]);
    });

    it("should sweep an outline without the points beside it", () => {
        // Arrange
        const disc: Sketch = { id: "disc", type: "sketch", on: { plane: "XY", offset: 30 }, pen: [{ type: "circle", id: "rim", centre: [0, 0], radius: 3 }], points: [{ id: "middle", at: [0, 0] }] };

        // Act
        const result = occt.design.build({ document: documentOf(disc, { id: "pin", type: "extrude", profile: "disc", distance: 4 }) });

        // Assert
        expect(occt.shapes.solid.getSolidVolume({ shape: result.parts[1]!.shape })).toBeCloseTo(BORE * 4, 6);
        expect(occt.shapes.vertex.getVerticesAsPoints({ shape: result.parts[1]!.shape }).every(([x, y]) => Math.hypot(x, y) > 1)).toBe(true);
    });

    it("should say that a sketch with points only has no outline to sweep", () => {
        // Act
        const { report } = occt.design.build({ document: documentOf(places, { id: "pin", type: "extrude", profile: "places", distance: 4 }) });

        // Assert
        expect(report.at(-1)).toMatchObject({ status: "failed", messages: ["/features/3: sketch \"places\" has only points, and nothing can be made of those: draw an outline in it"] });
    });

    it.each<[string, Record<string, unknown>, string, string]>([
        ["a sketch that comes later", { on: { sketch: "later" } }, "/features/3/on/sketch", "\"later\" is not a sketch made by an earlier feature"],
        ["a sketch without points", { on: { sketch: "base" } }, "/features/3/on/sketch", NO_POINTS],
        ["a point its sketch does not have", { on: { sketch: "places", points: ["first", "third"] } }, "/features/3/on/points/1", "\"third\" is not a point of the sketch \"places\": it has first, second"],
        ["a point named twice", { on: { sketch: "places", points: ["first", "first"] } }, "/features/3/on/points/1", "a point is listed once"],
        ["an empty list of points", { on: { sketch: "places", points: [] } }, "/features/3/on/points", "points lists one or more of the sketch's points by id: leave it out to drill them all"],
        ["positions beside a sketch", { at: [[1, 2]] }, "/features/3/at", "a hole on a sketch is drilled at the sketch's points: leave at out"],
        ["no positions beside a sketch", { at: [] }, "/features/3/at", "a hole on a sketch is drilled at the sketch's points: leave at out"],
        ["an origin beside a sketch", { origin: [0, 0, 0] }, "/features/3/origin", "origin and direction lay the axes on a face: a plane, a frame or a sketch has its own, so leave them out"],
        ["a word of its own", { on: { sketch: "places", offset: 2 } }, "/features/3/on/offset", "\"offset\" is not a property here: use sketch, points"],
        ["no positions where there is no sketch", { on: { of: "plate", role: "end" } }, "/features/3/at", "at is a list of positions, [x, y] or { id, x, y }"],
    ])("should refuse %s", (_what, hole, path, message) => {
        // Act
        const issues = issuesOf(places, { ...bore, ...hole });

        // Assert
        expect(issues).toStrictEqual([{ path, message }]);
    });

    it("should blame only the sketch when its own fault is all there is", () => {
        // Arrange
        const faulty: Sketch = { ...places, on: { frame: { origin: [0, 0, 10], normal: [0, 0, "tilt"], direction: [1, 0, 0] } } };

        // Act
        const issues = issuesOf(faulty, { ...bore, on: { sketch: "places", points: ["second"] } }, { id: "open", type: "shell", body: "plate", thickness: 1, open: { of: "bore", role: "wall", from: "second", count: 1 } });

        // Assert
        expect(issues.map(({ path }) => path)).toStrictEqual(["/features/2/on/frame/normal/2"]);
    });

    it.each<[string, unknown]>([
        ["a point without an id", [{ id: "second", at: [1, 2] }, { at: [3, 4] }]],
        ["an entry that is no point", [null]],
        ["no list", {}],
    ])("should blame only the sketch when its points are at fault: %s", (_what, points) => {
        // Arrange
        const faulty: Sketch = { id: "places", type: "sketch", on: { plane: "XY" }, points: points as NonNullable<Sketch["points"]> };

        // Act
        const issues = issuesOf(faulty, bore, { id: "open", type: "shell", body: "plate", thickness: 1, open: { of: "bore", role: "wall", from: "third", count: 1 } });

        // Assert
        expect(issues.map(({ path }) => path.split("/").slice(0, 4).join("/"))).toStrictEqual(["/features/2/points"]);
    });

    it("should say how a wall is named when a number stands for it", () => {
        // Act
        const issues = issuesOf(places, bore, { id: "open", type: "shell", body: "plate", thickness: 1, open: { of: "bore", role: "wall", from: "0", count: 1 } });

        // Assert
        expect(issues).toStrictEqual([{ path: "/features/4/open/from", message: "a wall is named by the id of its position, or of its point in a sketch, not by where that comes in the list: give a position in \"at\" one, as { \"id\": \"left\", \"x\": ..., \"y\": ... }" }]);
    });

    it("should refuse a wall of a point the hole leaves out", () => {
        // Act
        const issues = issuesOf(places, { ...bore, on: { sketch: "places", points: ["first"] } }, { id: "open", type: "shell", body: "plate", thickness: 1, open: { of: "bore", role: "wall", from: "second", count: 1 } });

        // Assert
        expect(issues).toStrictEqual([{ path: "/features/4/open/from", message: "\"second\" is not the id of a position of \"bore\"" }]);
    });

    it("should write a program that drills the same, by the numbers of the points", () => {
        // Act
        const code = occt.design.toTypeScript({ document: documentOf({ ...places, constraints: [] }, bore) });

        // Assert
        expect(code).toContain("// \"places\" has only points.");
        expect(code).toContain("occt.features.holes({ shape: plate, frames: [{ origin: [20, 15, 10], normal: [0, 0, 1], direction: [1, 0, 0] }, { origin: [58, 17, 10], normal: [0, 0, 1], direction: [1, 0, 0] }], diameter: 6, depth: 4, tipAngle: 0 })");
    });
});
