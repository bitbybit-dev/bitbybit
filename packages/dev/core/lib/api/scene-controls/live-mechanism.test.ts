import type { Base } from "@bitbybit-dev/base";
import { add3, polar2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { Simulation} from "@bitbybit-dev/simulation";
import { SimulationService } from "@bitbybit-dev/simulation";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking, press } from "./__test__/fake-host";
import { GIZMO } from "./gizmo.constants";
import type { SceneValuesPort } from "./scene-values-types";

const TURN = Math.PI / 180;
const EYE: Base.Point3 = [0, 0, 6];
const ON_ARROW = 0.8 * GIZMO.radius * EYE[2] * 2 * Math.tan(Math.PI / 8) / 600;
const { mechanisms, motion } = new SimulationService();
const frameAt = (x: number): Base.Frame => ({ origin: [x, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] });

const ARM = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "Shoulder", child: "upper arm", frame: frameAt(0) }),
        mechanisms.joint({ name: "Elbow", parent: "upper arm", child: "forearm", frame: frameAt(1), angleLimits: [-60, 100] }),
    ],
    connectors: [mechanisms.connector({ name: "tool", link: "forearm", frame: frameAt(2) })],
});

describe("scene controls on a live mechanism", () => {
    let bench: Bench;
    let live: Simulation.LiveMechanism;

    const toolAt = (): Base.Point3 => live.pose.connectors[0]!.frame.origin;
    const elbowDial = (angle: number): Base.Point3 => {
        const [across, along] = polar2(0.5, (live.values[0]! + angle) * TURN);
        return add3(live.dialOf("Elbow").center, [across, along, 0]);
    };
    const drag = (places: readonly Base.Point3[]): void => {
        const seen = places.map(place => bench.host.screen(place));
        bench.hand.move(seen[0]!);
        bench.host.run(0.6);
        bench.hand.down(seen[0]!);
        seen.slice(1).forEach((to, at) => { bench.sweep(seen[at]!, to, 3); });
    };

    beforeEach(() => {
        readyPage();
        live = motion.live({ mechanism: ARM, values: [30, 20] });
        const values: SceneValuesPort = live;
        bench = new Bench({}, { values });
        bench.host.pose = poseLooking(EYE, [0, 0, 0]);
    });

    afterEach(() => {
        leavePage(bench);
        live.dispose();
    });

    it("should turn a joint by its dial, and stop with it at the joint's limit", () => {
        // Arrange
        bench.controls.add({ kind: "dial", value: "Elbow.angle", place: () => live.dialOf("Elbow", 0.5), update: "live" });
        bench.host.run(0.5);
        const pull = (from: number, by: number): void => {
            const places = Array.from({ length: 9 }, (_, step) => elbowDial(from + by * step / 8));
            drag(places);
            bench.hand.up(bench.host.screen(places.at(-1)!));
            bench.host.run(0.2);
        };

        // Act
        pull(20, 40);
        const turned = live.values;
        pull(60, 90);

        // Assert
        expect(turned.map(value => Math.round(value))).toEqual([30, 60]);
        expect(live.values[1]).toBeCloseTo(100, 6);
    });

    it("should turn a joint without limits on past half a turn, with the number running on from -180", () => {
        // Arrange
        live.standAt([170, 20]);
        bench.controls.add({ kind: "dial", value: "Shoulder.angle", place: () => live.dialOf("Shoulder", 0.5), update: "live" });
        bench.host.run(0.5);
        const seen: number[] = [];
        live.subscribe(() => { seen.push(live.values[0]!); });
        const around = (angle: number): Base.Point3 => {
            const [across, along] = polar2(0.5, angle * TURN);
            return add3(live.dialOf("Shoulder").center, [across, along, 0]);
        };

        // Act
        drag(Array.from({ length: 9 }, (_, step) => around(170 + 40 * step / 8)));

        // Assert
        expect(live.describe("Shoulder.angle")!.value).toBeCloseTo(-150, 0);
        expect(seen.every(value => Math.abs(value) >= 149)).toBe(true);
    });

    it("should pull a connector by a gizmo, and put it back when the pull is given up", () => {
        // Arrange
        bench.controls.add({ kind: "gizmo", values: { position: "tool.position" }, update: "live" });
        bench.host.run(0.5);
        const from = toolAt();

        // Act
        drag(Array.from({ length: 7 }, (_, step) => add3(from, [0, ON_ARROW - step * 0.08, 0])));
        const pulled = toolAt();
        press("Escape");
        bench.host.run(0.2);

        // Assert
        expect(pulled[0]).toBeCloseTo(from[0], 2);
        expect(pulled[1]).toBeCloseTo(from[1] - 0.48, 1);
        expect(live.values.map(value => Math.round(value * 1e6) / 1e6)).toEqual([30, 20]);
    });
});
