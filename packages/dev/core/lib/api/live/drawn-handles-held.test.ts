import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "@bitbybit-dev/simulation";
import { SimulationService } from "@bitbybit-dev/simulation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tag } from "../bitbybit/tag";
import { ContextBase } from "../context";
import { FakeHost, Hand, poseLooking, stubCanvas } from "../scene-controls/__test__/fake-host";
import { SceneControls } from "../scene-controls/scene-controls";
import { LiveDrawings } from "./live-drawings";

const { mechanisms, motion } = new SimulationService();
const frameAt = (x: number): Base.Frame => ({ origin: [x, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] });

const ARM = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "Shoulder", child: "upper arm", frame: frameAt(0) }),
        mechanisms.joint({ name: "Elbow", parent: "upper arm", child: "forearm", frame: frameAt(1), angleLimits: [-60, 100] }),
    ],
    connectors: [mechanisms.connector({ name: "tool", link: "forearm", frame: frameAt(2) })],
});

describe("a hand on the handles of a drawn mechanism", () => {
    let host: FakeHost;
    let hand: Hand;
    let live: Simulation.LiveMechanism;
    let drawings: LiveDrawings<object>;
    let root: object;

    const onDial = (angle: number): [number, number] => {
        const { center, radius } = live.dialOf("Elbow");
        const way = (live.values[0]! + angle) * Math.PI / 180;
        return host.screen([center[0] + radius * Math.cos(way), center[1] + radius * Math.sin(way), 0]);
    };
    const turnTo = (from: number, to: number): void => {
        for (let step = 1; step <= 5; step++) {
            hand.drag(onDial(from + (to - from) * step / 5));
            host.run(0.05);
        }
    };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
        stubCanvas();
        vi.spyOn(document, "hasFocus").mockReturnValue(true);
        host = new FakeHost();
        host.pose = poseLooking([0, 0, 6], [0, 0, 0]);
        hand = new Hand(host);
        const context = new ContextBase();
        live = motion.live({ mechanism: ARM, values: [30, 20], handleNames: ["Elbow"] });
        drawings = new LiveDrawings({
            scene: { newRoot: () => ({}), optionsOf: () => undefined, attach: () => undefined, remove: () => undefined, watch: () => undefined, isShown: () => true },
            tag: new Tag(context), live: context.live, kindOf: () => "mechanism", draw: () => ({}),
            controlsFor: options => new SceneControls(host, { ...options, language: "en" }),
        });
        root = drawings.draw({ entity: live, options: undefined, earlier: undefined });
        host.run(0.5);
        hand.move(onDial(20));
        host.run(0.6);
        hand.down(onDial(20));
    });

    afterEach(() => {
        drawings.replace(root);
        document.body.innerHTML = "";
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it("should turn the joint by its dial", () => {
        // Act
        turnTo(20, 60);
        hand.up(onDial(60));

        // Assert
        expect(live.values[1]).toBeCloseTo(60, 0);
        expect(live.pulled).toBe(true);
    });

    it("should go on turning it while the mechanism is drawn in another look", () => {
        // Arrange
        turnTo(20, 40);

        // Act
        drawings.draw({ entity: live, options: { size: 2 }, earlier: root });
        turnTo(40, 60);
        hand.up(onDial(60));

        // Assert
        expect(live.values[1]).toBeCloseTo(60, 0);
    });
});
