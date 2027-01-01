import type { Base } from "@bitbybit-dev/base";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking } from "./__test__/fake-host";
import type { SceneControlOptions } from "./scene-kinds-types";
import type { SceneValueInfo } from "./scene-values-types";

const INTO_THE_DEPTH: Base.Vector3 = [0, 0, -1];
const VERY_FAR = 1e6;
const PAST_THE_VANISHING_POINT = [1.2, 1.5, 4] as const;

const depth = (value: number | readonly number[]): SceneValueInfo => ({ value: typeof value === "number" ? value : [...value], min: 50, max: 300 });

interface IntoTheDepth {
    readonly options: SceneControlOptions;
    readonly info: SceneValueInfo;
    readonly farthest: number | readonly number[];
}

const CONTROLS: [kind: string, control: IntoTheDepth][] = [
    ["a rail", { options: { kind: "rail", value: "depth", place: { from: [0, 0, 0], direction: INTO_THE_DEPTH, scale: 0.01 } }, info: depth(100), farthest: 300 }],
    ["a rail that counts towards the eye", { options: { kind: "rail", value: "depth", place: { from: [0, 0, -3], direction: [0, 0, 1], scale: 0.01 } }, info: depth(200), farthest: 50 }],
    ["a point of a shape", { options: { kind: "shape", values: ["depth"], place: { points: [[0, 0, 0]], directions: [INTO_THE_DEPTH], scale: 0.01 } }, info: depth([100]), farthest: [300] }],
];

describe("a grip that runs into the depth of the scene", () => {
    let bench: Bench;

    beforeEach(readyPage);

    afterEach(() => { leavePage(bench); });

    const pulled = ({ options, info }: IntoTheDepth, shares: readonly number[]): unknown[] => {
        bench = new Bench({ depth: info, none: { value: 0, min: 0, max: 1 } });
        bench.host.pose = poseLooking([1.5, 1.2, 4], [0, 0.4, 0]);
        bench.controls.add(options);
        bench.host.run(1);
        const [x, y] = bench.host.screen([0, 0, -1]);
        const [farX, farY] = bench.host.screen([0, 0, -VERY_FAR]);
        bench.hand.move([x, y]);
        bench.host.run(0.5);
        bench.hand.down([x, y]);
        const reached = shares.map((share) => {
            bench.hand.drag([x + (farX - x) * share, y + (farY - y) * share]);
            bench.host.run(0.05);
            return bench.values.get("depth");
        });
        bench.hand.up([x + (farX - x) * shares.at(-1)!, y + (farY - y) * shares.at(-1)!]);
        bench.host.run(1);
        return [...reached, bench.values.get("depth")];
    };

    it.each(CONTROLS)("keeps %s at its far end when the hand goes on past the place where everything vanishes", (_, control) => {
        // Act
        const reached = pulled(control, [0.95, ...PAST_THE_VANISHING_POINT]);

        // Assert
        expect(reached).toEqual(Array.from({ length: PAST_THE_VANISHING_POINT.length + 2 }, () => control.farthest));
        expect(bench.host.strokes.every(({ finite }) => finite)).toBe(true);
    });

    it.each(CONTROLS)("takes %s to its far end in one move", (_, control) => {
        // Act
        const reached = pulled(control, [1.3]);

        // Assert
        expect(reached).toEqual([control.farthest, control.farthest]);
    });

    it("keeps a pad that is seen from its side at its far end, also beside the picture", () => {
        // Arrange
        bench = new Bench({ away: { value: 50, min: 0, max: 200 }, aside: { value: 0, min: 0, max: 200 } });
        bench.controls.add({ kind: "pad", values: ["away", "aside"], place: { from: [0, 0, 0], directions: [[1, 0, -1], [1, 0, 2]], scale: 0.01 } });
        bench.host.run(1);
        const grip = bench.host.screen([Math.SQRT1_2 / 2, 0, -Math.SQRT1_2 / 2]);
        bench.hand.move(grip);
        bench.host.run(0.5);
        bench.hand.down(grip);

        // Act
        const reached = [1000, 1300, 1400].map((x) => {
            bench.hand.drag([x, 300]);
            bench.host.run(0.5);
            return bench.values.get("away");
        });

        // Assert
        expect(reached).toEqual([200, 200, 200]);
        expect(bench.values.get("aside")).toBe(0);
        expect(bench.host.strokes.every(({ finite }) => finite)).toBe(true);
    });
});
