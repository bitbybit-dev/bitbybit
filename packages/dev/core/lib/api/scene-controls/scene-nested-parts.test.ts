import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cube, FakeHost, Hand, stubCanvas } from "./__test__/fake-host";
import { SceneControls } from "./scene-controls";
import type { SceneCameraPlace, SceneNode } from "./scene-controls-types";
import { SceneValues } from "./scene-values";

describe("parts that change with the scene", () => {
    let host: FakeHost;
    let hand: Hand;
    let controls: SceneControls;
    const door: SceneNode = { name: "door", parent: null };
    const handle: SceneNode = { name: "handle", parent: door };

    beforeEach(() => {
        stubCanvas();
        host = new FakeHost();
        hand = new Hand(host);
        host.scene = [cube("panel", [-0.6, 0, 0], 0.5, door), cube("grip", [-0.6, 0, 0.5], 0.1, handle)];
        controls = new SceneControls(host, { values: new SceneValues({ turn: { value: 90, max: 180 } }), reducedMotion: true });
    });

    afterEach(() => {
        controls.dispose();
        document.body.innerHTML = "";
        vi.restoreAllMocks();
    });

    it.each([[["door", "handle"]], [["handle", "door"]]])("open the innermost one that was clicked, added as %s", (order) => {
        // Arrange
        for (const name of order) {
            controls.addPart({ id: name, meshes: [name], marker: false });
        }
        host.run(1);

        // Act
        const opened = ([[-0.6, 0, 0.6], [-0.2, -0.4, 0.5]] as const).map((place) => {
            hand.tap(host.screen([...place]));
            host.run(0.2);
            return controls.openPart;
        });

        // Assert
        expect(opened).toEqual(["handle", "door"]);
    });

    it("take in meshes that load later, when a function picks them", () => {
        // Arrange
        const picked = new Set<string>(["door"]);
        controls.addPart({ id: "front", meshes: ({ name }) => picked.has(name), marker: false });
        host.run(1);
        host.scene.push(cube("window", [0.8, 0, 0], 0.3));
        picked.add("window");
        host.run(2);

        // Act
        hand.tap(host.screen([0.8, 0, 0.3]));

        // Assert
        expect(controls.openPart).toBe("front");
    });

    it("show no mark when they are told not to, and still open with a click on their meshes", () => {
        // Arrange
        controls.addPart({ id: "door", meshes: ["door"], marker: false, title: "Door" });
        host.run(1);

        // Act
        const marked = Math.max(...host.strokes.map(({ vertices }) => vertices));
        hand.move(host.screen([-0.2, -0.4, 0.5]));
        host.run(1);
        const texts = host.texts();
        hand.tap(host.screen([-0.2, -0.4, 0.5]));

        // Assert
        expect(marked).toBe(0);
        expect(texts).toContain("Door");
        expect(controls.openPart).toBe("door");
    });

    it("keep a mark while their meshes are hidden as long as it is given a place, and find their own middle again", () => {
        // Arrange
        let place: [number, number, number] | undefined;
        controls.addPart({ id: "door", meshes: ["door"], anchor: () => place });
        host.run(1);
        const middle = host.seenNear(host.screen([-0.6, 0, 0]), 12);
        const shown = host.scene;

        // Act
        host.scene = [];
        host.run(2);
        const lost = host.seenNear(host.screen([-0.6, 0, 0]), 12);
        place = [1, 0.5, 0];
        host.run(2);
        const kept = host.seenNear(host.screen([1, 0.5, 0]), 12);
        hand.tap(host.screen([1, 0.5, 0]));
        const opened = controls.openPart;
        controls.close();
        place = undefined;
        host.scene = shown;
        host.run(2);

        // Assert
        expect(middle).toBeGreaterThan(0.85);
        expect(lost).toBe(0);
        expect(kept).toBeGreaterThan(0.85);
        expect(opened).toBe("door");
        expect(host.seenNear(host.screen([-0.6, 0, 0]), 12)).toBeGreaterThan(0.85);
    });

    it("ask where to look from when they open, and work it out when there is no answer", () => {
        // Arrange
        let view: SceneCameraPlace | undefined = { eye: [2, 2, 2], target: [0, 1, 0] };
        controls.addPart({ id: "door", meshes: ["door"], focus: true, view: () => view });
        host.run(1);

        // Act
        controls.open("door");
        host.run(0.2);
        const asked = host.moves.at(-1);
        controls.close();
        host.run(0.2);
        view = undefined;
        controls.open("door");
        host.run(0.2);

        // Assert
        expect(asked).toEqual({ eye: [2, 2, 2], target: [0, 1, 0] });
        expect(host.moves.at(-1)!.target[0]).toBeCloseTo(-0.6);
    });

    it("carry their mark on one of their meshes when nothing stands in the middle of them", () => {
        // Arrange
        const legs: SceneNode = { name: "legs", parent: null };
        host.scene = ([[-0.9, -0.3, 0.4], [0.9, -0.3, 0.4], [-0.9, -0.3, -0.4], [0.9, -0.3, -0.4]] as const).map((middle, index) => cube(`leg_${String(index)}`, [...middle], 0.1, legs));

        // Act
        controls.addPart({ id: "legs", meshes: ["legs"] });
        host.run(1);

        // Assert
        expect(host.seenNear(host.screen([0, -0.3, 0]), 12)).toBe(0);
        expect(Math.max(...[-0.9, 0.9].map((x) => host.seenNear(host.screen([x, -0.3, 0.4]), 12)))).toBeGreaterThan(0.85);
    });
});
