import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { poseLooking } from "./__test__/fake-host";
import { CameraFlight, placeBetween } from "./camera-flight";
import type { SceneCameraPose } from "./scene-host-types";
import { cornerOf, placeThatFits } from "./scene-part-view";
import { SceneSpring } from "./scene-spring";
import { FOLLOWING, POPPING } from "./scene-spring.constants";
import { SceneStrokes } from "./scene-strokes";
import { SceneView } from "./scene-view";

const viewOf = (pose: SceneCameraPose): SceneView => {
    const view = new SceneView();
    view.pose = pose;
    return view;
};
const near = fc.double({ min: -2, max: 2, noNaN: true });

describe("the view", () => {
    it.each([false, true])("sends a ray through the pixel a point is seen at (without perspective: %s)", (parallel) => {
        fc.assert(fc.property(near, near, near, (x, y, z) => {
            // Arrange
            const view = viewOf(poseLooking([3, 4, 8], [0, 0, 0], { parallel, span: parallel ? 6 : 0.8 }));

            // Act
            const screen = view.project([x, y, z]);
            const { origin, direction } = view.ray(screen.x, screen.y);

            // Assert
            const away = [x - origin[0], y - origin[1], z - origin[2]] as const;
            const along = away[0] * direction[0] + away[1] * direction[1] + away[2] * direction[2];
            expect(Math.hypot(away[0] - direction[0] * along, away[1] - direction[1] * along, away[2] - direction[2] * along)).toBeLessThan(1e-9);
            expect(screen.ahead).toBe(true);
        }));
    });

    it("meets planes behind the eye without perspective, where they are seen, and none behind an eye with it", () => {
        // Arrange
        const [flat, deep] = [true, false].map((parallel) => viewOf(poseLooking([0, 0, 0], [0, 0, -1], { parallel, span: 4 }))) as [SceneView, SceneView];
        const { x, y } = flat.project([1, 0.5, 2]);

        // Act
        const met = [flat, deep].map((view) => view.onPlane(x, y, [0, 0, 2], [0, 0, 1]));

        // Assert
        expect(met[0]!.map((each) => Math.round(each * 1e6) / 1e6)).toEqual([1, 0.5, 2]);
        expect(met[1]).toBeUndefined();
    });

    it("puts the target in the middle and the top at the top", () => {
        // Arrange
        const view = viewOf(poseLooking([0, 0, 5], [0, 0, 0]));

        // Act & Assert
        expect(view.project([0, 0, 0])).toEqual({ x: 400, y: 300, ahead: true });
        expect(view.project([0, 1, 0]).y).toBeLessThan(300);
        expect(view.project([0, 0, 6]).ahead).toBe(false);
        expect(view.at(400, 300, 5)).toEqual([0, 0, 0]);
    });
});

describe("a picture shifted to make room for a panel", () => {
    const shifted = { width: 1000, height: 600, middle: [300, 300] as [number, number] };

    it("sends rays through the pixels its points are seen at", () => {
        // Arrange
        const view = viewOf(poseLooking([0, 0, 5], [0, 0, 0], shifted));

        // Act
        const { direction } = view.ray(300, 300);

        // Assert
        expect(view.project([0, 0, 0])).toEqual({ x: 300, y: 300, ahead: true });
        expect(direction).toEqual([0, 0, -1]);
    });

    it("shows all of a part in the room that is left", () => {
        // Arrange
        const box = { min: [-1, -1, -1] as [number, number, number], max: [1, 1, 1] as [number, number, number] };

        // Act
        const { eye, target } = placeThatFits(box, poseLooking([0, 0, 5], [0, 0, 0], { ...shifted, middle: [200, 300] }));
        const view = viewOf(poseLooking(eye, target, { ...shifted, middle: [200, 300] }));

        // Assert
        expect(view.project([-1, 0, 1]).x).toBeGreaterThan(0);
        expect(view.project([1, 0, 1]).x).toBeLessThan(400);
    });
});

