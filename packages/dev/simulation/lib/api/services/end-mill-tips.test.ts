import { Base, InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { bodiesOf, boundsOf, FROM_THE_FLANGE, meshesOfTool, openEdgesOf, volumeOf } from "../../__test__/tool-bodies";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Sizes = Omit<Inputs.Simulation.EndMillDto, "frame">;

const { mechanisms, tools } = new SimulationService();
const { flat, ball, bullNose, taper, vBit } = Inputs.Simulation.endMillTipEnum;

const TIPS = [flat, ball, bullNose, taper, vBit];
const LENGTH = 160;

const mill = (sizes: Sizes = {}): Mechanism => tools.endMill({ diameter: 20, length: LENGTH, unit: Base.unitOfLengthEnum.millimetre, frame: FROM_THE_FLANGE, ...sizes });

const flutesOf = (mechanism: Mechanism): Mechanism => ({ joints: [], links: [{ name: "flutes", shape: { bodies: bodiesOf(mechanism).slice(-1), frame: FROM_THE_FLANGE } }] });

const crossed = (from: Base.Point3, to: Base.Point3, height: number): number[] => {
    const share = (height - from[2]) / (to[2] - from[2]);
    return share >= 0 && share <= 1 ? [Math.hypot(from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share)] : [];
};

const radiusAt = (mechanism: Mechanism, aboveEnd: number): number => Math.max(...meshesOfTool(mechanism).flatMap(({ positions, indices }) => {
    const corner = (at: number): Base.Point3 => [0, 1, 2].map(axis => positions[indices[at]! * 3 + axis]!) as Base.Point3;
    return indices.flatMap((_, at) => crossed(corner(at), corner(at % 3 === 2 ? at - 2 : at + 1), LENGTH - aboveEnd));
}));

const fluted = (mechanism: Mechanism): Inputs.Simulation.ExtrudedBody => bodiesOf(mechanism).at(-1) as Inputs.Simulation.ExtrudedBody;

const steepnessOf = (mechanism: Mechanism, [from, to]: [number, number]): number[] => meshesOfTool(flutesOf(mechanism)).flatMap(({ positions, normals = [] }) => Array.from({ length: positions.length / 3 }, (_, at) => at * 3)
    .filter(at => LENGTH - positions[at + 2]! > from && LENGTH - positions[at + 2]! < to).map(at => Math.asin(normals[at + 2]!) * 180 / Math.PI));

const onBall = (radius: number, height: number): number => Math.sqrt(radius ** 2 - (radius - height) ** 2);

const sloped = (degrees: number, height: number): number => height * Math.tan(degrees * Math.PI / 180);

describe("the tip of an end mill", () => {
    it.each(TIPS)("should end on the tool point and be as wide as the cutter further up: %s", (tip) => {
        // Act
        const mechanism = mill({ tip });

        // Assert
        expect(mechanisms.check({ mechanism })).toEqual([]);
        expect(mechanisms.pose({ mechanism }).connectors.find(({ name }) => name === "tcp")!.frame).toEqual({ origin: [0, 0, expect.closeTo(LENGTH, 6)], normal: [0, 0, 1], direction: [1, 0, 0] });
        expect(boundsOf(mechanism).max[2]).toBeCloseTo(LENGTH, 4);
        expect(radiusAt(mechanism, 80)).toBeCloseTo(10, 3);
    });

    it.each<[string, Sizes, [height: number, radius: number][]]>([
        ["flat", { tip: flat }, [[0.01, 10], [1, 10]]],
        ["a ball as wide as the cutter", { tip: ball }, [[1, onBall(10, 1)], [4, onBall(10, 4)], [10, 10]]],
        ["the usual round corner", { tip: bullNose }, [[1, 8.5 + onBall(1.5, 1)], [4, 10]]],
        ["a round corner as asked", { tip: bullNose, cornerRadius: 5 }, [[2, 5 + onBall(5, 2)], [5, 10]]],
        ["no round corner at all", { tip: bullNose, cornerRadius: 0 }, [[0.01, 10]]],
        ["a taper with a ball at its end", { tip: taper }, [[1, onBall(1.5, 1)], [12.7, 1.5 / Math.cos(Math.PI / 12) + sloped(15, 12.7 - 1.5)], [25, 1.5 / Math.cos(Math.PI / 12) + sloped(15, 25 - 1.5)]]],
        ["a taper cut off straight", { tip: taper, tipDiameter: 4, cornerRadius: 0, angle: 30 }, [[0.01, 2], [10, 2 + sloped(15, 10)], [29, 2 + sloped(15, 29)], [30, 10]]],
        ["the usual V", { tip: vBit }, [[2, sloped(15, 2)], [20, sloped(15, 20)], [40, 10]]],
        ["a right angle", { tip: vBit, angle: 90 }, [[2, 2], [9, 9], [11, 10]]],
        ["a V with a flat at its end", { tip: taper, tipDiameter: 2, cornerRadius: 0, angle: 60 }, [[0.01, 1], [6, 1 + sloped(30, 6)], [16, 10]]],
    ])("should cut a groove of its form: %s", (_, sizes, places) => {
        // Arrange
        const mechanism = mill(sizes);

        // Act
        const radii = places.map(([height]) => radiusAt(mechanism, height));

        // Assert
        radii.forEach((radius, at) => {
            expect(radius).toBeLessThan(places[at]![1] + 0.03);
            expect(radius).toBeGreaterThan(places[at]![1] - 0.08);
        });
    });

    it("should be flat unless said otherwise, and drawn without a narrowing then", () => {
        // Act
        const [plain, stated] = [mill(), mill({ tip: flat })];

        // Assert
        expect(plain).toEqual(stated);
        expect(bodiesOf(plain).some(body => "scales" in body)).toBe(false);
    });

    it("should leave alone the settings it does not use", () => {
        // Act
        const [plain, round, sharp] = [mill({ tip: flat, cornerRadius: 50, tipDiameter: 90, angle: 7 }), mill({ tip: ball, cornerRadius: 50, tipDiameter: 90 }), mill({ tip: vBit, cornerRadius: 50, tipDiameter: 90 })];

        // Assert
        expect([plain, round, sharp]).toEqual([mill({ tip: flat }), mill({ tip: ball }), mill({ tip: vBit })]);
    });

    it("should keep its form where it is longer than the part that shows, and narrower there than the cutter", () => {
        // Act
        const mechanism = mill({ tip: vBit, angle: 4 });

        // Assert
        expect(radiusAt(mechanism, 30)).toBeCloseTo(sloped(2, 30), 1);
        expect(boundsOf(flutesOf(mechanism)).max[0]).toBeLessThan(5);
    });

    it.each(Array.from({ length: 24 }, (_, at) => 0.1 + at * 0.37))("should end at the holder, and be drawn, whatever its width: %d", (diameter) => {
        // Act
        const cutters = [0.01, 1, 6, 9].map(angle => mill({ tip: vBit, angle, diameter, length: 8 * diameter }));

        // Assert
        expect(cutters.map(mechanism => mechanisms.check({ mechanism }))).toEqual([[], [], [], []]);
        expect(cutters.map(mechanism => fluted(mechanism).scales![0]![0])).toEqual([0, 0, 0, 0]);
    });

    it("should be the same tip in inches as in millimeters", () => {
        // Arrange
        const sizes = { tip: taper, tipDiameter: 4, cornerRadius: 1, angle: 20 };
        const inInches = Object.fromEntries(Object.entries({ diameter: 20, length: LENGTH, tipDiameter: 4, cornerRadius: 1 }).map(([name, size]) => [name, size / 25.4]));

        // Act
        const [millimeters, inches] = [mill(sizes), mill({ ...sizes, ...inInches, unit: Base.unitOfLengthEnum.inch })].map(mechanism => boundsOf(flutesOf(mechanism)));

        // Assert
        expect([...inches!.min, ...inches!.max].map(length => length * 25.4)).toEqual([...millimeters!.min, ...millimeters!.max].map(length => expect.closeTo(length, 2)));
    });

    it.each(TIPS)("should have flutes that turn into one closed mesh of a few thousand triangles, facing outward: %s", (tip) => {
        // Arrange
        const mechanism = mill({ tip });
        const { depth, scales = [[0, 1]] } = fluted(mechanism);

        // Act
        const [mesh, ...more] = meshesOfTool(flutesOf(mechanism));

        // Assert
        const around = volumeOf(tools.create({ toolPoint: frameAt([0, 0, 1]), bodies: [{ type: "revolved", segments: 200, profile: [[0, 0], [10 * scales[0]![1], 0], ...scales.map(([up, scale]): Base.Point2 => [10 * scale, up * depth]), [10 * scales.at(-1)![1], depth], [0, depth]] }] }));
        const share = volumeOf(flutesOf(mechanism)) / around;
        expect(more).toEqual([]);
        expect(openEdgesOf(mesh!)).toEqual([]);
        expect([share > 0.5, share < 0.8]).toEqual([true, true]);
        expect(mesh!.indices.length / 3).toBeGreaterThan(300);
        expect(mesh!.indices.length / 3).toBeLessThan(20_000);
    });

    it.each(TIPS)("should cut the way it turns, its flutes lifting the chips: %s", (tip) => {
        // Act
        const { outline, twist } = fluted(mill({ tip }));

        // Assert
        const around = outline.map(([x, y]) => ({ out: Math.hypot(x, y) / 10, at: Math.atan2(y, x) * 180 / Math.PI }));
        const nearest = (degrees: number): number => around.reduce((best, corner) => (Math.abs(corner.at - degrees) < Math.abs(best.at - degrees) ? corner : best)).out;
        expect(twist).toBeGreaterThan(0);
        expect(nearest(0)).toBeCloseTo(1, 6);
        expect(nearest(18)).toBeLessThan(0.75);
        expect(nearest(-18)).toBeGreaterThan(0.95);
    });

    it.each([60, 90])("should keep the edge crisp where a V of %d degrees meets the side of the cutter", (angle) => {
        // Arrange
        const mechanism = mill({ tip: vBit, angle });
        const edge = 10 / Math.tan(angle * Math.PI / 360);

        // Act
        const [below, above] = [steepnessOf(mechanism, [edge - 0.5, edge - 0.01]), steepnessOf(mechanism, [edge + 0.01, edge + 0.5])];

        // Assert
        expect([below.length > 0, above.length > 0]).toEqual([true, true]);
        expect(Math.max(...above.map(Math.abs))).toBeLessThan(5);
        expect(Math.max(...below)).toBeCloseTo(angle / 2, 0);
    });

    it("should take a corner of half the width, though both are rounded", () => {
        // Act
        const mechanism = mill({ tip: bullNose, diameter: 1 / 3, length: 2, cornerRadius: 0.166667 });

        // Assert
        const ballScales = fluted(mill({ tip: ball, diameter: 1 / 3, length: 2 })).scales!;
        expect(fluted(mechanism).scales).toEqual(ballScales.map(pair => pair.map(number => expect.closeTo(number, 4))));
    });

    it.each<[string, Sizes, string, string]>([
        ["a tip that is none", { tip: "dovetail" as Inputs.Simulation.endMillTipEnum }, "tip", "flat, ball, bullNose, taper, vBit"], ["a corner below nothing", { tip: bullNose, cornerRadius: -1 }, "cornerRadius", "0 or more"],
        ["a corner that is no number", { cornerRadius: NaN }, "cornerRadius", "finite"], ["a corner wider than the cutter", { tip: bullNose, cornerRadius: 10.1 }, "cornerRadius", "at most 10, half of `diameter`"],
        ["a corner wider than the end of a taper", { tip: taper, tipDiameter: 4, cornerRadius: 3 }, "cornerRadius", "at most 2, half of `tipDiameter`"], ["a corner kept from another tip", { tip: taper, cornerRadius: 4 }, "cornerRadius", "is 4 and must be at most 1.5, half of `tipDiameter`"],
        ["an end as wide as the cutter", { tip: taper, tipDiameter: 20 }, "tipDiameter", "is 20 and must be smaller than `diameter`"],
        ["an end below nothing", { tip: vBit, tipDiameter: -2 }, "tipDiameter", "0 or more"], ["no angle", { tip: vBit, angle: 0 }, "angle", "above 0, and at most 179"], ["a V that is flat", { tip: vBit, angle: 180 }, "angle", "at most 179"],
    ])("should be refused with %s", (_, sizes, property, message) => {
        // Act
        const refused = refusal(() => mill(sizes));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });
});
