import { describe, it, expect, beforeAll } from "vitest";
import { runInNewContext } from "node:vm";
import * as ts from "typescript";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { OCCTService } from "../../occ-service";

type Document = Models.OCCT.DesignPartDocument;
type Feature = Models.OCCT.DesignFeature;

const block = (id: string, z: number, height: number | string): Feature[] => [
    { id: `${id}Base`, type: "sketch", on: { plane: "XY", offset: z }, start: [-10, -10], pen: [{ type: "hLine", length: 20 }, { type: "vLine", length: 20 }, { type: "hLine", length: -20 }, { type: "close" }] },
    { id, type: "extrude", profile: `${id}Base`, distance: height },
];
const square = (id: string, on: Models.OCCT.DesignSketchPlacement, [x, y]: [number, number]): Feature => ({
    id, type: "sketch", on, start: [x - 1, y - 1], pen: [{ type: "hLine", length: 2 }, { type: "vLine", length: 2 }, { type: "hLine", length: -2 }, { type: "close" }],
});

describe("what sweeps become as a program", () => {
    let occt: OCCTService;

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const execute = async (code: string): Promise<TopoDS_Shape[]> => {
        const program = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.replace(/for \(const part of parts\) \{[\s\S]*?\}\n/, "");
        const parts = await (runInNewContext(`(async () => {\n${program}\nreturn parts;\n})()`, { bitbybit: { occt }, Bit: { Inputs } }) as Promise<{ shape: TopoDS_Shape }[]>);
        return parts.map(({ shape }) => shape);
    };
    const volumesOf = (shapes: readonly TopoDS_Shape[]): number[] => Array.from(shapes, shape => occt.shapes.solid.getSolidsVolumes({ shapes: occt.shapes.solid.getSolids({ shape }) }).reduce((sum, volume) => sum + volume, 0));
    const builtVolumesOf = (document: Document): number[] => volumesOf(occt.design.build({ document }).parts.map(({ shape }) => shape));

    const roof: Feature[] = [...block("roof", 20, 5), { id: "tilt", type: "transform", body: "roof", rotate: [30, 0, 0], pivot: [0, 0, 20] }];
    const under = { of: "roof", role: "start" };
    const plate = block("plate", 0, "height");
    const top = { face: { of: "plate", role: "end" } };
    const turned = square("round", { plane: "XZ" }, [5, 0]);
    const axis: Models.OCCT.DesignAxis = { origin: [1, 0, 0], direction: [0, 0, 1] };
    const cut = { type: "extrude", body: "plate", join: "cut" } as const;
    const turnedAlongX = (id: string, more: Partial<Models.OCCT.DesignRevolveFeature> = {}): Feature[] => [
        { id: `${id}Base`, type: "sketch", on: { plane: "XY", offset: "height" }, start: [-10, 0], pen: [{ type: "hLine", length: 20 }, { type: "vLine", id: "end", length: 5 }, { type: "hLine", id: "wall", length: -20 }, { type: "close" }] },
        { id, type: "revolve", profile: `${id}Base`, axis: { origin: [0, 0, "height"], direction: [1, 0, 0] }, ...more },
    ];
    const groove = turnedAlongX("groove", { body: "plate", join: "cut" });
    const rod = turnedAlongX("rod");
    const sheetRoof: Feature[] = [
        { id: "coverBase", type: "sketch", on: { plane: "XY", offset: 20 }, start: [-10, -10], pen: [{ type: "hLine", length: 20 }, { type: "vLine", length: 20 }, { type: "hLine", length: -20 }, { type: "close" }] },
        { id: "cover", type: "sheetPlate", profile: "coverBase", thickness: 2 },
    ];

    it.each<{ what: string; features: Feature[] }>([
        { what: "an extrude up to a tilted face", features: [...roof, square("round", { plane: "XY" }, [0, 0]), { id: "pin", type: "extrude", profile: "round", until: under }] },
        { what: "an extrude up to a tilted face that joins another body", features: [...roof, ...plate, square("round", top, [0, 4]), { id: "pin", type: "extrude", profile: "round", until: under, body: "plate" }] },
        { what: "an extrude back to a face", features: [...plate, square("round", { plane: "XY", offset: 30 }, [0, 0]), { id: "pin", type: "extrude", profile: "round", until: { of: "plate", role: "end" }, flip: true }] },
        { what: "an extrude down into a round groove", features: [...plate, ...groove, square("round", { plane: "XY", offset: 30 }, [0, 0]), { id: "pin", type: "extrude", profile: "round", until: { of: "groove", role: "side", from: "grooveBase.wall" }, flip: true }] },
        { what: "an extrude on to a rod, across its seam", features: [...rod, square("round", { plane: "XY", offset: 30 }, [0, 0]), { id: "pin", type: "extrude", profile: "round", until: { of: "rod", role: "side", from: "rodBase.wall" }, flip: true }] },
        { what: "an extrude up to a sheet metal plate", features: [...sheetRoof, square("round", { plane: "XY" }, [0, 0]), { id: "pin", type: "extrude", profile: "round", until: { of: "cover", role: "outside" } }] },
        { what: "a cut to the next faces, half of it beside the body", features: [...plate, square("round", top, [10, 0]), { id: "hole", profile: "round", untilNext: true, flip: true, ...cut }] },
        { what: "a second distance", features: [square("round", { plane: "XY" }, [0, 0]), { id: "pin", type: "extrude", profile: "round", distance: "height", secondDistance: "height / 2" }] },
        { what: "a second distance beside one that goes down", features: [...plate, square("round", top, [0, 0]), { id: "pin", type: "extrude", profile: "round", distance: -4, secondDistance: 3, body: "plate" }] },
        { what: "a second distance beside a cut through", features: [...plate, square("round", { plane: "XY", offset: 5 }, [0, 0]), { id: "hole", profile: "round", through: true, secondDistance: 2, ...cut }] },
        { what: "a turn to both sides", features: [turned, { id: "ring", type: "revolve", profile: "round", axis, angle: "height * 9", symmetric: true }] },
        { what: "a sweep and a loft", features: [square("low", { plane: "XY" }, [0, 0]), square("high", { plane: "XY", offset: "height" }, [0, 0]), { id: "spine", type: "sketch", on: { plane: "XZ" }, pen: [{ type: "vLine", length: "height" }] }, { id: "bar", type: "sweep", profile: "low", path: "spine" }, { id: "duct", type: "loft", profiles: ["low", "high"] }] },
        { what: "a loft to a square started at its far corner and drawn the other way round", features: [square("low", { plane: "XY" }, [0, 0]), { id: "high", type: "sketch", on: { plane: "XY", offset: "height" }, start: [1, 1], pen: [{ type: "vLine", length: -2 }, { type: "hLine", length: -2 }, { type: "vLine", length: 2 }, { type: "close" }] }, { id: "duct", type: "loft", profiles: ["low", "high"] }] },
        { what: "a turn by two angles", features: [turned, { id: "ring", type: "revolve", profile: "round", axis, angle: -60, secondAngle: 30 }] },
    ])("should write $what so the program builds the same bodies", async ({ features }) => {
        // Arrange
        const document: Document = { schemaVersion: 1, parameters: { height: 10 }, features };
        const { report } = occt.design.build({ document });

        // Act
        const volumes = volumesOf(await execute(occt.design.toTypeScript({ document })));

        // Assert
        expect(report.filter(({ status }) => status !== "ok")).toStrictEqual([]);
        expect(volumes).toStrictEqual(builtVolumesOf(document).map(volume => expect.closeTo(volume, 6)));
    });

    it.each<{ what: string; feature: (size: string) => Feature[]; from: number; to: number }>([
        { what: "distance", feature: size => [square("round", { plane: "XY" }, [0, 0]), { id: "pin", type: "extrude", profile: "round", distance: size, secondDistance: 3 }], from: 5, to: -5 },
        { what: "angle", feature: size => [turned, { id: "ring", type: "revolve", profile: "round", axis, angle: size, secondAngle: 30 }], from: 60, to: -60 },
    ])("should keep the second $what on the other side when the first is turned round in the program", async ({ feature, from, to }) => {
        // Arrange
        const document = (size: number): Document => ({ schemaVersion: 1, parameters: { size }, features: feature("size") });
        const code = occt.design.toTypeScript({ document: document(from) });

        // Act
        const volumes = volumesOf(await execute(code.replace(`const size = ${from};`, `const size = ${to};`)));

        // Assert
        expect(volumes).toStrictEqual(builtVolumesOf(document(to)).map(volume => expect.closeTo(volume, 6)));
    });

    it.each<{ what: string; extrude: Partial<Models.OCCT.DesignExtrudeFeature> }>([
        { what: "to the next faces", extrude: { untilNext: true } },
        { what: "to a face", extrude: { until: { of: "plate", role: "start" } } },
    ])("should write a cut $what that follows the body when its height is changed in the program", async ({ extrude }) => {
        // Arrange
        const features = (on: Models.OCCT.DesignSketchPlacement): Feature[] => [...plate, square("round", on, [0, 0]), { id: "hole", profile: "round", flip: true, ...extrude, ...cut }];
        const document = (height: number): Document => ({ schemaVersion: 1, parameters: { height }, features: features({ plane: "XY", offset: "height" }) });
        const code = occt.design.toTypeScript({ document: document(10) });

        // Act
        const volumes = volumesOf(await execute(code.replace("const height = 10;", "const height = 75;")));

        // Assert
        expect(volumes).toStrictEqual(builtVolumesOf(document(75)).map(volume => expect.closeTo(volume, 5)));
        expect(volumes).toStrictEqual([expect.closeTo(75 * (400 - 4), 5)]);
    });
});
