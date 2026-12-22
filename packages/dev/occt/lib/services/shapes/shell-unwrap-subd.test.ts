import { describe, it, expect, beforeAll } from "vitest";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import type * as Inputs from "../../api/inputs";
import { BaseBitByBit, InputError } from "@bitbybit-dev/base";

type Cage = Inputs.Base.SubdCage;
type Point2 = Inputs.Base.Point2;

describe("OCCT texture coordinates of subdivision cages", () => {
    let occt: OCCTService;
    const base = new BaseBitByBit();

    beforeAll(async () => {
        occt = new OCCTService(await createBitbybitOcct());
    }, 120_000);

    const refusalOf = (action: () => unknown): InputError => {
        try {
            action();
        } catch (error) {
            expect(error).toBeInstanceOf(InputError);
            return error as InputError;
        }
        throw new Error("expected a refusal, but nothing was thrown");
    };
    const boxCage = (): Cage => base.subd.create.box({ width: 2, height: 2, length: 2 });
    const everyEdgeOf = (cage: Cage): Inputs.Base.SubdEdge[] => base.subd.select.edgesOfFaces({ cage, faces: cage.faceIds! });
    const topEdgesOf = (cage: Cage): Inputs.Base.SubdEdge[] => base.subd.select.edgesOfFaces({ cage, faces: base.subd.select.facesFacing({ cage, direction: [0, 1, 0], angle: 10 }) });
    const cornersOf = (cage: Cage): Point2[][] => (cage.uvs!.faces ?? cage.faces).map(face => face.map(index => cage.uvs!.coordinates[index]!));
    const sidesOf = (corners: Point2[]): number[] => corners.map(([u, v], at) => {
        const [nextU, nextV] = corners[(at + 1) % corners.length]!;
        return Math.hypot(nextU - u, nextV - v);
    });
    const seamCountOf = (cage: Cage): number => {
        const corners = cornersOf(cage);
        const placesAt = new Map<string, Set<string>>();
        cage.faces.forEach((face, at) => face.forEach((point, corner) => {
            const next = (corner + 1) % face.length;
            const ends = [[point, corners[at]![corner]!], [face[next]!, corners[at]![next]!]] as const;
            const [low, high] = ends[0][0] < ends[1][0] ? ends : [ends[1], ends[0]];
            const key = `${low[0]} ${high[0]}`;
            placesAt.set(key, (placesAt.get(key) ?? new Set()).add(`${low[1].join(" ")} ${high[1].join(" ")}`));
        }));
        return [...placesAt.values()].filter(places => places.size > 1).length;
    };
    const boundsOf = (cage: Cage): { least: Point2; most: Point2 } => {
        const us = cage.uvs!.coordinates.map(([u]) => u);
        const vs = cage.uvs!.coordinates.map(([, v]) => v);
        return { least: [Math.min(...us), Math.min(...vs)], most: [Math.max(...us), Math.max(...vs)] };
    };

    it("should lay a flat cage down as it is, one coordinate per point, its longest side across the whole image", () => {
        // Arrange
        const cage = base.subd.create.plane({ width: 4, length: 2, widthSpans: 2, lengthSpans: 1 });

        // Act
        const unwrapped = occt.shapes.shell.unwrapSubd({ cage, seams: [] });

        // Assert
        const { least, most } = boundsOf(unwrapped);
        expect(unwrapped.uvs!.faces).toBeUndefined();
        expect(unwrapped.uvs!.coordinates).toHaveLength(cage.points.length);
        cornersOf(unwrapped).flatMap(sidesOf).forEach(side => expect(side).toBeCloseTo(0.5, 9));
        expect(Math.min(...least)).toBeCloseTo(0, 9);
        expect(Math.max(...most)).toBeCloseTo(1, 9);
        expect(Math.min(...most)).toBeCloseTo(0.5, 9);
    });

    it.each([
        ["with Y up when no frame is given", undefined, [0, 1, 0]],
        ["with the frame's normal up", { origin: [9, 9, 9], normal: [0, 0, 2], direction: [1, 0, 0] }, [0, 0, 1]],
    ] as [string, Inputs.Base.Frame | undefined, Inputs.Base.Vector3][])("should show every face as seen from outside, walls with up at the top and level faces with the frame's right running right on the top one, %s", (_, frame, up) => {
        // Arrange
        const cage = boxCage();
        const { vector } = base;
        const levelTop = vector.cross({ first: up, second: [1, 0, 0] });

        // Act
        const unwrapped = occt.shapes.shell.unwrapSubd({ cage, seams: everyEdgeOf(cage), imageSize: 2, frame });

        // Assert
        const corners = cornersOf(unwrapped);
        cage.faces.forEach((face, at) => {
            const [first, second, third] = face.map(point => cage.points[point]!);
            const outward = vector.normalized({ vector: vector.cross({ first: vector.sub({ first: second!, second: first! }), second: vector.sub({ first: third!, second: second! }) }) })!;
            const imageUp = Math.abs(vector.dot({ first: outward, second: up })) > 0.5 ? levelTop : up;
            const imageRight = vector.cross({ first: imageUp, second: outward });
            face.forEach((point, corner) => {
                const moved = vector.sub({ first: cage.points[point]!, second: first! });
                expect(corners[at]![corner]![0] - corners[at]![0]![0]).toBeCloseTo(vector.dot({ first: moved, second: imageRight }) / 2, 9);
                expect(corners[at]![corner]![1] - corners[at]![0]![1]).toBeCloseTo(-vector.dot({ first: moved, second: imageUp }) / 2, 9);
            });
        });
    });

    it("should measure in images of the size given instead of filling one", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const unwrapped = occt.shapes.shell.unwrapSubd({ cage, seams: everyEdgeOf(cage), imageSize: 4 });

        // Assert
        expect(unwrapped.uvs!.coordinates).toHaveLength(24);
        cornersOf(unwrapped).flatMap(sidesOf).forEach(side => expect(side).toBeCloseTo(0.5, 9));
        expect(seamCountOf(unwrapped)).toBe(12);
    });

    it("should cut only at the seams, so faces share the coordinates of every other edge", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const unwrapped = occt.shapes.shell.unwrapSubd({ cage, seams: topEdgesOf(cage) });

        // Assert
        expect(seamCountOf(unwrapped)).toBe(4);
        expect(unwrapped.uvs!.coordinates).toHaveLength(12);
        expect(Math.max(...boundsOf(unwrapped).most)).toBeCloseTo(1, 9);
    });

    it("should keep everything else of the cage, replace the coordinates it had and leave the cage given as it was", () => {
        // Arrange
        const creased = base.subd.edit.crease({ cage: base.subd.create.box({ width: 2, height: 2, length: 2, uvs: true }), edges: [{ a: "p0", b: "p1" }], sharpness: 3 });
        const cage = base.subd.edit.tagFaces({ cage: creased, tag: "lid", faces: ["f3"] });
        const before = structuredClone(cage);
        const seams = everyEdgeOf(cage);

        // Act
        const unwrapped = occt.shapes.shell.unwrapSubd({ cage, seams });

        // Assert
        const { uvs, ...rest } = unwrapped;
        const { uvs: earlier, ...given } = cage;
        expect(rest).toStrictEqual(given);
        expect(uvs).not.toStrictEqual(earlier);
        expect(cage).toStrictEqual(before);
    });

    it("should give coordinates the smooth surface's patches carry", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const unwrapped = occt.shapes.shell.unwrapSubd({ cage, seams: topEdgesOf(cage) });

        // Assert
        const { patches, uvPatches } = base.subd.limit.toNurbsPatches({ cage: unwrapped });
        expect(uvPatches).toHaveLength(patches.length);
    });

    it("should give finite coordinates to a closed cage nothing cuts", () => {
        // Arrange
        const cage = boxCage();

        // Act
        const unwrapped = occt.shapes.shell.unwrapSubd({ cage, seams: [] });

        // Assert
        expect(unwrapped.uvs!.coordinates.flat().every(Number.isFinite)).toBe(true);
    });

    it("should give finite coordinates to a cage pressed to a point", () => {
        // Arrange
        const cage: Cage = { points: [[1, 1, 1], [1, 1, 1], [1, 1, 1]], faces: [[0, 1, 2]] };

        // Act
        const unwrapped = occt.shapes.shell.unwrapSubd({ cage, seams: [] });

        // Assert
        expect(unwrapped.uvs!.coordinates).toStrictEqual([[0, 0], [0, 0], [0, 0]]);
    });

    it.each<[string, Partial<Inputs.OCCT.UnwrapSubdDto>, string, string | undefined]>([
        ["a seam between points that share no edge", { seams: [{ a: "p0", b: "p7" }] }, "seams", "`seams[0]` joins \"p0\" and \"p7\", which share no edge."],
        ["a seam listed twice", { seams: [{ a: "p0", b: "p1" }, { a: "p1", b: "p0" }] }, "seams", "`seams[1]` is the edge `seams[0]` is; each edge is listed once."],
        ["an image of no size", { imageSize: 0 }, "imageSize", "`imageSize` must be a finite number above 0; it is 0."],
        ["a frame whose direction runs along its normal", { frame: { origin: [0, 0, 0], normal: [0, 1, 0], direction: [0, 1, 0] } }, "frame", "`frame` is not a frame: its `direction` runs along its `normal` or has no length."],
        ["a cage without faces", { cage: { points: [[0, 0, 0]], faces: [] } }, "cage", undefined],
    ])("should refuse %s", (_, given, property, message) => {
        // Arrange
        const inputs = { cage: boxCage(), seams: [], ...given };

        // Act
        const refusal = refusalOf(() => occt.shapes.shell.unwrapSubd(inputs));

        // Assert
        expect(refusal.property).toBe(property);
        if (message !== undefined) {
            expect(refusal.message).toBe(message);
        }
    });
});
