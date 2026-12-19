import { describe, it, expect, beforeAll, vi } from "vitest";
import { BaseBitByBit } from "@bitbybit-dev/base";
import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { dot3, length3, scale3, subtract3, vectorAt } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { closestOnTree, triangleTree } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-proximity";
import { checkedCage } from "@bitbybit-dev/base/lib/api/services/helpers/subd/cage";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { openBoxCage } from "./__test__/subd-cages";
import type { DesignRun } from "./state";
import { evenSkin, evenSkinNotes, evenSkinRefusal } from "./subd-thicken-even";

type Cage = Inputs.Base.SubdCage;
type Side = Models.OCCT.DesignThickenSide;

interface Wall {
    least: number;
    low: number;
    middle: number;
    high: number;
    most: number;
    flipped: number;
    across: number;
}

interface Rib {
    name: string;
    source: () => Cage;
    thickness: number;
    side: Side;
    turned: boolean;
}

const base = new BaseBitByBit();
let kernel: BitbybitOcctModule;
const run = (): Pick<DesignRun, "base" | "occ" | "notes"> => ({ base, occ: kernel, notes: [] });

const SHEET = 90;
const CELLS = 9;
const RIB_LENGTH = 30;

const edgeKey = (a: string, b: string): string => a < b ? `${a}|${b}` : `${b}|${a}`;

const ribbed = (width: number, height: number, sharpness: number, cells = CELLS): Cage => {
    const sheet = base.subd.create.plane({ width: SHEET, length: SHEET, widthSpans: cells, lengthSpans: cells });
    const cell = SHEET / cells;
    const strip = sheet.faces.flatMap((corners, face) => {
        const [x, , z] = base.point.averagePoint({ points: corners.map(corner => sheet.points[corner]!) });
        return Math.abs(x) < cell / 4 && Math.abs(z) < RIB_LENGTH ? [sheet.faceIds![face]!] : [];
    });
    const raised = base.subd.edit.extrudeFaces({ cage: sheet, faces: strip, distance: height, scale: width / cell });
    const faceAt = new Map(raised.faceIds!.map((id, face) => [id, face]));
    const edges = new Map(strip.flatMap(id => {
        const corners = raised.faces[faceAt.get(id)!]!;
        return corners.map((corner, at) => {
            const [a, b] = [raised.pointIds![corner]!, raised.pointIds![corners[(at + 1) % corners.length]!]!];
            return [edgeKey(a, b), { a, b }] as const;
        });
    }));
    return sharpness > 0 ? base.subd.edit.crease({ cage: raised, edges: [...edges.values()], sharpness }) : raised;
};

const borderEdgesOf = (cage: Cage): Set<string> => {
    const uses = new Map<string, number>();
    cage.faces.forEach(corners => corners.forEach((corner, at) => {
        const key = edgeKey(cage.pointIds![corner]!, cage.pointIds![corners[(at + 1) % corners.length]!]!);
        uses.set(key, (uses.get(key) ?? 0) + 1);
    }));
    return new Set([...uses].filter(([, count]) => count === 1).map(([key]) => key));
};

const borderPointsOf = (cage: Cage): Set<number> => {
    const uses = new Map<string, number>();
    cage.faces.forEach(corners => corners.forEach((corner, at) => {
        const next = corners[(at + 1) % corners.length]!;
        const key = corner < next ? `${corner}|${next}` : `${next}|${corner}`;
        uses.set(key, (uses.get(key) ?? 0) + 1);
    }));
    return new Set([...uses].filter(([, count]) => count === 1).flatMap(([key]) => key.split("|").map(Number)));
};

const firstSkinOf = (thick: Cage, faceCount: number): ReturnType<typeof triangleTree> => {
    const map = base.subd.limit.compile({ cage: thick, level: 4 });
    const values = base.subd.limit.evaluate({ map, points: thick.points.flat() });
    return triangleTree(values, map.triangles.filter((_, corner) => map.triangleFaces[Math.floor(corner / 3)]! < faceCount));
};

