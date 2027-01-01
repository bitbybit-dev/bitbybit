import { describe, expect, it, vi } from "vitest";
import { ARMS, COLLABORATIVE_ARM, FOUR_BAR, joint, modelOf, SIX_LEG_PLATFORM, STANDARD_ARM } from "./__test__/mechanisms";
import { linkFreedom, looseValues, mechanismFreedom } from "./freedom";
import { axesAlong, base } from "./geometry";
import { mechanismReached } from "./reach";

const SCARA = modelOf({ links: 4, size: 0.6, joints: [joint("revolute", -1, 0, [0, 0, 0]), joint("revolute", 0, 1, [0.35, 0, 0]), joint("slider", 1, 2, [0.6, 0, 0]), joint("revolute", 2, 3, [0.6, 0, 0])] });

const FRAME_ON_A_TABLE = modelOf({
    links: 3, size: 10,
    joints: [joint("revolute", -1, 0, [0, 0, 0]), joint("revolute", 0, 1, [0, 0, 0]), joint("revolute", 0, 2, [10, 0, 0])],
    loops: [joint("revolute", 1, 2, [5, 8, 0])],
});

const PISTON = modelOf({
    links: 3, size: 40,
    joints: [joint("revolute", -1, 0, [0, 0, 0]), joint("revolute", 0, 1, [10, 0, 0]), joint("slider", -1, 2, [40, 0, 0], [1, 0, 0])],
    loops: [joint("revolute", 1, 2, [40, 0, 0])],
});

