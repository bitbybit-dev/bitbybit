import { describe, it, expect, beforeAll } from "vitest";
import { runInNewContext } from "node:vm";
import * as ts from "typescript";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { OCCTService } from "../../occ-service";

type Document = Models.OCCT.DesignPartDocument;
type Feature = Models.OCCT.DesignFeature;
type Hole = Models.OCCT.DesignHoleFeature;

const plate: readonly Feature[] = [
    { id: "base", type: "sketch", on: { plane: "XY" }, pen: [{ type: "hLine", length: 100 }, { type: "vLine", length: 40 }, { type: "hLine", length: -100 }, { type: "close" }] },
    { id: "plate", type: "extrude", profile: "base", distance: "height" },
];
const top = { of: "plate", role: "end" };
const slanted: Models.OCCT.DesignHolePlacement = { frame: { origin: [20, 20, 10], normal: [-1, 0, 1], direction: [1, 0, 1] } };

const bore = (more: Partial<Hole> = {}): Hole => ({ id: "bore", type: "hole", body: "plate", on: top, at: [[10, 10], { id: "far", x: "height * 2", y: 30 }], diameter: 4, depth: 4, ...more });
const row: Feature = { id: "row", type: "linearPattern", body: "plate", features: ["bore"], direction: [1, 0, 0], spacing: "height + 5", count: 3 };
const turned: Feature = { id: "turned", type: "polarPattern", body: "plate", features: ["bore"], axis: { origin: [50, 20, 0], direction: [0, 0, 1] }, count: 4, angle: 180 };
const twin: Feature = { id: "twin", type: "mirror", body: "plate", features: ["bore"], plane: { origin: [50, 0, 0], normal: [1, 0, 0] } };
const grid: Feature = { id: "grid", type: "linearPattern", body: "plate", features: ["bore", "row"], direction: [0, 1, 0], spacing: 7, count: 2 };
const stud: readonly Feature[] = [
    { id: "studBase", type: "sketch", on: { plane: "XY", offset: 10 }, start: [6, 6], pen: [{ type: "hLine", length: 8 }, { type: "vLine", length: 8 }, { type: "hLine", length: -8 }, { type: "close" }] },
    { id: "stud", type: "extrude", profile: "studBase", distance: 3, body: "plate" },
];
const spotsOn = (on: Models.OCCT.DesignSketchPlacement): Feature => ({ id: "spots", type: "sketch", on, points: [{ id: "near", at: [10, 10] }, { id: "spare", at: [1, 1] }, { id: "far", at: ["height * 2", 12] }] });
const atSpots = (more: Partial<Hole> = {}): Hole => ({ id: "bore", type: "hole", body: "plate", on: { sketch: "spots" }, diameter: 4, depth: 4, ...more });

