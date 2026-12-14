import { describe, it, expect, beforeAll } from "vitest";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";

type Loop = Models.OCCT.DesignLoop;
type Feature = Models.OCCT.DesignFeature;

interface Drawn {
    readonly type: Inputs.OCCT.shapeTypeEnum;
    readonly holesPerFace: number[];
    readonly area: number;
    readonly commands: string[];
}

const square = (id: string, x: number, y: number, size: number): Loop => ({
    start: [x, y],
    pen: [{ type: "hLine", id, length: size }, { type: "vLine", length: size }, { type: "hLine", length: -size }, { type: "close" }],
});

const circle = (id: string, x: number, y: number, radius: number): Loop => ({ pen: [{ type: "circle", id, centre: [x, y], radius }] });

const sketch = (loops: Loop[]): Models.OCCT.DesignSketchFeature => ({ id: "base", type: "sketch", on: { plane: "XY" }, loops });

describe("design sketches of nested loops", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const built = (loops: Loop[], ...features: Feature[]): Models.OCCT.DesignBuildResult<TopoDS_Shape> => occt.design.build({ document: { schemaVersion: 1, features: [sketch(loops), ...features] }, sketches: true });

    const drawn = (loops: Loop[]): Drawn => {
        const shape = built(loops).sketches![0]!;
        const faces = occt.shapes.face.getFaces({ shape: shape.shape });
        return {
            type: occt.shapes.shape.getShapeType({ shape: shape.shape }),
            holesPerFace: faces.map(face => occt.shapes.wire.getWires({ shape: face }).length - 1),
            area: occt.shapes.face.getFacesAreas({ shapes: faces }).reduce((sum, area) => sum + area, 0),
            commands: shape.commands.flatMap(command => command === null ? [] : [command]).sort(),
        };
    };

    it("should make one face of an outline and the loops inside it, as a plain face whatever order the loops come in", () => {
        // Arrange
        const loops = [circle("bore", 10, 10, 3), square("rim", 0, 0, 20)];

        // Act
        const result = drawn(loops);

        // Assert
        expect(result.type).toBe(Inputs.OCCT.shapeTypeEnum.face);
        expect(result.holesPerFace).toEqual([1]);
        expect(result.area).toBeCloseTo(400 - Math.PI * 9, 6);
        expect(result.commands).toEqual(["base.bore", "base.rim"]);
    });

    it("should make a face of each loop apart from the others, each with the loops inside it as its holes", () => {
        // Arrange
        const loops = [circle("rightBolt", 25, 5, 2), square("left", 0, 0, 10), square("right", 20, 0, 10), circle("leftBolt", 5, 5, 2), circle("loose", 50, 5, 3)];

        // Act
        const result = drawn(loops);

        // Assert
        expect(result.type).toBe(Inputs.OCCT.shapeTypeEnum.compound);
        expect(result.holesPerFace).toEqual([1, 1, 0]);
        expect(result.area).toBeCloseTo(2 * (100 - Math.PI * 4) + Math.PI * 9, 6);
        expect(result.commands).toEqual(["base.left", "base.leftBolt", "base.loose", "base.right", "base.rightBolt"]);
    });

    it("should make a face again of a loop inside a hole, an island with holes of its own", () => {
        // Arrange
        const loops = [square("outer", 0, 0, 40), square("moat", 5, 5, 30), square("island", 10, 10, 20), circle("well", 20, 20, 4)];

        // Act
        const result = drawn(loops);

        // Assert
        expect(result.holesPerFace).toEqual([1, 1]);
        expect(result.area).toBeCloseTo(1600 - 900 + 400 - Math.PI * 16, 6);
    });

    it("should refuse loops that cross or lie on each other, naming both", () => {
        // Arrange
        const crossing = [square("first", 0, 0, 10), square("second", 5, 5, 10)];
        const repeated = [square("first", 0, 0, 10), square("again", 0, 0, 10)];

        // Act
        const messages = [crossing, repeated].map(loops => built(loops).report[0]!.messages);

        // Assert
        expect(messages).toEqual([
            ["/features/0/loops: the loops make no valid face: loop 0 crosses loop 1"],
            ["/features/0/loops: the loops make no valid face: loop 0 lies on loop 1"],
        ]);
    });

    it("should refuse a sketch of several outlines to a feature that takes one, naming the sketch", () => {
        // Arrange
        const apart = [square("left", 0, 0, 10), square("right", 20, 0, 10)];

        // Act
        const extruded = built(apart, { id: "block", type: "extrude", profile: "base", distance: 5 });
        const revolved = built(apart, { id: "ring", type: "revolve", profile: "base", axis: { origin: [0, -10, 0], direction: [1, 0, 0] } });

        // Assert
        expect([extruded, revolved].map(result => result.report[1]!.messages)).toEqual([
            ["/features/1/profile: the sketch \"base\" draws 2 separate outlines and this feature takes one: draw the others in sketches of their own"],
            ["/features/1/profile: the sketch \"base\" draws 2 separate outlines and this feature takes one: draw the others in sketches of their own"],
        ]);
    });
});
