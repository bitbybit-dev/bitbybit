import { describe, expect, it } from "vitest";
import { Base } from "../inputs/base-inputs";
import { declareLengths, lengthsOf, sizesInUnit } from "./dto-lengths";
import { resolveDto, resolveInputs } from "./resolve-dto";

const { millimetre, centimetre, metre, inch } = Base.unitOfLengthEnum;

class PlateDto {
    width?: number | undefined = 25.4;
    thickness?: number | undefined = 2;
    note?: string | undefined;
    angle?: number | undefined = 30;
    unit?: Base.unitOfLengthEnum | undefined = millimetre;
}
declareLengths(PlateDto, { unit: "unit", lengths: ["width", "thickness"] });

class DrilledPlateDto extends PlateDto {
    diameter?: number | undefined = 5;
}
declareLengths(DrilledPlateDto, { unit: "unit", lengths: ["diameter"] });

class InchPlateDto extends PlateDto {
    override width?: number | undefined = 1;
    override unit?: Base.unitOfLengthEnum | undefined = inch;
}

class RoomDto {
    height?: number | undefined;
    unit?: Base.unitOfLengthEnum | undefined;
}
declareLengths(RoomDto, { unit: "unit", lengths: ["height"], usual: { height: 3000 }, usualUnit: millimetre });

class PlainDto {
    width?: number | undefined = 1;
}

describe("a default length and the unit a caller chooses", () => {
    it("should keep its size when only the unit is given", () => {
        expect(resolveDto(PlateDto, { unit: inch })).toStrictEqual({ width: 1, thickness: 0.078740157, angle: 30, unit: inch });
    });

    it("should be the default itself in the unit the class starts with", () => {
        expect(resolveDto(PlateDto, { unit: millimetre })).toStrictEqual({ width: 25.4, thickness: 2, angle: 30, unit: millimetre });
        expect(resolveDto(PlateDto, {})).toStrictEqual({ width: 25.4, thickness: 2, angle: 30, unit: millimetre });
        expect(resolveDto(PlateDto, undefined)).toStrictEqual({ width: 25.4, thickness: 2, angle: 30, unit: millimetre });
    });

    it("should leave the numbers a caller gave alone, zero included", () => {
        expect(resolveDto(PlateDto, { width: 0, unit: metre })).toStrictEqual({ width: 0, thickness: 0.002, angle: 30, unit: metre });
        expect(resolveDto(PlateDto, { width: 25.4, unit: centimetre })).toStrictEqual({ width: 25.4, thickness: 0.2, angle: 30, unit: centimetre });
    });

    it("should count undefined and null as left out", () => {
        const expected = { width: 1, thickness: 0.078740157, angle: 30, unit: inch };

        expect([resolveDto(PlateDto, { width: undefined, unit: inch }), resolveDto(PlateDto, { width: null, unit: inch })]).toStrictEqual([expected, expected]);
    });

    it("should start from the unit the class itself starts with", () => {
        expect(resolveDto(InchPlateDto, { unit: millimetre }).width).toBe(25.4);
    });

    it("should convert the lengths of the class it extends as well", () => {
        const { width, thickness, diameter } = resolveDto(DrilledPlateDto, { unit: centimetre });

        expect([width, thickness, diameter]).toStrictEqual([2.54, 0.2, 0.5]);
    });

    it("should stay as it is under a unit that is not one, for the method to refuse", () => {
        expect(resolveDto(PlateDto, { unit: "ft" })).toStrictEqual({ width: 25.4, thickness: 2, angle: 30, unit: "ft" });
    });

    it("should not be converted a second time when the resolved inputs are resolved again", () => {
        const once = resolveDto(PlateDto, { unit: inch });

        expect(resolveDto(PlateDto, once)).toStrictEqual(once);
    });

    it("should be converted for a registered operation as well", () => {
        expect(resolveInputs({ "plates.create": { dto: PlateDto } }, "plates.create", { unit: metre })).toStrictEqual({ width: 0.0254, thickness: 0.002, angle: 30, unit: metre });
    });

    it("should stay left out where the class has no default to convert", () => {
        expect(resolveDto(RoomDto, { unit: metre })).toStrictEqual({ unit: metre });
    });
});

describe("lengthsOf", () => {
    it("should name the unit of every length, those of the extended class first", () => {
        const unit = { unit: "unit" };

        expect(lengthsOf(DrilledPlateDto)).toStrictEqual({ width: unit, thickness: unit, diameter: unit });
        expect(lengthsOf(PlateDto)).toStrictEqual({ width: unit, thickness: unit });
    });

    it("should tell the usual size of a length without a default, and its unit", () => {
        expect(lengthsOf(RoomDto)).toStrictEqual({ height: { unit: "unit", usual: { value: 3000, unit: millimetre } } });
    });

    it("should be undefined for a class that declares none", () => {
        expect(lengthsOf(PlainDto)).toBeUndefined();
    });
});

describe("sizesInUnit", () => {
    it("should convert every length and name the new unit", () => {
        expect(sizesInUnit(PlateDto, { width: 1, thickness: 0.5, angle: 30, unit: inch }, millimetre)).toStrictEqual({ width: 25.4, thickness: 12.7, angle: 30, unit: millimetre });
    });

    it("should leave out what the sizes leave out", () => {
        expect(sizesInUnit(PlateDto, { width: 1, unit: inch }, millimetre)).toStrictEqual({ width: 25.4, unit: millimetre });
    });

    it("should return sizes without a unit, for a class without lengths or into no unit, as they are", () => {
        const unitless = { width: 1 };
        const plain = { width: 1, unit: inch };

        expect(sizesInUnit(PlateDto, unitless, millimetre)).toStrictEqual({ width: 1 });
        expect(sizesInUnit(PlainDto, plain, millimetre)).toBe(plain);
        expect(sizesInUnit(PlateDto, plain, undefined)).toBe(plain);
    });
});