describe("what holes become as a program", () => {
    let occt: OCCTService;
    const { frame, transforms } = new BaseBitByBit();

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const execute = async (code: string): Promise<TopoDS_Shape[]> => {
        const program = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.replace(/for \(const part of parts\) \{[\s\S]*?\}\n/, "");
        const parts = await (runInNewContext(`(async () => {\n${program}\nreturn parts;\n})()`, { bitbybit: { occt, frame, transforms }, Bit: { Inputs } }) as Promise<{ shape: TopoDS_Shape }[]>);
        return parts.map(({ shape }) => shape);
    };
    const centreOf = (shape: TopoDS_Shape): Inputs.Base.Point3 => occt.shapes.solid.getSolidCenterOfMass({ shape: occt.shapes.solid.getSolids({ shape })[0]! });
    const volumeOf = (shape: TopoDS_Shape): number => occt.shapes.solid.getSolidsVolumes({ shapes: occt.shapes.solid.getSolids({ shape }) }).reduce((sum, volume) => sum + volume, 0);

    it.each<{ what: string; features: readonly Feature[] }>([
        { what: "holes on a face", features: [bore()] },
        { what: "holes from a plane inside the body", features: [bore({ on: { plane: "XY", offset: "height - 4" }, depth: 0 })] },
        { what: "holes up from a plane, with counterbores", features: [bore({ on: { plane: "XY" }, flip: true, counterbore: { diameter: 7, depth: 2 } })] },
        { what: "a slanted hole with a countersink and a drill point", features: [bore({ on: slanted, at: [[0, 0]], tipAngle: 118, countersink: { diameter: 7, angle: 90 } })] },
        { what: "a row of holes sized by a screw", features: [{ id: "bore", type: "hole", body: "plate", on: top, at: [[10, 10]], fastener: { size: "M4", head: "socket" }, depth: 6 }, row] },
        { what: "holes turned about an axis", features: [bore({ on: slanted, at: [[0, 0]] }), turned] },
        { what: "the image of a slanted hole", features: [bore({ on: slanted, at: [[0, 3]], depth: 0 }), twin] },
        { what: "a grid from a row of holes", features: [bore(), row, grid] },
        { what: "a stud and the hole in it, repeated together", features: [...stud, bore({ on: { of: "stud", role: "end" }, at: [[2, 1]] }), { ...twin, features: ["stud", "bore"] }] },
        { what: "holes at the points of a sketch on a face, one of them under a stud", features: [spotsOn({ face: top, origin: [0, 0, 10], direction: [1, 0, 0] }), ...stud, atSpots()] },
        { what: "holes at two points of a sketch inside the body, with counterbores", features: [spotsOn({ plane: "XY", offset: "height - 4" }), atSpots({ on: { sketch: "spots", points: ["far", "near"] }, flip: true, counterbore: { diameter: 7, depth: 2 } })] },
        { what: "a row of holes at a point of a slanted sketch", features: [spotsOn(slanted), atSpots({ on: { sketch: "spots", points: ["spare"] } }), row] },
        { what: "a hole and then a stud over it, repeated together", features: [bore(), ...stud, { ...twin, features: ["bore", "stud"] }] },
    ])("should write $what so the program builds the same body", async ({ features }) => {
        // Arrange
        const document: Document = { schemaVersion: 1, up: "z", parameters: { height: 10 }, features: [...plate, ...features.map(feature => JSON.parse(JSON.stringify(feature)) as Feature)] };
        const { parts, report } = occt.design.build({ document });

        // Act
        const shapes = await execute(occt.design.toTypeScript({ document }));

        // Assert
        expect(report.filter(({ status }) => status !== "ok")).toEqual([]);
        expect(volumeOf(parts[0]!.shape)).not.toBeCloseTo(40_000, 1);
        expect(shapes.map(volumeOf)).toEqual([expect.closeTo(volumeOf(parts[0]!.shape), 4)]);
        expect(shapes.map(centreOf)).toEqual([centreOf(parts[0]!.shape).map(coordinate => expect.closeTo(coordinate, 5))]);
    });

    it.each<{ what: string; on: Models.OCCT.DesignHolePlacement; more?: Partial<Hole>; also?: Feature }>([
        { what: "the offset of their plane", on: { plane: "XY", offset: "height" } },
        { what: "the offset of a plane they leave along its normal", on: { plane: "XZ", offset: "-height" }, more: { flip: true, at: [[30, 5]] } },
        { what: "the origin of their frame", on: { frame: { origin: ["height", 20, "height"], normal: [0, 0, 1], direction: [1, 0, 0] } }, more: { at: [[5, "height / 2"]] } },
        { what: "the tilt of their frame", on: { frame: { origin: [50, 20, 0], normal: ["height / 40", 0, -1], direction: [1, 0, 0] } }, more: { at: [[0, 5]] } },
        { what: "the tilt of a frame they leave along its normal, repeated", on: { frame: { origin: [50, 20, 12], normal: ["height / 40", 0, -1], direction: [1, 0, 0] } }, more: { at: [[0, 5]], flip: true }, also: row },
    ])("should follow a parameter changed in the program that sets $what", async ({ on, more, also }) => {
        // Arrange
        const document: Document = { schemaVersion: 1, up: "z", parameters: { height: 10 }, features: [...plate, bore({ on, ...more }), ...(also === undefined ? [] : [also])] };
        const code = occt.design.toTypeScript({ document });

        // Act
        const [shape] = await execute(code.replace("const height = 10;", "const height = 14;"));

        // Assert
        const { parts } = occt.design.build({ document, parameters: { height: 14 } });
        expect(volumeOf(shape!)).toBeCloseTo(volumeOf(parts[0]!.shape), 4);
        expect(centreOf(shape!)).toEqual(centreOf(parts[0]!.shape).map(coordinate => expect.closeTo(coordinate, 5)));
    });

    it.each<{ what: string; on: Models.OCCT.DesignSketchPlacement }>([
        { what: "on a plane", on: { plane: "XY", offset: "height" } },
        { what: "in a frame", on: { frame: { origin: ["height", 5, "height"], normal: [0, 0, 1], direction: [1, 0, 0] } } },
    ])("should follow a parameter changed in the program that places a sketch's points $what", async ({ on }) => {
        // Arrange
        const document: Document = { schemaVersion: 1, up: "z", parameters: { height: 10 }, features: [...plate, spotsOn(on), atSpots()] };
        const code = occt.design.toTypeScript({ document });

        // Act
        const [shape] = await execute(code.replace("const height = 10;", "const height = 14;"));

        // Assert
        const { parts } = occt.design.build({ document, parameters: { height: 14 } });
        expect(volumeOf(shape!)).toBeCloseTo(volumeOf(parts[0]!.shape), 4);
        expect(centreOf(shape!)).toEqual(centreOf(parts[0]!.shape).map(coordinate => expect.closeTo(coordinate, 5)));
    });

    it("should type the frames it keeps in a list, so the program type-checks", () => {
        // Arrange
        const document: Document = { schemaVersion: 1, up: "z", parameters: { height: 10 }, features: [...plate, bore({ at: [[10, 10]] }), row] };

        // Act
        const code = occt.design.toTypeScript({ document });

        // Assert
        expect(code).toContain("const boreFrames: Bit.Inputs.Base.Frame[] = [{ origin: [10, 10, 10], normal: [0, 0, 1], direction: [1, 0, 0] }];");
    });
});
