import { describe, expect, it } from "vitest";
import { joinedMassProperties, massPropertiesOf, movedMassProperties } from "./mesh-mass";
import { movedPositions } from "../geometry/matrices";
import { frustum, icosphere } from "./mesh-primitives";

type Vec = [number, number, number];

const BOX_TRIANGLES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];

const box = ([width, depth, height]: Vec, [x, y, z]: Vec = [0, 0, 0]): number[] =>
    [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].flatMap(([a, b, c]) => [x + a! * width, y + b! * depth, z + c! * height]);

describe("massPropertiesOf", () => {
    it("should give a box the volume, weight, middle and inertia of the textbook, wherever it stands", () => {
        // Arrange
        const [width, depth, height] = [2, 3, 5];
        const mass = 2 * 3 * 5 * 4;

        // Act
        const near = massPropertiesOf(box([width, depth, height]), BOX_TRIANGLES, 4);
        const far = massPropertiesOf(box([width, depth, height], [1000, -2000, 3000]), BOX_TRIANGLES, 4);

        // Assert
        expect(near.volume).toBeCloseTo(30, 12);
        expect(near.mass).toBeCloseTo(mass, 12);
        expect(near.center.map(value => Number(value.toFixed(12)))).toStrictEqual([1, 1.5, 2.5]);
        expect(near.inertia.xx).toBeCloseTo(mass * (depth ** 2 + height ** 2) / 12, 9);
        expect(near.inertia.yy).toBeCloseTo(mass * (width ** 2 + height ** 2) / 12, 9);
        expect(near.inertia.zz).toBeCloseTo(mass * (width ** 2 + depth ** 2) / 12, 9);
        expect(far.center.map(value => Number(value.toFixed(6)))).toStrictEqual([1001, -1998.5, 3002.5]);
        (["xx", "yy", "zz", "xy", "xz", "yz"] as const).forEach(name => { expect(far.inertia[name]).toBeCloseTo(near.inertia[name], 6); });
    });

    it("should give the products of inertia the sign they have in the tensor: below 0 where the weight lies along the diagonal", () => {
        // Arrange
        const positions = [...box([1, 1, 1]), ...box([1, 1, 1], [9, 9, 0])];
        const indices = [...BOX_TRIANGLES, ...BOX_TRIANGLES.map(index => index + 8)];

        // Act
        const { center, inertia, mass } = massPropertiesOf(positions, indices, 1);

        // Assert
        expect(mass).toBeCloseTo(2, 12);
        expect(center.map(value => Number(value.toFixed(12)))).toStrictEqual([5, 5, 0.5]);
        expect(inertia.xy).toBeCloseTo(-2 * 4.5 * 4.5, 9);
        expect(inertia.xz).toBeCloseTo(0, 9);
        expect(inertia.yz).toBeCloseTo(0, 9);
        expect(inertia.zz).toBeCloseTo(2 / 6 + 2 * (4.5 ** 2 + 4.5 ** 2), 9);
    });

    it("should come near a ball and a cylinder of the textbook", () => {
        // Arrange
        const ball = icosphere(5);
        const cylinder = frustum(512, 2, 2, 6);

        // Act
        const round = massPropertiesOf(ball.positions, ball.indices, 1);
        const long = massPropertiesOf(cylinder.positions, cylinder.indices, 1);

        // Assert
        expect(round.inertia.xx / round.mass).toBeCloseTo(0.4, 2);
        expect(round.inertia.yy / round.inertia.zz).toBeCloseTo(1, 4);
        expect([long.inertia.xx, long.inertia.yy, long.inertia.zz].map(value => value / long.mass).sort((a, b) => a - b).map(value => Number(value.toFixed(2)))).toStrictEqual([2, 4, 4]);
    });

    it("should weigh a mesh whose triangles all face inwards like the same one facing outwards", () => {
        // Arrange
        const inward = BOX_TRIANGLES.map((_, at) => BOX_TRIANGLES[at - at % 3 + (3 - at % 3) % 3]!);

        // Act
        const turned = massPropertiesOf(box([1, 2, 3]), inward, 1);

        // Assert
        expect(turned.volume).toBeCloseTo(6, 12);
        expect(turned.inertia.xx).toBeCloseTo(6 * 13 / 12, 9);
    });

    it("should take a hollow piece that faces inwards off the one around it", () => {
        // Arrange
        const hollow = BOX_TRIANGLES.map((_, at) => 8 + BOX_TRIANGLES[at - at % 3 + (3 - at % 3) % 3]!);

        // Act
        const { volume, center } = massPropertiesOf([...box([4, 4, 4]), ...box([2, 2, 2], [1, 1, 2])], [...BOX_TRIANGLES, ...hollow], 1);

        // Assert
        expect(volume).toBeCloseTo(56, 12);
        expect(center[2]).toBeCloseTo((64 * 2 - 8 * 3) / 56, 12);
    });

    it("should give no weight to pieces that take each other away to nothing", () => {
        // Arrange
        const hollow = BOX_TRIANGLES.map((_, at) => 8 + BOX_TRIANGLES[at - at % 3 + (3 - at % 3) % 3]!);

        // Act
        const { volume, mass, inertia } = massPropertiesOf([...box([1, 2, 3]), ...box([1, 2, 3], [5, 0, 0])], [...BOX_TRIANGLES, ...hollow], 1);

        // Assert
        expect([volume, mass, ...Object.values(inertia)]).toStrictEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    });

    it("should give a flat mesh and an empty one no weight, and the middle of their corners", () => {
        // Act
        const flat = massPropertiesOf([0, 0, 0, 2, 0, 0, 0, 3, 0], [0, 1, 2], 1);
        const empty = massPropertiesOf([], [], 1);

        // Assert
        const nothing = { xx: 0, yy: 0, zz: 0, xy: 0, xz: 0, yz: 0 };
        expect(flat).toStrictEqual({ volume: 0, mass: 0, center: [2 / 3, 1, 0], inertia: nothing });
        expect(empty).toStrictEqual({ volume: 0, mass: 0, center: [0, 0, 0], inertia: nothing });
    });
});

