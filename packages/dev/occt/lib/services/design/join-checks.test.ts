import { describe, it, expect, beforeAll, afterEach } from "vitest";
import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import createBitbybitOcct from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTService } from "../../occ-service";
import { checkedJoin } from "./join-checks";
import { DesignProblem } from "./problems";
import type { JoinRun } from "./join-checks-types";

const PATH = "/features/3";

describe("a design join held to what a join can give", () => {
    let occt: OCCTService;
    let run: JoinRun;
    let made: TopoDS_Shape[] = [];

    beforeAll(async () => {
        const kernel: BitbybitOcctModule = await createBitbybitOcct();
        occt = new OCCTService(kernel);
        run = { occt, occ: kernel };
    }, 120_000);

    afterEach(() => {
        made.forEach(shape => {
            try {
                shape.delete();
            } catch {
                return;
            }
        });
        made = [];
    });

    const cube = (side: number): TopoDS_Shape => {
        const shape = occt.shapes.solid.createBox({ width: side, length: side, height: side, center: [0, 0, 0] });
        made.push(shape);
        return shape;
    };
    const comingBack = (shape: TopoDS_Shape) => () => ({ shape, histories: [] });
    const refusalOf = (act: () => unknown): DesignProblem => {
        try {
            act();
        } catch (thrown) {
            if (thrown instanceof DesignProblem) {
                return thrown;
            }
            throw thrown;
        }
        throw new Error("the join was not refused");
    };

    it("should refuse a cut that came back with the body grown, and release what it came back with", () => {
        // Arrange
        const result = cube(11);

        // Act
        const refusal = refusalOf(() => checkedJoin("cut", cube(10), cube(1), comingBack(result), PATH, run));

        // Assert
        expect(refusal.path).toBe(PATH);
        expect(refusal.message).toBe("the cut came back with the body grown by 331 of volume, which no cut can do, so it is refused");
        expect(() => result.IsNull()).toThrow();
    });

    it("should refuse a cut that removed more than its tool's whole volume", () => {
        // Act
        const refusal = refusalOf(() => checkedJoin("cut", cube(10), cube(2), comingBack(cube(5)), PATH, run));

        // Assert
        expect(refusal.message).toBe("the cut came back with the body smaller by 875 of volume, more than the tool's whole 8, so it is refused");
    });

    it("should refuse an add that came back with the body shrunk", () => {
        // Act
        const refusal = refusalOf(() => checkedJoin("add", cube(10), cube(2), comingBack(cube(9)), PATH, run));

        // Assert
        expect(refusal.message).toBe("the add came back with the body shrunk by 271 of volume, which no add can do, so it is refused");
    });

    it("should refuse an add that grew the body by more than its tool's whole volume", () => {
        // Act
        const refusal = refusalOf(() => checkedJoin("add", cube(10), cube(2), comingBack(cube(11)), PATH, run));

        // Assert
        expect(refusal.message).toBe("the add came back with the body larger by 331 of volume, more than the tool's whole 8, so it is refused");
    });

    it("should hand back a cut that removed no more than its tool, and one that removed nothing", () => {
        // Arrange
        const removedSome = occt.shapes.solid.createBox({ width: 10, length: 10, height: 9.995, center: [0, 0, 0] });
        made.push(removedSome);
        const removedNothing = cube(10);

        // Act
        const results = [checkedJoin("cut", cube(10), cube(1), comingBack(removedSome), PATH, run), checkedJoin("cut", cube(10), cube(1), comingBack(removedNothing), PATH, run)];

        // Assert
        expect(results.map(result => result.shape)).toEqual([removedSome, removedNothing]);
    });

    it("should not measure an add onto a body of solids that overlap, whose volume counts the overlap twice", () => {
        // Arrange
        const shifted = occt.shapes.solid.createBox({ width: 10, length: 10, height: 10, center: [5, 0, 0] });
        const body = occt.shapes.compound.makeCompound({ shapes: [cube(10), shifted] });
        const fused = occt.shapes.solid.createBox({ width: 15, length: 10, height: 10, center: [2.5, 0, 0] });
        made.push(shifted, body, fused);

        // Act
        const result = checkedJoin("add", body, cube(2), comingBack(fused), PATH, run);

        // Assert
        expect(result.shape).toBe(fused);
    });

    it("should not measure a join whose tool has no volume", () => {
        // Arrange
        const face = occt.shapes.face.createSquareFace({ size: 4, center: [0, 0, 0], direction: [0, 0, 1] });
        made.push(face);
        const grown = cube(11);

        // Act
        const result = checkedJoin("cut", cube(10), face, comingBack(grown), PATH, run);

        // Assert
        expect(result.shape).toBe(grown);
    });
});
