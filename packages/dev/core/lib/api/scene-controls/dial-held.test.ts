import type { Base } from "@bitbybit-dev/base";
import { add3, polar2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking } from "./__test__/fake-host";
import type { SceneDialPlace } from "./scene-kinds-types";

const TURN = Math.PI / 180;
const START = 10;
const MOST = 150;

const kneeAt = (bend: number): Base.Point3 => [bend * 0.006, -bend * 0.004, 0];
const thighLean = (bend: number): number => -bend / 2;

const onDialOf = (bend: number, value: number): Base.Point3 => {
    const [across, along] = polar2(1, (thighLean(bend) + value) * TURN);
    return add3(kneeAt(bend), [across, along, 0]);
};

describe("a dial on a joint that moves when it bends", () => {
    let bench: Bench;

    const bendNow = (): number => bench.values.get("bend") as number;
    const place = (): SceneDialPlace => {
        const [across, along] = polar2(1, thighLean(bendNow()) * TURN);
        return { center: kneeAt(bendNow()), axis: [0, 0, 1], zero: [across, along, 0], radius: 1 };
    };
    const pull = (by: number): void => {
        const from = bendNow();
        const places = Array.from({ length: 11 }, (_, step) => bench.host.screen(onDialOf(from, from + by * step / 10)));
        bench.hand.move(places[0]!);
        bench.host.run(0.6);
        bench.hand.down(places[0]!);
        places.slice(1).forEach((to, at) => { bench.sweep(places[at]!, to, 3); });
        bench.host.run(0.2);
    };

    beforeEach(() => {
        readyPage();
        bench = new Bench({ bend: { value: START, min: 0, max: MOST, step: 1 } });
        bench.host.pose = poseLooking([0, 0, 6], [0, 0, 0]);
        bench.controls.add({ kind: "dial", value: "bend", place, update: "live" });
        bench.host.run(0.5);
    });

    afterEach(() => { leavePage(bench); });

    it.each([5, 30, 90, -8])("turns by the %s degrees the hand turned, however far the joint moves away", (by) => {
        // Act
        pull(by);

        // Assert
        expect(bendNow()).toBeCloseTo(START + by, 0);
    });

    it("stays where it is while the hand rests", () => {
        // Arrange
        pull(30);

        // Act
        bench.host.run(1);
        bench.hand.drag(bench.host.screen(onDialOf(START, START + 30)));
        bench.host.run(1);

        // Assert
        expect(bendNow()).toBeCloseTo(START + 30, 0);
    });

    it("is taken up again where it now stands", () => {
        // Arrange
        pull(30);
        bench.hand.up(bench.host.screen(onDialOf(START, START + 30)));
        bench.host.run(1);

        // Act
        pull(20);

        // Assert
        expect(bendNow()).toBeCloseTo(START + 50, 0);
    });
});