describe("strokes", () => {
    it("are as wide on the screen as asked, at any distance", () => {
        for (const depth of [2, 20]) {
            // Arrange
            const view = viewOf(poseLooking([0, 0, depth], [0, 0, 0]));
            const strokes = new SceneStrokes(view);

            // Act
            strokes.line([[-1, 0, 0], [1, 0, 0]], 10, { color: [1, 1, 1], alpha: 1 });
            const heights = [0, 3].map((row) => view.project([strokes.positions[row * 3]!, strokes.positions[row * 3 + 1]!, strokes.positions[row * 3 + 2]!]).y);

            // Assert
            expect(Math.abs(heights[0]! - heights[1]!)).toBeCloseTo(11.8, 3);
            expect([strokes.vertexCount, strokes.indexCount]).toEqual([8, 18]);
        }
    });

    it("grow their buffers and keep what was drawn before", () => {
        // Arrange
        const strokes = new SceneStrokes(viewOf(poseLooking([0, 0, 5], [0, 0, 0])));
        strokes.dot([0.25, 0, 0], 4, [0.5, 0.25, 1], 1);
        const before = [...strokes.positions.subarray(0, 30)];

        // Act
        for (let index = 0; index < 400; index++) {
            strokes.dot([0, 0, 0], 30, [1, 0, 0], 1);
        }

        // Assert
        expect(strokes.positions.length).toBeGreaterThanOrEqual(strokes.vertexCount * 3);
        expect(strokes.colors.length).toBeGreaterThanOrEqual(strokes.vertexCount * 4);
        expect(strokes.indices.length).toBeGreaterThanOrEqual(strokes.indexCount);
        expect([...strokes.positions.subarray(0, 30)]).toEqual(before);
        expect([...strokes.colors.subarray(0, 4)]).toEqual([0.5, 0.25, 1, 1]);
        expect(strokes.indices.subarray(0, strokes.indexCount).reduce((most, index) => Math.max(most, index), 0)).toBe(strokes.vertexCount - 1);
    });

    it("leave the glow out when a style has none, and stay between see-through and solid", () => {
        // Arrange
        const strokes = new SceneStrokes(viewOf(poseLooking([0, 0, 5], [0, 0, 0])));

        // Act
        strokes.glowing = 0;
        strokes.glow([[0, 0, 0], [1, 0, 0]], 10, { color: [1, 1, 1], alpha: 1 });
        strokes.halo([0, 0, 0], 10, [1, 1, 1], 1);
        const none = strokes.vertexCount;
        strokes.dot([0, 0, 0], 4, [1, 1, 1], 7);

        // Assert
        expect(none).toBe(0);
        expect(strokes.colors[3]).toBe(1);
    });
});

describe("a spring", () => {
    it("comes to rest exactly on its target", () => {
        // Arrange
        const spring = new SceneSpring(0, FOLLOWING);
        spring.target = 100;

        // Act
        for (let index = 0; index < 180; index++) {
            spring.step(1 / 60, 1);
        }

        // Assert
        expect([spring.value, spring.resting]).toEqual([100, true]);
    });

    it("overshoots when it is lively and never when it is calm", () => {
        const highest = (liveliness: number): number => {
            const spring = new SceneSpring(0, POPPING);
            spring.target = 1;
            return Math.max(...Array.from({ length: 120 }, () => spring.step(1 / 60, liveliness)));
        };

        // Act & Assert
        expect(highest(1)).toBeGreaterThan(1.1);
        expect(highest(0)).toBeLessThan(1.001);
    });
});

