import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lengthDeclarations } from "./dto-lengths.mjs";

const plate = (tags) => `
export abstract class SizedDto {
    /**
     * The unit.
     * @default millimetre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
}
export class PlateDto extends SizedDto {
    /**
     * How wide.
     * @default 10
${tags.map((tag) => `     * ${tag}`).join("\n")}
     */
    width?: number | undefined = 10;
    /**
     * How far turned.
     * @default 0
     */
    rotation?: number | undefined = 0;
}`;

describe("lengthDeclarations", () => {
    it("should declare the numbers whose tag names a unit", () => {
        assert.deepEqual(lengthDeclarations(plate(["@lengthIn unit"])), ["declareLengths(PlateDto, { unit: \"unit\", lengths: [\"width\"] });"]);
    });

    it("should leave a length in model units to its caller", () => {
        assert.deepEqual(lengthDeclarations(plate(["@lengthIn"])), []);
    });

    it("should declare nothing for a class without lengths", () => {
        assert.deepEqual(lengthDeclarations(plate([])), []);
    });

    it("should leave points and frames in a unit to the methods that read them", () => {
        const source = "export class HandDto {\n    /**\n     * Where it is.\n     * @lengthIn unit\n     */\n    frame?: Base.Frame | undefined = undefined;\n}";

        assert.deepEqual(lengthDeclarations(source), []);
    });

    it("should tell the usual sizes of lengths without a default, in the unit's own usual unit", () => {
        const source = `
export class RoomDto {
    /**
     * How high.
     * @default undefined
     * @optional true
     * @lengthIn unit
     * @usual 3000
     */
    height?: number | undefined;
    /**
     * How far up.
     * @default 0
     * @lengthIn unit
     */
    base?: number | undefined = 0;
    /**
     * The unit.
     * @default undefined
     * @optional true
     * @usual millimetre
     */
    unit?: Base.unitOfLengthEnum | undefined;
}`;

        assert.deepEqual(lengthDeclarations(source), ["declareLengths(RoomDto, { unit: \"unit\", lengths: [\"height\", \"base\"], usual: { height: 3000 }, usualUnit: Base.unitOfLengthEnum.millimetre });"]);
    });

    it("should refuse a usual size that is no number or has no unit", () => {
        assert.throws(() => lengthDeclarations(plate(["@lengthIn unit", "@usual wide"])), /PlateDto\.width: @usual wide is not a number/);
        assert.throws(() => lengthDeclarations(plate(["@lengthIn unit", "@usual 10"])), /PlateDto: its lengths have an @usual size, but unit has no @usual unit/);
    });
});
