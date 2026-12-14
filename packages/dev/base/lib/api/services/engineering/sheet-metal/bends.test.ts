import { describe, expect, it } from "vitest";
import * as Inputs from "../../../inputs";
import { Engineering } from "../engineering";

describe("engineering.sheetMetal.bends", () => {
    const bends = new Engineering().sheetMetal.bends;

    it("should size a square bend in sheet of 1 with radius 1 and K 0.5 when given nothing", () => {
        // Act
        const sizes = bends.bendSizes({});

        // Assert
        expect(sizes.neutralRadius).toBe(1.5);
        expect(sizes.allowance).toBeCloseTo(0.75 * Math.PI, 12);
        expect(sizes.outsideSetback).toBeCloseTo(2, 12);
        expect(sizes.insideSetback).toBeCloseTo(1, 12);
        expect(sizes.deduction).toBeCloseTo(4 - 0.75 * Math.PI, 12);
    });

    it("should give back the K-factor of a bend from the allowance and the deduction it was sized with", () => {
        // Arrange
        const bend = { thickness: 2, innerRadius: 3, angle: 60, kFactor: 0.38 };
        const sizes = bends.bendSizes(bend);

        // Act
        const fromAllowance = bends.kFactorOfAllowance({ ...bend, allowance: sizes.allowance });
        const fromDeduction = bends.kFactorOfDeduction({ ...bend, deduction: sizes.deduction });

        // Assert
        expect(fromAllowance).toBeCloseTo(0.38, 12);
        expect(fromDeduction).toBeCloseTo(0.38, 12);
    });

    it("should read K 0.5 from its default allowance and default deduction, which are a square bend's at K 0.5 to the thousandth", () => {
        // Act
        const fromAllowance = bends.kFactorOfAllowance({});
        const fromDeduction = bends.kFactorOfDeduction({});

        // Assert
        expect(fromAllowance).toBeCloseTo(0.5, 3);
        expect(fromDeduction).toBeCloseTo(0.5, 3);
    });

    it("should rise a square jog by twice the radius and the thickness", () => {
        // Act
        const rise = bends.jogRise({ thickness: 1.5, innerRadius: 2 });

        // Assert
        expect(rise).toBeCloseTo(5.5, 12);
    });

    it("should draw a flange of length 10 up from the edge when given nothing", () => {
        // Act
        const section = bends.flangeSection({});

        // Assert
        expect(section.setback).toBeCloseTo(2, 12);
        expect(section.inside).toHaveLength(10);
        expect(section.end.origin[0]).toBeCloseTo(-1, 12);
        expect(section.end.origin[1]).toBeCloseTo(9, 12);
    });

    it("should fill each profile segment's left-out values with its defaults", () => {
        // Act
        const section = bends.flangeSection({ length: 20, profile: [{ length: 8 }] });

        // Assert
        expect(section.bends.map(bend => [bend.angle, bend.direction, bend.innerRadius])).toEqual([[90, "up", 1], [90, "up", 1]]);
        expect(section.runs).toEqual([expect.closeTo(16, 12) as number, expect.closeTo(6, 12) as number]);
    });

    it("should take the enums for direction, reference and position", () => {
        // Act
        const section = bends.flangeSection({
            direction: Inputs.Engineering.bendDirectionEnum.down,
            lengthReference: Inputs.Engineering.flangeLengthReferenceEnum.tangent,
            position: Inputs.Engineering.flangePositionEnum.bendOutside,
            bendSegments: 4,
        });

        // Assert
        expect(section.setback).toBe(0);
        expect(section.runs).toEqual([10]);
        expect(section.bends[0]!.direction).toBe("down");
        expect(section.end.origin[0]).toBeCloseTo(2, 12);
        expect(section.end.origin[1]).toBeCloseTo(-12, 12);
    });

    it("should fold a closed hem five times the thickness long inside the edge when given nothing", () => {
        // Act
        const section = bends.hemSection({});

        // Assert
        expect(section.setback).toBeCloseTo(1.05, 12);
        expect(section.bends.map(bend => [bend.angle, bend.direction])).toEqual([[180, "up"]]);
        expect(section.end.origin[0]).toBeCloseTo(-5, 12);
        expect(section.end.origin[1]).toBeCloseTo(0.1, 12);
    });

    it("should take the enums for the hem's style, direction and position", () => {
        // Act
        const section = bends.hemSection({
            style: Inputs.Engineering.hemStyleEnum.rolled,
            direction: Inputs.Engineering.bendDirectionEnum.down,
            position: Inputs.Engineering.hemPositionEnum.outside,
            radius: 2,
            angle: 270,
        });

        // Assert
        expect(section.setback).toBe(0);
        expect(section.bends).toEqual([expect.objectContaining({ innerRadius: 2, angle: 270, direction: "down" })]);
        expect(section.runs).toEqual([0]);
    });

    it("should fold square about the line, the material centred on it, when given nothing", () => {
        // Act
        const section = bends.foldSection({});

        // Assert
        expect(section.band).toBeCloseTo(0.75 * Math.PI, 12);
        expect(section.from).toBeCloseTo(-0.375 * Math.PI, 12);
        expect(section.bends).toHaveLength(1);
    });

    it("should take the enums for the fold's direction and position and make a jog of an offset", () => {
        // Act
        const section = bends.foldSection({
            direction: Inputs.Engineering.bendDirectionEnum.down,
            position: Inputs.Engineering.foldPositionEnum.bendOutside,
            angle: 60,
            offset: 5,
        });

        // Assert
        expect(section.from).toBe(0);
        expect(section.bends.map(bend => bend.direction)).toEqual(["down", "up"]);
        expect(section.end.origin[1]).toBeCloseTo(-5, 12);
    });

    it("should refuse what the bend arithmetic refuses, naming the input", () => {
        // Act & Assert
        expect(() => bends.bendSizes({ thickness: 0 })).toThrow("`thickness` is not more than 0.");
        expect(() => bends.flangeSection({ length: 1 })).toThrow("`length`, 1, is shorter than the bends at its ends reach from `lengthReference`, 2.");
        expect(() => bends.hemSection({ style: Inputs.Engineering.hemStyleEnum.open })).toThrow("`gap` is not more than 0; an open hem needs one.");
        expect(() => bends.foldSection({ angle: 45, offset: 0.5 })).toThrow("`offset`, 0.5, is smaller than the jog's two bends rise, 0.87868.");
    });

    describe("din", () => {
        it("should give DIN 6935's K-factor of a radius equal to the thickness when given nothing", () => {
            // Act
            const kFactor = bends.din.kFactor({});

            // Assert
            expect(kFactor).toBeCloseTo(0.325, 12);
        });

        it("should read that K-factor to the thousandth from its default compensation value, a square bend's", () => {
            // Act
            const kFactor = bends.din.kFactorOfCompensation({});

            // Assert
            expect(kFactor).toBeCloseTo(0.325, 3);
        });

        it("should keep a leg of a square bend measured to the outer virtual sharp when given nothing else", () => {
            // Act
            const length = bends.din.flangeLength({});
            const tangent = bends.din.flangeLength({ lengthReference: Inputs.Engineering.flangeLengthReferenceEnum.tangent });

            // Assert
            expect(length).toBeCloseTo(20, 12);
            expect(tangent).toBeCloseTo(18, 12);
        });

        it("should refuse what DIN 6935's arithmetic refuses, naming the input", () => {
            // Act & Assert
            expect(() => bends.din.kFactor({ innerRadius: 0 })).toThrow("`innerRadius` is not more than 0.050119 times the thickness");
            expect(() => bends.din.kFactorOfCompensation({ openingAngle: 180 })).toThrow("`openingAngle` does not lie between 0 and 180 degrees.");
            expect(() => bends.din.flangeLength({ length: 1 })).toThrow("`length`, 1, is shorter than the bend reaches, 2.");
        });
    });
});