describe("a flight of the camera", () => {
    it("goes around what it looks at and never through it", () => {
        // Arrange
        const from = { eye: [0, 0, 5] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
        const to = { eye: [0.4, 0, -5] as [number, number, number], target: [0, 0, 0] as [number, number, number] };

        for (let share = 0; share <= 1; share += 0.05) {
            // Act
            const { eye } = placeBetween(from, to, share);

            // Assert
            expect(Math.hypot(...eye)).toBeGreaterThan(4.9);
        }
        expect(placeBetween(from, to, 0).eye[2]).toBeCloseTo(5);
        expect(placeBetween(from, to, 1).eye[2]).toBeCloseTo(-5);
    });

    it("ends exactly at its place, stops when told, and takes no time when none is given", () => {
        // Arrange
        const place = { eye: [1, 2, 3] as [number, number, number], target: [0, 1, 0] as [number, number, number] };
        const start = { eye: [0, 0, 5] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
        const flight = new CameraFlight();

        // Act
        flight.start(start, place, 1);
        const first = flight.step(0.5);
        const last = flight.step(0.6);
        const after = flight.step(0.1);
        flight.start(start, place, 1);
        flight.stop();
        const stopped = flight.step(0.1);
        flight.start(start, place, 0);

        // Assert
        expect(first).not.toEqual(place);
        expect([last, after, stopped]).toEqual([place, undefined, undefined]);
        expect(flight.step(0)).toEqual(place);
    });

    it("to a long, thin part comes near enough to fill most of the picture's width", () => {
        // Arrange
        const box = { min: [-2, -0.1, -0.1] as [number, number, number], max: [2, 0.1, 0.1] as [number, number, number] };

        // Act
        const { eye, target } = placeThatFits(box, poseLooking([0, 0, 20], [0, 0, 0], { width: 900 }));
        const view = viewOf(poseLooking(eye, target, { width: 900 }));
        const wide = view.project([2, 0, 0.1]).x - view.project([-2, 0, 0.1]).x;

        // Assert
        expect(wide).toBeGreaterThan(450);
        expect(wide).toBeLessThan(720);
    });

    it("to any part shows all of it in the room above the cards", () => {
        const half = fc.double({ min: 0.02, max: 3, noNaN: true });
        fc.assert(fc.property(fc.tuple(half, half, half), fc.tuple(near, near, near), fc.integer({ min: 0, max: 280 }), ([across, up, deep], [x, y, z], roomBelow) => {
            // Arrange
            const box = { min: [-across, -up, -deep] as [number, number, number], max: [across, up, deep] as [number, number, number] };
            const screen = { width: 700, height: 600 };

            // Act
            const { eye, target } = placeThatFits(box, poseLooking([x, y, z + 9], [0, 0, 0], screen), roomBelow);
            const view = viewOf(poseLooking(eye, target, screen));
            const corners = [-across, across].flatMap((atX) => [-up, up].flatMap((atY) => [-deep, deep].map((atZ) => view.project([atX, atY, atZ]))));

            // Assert
            expect(corners.every((corner) => corner.ahead && corner.x > 0 && corner.x < 700 && corner.y > 0 && corner.y < 600 - roomBelow)).toBe(true);
        }));
    });

    it("to a part keeps the way the camera looks and shows all of the part", () => {
        // Arrange
        const pose = poseLooking([4, 3, 5], [0, 0, 0], { width: 300, height: 600 });
        const box = { min: [1, 0, 0] as [number, number, number], max: [2, 1, 1] as [number, number, number] };

        // Act
        const { eye, target } = placeThatFits(box, pose);
        const view = viewOf(poseLooking(eye, target, { width: 300, height: 600 }));
        const corner = cornerOf(box, view);

        // Assert
        expect(target).toEqual([1.5, 0.5, 0.5]);
        for (const x of [1, 2]) {
            for (const y of [0, 1]) {
                const screen = view.project([x, y, 1]);
                expect(screen.x > 0 && screen.x < 300 && screen.y > 0 && screen.y < 600).toBe(true);
            }
        }
        expect((eye[0] - target[0]) / (eye[1] - target[1])).toBeCloseTo(4 / 3);
        expect(corner[0]).toBeGreaterThan(150);
        expect(corner[1]).toBeLessThan(300);
    });
});