const wallOf = (source: Cage, thick: Cage, near: "everywhere" | "beside the border" = "everywhere"): Wall => {
    const skinFaces = source.faces.length;
    const host = firstSkinOf(thick, skinFaces);
    const map = base.subd.limit.compile({ cage: thick, level: 3 });
    const values = base.subd.limit.evaluate({ map, points: thick.points.flat() });
    const border = borderPointsOf(source);
    const besideBorder = (face: number): boolean => thick.faces[face]!.some(corner => border.has(corner - source.points.length));
    const onSkin = new Uint8Array(map.limitPointCount).fill(1);
    const counted = new Uint8Array(map.limitPointCount).fill(near === "everywhere" ? 1 : 0);
    map.triangleFaces.forEach((face, triangle) => {
        const onAdded = face >= skinFaces && face < 2 * skinFaces;
        [0, 1, 2].forEach(corner => {
            const sample = map.triangles[triangle * 3 + corner]!;
            onSkin[sample] = onAdded ? onSkin[sample]! : 0;
            counted[sample] = onAdded && besideBorder(face) ? 1 : counted[sample]!;
        });
    });
    const gaps: number[] = [];
    let flipped = 0;
    let across = 0;
    onSkin.forEach((on, sample) => {
        if (on === 1 && counted[sample] === 1) {
            const at = vectorAt(values, sample);
            const nearest = closestOnTree(host, at)!;
            const gap = subtract3(at, nearest.point);
            gaps.push(length3(gap));
            flipped += dot3(vectorAt(values, map.limitPointCount + sample), nearest.facing) > 0 ? 1 : 0;
            across += dot3(gap, nearest.facing) > 0 ? 1 : 0;
        }
    });
    gaps.sort((a, b) => a - b);
    const share = (part: number): number => gaps[Math.floor((gaps.length - 1) * part)]!;
    return { least: share(0), low: share(0.05), middle: share(0.5), high: share(0.95), most: share(1), flipped, across };
};

const RIBS: Rib[] = [
    { name: "a creased rib", source: (): Cage => ribbed(10, 8, 10), thickness: 6, side: "inside", turned: true },
    { name: "a smooth rib", source: (): Cage => ribbed(10, 8, 0), thickness: 6, side: "inside", turned: true },
    { name: "a fine creased rib", source: (): Cage => ribbed(5, 5, 10, 17), thickness: 3, side: "inside", turned: true },
    { name: "a creased rib thickened both ways", source: (): Cage => ribbed(10, 8, 10), thickness: 6, side: "both", turned: false },
];

const sheetOf = (spans: number): Cage => base.subd.create.plane({ width: SHEET, length: SHEET, widthSpans: spans, lengthSpans: spans });

const thickened = (source: Cage, thickness: number, side: Side): { copy: Cage; even: Cage } => {
    const copy = base.subd.edit.thicken({ cage: source, thickness, side: Inputs.Base.thickenSideEnum[side] });
    return { copy, even: evenSkin(run(), copy, thickness) };
};

