import { describe, expect, it } from "vitest";
import * as Inputs from "../../inputs";
import type { DtoClass } from "../../kernel-calls";
import { lengthsOf } from "../../kernel-calls";
import { millimetresPerUnitOf } from "../helpers/geometry/lengths";
import { Engineering } from "./engineering";

type Sized = [name: string, sizesOf: (inputs: object) => object, Dto: new () => { unit?: Inputs.Base.unitOfLengthEnum | undefined }];

const Dtos = Inputs.Engineering;
const units = Object.values(Inputs.Base.unitOfLengthEnum);
const { fasteners, keys, knurls, retainingRings } = new Engineering().mechanical;

const SIZED: Sized[] = [
    ["ISO hex bolt", inputs => fasteners.iso.hexBoltSizes(inputs), Dtos.IsoHexBoltSizesDto], ["ISO flange bolt", inputs => fasteners.iso.flangeBoltSizes(inputs), Dtos.IsoFlangeBoltSizesDto],
    ["ISO set screw", inputs => fasteners.iso.setScrewSizes(inputs), Dtos.IsoSetScrewSizesDto], ["inch hex bolt", inputs => fasteners.ansi.hexBoltSizes(inputs), Dtos.AnsiHexBoltSizesDto],
    ["inch flange bolt", inputs => fasteners.ansi.flangeBoltSizes(inputs), Dtos.AnsiFlangeBoltSizesDto], ["inch set screw", inputs => fasteners.ansi.setScrewSizes(inputs), Dtos.AnsiSetScrewSizesDto],
    ["DIN key", inputs => keys.din.parallelKeySizes(inputs), Dtos.DinParallelKeySizesDto], ["inch key", inputs => keys.ansi.parallelKeySizes(inputs), Dtos.AnsiParallelKeySizesDto],
    ["DIN retaining ring", inputs => retainingRings.din.retainingRingSizes(inputs), Dtos.DinRetainingRingSizesDto], ["inch retaining ring", inputs => retainingRings.ansi.retainingRingSizes(inputs), Dtos.AnsiRetainingRingSizesDto],
    ["DIN knurl", inputs => knurls.din.knurlSizes(inputs), Dtos.DinKnurlSizesDto], ["inch knurl", inputs => knurls.ansi.knurlSizes(inputs), Dtos.AnsiKnurlSizesDto],
];

describe("the sizes of a standard part nobody gave", () => {
    it("should be tried for every part that has some", () => {
        // Arrange
        const held: readonly unknown[] = Object.values(Dtos);
        const declared = held.filter((value): value is DtoClass => typeof value === "function" && lengthsOf(value as DtoClass) !== undefined);

        // Assert
        expect(new Set(SIZED.map(([, , Dto]) => Dto))).toEqual(new Set(declared));
    });

    it.each(SIZED)("should pick the same %s when only the unit changes", (_, sizesOf, Dto) => {
        // Arrange
        const shown = { ...new Dto() } as Readonly<Record<string, unknown>>;
        const perUnit = millimetresPerUnitOf(shown["unit"] as Inputs.Base.unitOfLengthEnum);
        const typedIn = (unit: Inputs.Base.unitOfLengthEnum): object => Object.fromEntries(Object.keys(lengthsOf(Dto) ?? {}).map(name => [name, Number(((shown[name] as number) * perUnit / millimetresPerUnitOf(unit)).toPrecision(9))]));

        // Act
        const [alone, typed] = [units.map(unit => sizesOf({ unit })), units.map(unit => sizesOf({ unit, ...typedIn(unit) }))];

        // Assert
        expect(alone).toEqual(typed);
        expect(new Set(alone.map(sizes => JSON.stringify(sizes))).size).toBe(units.length);
    });
});
