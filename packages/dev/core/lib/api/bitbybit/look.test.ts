import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GeometryHelper, GlobalCDNProvider, InputError, MathBitByBit, Vector } from "@bitbybit-dev/base";
import * as Inputs from "../inputs";
import { isShapeWithAppearance } from "../draw-core";
import { Look } from "./look";
import { LOOK_MATERIAL_PRESETS } from "./look-presets.constants";

const CDN = "https://cdn.example.com/v9.9.9";
const SHAPE: Inputs.OCCT.TopoDSShapePointer = { hash: 7, type: "occ-shape" };

describe("Look", () => {
    let look: Look;
    let cdnBefore: string;

    beforeEach(() => {
        look = new Look(new MathBitByBit(), new Vector(new MathBitByBit(), new GeometryHelper()));
        cdnBefore = GlobalCDNProvider.BITBYBIT_CDN_URL;
        GlobalCDNProvider.BITBYBIT_CDN_URL = CDN;
    });

    afterEach(() => {
        GlobalCDNProvider.BITBYBIT_CDN_URL = cdnBefore;
    });

    describe("materialPreset", () => {
        it("should make a white, fully metallic and rough look of the preset's images at their size in millimetres", () => {
            // Arrange
            const oak = LOOK_MATERIAL_PRESETS.oak;

            // Act
            const made = look.materialPreset({});

            // Assert
            expect(made).toStrictEqual({
                color: "#ffffff",
                metallic: 1,
                roughness: 1,
                maps: {
                    size: oak.size,
                    baseColor: { url: `${CDN}/textures/materials/oak/v1/base-color.jpg`, sha256: oak.sha256.baseColor },
                    normal: { url: `${CDN}/textures/materials/oak/v1/normal.jpg`, sha256: oak.sha256.normal },
                    orm: { url: `${CDN}/textures/materials/oak/v1/orm.jpg`, sha256: oak.sha256.orm },
                },
                faces: [],
            });
        });

        it("should give the size in the unit the model is in", () => {
            // Arrange
            const [width, height] = LOOK_MATERIAL_PRESETS["rustic-planks"].size;
            const preset = Inputs.Draw.Look.materialPresetEnum.rusticPlanks;

            // Act
            const metres = look.materialPreset({ preset, unit: Inputs.Base.unitOfLengthEnum.metre });
            const inches = look.materialPreset({ preset, unit: Inputs.Base.unitOfLengthEnum.inch });

            // Assert
            expect(metres.maps?.size).toStrictEqual([width / 1000, height / 1000]);
            expect(inches.maps?.size).toStrictEqual([width / 25.4, height / 25.4]);
        });

        it("should lay the images larger by the scale and turned by the rotation", () => {
            // Arrange
            const [width, height] = LOOK_MATERIAL_PRESETS["carbon-fiber"].size;

            // Act
            const made = look.materialPreset({ preset: Inputs.Draw.Look.materialPresetEnum.carbonFiber, scale: 2.5, rotation: -30 });

            // Assert
            expect(made.maps?.size).toStrictEqual([width * 2.5, height * 2.5]);
            expect(made.maps?.rotation).toBe(-30);
            expect(made.maps?.baseColor?.url).toBe(`${CDN}/textures/materials/carbon-fiber/v1/base-color.jpg`);
        });

        it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("should refuse a scale of %s", (scale) => {
            // Arrange
            const inputs = { scale };

            // Act
            const act = (): unknown => look.materialPreset(inputs);

            // Assert
            expect(act).toThrow(InputError);
            expect(act).toThrow(/`scale` must be a number above 0/);
        });

        it("should refuse a rotation that is not finite", () => {
            // Arrange
            const inputs = { rotation: Number.NEGATIVE_INFINITY };

            // Act
            const act = (): unknown => look.materialPreset(inputs);

            // Assert
            expect(act).toThrow(/`rotation` must be a finite number of degrees/);
        });

        it.each(["velvet", "toString", "__proto__"])("should refuse a preset the library does not have, such as %s", (preset) => {
            // Arrange
            const inputs = { preset: preset as Inputs.Draw.Look.materialPresetEnum };

            // Act
            const act = (): unknown => look.materialPreset(inputs);

            // Assert
            expect(act).toThrow(`\`preset\` must name a material preset of the texture library, got "${preset}"`);
        });
    });

    describe("materialPresetInfo", () => {
        it("should tell the preset's name, kind, size in the unit, picture and source", () => {
            // Arrange
            const gold = LOOK_MATERIAL_PRESETS.gold;

            // Act
            const info = look.materialPresetInfo({ preset: Inputs.Draw.Look.materialPresetEnum.gold, unit: Inputs.Base.unitOfLengthEnum.centimetre });

            // Assert
            expect(info).toStrictEqual({
                preset: "gold",
                name: gold.name,
                category: "metal",
                size: [gold.size[0] / 10, gold.size[1] / 10],
                thumbnail: { url: `${CDN}/textures/materials/gold/v1/thumbnail.webp`, sha256: gold.sha256.thumbnail },
                source: "ambientCG",
            });
        });
    });

    describe("applyToShape", () => {
        it("should dress the shape in the look, so it draws as a shape with its appearance", () => {
            // Arrange
            const steel = look.materialPreset({ preset: Inputs.Draw.Look.materialPresetEnum.brushedSteel });

            // Act
            const dressed = look.applyToShape({ shape: SHAPE, look: steel });

            // Assert
            expect(dressed.shape).toBe(SHAPE);
            expect(dressed.appearance).toBe(steel);
            expect(isShapeWithAppearance(dressed)).toBe(true);
        });

        it("should refuse a missing shape and a missing look", () => {
            // Arrange
            const steel = look.materialPreset({ preset: Inputs.Draw.Look.materialPresetEnum.brushedSteel });

            // Act
            const noShape = (): unknown => look.applyToShape(new Inputs.Draw.Look.ApplyToShapeDto<Inputs.OCCT.TopoDSShapePointer>(undefined, steel));
            const noLook = (): unknown => look.applyToShape(new Inputs.Draw.Look.ApplyToShapeDto(SHAPE));

            // Assert
            expect(noShape).toThrow("`shape` must be a shape the Bitbybit OCCT Kernel made");
            expect(noLook).toThrow("`look` must be a look, such as one `draw.look.materialPreset` makes");
        });
    });

    describe("forPart", () => {
        it("should pair the id of an original solid with the look of its part, keeping the look as it is", () => {
            // Arrange
            const steel = look.materialPreset({ preset: Inputs.Draw.Look.materialPresetEnum.brushedSteel });

            // Act
            const pair = look.forPart({ originalID: 0, look: steel });

            // Assert
            expect(pair).toStrictEqual({ originalID: 0, look: steel });
            expect(pair.look).toBe(steel);
        });

        it("should refuse an id that is no whole number of at least 0, and a missing look", () => {
            // Arrange
            const steel = look.materialPreset({ preset: Inputs.Draw.Look.materialPresetEnum.brushedSteel });

            // Act
            const negative = (): unknown => look.forPart({ originalID: -1, look: steel });
            const fraction = (): unknown => look.forPart({ originalID: 1.5, look: steel });
            const noLook = (): unknown => look.forPart(new Inputs.Draw.Look.PartLookDto(3));

            // Assert
            expect(negative).toThrow("`originalID` must be the id of an original solid, a whole number of at least 0, got -1");
            expect(fraction).toThrow("got 1.5");
            expect(noLook).toThrow("`look` must be a look, such as one `draw.look.materialPreset` makes");
        });
    });

    describe("the preset table", () => {
        it("should hold one row for each preset the enum names, with known kinds, sizes and hashes", () => {
            // Arrange
            const presets = Object.values(Inputs.Draw.Look.materialPresetEnum);
            const categories: readonly string[] = Object.values(Inputs.Draw.Look.materialCategoryEnum);

            // Act
            const rows = Object.entries(LOOK_MATERIAL_PRESETS);

            // Assert
            expect(rows.map(([id]) => id).sort()).toStrictEqual([...presets].sort());
            for (const [, row] of rows) {
                expect(categories).toContain(row.category);
                expect(row.size.every(side => side > 0)).toBe(true);
                expect(Object.values(row.sha256).every(hash => /^[0-9a-f]{64}$/.test(hash))).toBe(true);
            }
        });
    });
});
