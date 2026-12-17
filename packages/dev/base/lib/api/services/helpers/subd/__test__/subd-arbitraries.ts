import fc from "fast-check";
import type * as Inputs from "../../../../inputs";
import { subdBox, subdCylinder, subdFromRings, subdPlane, subdTorus } from "../create";
import type { SubdCage } from "../subd-types";
import { edgesOf } from "./subd-samples";

type Point3 = Inputs.Base.Point3;

const ORIGIN: Point3 = [0, 0, 0];
const SHARPNESS = fc.constantFrom(0, 0.5, 1, 1.5, 2, 3.25, 10);

const ringsOf = (count: number, around: number, radii: readonly number[]): Point3[][] => Array.from({ length: count }, (_, ring) => Array.from({ length: around }, (__, k): Point3 => {
    const radius = radii[ring % radii.length]!;
    return [radius * Math.cos((2 * Math.PI * k) / around), 2 * ring, radius * Math.sin((2 * Math.PI * k) / around)];
}));

const shape: fc.Arbitrary<SubdCage> = fc.oneof(
    fc.tuple(fc.integer({ min: 1, max: 3 }), fc.integer({ min: 1, max: 3 }), fc.integer({ min: 1, max: 3 })).map(([a, b, c]) => subdBox(ORIGIN, { width: 2, height: 3, length: 4 }, { widthSpans: a, heightSpans: b, lengthSpans: c })),
    fc.tuple(fc.integer({ min: 1, max: 3 }), fc.integer({ min: 1, max: 3 })).map(([a, b]) => subdPlane(ORIGIN, 3, 2, a, b)),
    fc.tuple(fc.integer({ min: 3, max: 7 }), fc.integer({ min: 1, max: 3 }), fc.boolean()).map(([around, up, capped]) => subdCylinder(ORIGIN, 1, 3, around, up, capped)),
    fc.tuple(fc.integer({ min: 3, max: 6 }), fc.integer({ min: 3, max: 5 })).map(([major, minor]) => subdTorus(ORIGIN, 3, 1, major, minor)),
    fc.tuple(fc.integer({ min: 2, max: 4 }), fc.integer({ min: 3, max: 6 }), fc.array(fc.double({ min: 0.5, max: 3, noNaN: true }), { minLength: 1, maxLength: 4 }), fc.boolean(), fc.boolean())
        .map(([count, around, radii, capStart, capEnd]) => subdFromRings(ringsOf(count, around, radii), capStart, capEnd)),
);

const dressed = (cage: SubdCage): fc.Arbitrary<SubdCage> => fc.tuple(
    fc.array(fc.tuple(fc.double({ min: -0.2, max: 0.2, noNaN: true }), fc.double({ min: -0.2, max: 0.2, noNaN: true }), fc.double({ min: -0.2, max: 0.2, noNaN: true })), { minLength: cage.points.length, maxLength: cage.points.length }),
    fc.subarray(edgesOf(cage)),
    fc.array(SHARPNESS, { minLength: 1, maxLength: 4 }),
    fc.subarray(cage.points.map((_, at) => at), { maxLength: 3 }),
    fc.boolean(),
).map(([shifts, creased, sharpness, corners, renamed]) => {
    const pointIds = renamed ? cage.points.map((_, at) => `corner-${(at * 7) % cage.points.length}-${at}`) : cage.pointIds!;
    const faceIds = renamed ? cage.faces.map((_, at) => `face-${cage.faces.length - at}`) : cage.faceIds!;
    return {
        points: cage.points.map((point, at): Point3 => [point[0] + shifts[at]![0], point[1] + shifts[at]![1], point[2] + shifts[at]![2]]),
        faces: cage.faces,
        pointIds,
        faceIds,
        creases: creased.map(([a, b], at) => ({ a: pointIds[a]!, b: pointIds[b]!, sharpness: sharpness[at % sharpness.length]! })),
        corners: corners.map((at) => pointIds[at]!),
        tags: { first: [faceIds[0]!] },
    };
});

export const subdCages: fc.Arbitrary<SubdCage> = shape.chain(dressed);
