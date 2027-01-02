import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leavePage } from "./__test__/bench";
import { cube, FakeHost, type FakeMesh, Hand, poseLooking, press, stubCanvas } from "./__test__/fake-host";
import { SceneControls } from "./scene-controls";
import type { SceneControlEvent, SceneNode } from "./scene-controls-types";
import { SceneValues } from "./scene-values";

describe("parts of a scene", () => {
    let host: FakeHost;
    let hand: Hand;
    let controls: SceneControls;
    let events: SceneControlEvent[];
    const car: SceneNode = { name: "car", parent: null };
    const frontWheel: SceneNode = { name: "wheel_front", parent: car };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        stubCanvas();
        host = new FakeHost();
        hand = new Hand(host);
        host.scene = [
            cube("body", [0, 0.6, 0], 0.5, car),
            cube("tire", [-1, 0, 0], 0.3, frontWheel),
            cube("rim", [-1, 0, 0.1], 0.2, frontWheel),
            cube("wheel_back", [1, 0, 0], 0.3, car),
            cube("floor", [0, -1.2, 0], 0.4),
        ];
        events = [];
        const values = new SceneValues({ size: { value: 18, min: 16, max: 22 }, width: { value: 50 } });
        controls = new SceneControls(host, { values, reducedMotion: true });
        controls.listen((event) => { events.push(event); });
        controls.addPart({ id: "wheels", title: "Wheels", note: () => "Turbine", meshes: ["wheel_*"], opens: ["size"], focus: true });
        controls.addPart({ id: "body", title: "Body", meshes: [host.scene[0]!] });
        controls.add({ kind: "rail", value: "size", place: { from: [-1, 0.5, 0], direction: [0, 1, 0], scale: 0.05 } });
        host.run(0.5);
        events.length = 0;
    });

    afterEach(() => { leavePage({ controls }); });

    it("open with a click on any of their meshes, and move the camera to the one that was clicked", () => {
        // Act
        hand.tap(host.screen([-1.1, 0.05, 0.3]));
        host.run(0.2);

        // Assert
        expect(controls.openPart).toBe("wheels");
        expect(events.filter(({ type }) => type !== "wake")).toEqual([{ type: "open", part: "wheels" }]);
        expect(host.moves).toHaveLength(1);
        expect(host.moves[0]!.target[0]).toBeCloseTo(-1);
        expect(host.moves[0]!.eye[0]).toBeCloseTo(-1);
        expect(host.moves[0]!.eye[2]).toBeLessThan(5);
    });

    it("do not open when the click was a drag of the camera, or was held long", () => {
        // Arrange
        const wheel = host.screen([1, 0, 0.3]);

        // Act
        hand.down(wheel);
        hand.drag([wheel[0] + 30, wheel[1]]);
        hand.up(wheel);
        hand.down(wheel);
        hand.now += 900;
        hand.up(wheel);

        // Assert
        expect(controls.openPart).toBeUndefined();
    });

    it("show their controls only while they are open", () => {
        // Arrange
        const grip = host.screen([-1, 1.4, 0]);

        // Act
        hand.move(grip);
        host.run(0.5);
        const closed = events.filter(({ type }) => type === "wake").length;
        controls.open("wheels");
        host.run(0.5);
        hand.move(host.screen([-1, 1.4, 0]));
        host.run(0.5);

        // Assert
        expect(closed).toBe(0);
        expect(events).toContainEqual({ type: "wake", id: "size" });
    });

    it("keep their controls out of the very first picture", () => {
        // Arrange
        const firstPicture = (withControl: boolean): number[] => {
            const page = new FakeHost();
            const made = new SceneControls(page, { values: new SceneValues({ size: { value: 18, min: 16, max: 22 } }), reducedMotion: false });
            made.addPart({ id: "wheels", meshes: ["wheel_*"], opens: ["size"] });
            if (withControl) {
                made.add({ kind: "rail", value: "size", place: { from: [-1, 0.5, 0], direction: [0, 1, 0], scale: 0.05 } });
            }
            page.run(0.02);
            const drawn = page.strokes.map(({ vertices }) => vertices);
            made.dispose();
            return drawn;
        };

        // Act
        const pictures = [firstPicture(true), firstPicture(false)];

        // Assert
        expect(pictures[0]).toEqual(pictures[1]);
    });

    it("close with a click elsewhere, with Escape or with the cross, and the camera goes back", () => {
        // Arrange
        const ways = [
            (): void => { hand.tap([790, 590]); },
            (): void => { press("Escape"); },
            (): void => {
                const corners = [-1.3, -0.7].flatMap((x) => [-0.3, 0.3].flatMap((y) => [-0.3, 0.3].map((z) => host.screen([x, y, z]))));
                hand.tap([Math.max(...corners.map(([x]) => x)), Math.min(...corners.map(([, y]) => y))]);
            },
            (): void => { controls.close(); },
        ];
        for (const close of ways) {
            controls.open("wheels");
            host.run(0.2);
            host.moves.length = 0;

            // Act
            close();
            host.run(0.2);

            // Assert
            expect(controls.openPart).toBeUndefined();
            expect(host.moves).toEqual([{ eye: [0, 0, 5], target: [0, 0, 0] }]);
        }
    });

    it("keep the cross away from a part that looks small", () => {
        // Arrange
        host.scene = [cube("screw", [0, 0, 0], 0.01)];
        controls.addPart({ id: "screw", meshes: ["screw"] });
        controls.open("screw");
        host.run(0.5);
        const [x, y] = host.screen([0, 0, 0]);

        // Act
        const cursors = [20, 56].map((out) => {
            hand.move([x + out, y - out]);
            host.run(0.3);
            return host.element.style.cursor;
        });

        // Assert
        expect(cursors).toEqual(["", "pointer"]);
    });

    it("stay open when they are clicked again, and give way to another part", () => {
        // Act
        hand.tap(host.screen([1, 0, 0.3]));
        host.run(0.2);
        hand.tap(host.screen([1, 0, 0.3]));
        const again = [controls.openPart, controls.takesEscape];
        host.pose = { ...host.pose! };
        controls.open("body");
        host.run(0.2);
        controls.close();
        host.run(0.2);

        // Assert
        expect([again, controls.takesEscape]).toEqual([["wheels", true], false]);
        expect(events.filter(({ type }) => type !== "wake")).toEqual([
            { type: "open", part: "wheels" }, { type: "close", part: "wheels" }, { type: "open", part: "body" }, { type: "close", part: "body" },
        ]);
        expect(host.moves.at(-1)).toEqual({ eye: [0, 0, 5], target: [0, 0, 0] });
    });

    it("tell that one is closed when it is, before the next one opens", () => {
        // Arrange
        const seen: (string | undefined)[] = [];
        controls.listen(({ type }) => {
            if (type === "close" || type === "open") {
                seen.push(type, controls.openPart);
            }
        });

        // Act
        controls.open("wheels");
        controls.open("body");

        // Assert
        expect(seen).toEqual(["open", "wheels", "close", undefined, "open", "body"]);
    });

    it("leave the word to an application that opens another one, or takes the next one away, when a part closes", () => {
        // Arrange
        controls.addPart({ id: "floor", meshes: ["floor"] });
        controls.open("wheels");
        const stop = controls.listen(({ type }) => {
            if (type === "close") {
                stop();
                controls.open("floor");
            }
        });

        // Act
        controls.open("body");
        const chosen = controls.openPart;
        controls.listen(({ type }) => {
            if (type === "close") {
                controls.removePart("body");
            }
        });
        controls.open("body");

        // Assert
        expect([chosen, controls.openPart]).toEqual(["floor", undefined]);
    });

    describe("of a page that draws only when something changes", () => {
        let asked: number;

        const rest = (): number => {
            let frames = 0;
            do {
                asked = 0;
                frames++;
                host.frames?.(1 / 60);
            } while (asked > 0 && frames < 600);
            return frames;
        };
        const marked = (point: [number, number, number]): boolean => host.seenNear(host.screen(point), 8) > 0;
        const begin = (scene: FakeMesh[], ...parts: string[]): void => {
            controls.dispose();
            asked = 0;
            host = new FakeHost();
            host.scene = scene;
            controls = new SceneControls(host, { values: new SceneValues({}), reducedMotion: true, requestRender: () => { asked++; } });
            parts.forEach((id) => { controls.addPart({ id, meshes: [id] }); });
        };

        it("are all marked when it comes to rest, however long the looking takes", () => {
            // Arrange
            const spots: [number, number, number][] = [[-1, 0, 0], [0, 0, 0], [1, 0, -2]];
            begin([...spots.map((spot, index) => cube(`part${String(index)}`, spot, 0.3)), cube("wall", [0.8, 0, 0.5], 0.4)], "part0", "part1", "part2");
            let now = 0;
            vi.spyOn(performance, "now").mockImplementation(() => now);
            const pick = host.pick.bind(host);
            host.pick = (ray, wanted) => {
                now += 4;
                return pick(ray, wanted);
            };

            // Act
            const frames = rest();

            // Assert
            expect(frames).toBeLessThan(600);
            expect(spots.map(marked)).toEqual([true, true, false]);
        });

        it("are marked when their model comes later, and no more when it is hidden by another one", () => {
            // Arrange
            begin([], "ball");
            rest();

            // Act
            host.scene = [cube("ball", [0, 0, -2], 0.2)];
            const frames = rest();
            const before = marked([0, 0, -2]);
            host.pose = poseLooking([0, 0, 4], [0, 0, 0]);
            host.scene.push(cube("wall", [0, 0, 0], 0.5));
            rest();

            // Assert
            expect(frames).toBeLessThan(600);
            expect([before, marked([0, 0, -2])]).toEqual([true, false]);
        });
    });

    it("light up under the pointer with their title, and mark where they can be clicked", () => {
        // Arrange
        const marks = host.strokes[1]!.vertices;

        // Act
        hand.move(host.screen([1, 0, 0.3]));
        host.run(1);
        const lit = [...host.lit.keys()];
        const texts = host.texts();
        const { cursor } = host.element.style;
        hand.move([5, 5]);
        host.run(2);

        // Assert
        expect(marks).toBeGreaterThan(0);
        expect(lit).toEqual(["wheels"]);
        expect(texts).toEqual(expect.arrayContaining(["Wheels", "TURBINE"]));
        expect(cursor).toBe("pointer");
        expect(host.lit.size).toBe(0);
    });

    it("take a title that changes, and show none while there is none", () => {
        // Arrange
        const lamp: { title?: string } = {};
        host.scene.push(cube("lamp", [1, 0.8, 0], 0.2));
        controls.addPart({ id: "lamp", title: () => lamp.title, meshes: ["lamp"] });
        hand.move(host.screen([1, 0.8, 0.2]));
        host.run(1);
        const without = host.texts();

        // Act
        lamp.title = "Lamp";
        hand.move([5, 5]);
        host.run(2);
        hand.move(host.screen([1, 0.8, 0.2]));
        host.run(1);

        // Assert
        expect(without).not.toContain("Lamp");
        expect(host.texts()).toContain("Lamp");
    });

    it("are not reached through what stands in front of them, unless that lets light through", () => {
        // Arrange
        const wheel = host.screen([1, 0, 0.3]);
        host.scene.push(cube("wall", [0.9, 0, 1], 0.5));

        // Act
        hand.tap(wheel);
        const behindWall = controls.openPart;
        host.scene.pop();
        host.scene.push(cube("glass", [0.9, 0, 1], 0.5, null, true));
        hand.tap(wheel);

        // Assert
        expect(behindWall).toBeUndefined();
        expect(controls.openPart).toBe("wheels");
    });

    it("count the meshes that touch as one piece, so the camera shows all of it", () => {
        // Arrange
        host.scene = [cube("drawer 0", [0, -0.5, 0], 0.24), cube("drawer 1", [0, 0, 0], 0.24), cube("drawer 2", [0, 0.5, 0], 0.24), cube("drawer far", [1.6, 0.5, 0], 0.24)];
        controls.addPart({ id: "drawers", meshes: ["drawer*"], focus: true });
        host.run(1);

        // Act
        hand.tap(host.screen([0, 0.5, 0.24]));
        host.run(0.2);
        const near = host.moves.at(-1)!.target;
        controls.close();
        host.run(0.2);
        hand.tap(host.screen([1.6, 0.5, 0.24]));
        host.run(0.2);

        // Assert
        expect(near.map((axis) => Number(axis.toFixed(6)))).toEqual([0, 0, 0]);
        expect(host.moves.at(-1)!.target[0]).toBeCloseTo(1.6);
    });

    it("draw their marks back while a control is in use", () => {
        // Arrange
        controls.add({ kind: "rail", value: "width", place: { from: [-1, -1.4, 0], direction: [1, 0, 0], scale: 0.02 } });
        host.run(1);
        const mark = host.screen([0, 0.6, 0]);
        const grip = host.screen([0, -1.4, 0]);

        // Act
        const before = host.seenNear(mark, 12);
        hand.down(grip);
        host.run(1);
        const during = host.seenNear(mark, 12);
        hand.up(grip);
        host.run(1);

        // Assert
        expect(before).toBeGreaterThan(0.85);
        expect(during).toBeLessThan(0.3);
        expect(host.seenNear(mark, 12)).toBeCloseTo(before);
    });

    it.each([
        ["the grip wakes the control", [-0.8, 0, 0], undefined, "width"],
        ["the mark of the part opens the part", [-1, 0, 0], "wheels", undefined],
        ["the part opens when the control is only near", [-1.1, -0.2, 0.3], "wheels", undefined],
    ] as const)("under a finger beside a control: %s", (_, [x, y, z], opened, awake) => {
        // Arrange
        controls.add({ kind: "rail", value: "width", place: { from: [-0.8, 0.5, 0], direction: [0, -1, 0], scale: 0.01 } });
        const finger = new Hand(host, "touch", 7);
        host.run(1);

        // Act
        finger.tap(host.screen([x, y, z]));
        host.run(0.2);

        // Assert
        expect(controls.openPart).toBe(opened);
        expect(events.filter(({ type }) => type === "wake").map((event) => "id" in event && event.id).includes("width")).toBe(awake === "width");
    });

    it.each([
        ["leaves the part behind its line alone", [-0.8, -0.2, 0], undefined],
        ["opens the part next to its line", [-1.15, -0.2, 0.3], "wheels"],
    ] as const)("under the mouse, an open control %s", (_, [x, y, z], opened) => {
        // Arrange
        controls.add({ kind: "rail", value: "width", place: { from: [-0.8, 0.5, 0], direction: [0, -1, 0], scale: 0.01 } });
        host.run(1);

        // Act
        hand.move(host.screen([x, y, z]));
        host.run(1);
        hand.tap(host.screen([x, y, z]));
        host.run(0.2);

        // Assert
        expect(controls.openPart).toBe(opened);
    });

    describe("asked to open before the first picture", () => {
        let early: FakeHost;
        let soon: SceneControls;
        let heard: SceneControlEvent[];

        beforeEach(() => {
            early = new FakeHost();
            early.scene = [cube("wheel_1", [-1, 0, 0], 0.3)];
            const pose = early.pose;
            early.pose = undefined;
            heard = [];
            soon = new SceneControls(early, { values: new SceneValues({}), reducedMotion: true });
            soon.listen((event) => { heard.push(event); });
            soon.addPart({ id: "wheels", meshes: ["wheel_*"], focus: true });
            soon.open("wheels");
            early.run(0.1);
            early.pose = pose;
        });

        afterEach(() => { soon.dispose(); });

        it("open with it, and the camera flies from where it stands", () => {
            // Act
            const named = soon.openPart;
            const before = [...heard];
            early.run(0.2);

            // Assert
            expect([named, before]).toEqual(["wheels", []]);
            expect(heard).toEqual([{ type: "open", part: "wheels" }]);
            expect(early.moves[0]!.target[0]).toBeCloseTo(-1);
            soon.close();
            early.run(0.2);
            expect(early.moves.at(-1)).toEqual({ eye: [0, 0, 5], target: [0, 0, 0] });
        });

        it.each<[string, () => void]>([["closed", () => { soon.close(); }], ["taken away", () => { soon.removePart("wheels"); }]])("stay closed when they were %s again", (_, undo) => {
            // Act
            undo();
            early.run(0.2);

            // Assert
            expect(soon.openPart).toBeUndefined();
            expect([heard, early.moves]).toEqual([[], []]);
        });
    });

    describe("with a camera that takes its time", () => {
        let slow: SceneControls;

        beforeEach(() => {
            controls.dispose();
            slow = new SceneControls(host, { values: new SceneValues({ size: { value: 18, min: 16, max: 22 } }), reducedMotion: false });
            controls = slow;
            slow.addPart({ id: "wheels", meshes: ["wheel_*"], focus: true });
            slow.addPart({ id: "body", meshes: ["body"], focus: true });
            slow.add({ kind: "rail", value: "size", place: { from: [-1, -0.8, 0], direction: [1, 0, 0], scale: 0.05 } });
            host.run(0.2);
            host.moves.length = 0;
        });

        it("still bring it home when another part is opened on the way back", () => {
            // Act
            slow.open("wheels");
            host.run(2);
            slow.close();
            host.run(0.3);
            slow.open("body");
            host.run(2);
            slow.close();
            host.run(2);

            // Assert
            expect(host.moves.at(-1)).toEqual({ eye: [0, 0, 5], target: [0, 0, 0] });
        });

        it("take a new home once the visitor has turned the camera", () => {
            // Arrange
            slow.open("wheels");
            host.run(2);
            slow.close();
            host.run(0.3);

            // Act
            hand.down([20, 20]);
            hand.drag([60, 60]);
            hand.up([60, 60]);
            host.pose = poseLooking([3, 0, 4], [0, 0, 0]);
            host.run(0.1);
            slow.open("body");
            host.run(2);
            slow.close();
            host.run(2);

            // Assert
            expect(host.moves.at(-1)!.eye).toEqual([3, 0, 4]);
        });

        it("stop it where it is when a control is taken", () => {
            // Act
            slow.open("wheels");
            host.run(0.3);
            hand.down(host.screen([-0.1, -0.8, 0]));
            const { length } = host.moves;
            host.run(0.5);

            // Assert
            expect(length).toBeGreaterThan(0);
            expect(host.moves).toHaveLength(length);
        });

        it("move it on while the controls are hidden", () => {
            // Act
            slow.open("wheels");
            host.run(0.3);
            slow.setVisible(false);
            const { length } = host.moves;
            host.run(2);

            // Assert
            expect(host.moves.length).toBeGreaterThan(length);
            expect(host.moves.at(-1)!.target[0]).toBeCloseTo(-1);
        });
    });

    it("stay open when the click was on a control beside its grip, and close with one a little further away", () => {
        // Arrange
        controls.add({ kind: "rail", value: "width", place: { from: [-0.9, -0.6, 0], direction: [1, 0, 0], scale: 0.02 } });
        controls.open("wheels");
        host.run(0.5);
        const [x, y] = host.screen([-0.5, -0.6, 0]);
        hand.move([x, y]);
        host.run(0.5);

        // Act
        hand.tap([x, y]);
        const beside = controls.openPart;
        hand.tap([x, y + 60]);

        // Assert
        expect(beside).toBe("wheels");
        expect(controls.openPart).toBeUndefined();
    });

    it("can say where their mark stands and from where they are looked at", () => {
        // Arrange
        controls.addPart({ id: "lamp", meshes: ["lamp"], anchor: [0, 1.3, 0], focus: true, view: { eye: [2, 2, 2], target: [0, 1, 0] } });
        controls.addPart({ id: "door", meshes: ["door"], anchor: () => [1.3, 1.3, 0] });
        host.run(1);
        const marks = [host.seenNear(host.screen([0, 1.3, 0]), 12), host.seenNear(host.screen([1.3, 1.3, 0]), 12)];

        // Act
        hand.tap(host.screen([0, 1.3, 0]));
        host.run(0.2);

        // Assert
        expect(Math.min(...marks)).toBeGreaterThan(0.85);
        expect(controls.openPart).toBe("lamp");
        expect(host.moves.at(-1)).toEqual({ eye: [2, 2, 2], target: [0, 1, 0] });
    });

    it("can be made of glass themselves", () => {
        // Arrange
        host.scene.push(cube("window", [0, -0.3, 1], 0.2, null, true));
        controls.addPart({ id: "window", meshes: ["window"] });

        // Act
        hand.tap(host.screen([0, -0.3, 1.2]));

        // Assert
        expect(controls.openPart).toBe("window");
    });

    it("ask about a mesh that belongs to none of them only once between two looks at the scene", () => {
        // Arrange
        const asked = vi.fn(() => false);
        controls.addPart({ id: "picked", meshes: asked });
        host.run(1);
        asked.mockClear();

        // Act
        hand.tap(host.screen([0, -1.2, 0.4]));

        // Assert
        const floor = host.scene[4];
        expect(asked.mock.calls.filter(([node]: unknown[]) => node === floor).length).toBeLessThanOrEqual(1);
        expect(controls.openPart).toBeUndefined();
    });

    it("lose no other part when the application takes one away twice at once", () => {
        // Arrange
        controls.open("wheels");
        controls.listen(({ type }) => {
            if (type === "close") {
                controls.removePart("wheels");
            }
        });
        const others = controls.progress.parts.filter((part) => part !== "wheels");
        events.length = 0;

        // Act
        controls.removePart("wheels");

        // Assert
        expect(others.length).toBeGreaterThan(0);
        expect(controls.progress.parts).toEqual(others);
        expect(controls.openPart).toBeUndefined();
        expect(events).toEqual([{ type: "close", part: "wheels" }]);
    });

    it("let go of the pointer when the one it rests on is taken away", () => {
        // Arrange
        vi.spyOn(performance, "now").mockReturnValue(1000);
        hand.move(host.screen([0, 0.6, 0.5]));
        host.run(0.02);
        const before = host.element.style.cursor;

        // Act
        controls.removePart("body");
        host.run(0.02);

        // Assert
        expect([before, host.element.style.cursor]).toEqual(["pointer", ""]);
    });

    it("can be taken away and named wrongly", () => {
        // Act
        controls.open("body");
        controls.removePart("body");
        controls.removePart("body");
        hand.tap(host.screen([0, 0.6, 0.5]));

        // Assert
        expect(controls.openPart).toBeUndefined();
        expect(controls.open("body")).toBe(false);
        expect(() => controls.addPart({ id: "wheels", meshes: [] })).toThrow("already a part called \"wheels\"");
    });
});
