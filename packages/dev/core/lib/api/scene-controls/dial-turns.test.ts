import type { Base } from "@bitbybit-dev/base";
import { polar2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking } from "./__test__/fake-host";

const TURN = Math.PI / 180;
const MOST = 400;

const onDial = (value: number): Base.Point3 => [...polar2(1, value * TURN), 0];

describe("a dial that turns more than once round", () => {
    let bench: Bench;

    const turnNow = (): number => bench.values.get("turn") as number;
    const pull = (by: number): void => {
        const from = turnNow();
        const places = Array.from({ length: 37 }, (_, step) => bench.host.screen(onDial(from + by * step / 36)));
        bench.hand.move(places[0]!);
        bench.host.run(0.6);
        bench.hand.down(places[0]!);
        places.slice(1).forEach((to, at) => { bench.sweep(places[at]!, to, 2); });
        bench.host.run(0.2);
        bench.hand.up(places.at(-1)!);
        bench.host.run(0.6);
    };

    beforeEach(() => {
        readyPage();
        bench = new Bench({ turn: { value: 0, min: -MOST, max: MOST, step: 1 } });
        bench.host.pose = poseLooking([0, 0, 6], [0, 0, 0]);
        bench.controls.add({ kind: "dial", value: "turn", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 1 }, update: "live" });
        bench.host.run(0.5);
    });

    afterEach(() => { leavePage(bench); });

    it.each([[[200, 170], 370], [[-200, -170], -370], [[390, -380], 10]])("follows the hand through %j degrees to %d", (pulls, reached) => {
        // Act
        pulls.forEach(pull);

        // Assert
        expect(turnNow()).toBeCloseTo(reached, 0);
    });

    it("stops at its end, and does not start again from the other", () => {
        // Act
        pull(300);
        pull(170);

        // Assert
        expect(turnNow()).toBe(MOST);
    });
});