describe("the freedom of a mechanism", () => {
    it.each([["a four-bar linkage", FOUR_BAR, 1, 3], ["a six-leg platform", SIX_LEG_PLATFORM, 12, 0], ["an arm", STANDARD_ARM.model, 6, 0]] as const)(
        "should count what %s can still choose, and the loop rules that only repeat others", (_, model, free, repeated) => {
            // Arrange
            const { values } = mechanismReached(model, [], new Array<number>(model.values).fill(0.1));

            // Act & Assert
            expect(mechanismFreedom(model, values)).toEqual({ free, repeated });
        });

    it("should not count a way that a linkage folded flat only seems to have", () => {
        // Arrange
        const joints = [joint("revolute", -1, 0, [0, 0, 0]), joint("revolute", 0, 1, [2, 0, 0]), joint("revolute", -1, 2, [5, 0, 0])];
        const parallelogram = modelOf({ links: 3, size: 7, joints, loops: [joint("revolute", 2, 1, [7, 0, 0])] });

        // Act & Assert
        expect(mechanismFreedom(parallelogram, [0, 0, 0])).toEqual({ free: 1, repeated: 3 });
    });

    it.each(ARMS)("should see that $name moves its tool in every way", ({ model, tool }) => {
        // Act
        const { ways, share } = linkFreedom(model, model.tree.links - 1, tool, new Array<number>(model.values).fill(34));

        // Assert
        expect(ways).toBe(6);
        expect(share).toBeGreaterThan(0.01);
    });

    it("should see an arm lose a turn where two axes of its wrist line up", () => {
        // Arrange
        const { model, tool } = STANDARD_ARM;

        // Act
        const lined = linkFreedom(model, 5, tool, [17, 23, 29, 40, 0, 11]);
        const nearly = linkFreedom(model, 5, tool, [17, 23, 29, 40, 3, 11]);

        // Assert
        expect(lined.ways).toBe(6);
        expect(lined.share).toBeLessThan(1e-9);
        expect(nearly.share).toBeGreaterThan(1e-3);
    });

    it("should name the move an arm loses when it is stretched out straight", () => {
        // Arrange
        const { model } = COLLABORATIVE_ARM;
        const stretched = [0, 0, 0, 23, 57, 0];

        // Act
        const { share, slowest } = linkFreedom(model, 3, axesAlong([0, 0, 0.906], [0, 0, 1]), stretched);

        // Assert
        expect(share).toBeLessThan(1e-9);
        expect(Math.abs(slowest.move[2])).toBeGreaterThan(0.99);
        expect(Math.abs(slowest.move[1])).toBeLessThan(1e-3);
    });

    it("should count only the ways a mechanism has: four for a SCARA, and all six for a tool on a platform", () => {
        // Arrange
        const closed = mechanismReached(SIX_LEG_PLATFORM, [], new Array<number>(SIX_LEG_PLATFORM.values).fill(0.1)).values;

        // Act
        const scara = linkFreedom(SCARA, 3, axesAlong([0.6, 0, 0], [0, 0, 1]), [17, 52, 0.1, 0]);
        const platform = linkFreedom(SIX_LEG_PLATFORM, 0, axesAlong([0, 0, 1], [0, 0, 1]), closed);

        // Assert
        expect(scara.ways).toBe(4);
        expect(scara.share).toBeGreaterThan(0.05);
        expect(platform.ways).toBe(6);
    });

    it("should count the ways of a tool on a closed linkage where it is, without looking for a pose far away", () => {
        // Arrange
        const { values } = mechanismReached(SIX_LEG_PLATFORM, [], new Array<number>(SIX_LEG_PLATFORM.values).fill(0.1));
        const solve = vi.spyOn(base.math, "closestValues");

        // Act
        const { ways } = linkFreedom(SIX_LEG_PLATFORM, 0, axesAlong([0, 0, 1], [0, 0, 1]), values);

        // Assert
        expect(ways).toBe(6);
        expect(solve).not.toHaveBeenCalled();
        solve.mockRestore();
    });

    it("should count by the joints that carry the link, however many others there are", () => {
        // Arrange
        const hand = joint("revolute", 2, 4, [0.6, 0, 0], [0, 1, 0]);
        const joints = [joint("revolute", -1, 0, [0, 0, 0]), joint("revolute", 0, 1, [0.35, 0, 0]), joint("slider", 1, 2, [0.6, 0, 0]), joint("revolute", 2, 3, [0.6, 0, 0]), hand];
        const branched = modelOf({ links: 5, size: 0.6, joints });

        // Act
        const [whole, alone] = [branched, SCARA].map(model => linkFreedom(model, 3, axesAlong([0.6, 0, 0], [0, 0, 1]), [17, 52, 0.1, 0, 0].slice(0, model.values)));

        // Assert
        expect(whole).toEqual(alone);
    });

    it("should count the directions the origin moves in, none on the axis of the only joint", () => {
        // Arrange
        const table = modelOf({ links: 1, size: 1, joints: [joint("revolute", -1, 0, [0.3, 0.2, 0])] });
        const { model, tool } = STANDARD_ARM;

        // Act
        const [onAxis, beside] = [[0.3, 0.2, 5], [0.5, 0.2, 5]].map(origin => linkFreedom(table, 0, axesAlong(origin as [number, number, number], [0, 0, 1]), [33]));
        const stretched = linkFreedom(model, model.tree.links - 1, tool, new Array<number>(model.values).fill(0));

        // Assert
        expect([onAxis, beside, stretched].map(freedom => [freedom!.ways, freedom!.directions])).toEqual([[1, 0], [1, 1], [6, 3]]);
    });

    it("should count the ways of an arm whose joint stands at its limit", () => {
        // Arrange
        const { model, tool } = STANDARD_ARM;

        // Act
        const { ways } = linkFreedom(model, 5, tool, [180, 110, 65, 200, 0, 400]);

        // Assert
        expect(ways).toBe(6);
    });

    it("should follow a crank round, which moves in one way", () => {
        // Arrange
        const { values } = mechanismReached(FOUR_BAR, [{ task: "value", value: 0, goal: 57, weight: 1, isKept: false }], [0, 0, 0]);

        // Act & Assert
        expect(linkFreedom(FOUR_BAR, 1, axesAlong([2, 1, 0], [0, 0, 1]), values)).toMatchObject({ ways: 1, share: 1 });
    });

    it("should not take a frame of bars that hold each other for one that moves by itself", () => {
        // Act
        const { ways, directions } = linkFreedom(FRAME_ON_A_TABLE, 1, axesAlong([5, 8, 0], [0, 0, 1]), [0, 0, 0]);

        // Assert
        expect([ways, directions, looseValues(FRAME_ON_A_TABLE, [0, 0, 0])]).toEqual([1, 1, [true, false, false]]);
    });

    it("should see that a piston at the end of its way moves all the same, and that nothing moves it from there", () => {
        // Act
        const { ways, share } = linkFreedom(PISTON, 2, axesAlong([45, 0, 0], [1, 0, 0]), [0, 0, 0]);

        // Assert
        expect([ways, share, looseValues(PISTON, [0, 0, 0])]).toEqual([1, 0, [true, true, true]]);
    });

    it("should not count a joint whose limits leave it no room", () => {
        // Arrange
        const [reach, turned] = [[0.6, 0, 0] as const, [17, 52, 0.1, 0]];
        const locked = { ...SCARA, least: [17, ...SCARA.least.slice(1)], most: [17, ...SCARA.most.slice(1)] };

        // Act
        const { ways } = linkFreedom(locked, 0, axesAlong([0.35, 0, 0], [0, 0, 1]), turned);
        const tool = linkFreedom(locked, 3, axesAlong([...reach], [0, 0, 1]), turned);

        // Assert
        expect([ways, tool.ways, mechanismFreedom(locked, turned).free, looseValues(locked, turned)]).toEqual([0, 3, 3, [false, true, true, true]]);
    });
});