const TURNED_AND_MOVED: [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number] =
    [0.36, 0.48, -0.8, 0, -0.8, 0.6, 0, 0, 0.48, 0.64, 0.6, 0, 3, -2, 7, 1];
const PROPERTIES = ["xx", "yy", "zz", "xy", "xz", "yz"] as const;

describe("movedMassProperties", () => {
    it("should give what weighing the moved mesh gives", () => {
        // Arrange
        const positions = [...box([1, 2, 3]), ...box([2, 1, 1], [4, 5, 6])];
        const indices = [...BOX_TRIANGLES, ...BOX_TRIANGLES.map(index => index + 8)];

        // Act
        const moved = movedMassProperties(massPropertiesOf(positions, indices, 2), TURNED_AND_MOVED);

        // Assert
        const weighed = massPropertiesOf(movedPositions(TURNED_AND_MOVED, positions), indices, 2);
        expect([moved.volume, moved.mass]).toStrictEqual([8, 16]);
        moved.center.forEach((value, axis) => { expect(value).toBeCloseTo(weighed.center[axis]!, 10); });
        PROPERTIES.forEach(name => { expect(moved.inertia[name]).toBeCloseTo(weighed.inertia[name], 9); });
    });
});

describe("joinedMassProperties", () => {
    it("should give what weighing the bodies as one mesh gives", () => {
        // Arrange
        const pieces = [box([1, 2, 3]), box([2, 1, 1], [4, 5, 6]), box([1, 1, 1], [-3, 0, 2])];

        // Act
        const joined = joinedMassProperties(pieces.map(piece => massPropertiesOf(piece, BOX_TRIANGLES, 3)));

        // Assert
        const weighed = massPropertiesOf(pieces.flat(), pieces.flatMap((_, piece) => BOX_TRIANGLES.map(index => index + 8 * piece)), 3);
        expect([joined.volume, joined.mass]).toStrictEqual([9, 27]);
        joined.center.forEach((value, axis) => { expect(value).toBeCloseTo(weighed.center[axis]!, 10); });
        PROPERTIES.forEach(name => { expect(joined.inertia[name]).toBeCloseTo(weighed.inertia[name], 9); });
    });

    it("should put bodies without weight in the middle of them", () => {
        // Arrange
        const nothing = massPropertiesOf([0, 0, 0, 2, 0, 0, 0, 2, 0], [0, 1, 2], 1);

        // Act
        const joined = joinedMassProperties([nothing, { ...nothing, center: [2, 2, 2] }]);

        // Assert
        expect(joined.mass).toBe(0);
        joined.center.forEach((value, axis) => { expect(value).toBeCloseTo([4 / 3, 4 / 3, 1][axis]!, 12); });
    });
});
