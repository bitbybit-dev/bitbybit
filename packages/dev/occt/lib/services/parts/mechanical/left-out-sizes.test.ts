import { Inputs as BaseInputs, callByPath, lengthsOf } from "@bitbybit-dev/base";
import { millimetresPerUnitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/lengths";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { occtDtoRegistry } from "../../../api/dto-registry";
import * as Inputs from "../../../api/inputs";
import { OCCTService } from "../../../occ-service";

type UnitOfLength = Inputs.Base.unitOfLengthEnum;

const { centimetre, inch, metre, millimetre } = BaseInputs.Base.unitOfLengthEnum;
const SIZED = Object.entries(occtDtoRegistry).flatMap(([path, { dto, constraints }]) => dto === undefined || lengthsOf(dto) === undefined ? [] : [{ path, Dto: dto, needsShape: "shape" in (constraints ?? {}) }]);
const MADE_ALONE = SIZED.filter(({ path, needsShape }) => !needsShape && !path.endsWith("WithRoles")).map(({ path, Dto }) => [path, Dto] as const);

const shownBy = (Dto: new () => object): Readonly<Record<string, unknown>> => ({ ...new Dto() });

describe("the sizes of a standard part nobody gave", () => {
    let occt: OCCTService;
    const made: TopoDS_Shape[] = [];

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    afterAll(() => made.forEach(shape => shape.delete()));

    const extent = (path: string, inputs: object): number[] => {
        const shape = callByPath(occt, path, inputs) as TopoDS_Shape;
        made.push(shape);
        const { min, max } = occt.analysis.measure.tightBoundingBox({ shape });
        return [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    };

    it("should be tried for every part that has some", () => {
        // Arrange
        const tried = new Set(MADE_ALONE.map(([, Dto]) => JSON.stringify(lengthsOf(Dto))));

        // Assert
        expect(MADE_ALONE.length).toBeGreaterThan(20);
        expect(SIZED.filter(({ Dto }) => !tried.has(JSON.stringify(lengthsOf(Dto)))).map(({ path }) => path)).toEqual([]);
    });

    it.each(MADE_ALONE)("should keep %s as large as it is when only its unit changes", (path, Dto) => {
        // Arrange
        const { unit } = shownBy(Dto) as { unit: UnitOfLength };
        const usual = extent(path, {});

        // Act
        const others = [centimetre, inch, metre, millimetre].filter(other => other !== unit).map(other => extent(path, { unit: other }).map(side => side * millimetresPerUnitOf(other) / millimetresPerUnitOf(unit)));

        // Assert
        others.forEach(sides => sides.forEach((side, axis) => expect(side / usual[axis]!).toBeCloseTo(1, 3)));
    });

    it("should be used as they stand when they are given, by an object made with new as well", () => {
        // Arrange
        const typed = Object.assign(new Inputs.OCCT.IsoHexBoltDto(), { unit: centimetre });
        const path = "parts.mechanical.fasteners.iso.hexBolt";

        // Act
        const [left, given, held] = [{ unit: centimetre }, { unit: centimetre, length: 4 }, typed].map(inputs => extent(path, inputs)[1]!);

        // Assert
        expect(held! - given!).toBeCloseTo(shownBy(Inputs.OCCT.IsoHexBoltDto)["length"] as number - 4, 6);
        expect(left).toBeLessThan(10);
    });

    it("should stay the numbers they are for a gear, whose sizes are in model units", () => {
        // Act
        const [usual, inInches] = [{}, { unit: inch }].map(inputs => extent("parts.mechanical.gears.spurGear", inputs));

        // Assert
        expect(inInches).toEqual(usual);
    });
});