describe("the even second skin of a thickened cage", () => {
    beforeAll(async () => {
        kernel = await createBitbybitOcct();
    }, 120_000);

    it.each(RIBS)("should keep the wall near the thickness and facing out where the copied skin strays, on $name narrower than twice the wall", ({ source, thickness, side, turned }) => {
        // Arrange
        const cage = source();

        // Act
        const { copy, even } = thickened(cage, thickness, side);

        // Assert
        const [copied, evened] = [wallOf(cage, copy), wallOf(cage, even)];
        expect(copied.flipped > 0).toBe(turned);
        expect(copied.least).toBeLessThan(evened.least);
        expect(copied.high - copied.low).toBeGreaterThan(2 * (evened.high - evened.low));
        expect(evened.flipped).toBe(0);
        expect(evened.least).toBeGreaterThan(0.93 * thickness);
        expect(evened.low).toBeGreaterThan(0.96 * thickness);
        expect(evened.middle).toBeCloseTo(thickness, 1);
        expect(evened.high).toBeLessThan(1.035 * thickness);
        expect(evened.most).toBeLessThan(1.12 * thickness);
    });

    it.each(["inside", "outside"] as const)("should bring the wall of a coarse open box closer to the thickness than the copied skin, %s", (side) => {
        // Arrange
        const cage = openBoxCage(10) as Cage;

        // Act
        const { copy, even } = thickened(cage, 3, side);

        // Assert
        const [copied, evened] = [wallOf(cage, copy), wallOf(cage, even)];
        expect(Math.abs(evened.middle - 3)).toBeLessThan(Math.abs(copied.middle - 3) / 3);
        expect(evened.high - evened.low).toBeLessThan(copied.high - copied.low);
        expect(evened.least).toBeGreaterThan(copied.least);
        expect(evened.most).toBeLessThan(copied.most);
        expect(evened.flipped).toBe(0);
        expect(evened.across).toBe(0);
    });

    it("should drop the creases and corners copied onto the added skin off its border, keep every other one, and move none of the kept skin's points or the border's", () => {
        // Arrange
        const cage = base.subd.edit.holdPoints({ cage: ribbed(10, 8, 10), ids: ["p0", "p22"] });
        const count = cage.points.length;

        // Act
        const { copy, even } = thickened(cage, 6, "inside");

        // Assert
        const border = borderEdgesOf(cage);
        const borderPoints = new Set([...border].flatMap(key => key.split("|")));
        const indexOf = new Map(copy.pointIds!.map((id, point) => [id, point]));
        const sourceOf = (id: string): string | undefined => {
            const point = indexOf.get(id)!;
            return point >= count ? cage.pointIds![point - count] : undefined;
        };
        const onAddedSkin = (crease: Inputs.Base.SubdCrease): boolean => sourceOf(crease.a) !== undefined && sourceOf(crease.b) !== undefined;
        const onBorder = (crease: Inputs.Base.SubdCrease): boolean => border.has(edgeKey(sourceOf(crease.a)!, sourceOf(crease.b)!));
        const twinOf = (id: string): string => copy.pointIds![count + cage.pointIds!.indexOf(id)]!;
        const fixed = copy.points.map((_, point) => point < count || borderPoints.has(cage.pointIds![point - count]!));
        expect(copy.creases!.some(crease => onAddedSkin(crease) && !onBorder(crease))).toBe(true);
        expect(even.creases).toEqual(copy.creases!.filter(crease => !onAddedSkin(crease) || onBorder(crease)));
        expect(copy.corners).toEqual(expect.arrayContaining(["p0", "p22", twinOf("p0"), twinOf("p22")]));
        expect(even.corners).toEqual(copy.corners!.filter(corner => corner !== twinOf("p22")));
        expect(even.points.filter((_, point) => fixed[point])).toEqual(copy.points.filter((_, point) => fixed[point]));
        const held = copy.creases!.filter(crease => onAddedSkin(crease) && !onBorder(crease)).flatMap(crease => [indexOf.get(crease.a)!, indexOf.get(crease.b)!]);
        expect(Math.min(...held.map(point => length3(subtract3(even.points[point]!, copy.points[point]!))))).toBeGreaterThan(0.1);
        expect({ faces: even.faces, pointIds: even.pointIds, faceIds: even.faceIds }).toEqual({ faces: copy.faces, pointIds: copy.pointIds, faceIds: copy.faceIds });
    });

    it("should bring a stretch of the second skin pushed through the first back to the wall on its own side", () => {
        // Arrange
        const sheet = base.subd.create.plane({ width: 90, length: 90, widthSpans: CELLS, lengthSpans: CELLS });
        const copy = base.subd.edit.thicken({ cage: sheet, thickness: 3 });
        const count = sheet.points.length;
        const middle = sheet.points.findIndex(([x, , z]) => Math.abs(x + 5) < 1e-9 && Math.abs(z + 5) < 1e-9);
        const through = { ...copy, points: copy.points.map((point, at) => at === count + middle ? subtract3(scale3(sheet.points[middle]!, 5), scale3(point, 4)) : point) };

        // Act
        const even = evenSkin(run(), through, 3);

        // Assert
        const [pushed, evened] = [wallOf(sheet, through), wallOf(sheet, even)];
        expect(pushed.across).toBeGreaterThan(0);
        expect(evened.across).toBe(0);
        expect(evened.flipped).toBe(0);
        expect(evened.least).toBeGreaterThan(0.97 * 3);
        expect(evened.most).toBeLessThan(1.03 * 3);
    });

    it("should bring the wall beside a rounded rim to the thickness, measured from the first skin as the solid has it, and leave it no thinner than the copied skin where the rim turns", () => {
        // Arrange
        const cage = ribbed(10, 8, 10);
        const copy = base.subd.edit.thicken({ cage, thickness: 6, rimSharpness: 0 });

        // Act
        const even = evenSkin(run(), copy, 6);

        // Assert
        const [copied, evened] = [wallOf(cage, copy, "beside the border"), wallOf(cage, even, "beside the border")];
        expect(evened.flipped).toBe(0);
        expect(evened.middle).toBeCloseTo(6, 1);
        expect(Math.abs(evened.middle - 6)).toBeLessThan(Math.abs(copied.middle - 6) / 3);
        expect(evened.high).toBeLessThan(1.05 * 6);
        expect(evened.low).toBeGreaterThan(copied.low);
        expect(evened.least).toBeGreaterThan(copied.least);
    });

    it("should refuse a sheet of 45 by 45 spans under evenThickness, naming the points it would sample, before it compiles a map or calls the kernel", () => {
        // Arrange
        const sheet = sheetOf(45);
        const copy = base.subd.edit.thicken({ cage: sheet, thickness: 1 });
        const compile = vi.spyOn(base.subd.limit, "compile");
        const noKernel = { base, occ: {} as BitbybitOcctModule, notes: [] };

        // Act
        const fitting = (): Cage => evenSkin(noKernel, copy, 1);

        // Assert
        expect(fitting).toThrowError(expect.objectContaining({
            property: "evenThickness",
            message: "`evenThickness` cannot fit this cage: the thickened cage's surface is sampled at 270722 points to fit, and at most 262144 are; thicken it without evenThickness, or from a cage of fewer faces.",
        }));
        expect(compile).not.toHaveBeenCalled();
        compile.mockRestore();
    });

    it.each([[44, undefined], [45, expect.stringContaining("270722 points")]])("should take the thickened cage of a sheet of %i spans a side by the points it is sampled at", (spans, expected) => {
        // Arrange
        const copy = base.subd.edit.thicken({ cage: sheetOf(spans), thickness: 1 });

        // Act
        const refusal = evenSkinRefusal(checkedCage(copy, "").level.topology);

        // Assert
        expect(refusal).toEqual(expected);
    });

    it("should fit the second skin of a cage thickened with a rim loop, the loop's faces part of the first skin it is measured from", () => {
        // Arrange
        const sheet = sheetOf(CELLS);
        const copy = base.subd.edit.thicken({ cage: sheet, thickness: 3, rimLoop: 2 });
        const rims = 4 * CELLS;
        const first: Cage = { points: copy.points.slice(0, copy.points.length / 2), faces: copy.faces.slice(0, (copy.faces.length - rims) / 2) };
        const looped = run();

        // Act
        const even = evenSkin(looped, copy, 3);

        // Assert
        const wall = wallOf(first, even);
        expect(first.faces).toHaveLength(CELLS * CELLS + rims);
        expect(looped.notes).toEqual([]);
        expect(wall.flipped).toBe(0);
        expect(wall.least).toBeGreaterThan(0.97 * 3);
        expect(wall.most).toBeLessThan(1.03 * 3);
    });

    it("should leave no note where the wall ends within its tolerance, and a note saying how far it stays off where it does not", () => {
        // Arrange
        const sheet = sheetOf(CELLS);
        const box = openBoxCage(10) as Cage;
        const [flat, boxed] = [run(), run()];

        // Act
        evenSkin(flat, base.subd.edit.thicken({ cage: sheet, thickness: 3 }), 3);
        evenSkin(boxed, base.subd.edit.thicken({ cage: box, thickness: 3 }), 3);

        // Assert
        expect(flat.notes).toEqual([]);
        expect(boxed.notes).toEqual([expect.stringMatching(/^its second skin stays up to [0-9.]+ off the thickness where 0\.003 was asked: its cage has too few points to follow the first skin there, so thicken a finer cage for a closer wall$/)]);
    });

    it("should word a note for a wall outside its tolerance and for the pieces still facing the kept skin, one or many", () => {
        // Arrange
        const record = { rounds: 12, worst: 0.123456, within: true, folded: 4, stillFolded: 0 };

        // Act
        const notes = [
            evenSkinNotes(record, 2),
            evenSkinNotes({ ...record, within: false }, 2),
            evenSkinNotes({ ...record, stillFolded: 1 }, 2),
            evenSkinNotes({ ...record, within: false, stillFolded: 3 }, 1e-6),
        ];

        // Assert
        expect(notes).toEqual([
            [],
            ["its second skin stays up to 0.123 off the thickness where 0.002 was asked: its cage has too few points to follow the first skin there, so thicken a finer cage for a closer wall"],
            ["a piece of its second skin still faces the first after the fit: the wall there may cross itself, so thicken less or a finer cage"],
            [
                "its second skin stays up to 0.123 off the thickness where 1e-7 was asked: its cage has too few points to follow the first skin there, so thicken a finer cage for a closer wall",
                "3 pieces of its second skin still face the first after the fit: the wall there may cross itself, so thicken less or a finer cage",
            ],
        ]);
    });

    it("should name evenThickness, not the kernel's function, in a refusal the fit gives", () => {
        // Arrange
        const sheet = sheetOf(CELLS);
        const copy = base.subd.edit.thicken({ cage: sheet, thickness: 3 });

        // Act
        const fitting = (): Cage => evenSkin(run(), copy, 2e9);

        // Assert
        expect(fitting).toThrowError(/^evenThickness: .*offset/);
    });

    it("should leave the cages it is given unchanged", () => {
        // Arrange
        const cage = ribbed(10, 8, 10);
        const copy = base.subd.edit.thicken({ cage, thickness: 6 });
        const before = structuredClone({ cage, copy });

        // Act
        evenSkin(run(), copy, 6);

        // Assert
        expect({ cage, copy }).toEqual(before);
    });
});
