import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeHost, Hand, poseLooking, press, stubCanvas } from "./__test__/fake-host";
import { SceneControls } from "./scene-controls";
import type { SceneControlEvent } from "./scene-controls-types";
import type { SceneControlOptions, SceneRailOptions } from "./scene-kinds-types";
import { SceneValues } from "./scene-values";
import type { SceneValueChange } from "./scene-values-types";

const width: SceneRailOptions = { kind: "rail", value: "width", place: { from: [-1, 0, 0], direction: [1, 0, 0], scale: 0.01 }, update: "live" };

describe("scene controls", () => {
    let host: FakeHost;
    let hand: Hand;
    let changes: SceneValueChange[];
    let events: SceneControlEvent[];
    let values: SceneValues;
    let controls: SceneControls;

    const at = (value: number): [number, number] => host.screen([-1 + value * 0.01, 0, 0]);
    const start = (options: Partial<ConstructorParameters<typeof SceneControls>[1]> = {}): void => {
        controls = new SceneControls(host, { values, language: "en", ...options });
        controls.listen((event) => { events.push(event); });
    };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
        stubCanvas();
        vi.spyOn(document, "hasFocus").mockReturnValue(true);
        host = new FakeHost();
        hand = new Hand(host);
        changes = [];
        events = [];
        values = new SceneValues({
            width: { value: 160, min: 100, max: 220, step: 1, unit: "cm", name: "Width" },
            height: { value: 74, min: 60, max: 120, step: 1, unit: "cm", name: "Height" },
        }, (change) => { changes.push({ ...change, values: { ...change.values } }); });
    });

    afterEach(() => {
        controls.dispose();
        document.body.innerHTML = "";
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    describe("a rail", () => {
        it("follows the hand with previews and ends in one final value", () => {
            // Arrange
            start();
            controls.add(width);
            host.run(0.2);

            // Act
            hand.move(at(160));
            host.run();
            hand.down(at(160));
            hand.drag(at(170));
            hand.drag(at(181));
            hand.up(at(181));

            // Assert
            expect(changes.map(({ changes: made, final }) => [made, final])).toEqual([[{ width: 170 }, false], [{ width: 181 }, false], [{ width: 181 }, true]]);
            expect(values.get("width")).toBe(181);
        });

        it("stays inside its limits however far the hand goes", () => {
            // Arrange
            start();
            controls.add(width);
            host.run(0.2);

            // Act
            hand.down(at(160));
            hand.drag(at(400));
            const high = values.get("width");
            hand.drag(at(-300));
            const low = values.get("width");

            // Assert
            expect([high, low]).toEqual([220, 100]);
        });

        it("moves in small steps while the hand is far beside it, and says so", () => {
            // Arrange
            start();
            controls.add(width);
            host.run(0.2);
            const [x, y] = at(160);

            // Act
            hand.down([x, y]);
            hand.drag([x, y + 200]);
            hand.drag([at(200)[0], y + 200]);
            host.run(0.5);

            // Assert
            expect(values.get("width")).toBeGreaterThan(164);
            expect(values.get("width")).toBeLessThan(170);
            expect(host.texts()).toContain("FINE");
        });

        it("stops at a mark that the hand comes close to", () => {
            // Arrange
            start();
            controls.add({ ...width, marks: [{ value: 180, note: "In stock" }, { value: 200 }] });
            host.run(0.2);

            // Act
            hand.down(at(160));
            hand.drag(at(178));
            host.run(0.5);

            // Assert
            expect(values.get("width")).toBe(180);
            expect(host.texts()).toContain("IN STOCK");
        });

        it("goes back to where it was when Escape is pressed, and tells the application once", () => {
            // Arrange
            start();
            controls.add(width);
            host.run(0.2);

            // Act
            hand.down(at(160));
            hand.drag(at(190));
            const escape = press("Escape");
            hand.drag(at(200));
            hand.up(at(200));

            // Assert
            expect(changes.map(({ changes: { width: value }, final }) => [value, final])).toEqual([[190, false], [160, true]]);
            expect(escape.defaultPrevented).toBe(true);
        });

        it("sends nothing when it was pressed and let go without moving", () => {
            // Arrange
            start();
            controls.add(width);
            host.run(0.2);

            // Act
            hand.down(at(160));
            hand.up(at(160));

            // Assert
            expect(changes).toEqual([]);
        });

        it("hides when the application does not know the value, and comes back with it", () => {
            // Arrange
            const known = { shown: false };
            const describeValue = values.describe.bind(values);
            vi.spyOn(values, "describe").mockImplementation((key) => (known.shown ? describeValue(key) : undefined));
            start();
            controls.add(width);
            host.run(0.2);
            const before = host.strokes[1]!.vertices;

            // Act
            known.shown = true;
            values.limit("width", {});
            host.run(1);

            // Assert
            expect(before).toBe(0);
            expect(host.strokes[1]!.vertices).toBeGreaterThan(0);
        });

        it("shows why a locked value cannot be moved", () => {
            // Arrange
            values.limit("width", { disabled: true, hint: "Only with the steel frame" });
            start();
            controls.add(width);
            hand.move(at(160));
            host.run();

            // Act
            hand.down(at(160));
            hand.drag(at(200));
            hand.up(at(200));
            hand.move(at(160));
            host.run(0.5);

            // Assert
            expect(changes).toEqual([]);
            expect(host.texts()).toContain("ONLY WITH THE STEEL FRAME");
            expect(host.element.style.cursor).toBe("not-allowed");
            expect(host.images.find(({ canvas }) => canvas.texts.includes("ONLY WITH THE STEEL FRAME"))?.shown?.alpha).toBeGreaterThan(0.95);
        });

        it("grows to both sides of its middle when it is centered", () => {
            // Arrange
            start();
            controls.add({ ...width, place: { from: [0, 0, 0], direction: [1, 0, 0], scale: 0.01, centered: true } });
            host.run(0.2);

            // Act
            hand.down(host.screen([-0.8, 0, 0]));
            hand.drag(host.screen([-1, 0, 0]));

            // Assert
            expect(values.get("width")).toBe(200);
        });

        it("moves in steps of five when it points at the viewer", () => {
            // Arrange
            start();
            controls.add({ ...width, place: { from: [0, 0, 0], direction: [0, 0, 1], scale: 0.01 } });
            const place = host.screen([0, 0, 1.6]);
            hand.move(place);
            host.run();

            // Act
            hand.down([place[0] + 19, place[1]]);
            hand.up([place[0] + 19, place[1]]);

            // Assert
            expect(changes.map(({ changes: { width: value }, final }) => [value, final])).toEqual([[165, true]]);
        });
    });

    it("gives back the value whose place the hand goes to, for any camera, rail and dial", () => {
        fc.assert(fc.property(
            fc.record({
                turn: fc.double({ min: -3, max: 3, noNaN: true }), rise: fc.double({ min: -0.9, max: 1.2, noNaN: true }), away: fc.double({ min: 4, max: 12, noNaN: true }), parallel: fc.boolean(),
                x: fc.double({ min: -1, max: 1, noNaN: true }), y: fc.double({ min: -1, max: 1, noNaN: true }), z: fc.double({ min: -1, max: 1, noNaN: true }),
                dial: fc.boolean(), from: fc.integer({ min: 0, max: 100 }), to: fc.integer({ min: 0, max: 100 }),
            }),
            ({ turn, rise, away, parallel, x, y, z, dial, from, to }) => {
                // Arrange
                fc.pre(Math.hypot(x, y, z) > 0.3);
                const scene = new FakeHost();
                const eye: [number, number, number] = [Math.sin(turn) * Math.cos(rise) * away, Math.sin(rise) * away, Math.cos(turn) * Math.cos(rise) * away];
                scene.pose = poseLooking(eye, [0, 0, 0], parallel ? { parallel, span: away } : {});
                const size = Math.hypot(x, y, z);
                const way: [number, number, number] = [x / size, y / size, z / size];
                const { forward } = scene.pose;
                const towards = Math.abs(way[0] * forward[0] + way[1] * forward[1] + way[2] * forward[2]);
                fc.pre(dial ? towards > 0.35 : towards < 0.85);
                const side: [number, number, number] = Math.abs(way[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0];
                const store = new SceneValues({ number: { value: from, min: 0, max: 100, step: 1 } });
                const scoped = new SceneControls(scene, { values: store });
                scoped.add(dial
                    ? { kind: "dial", value: "number", place: { center: [0, 0, 0], axis: way, zero: side, radius: 1, scale: 2 } }
                    : { kind: "rail", value: "number", place: { from: [-way[0], -way[1], -way[2]], direction: way, scale: 0.02 } });
                scene.run(0.1);
                const zero = ((): [number, number, number] => {
                    const along = [way[1] * side[2] - way[2] * side[1], way[2] * side[0] - way[0] * side[2], way[0] * side[1] - way[1] * side[0]];
                    const long = Math.hypot(...along);
                    return [along[0]! / long, along[1]! / long, along[2]! / long];
                })();
                const across: [number, number, number] = [zero[1] * way[2] - zero[2] * way[1], zero[2] * way[0] - zero[0] * way[2], zero[0] * way[1] - zero[1] * way[0]];
                const place = (value: number): [number, number] => {
                    const angle = value * 2 * Math.PI / 180;
                    return scene.screen(dial
                        ? [0, 1, 2].map((axis) => across[axis]! * Math.cos(angle) + zero[axis]! * Math.sin(angle)) as [number, number, number]
                        : [0, 1, 2].map((axis) => way[axis]! * (value * 0.02 - 1)) as [number, number, number]);
                };
                const mouse = new Hand(scene);

                // Act
                mouse.down(place(from));
                mouse.drag(place(to));
                const reached = store.get("number");
                scoped.dispose();

                // Assert
                expect(Math.abs(Number(reached) - to)).toBeLessThanOrEqual(1);
            },
        ), { numRuns: 300 });
    });

    describe("the pointer", () => {
        it("belongs to a control only while it holds one, so the camera keeps every other drag", () => {
            // Arrange
            const heard: string[] = [];
            for (const name of ["pointerdown", "pointermove", "mousedown", "touchstart", "click"]) {
                host.element.addEventListener(name, () => { heard.push(name); });
            }
            start();
            controls.add(width);
            host.run(0.2);

            // Act
            hand.down(at(160));
            host.element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            hand.drag(at(170));
            hand.up(at(170));
            host.element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
            const whileHeld = [...heard];
            hand.down([20, 20]);
            hand.drag([60, 60]);
            hand.up([60, 60]);
            host.element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

            // Assert
            expect(whileHeld).toEqual([]);
            expect(heard).toEqual(["pointerdown", "pointermove", "click"]);
        });

        it("ignores a second finger while the first one holds a control", () => {
            // Arrange
            start();
            controls.add(width);
            host.run(0.2);
            const finger = new Hand(host, "touch", 1);
            const second = new Hand(host, "touch", 2);

            // Act
            finger.down(at(160));
            second.down(at(110));
            second.drag(at(100));
            finger.drag(at(180));
            second.up(at(100));
            finger.up(at(180));

            // Assert
            expect(values.get("width")).toBe(180);
            expect(changes.at(-1)).toMatchObject({ changes: { width: 180 }, final: true });
        });

        it("wakes the control it comes near to, and says so", () => {
            // Arrange
            start();
            controls.add(width);
            host.run(0.2);

            // Act
            hand.move(at(150));
            host.run(0.5);
            const awake = host.texts();
            hand.move([5, 5]);
            host.run(1);

            // Assert
            expect(awake).toEqual(expect.arrayContaining(["160", "cm"]));
            expect(host.texts()).toEqual([]);
            expect(events).toEqual([{ type: "wake", id: "width" }, { type: "wake", id: undefined }]);
        });

        it("wakes a control on touch with a tap and rests it with a tap elsewhere", () => {
            // Arrange
            start();
            controls.add(width);
            host.run(0.2);
            const finger = new Hand(host, "touch");

            // Act
            finger.tap(at(140));
            host.run(0.5);
            const awake = host.texts();
            finger.tap([20, 20]);
            host.run(1);

            // Assert
            expect(awake).toContain("160");
            expect(host.texts()).toEqual([]);
        });
    });

    describe("typing", () => {
        const field = (): HTMLInputElement => document.querySelector("input")!;
        const write = (text: string): void => {
            field().value = text;
            field().dispatchEvent(new Event("input"));
        };

        beforeEach(() => {
            start();
            controls.add(width);
            controls.add({ kind: "rail", value: "height", place: { from: [1.4, -1, 0], direction: [0, 1, 0], scale: 0.01 } });
            hand.move(at(160));
            host.run();
        });

        it("opens with a click on the number and takes the text on Enter", () => {
            // Arrange
            const label = host.images.find(({ canvas, shown }) => shown && canvas.texts.includes("160"))!;
            const place = host.screen(label.shown!.center);

            // Act
            hand.move(place);
            host.run(0.1);
            const cursor = host.element.style.cursor;
            hand.down(place);
            hand.up(place);
            const opened = { focused: document.activeElement === field(), text: field().value, name: field().getAttribute("aria-label"), mode: field().inputMode };
            write("1.8 m");
            press("Enter", field());

            // Assert
            expect(cursor).toBe("text");
            expect(opened).toEqual({ focused: true, text: "160", name: "Width, 100 – 220 cm", mode: "decimal" });
            expect(changes).toMatchObject([{ changes: { width: 180 }, final: true }]);
            expect(field().getAttribute("aria-hidden")).toBe("true");
        });

        it("starts with the first key while a control is awake, and leaves keys alone when an input has the focus", () => {
            // Arrange
            const other = document.createElement("input");
            document.body.append(other);

            // Act
            other.focus();
            press("4", other);
            const whileElsewhere = field();
            other.blur();
            press("1");

            // Assert
            expect(whileElsewhere).toBe(other);
            expect(document.querySelectorAll("input")).toHaveLength(2);
            expect((document.activeElement as HTMLInputElement).value).toBe("1");
        });

        it("keeps to the limits and says which one was met", () => {
            // Act
            controls.type("width");
            write("500");
            host.run(0.1);
            press("Enter", field());
            host.run(0.5);

            // Assert
            expect(values.get("width")).toBe(220);
            expect(host.texts()).toContain("MAX 220 CM");
        });

        it.each([[undefined, "150.37", 150], [0, "150.37", 150.37], [0.25, "150.37", 150.25], [0, "500.5", 220]])("puts a typed number on the steps for typing, which are %s", (typedStep, text, expected) => {
            // Arrange
            values.limit("width", { typedStep });

            // Act
            controls.type("width");
            write(text);
            press("Enter", field());

            // Assert
            expect(values.get("width")).toBe(expected);
        });

        it("keeps to its own steps when it is dragged from a number that was typed between them", () => {
            // Arrange
            values.limit("width", { typedStep: 0 });
            controls.type("width");
            write("150.37");
            press("Enter", field());
            host.run(0.5);

            // Act
            hand.move(at(150.37));
            host.run(0.5);
            hand.down(at(150.37));
            hand.drag(at(170.37));
            hand.up(at(170.37));

            // Assert
            expect(values.get("width")).toBe(170);
        });

        it("takes nothing it cannot read, and nothing on Escape", () => {
            // Act
            controls.type("width");
            write("wide");
            press("Enter", field());
            controls.type("width");
            write("150");
            press("Escape", field());

            // Assert
            expect(changes).toEqual([]);
        });

        it("goes on to the next control with Tab and changes by a step with the arrow keys", () => {
            // Act
            controls.type("width");
            press("ArrowUp", field());
            press("ArrowUp", field(), { shiftKey: true });
            press("Tab", field());

            // Assert
            expect(values.get("width")).toBe(171);
            expect(field().getAttribute("aria-label")).toBe("Height, 60 – 120 cm");
            expect(field().value).toBe("74");
        });

        it.each([["370", 10], ["360", 0], ["-30", 320], ["720", 0], ["358", 0], ["90", 90]])("takes %s for a turn that has no ends as %d", (text, turned) => {
            // Arrange
            values = new SceneValues({ turn: { value: 350, min: 0, max: 360, step: 5, unit: "°" } });
            controls.dispose();
            controls = new SceneControls(host, { values, language: "en" });
            controls.add({ kind: "dial", value: "turn", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 1 } });
            host.run();
            controls.type("turn");

            // Act
            write(text);
            press("Enter", field());
            host.run(0.5);

            // Assert
            expect(values.get("turn")).toBe(turned);
            expect(host.texts().filter((each) => each.startsWith("M"))).toEqual([]);
        });

        it("goes round a turn that has no ends with the arrow keys", () => {
            // Arrange
            values = new SceneValues({ turn: { value: 350, min: 0, max: 360, step: 5, unit: "°" } });
            controls.dispose();
            controls = new SceneControls(host, { values, language: "en" });
            controls.add({ kind: "dial", value: "turn", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 1 } });
            host.run();
            controls.type("turn");

            // Act
            const seen = ["ArrowUp", "ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown"].map((key) => {
                press(key, field());
                return values.get("turn");
            });

            // Assert
            expect(seen).toEqual([355, 0, 5, 0, 355]);
        });

        it("types nothing into a control that is not there", () => {
            // Act & Assert
            expect(controls.type("depth")).toBe(false);
        });
    });

    describe("a control that rests as a dimension", () => {
        it("keeps its number in the middle of its line while nobody uses it, and types there", () => {
            // Arrange
            start({ style: { resting: "dimension" } });
            controls.add(width);
            host.run(1);
            const middle = at(80);

            // Act
            const label = host.images.find(({ canvas, shown }) => shown && canvas.texts.includes("160"));
            hand.move(middle);
            host.run(0.5);
            hand.down(middle);
            hand.up(middle);

            // Assert
            expect(host.screen(label!.shown!.center)[0]).toBeCloseTo(middle[0], 3);
            expect(document.activeElement?.getAttribute("aria-label")).toBe("Width, 100 – 220 cm");
        });

        it("shows the number at the grip while it is dragged, and one number only", () => {
            // Arrange
            start();
            controls.add({ ...width, resting: "dimension" });
            host.run(0.5);

            // Act
            hand.down(at(160));
            hand.drag(at(180));
            host.run(1);
            const held = host.texts();
            hand.up(at(180));
            hand.move([5, 5]);
            host.run(1);

            // Assert
            expect(held.filter((text) => text === "180")).toHaveLength(1);
            expect(host.texts().filter((text) => text === "180")).toHaveLength(1);
        });

        it("opens its line behind the number, and closes it when the number goes to the grip", () => {
            // Arrange
            start({ style: { resting: "dimension" } });
            controls.add({ ...width, place: { from: [-1, -0.5, 0], direction: [1, 0.6, 0], scale: 0.01 } });
            const middle = host.screen([-1 + 0.8 / Math.hypot(1, 0.6), -0.5 + 0.48 / Math.hypot(1, 0.6), 0]);
            const alongLine = (pixels: number): [number, number] => [middle[0] + pixels / Math.hypot(1, 0.6), middle[1] - pixels * 0.6 / Math.hypot(1, 0.6)];
            const strokeAt = (place: [number, number]): boolean => host.strokes[0]!.alphas.some((alpha, index) => {
                const { points } = host.strokes[0]!;
                const [x, y] = host.screen([points[index * 3]!, points[index * 3 + 1]!, points[index * 3 + 2]!]);
                return alpha > 0 && Math.hypot(x - place[0], y - place[1]) < 3;
            });

            // Act
            host.run(1);
            const { width: across } = host.images.find(({ canvas, shown }) => shown && canvas.texts.includes("160"))!;
            const ends = [-1, 1].map((side) => Array.from({ length: 60 }, (_, index) => index).find((pixels) => strokeAt(alongLine(side * pixels))));

            // Assert
            expect(across).toBeGreaterThan(30);
            for (const end of ends) {
                expect(end).toBeGreaterThan(10);
                expect(end).toBeLessThan(across);
            }
        });

        it("shows one of two numbers that would cover each other: the first one, or the one the hand is near", () => {
            // Arrange
            start({ style: { resting: "dimension" } });
            controls.add(width);
            controls.add({ ...width, value: "height", place: { from: [-0.2, -0.37, 0], direction: [0, 1, 0], scale: 0.01 } });
            const numbers = (): string[] => host.texts().filter((text) => ["160", "74"].includes(text));

            // Act
            host.run(1);
            const resting = numbers();
            hand.move(host.screen([-0.2, 0.37, 0]));
            host.run(1);
            const near = numbers();
            hand.move([5, 5]);
            host.run(1);

            // Assert
            expect([resting, near, numbers()]).toEqual([["160"], ["74"], ["160"]]);
        });

        it("stays in sight as a dimension of a product that is only measured", () => {
            // Arrange
            values.limit("width", { disabled: true });
            start({ style: { resting: "dimension" } });
            controls.add({ ...width, place: { from: [0, 0, 0], direction: [1, 0, 0], scale: 0.0001 } });

            // Act
            host.run(1);
            const label = host.images.find(({ canvas, shown }) => shown && canvas.texts.includes("160"))!;

            // Assert
            expect(Math.abs(host.screen(label.shown!.center)[1] - host.screen([0, 0, 0])[1])).toBeGreaterThan(10);
        });
    });

    describe("the scene", () => {
        it.each(["hairline", "line", "beam", "beads"] as const)("is drawn with real numbers only in the look %s, on dark and light", (look) => {
            for (const background of ["#101418", "#f4f4f4"]) {
                // Arrange
                host.background = background;
                start({ style: look });
                const outline = (value: number): [number, number, number][][] => [[[0, 0, 0], [value * 0.01, 0, 0], [value * 0.01, 1, 0]]];
                controls.add({ ...width, marks: [{ value: 120 }, { value: 180, note: "In stock" }], outline, note: () => "+ 20 €" });
                controls.add({ kind: "dial", value: "height", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 0.8 } });
                host.run(0.5);

                // Act
                hand.down(at(160));
                hand.drag(at(170));
                host.run(0.4);

                // Assert
                expect(host.strokes.every(({ finite }) => finite)).toBe(true);
                expect(host.strokes[0]!.vertices).toBeGreaterThan(0);
                hand.up(at(170));
                controls.dispose();
                host = new FakeHost();
                hand = new Hand(host);
                values.set("width", 160);
            }
        });

        it("is drawn more or less see-through where colors are mixed as light, and only what is see-through", () => {
            // Arrange
            start({ reducedMotion: true });
            controls.add(width);
            host.run(1);
            const seen = (): number[] => host.strokes.flatMap(({ alphas }) => alphas);
            const screen = seen();
            const paints = host.images.reduce((sum, image) => sum + image.paints, 0);

            // Act
            host.toned = true;
            host.run(0.1);
            const light = seen();

            // Assert
            expect(light).toHaveLength(screen.length);
            expect(light.filter((alpha, index) => Math.abs(alpha - screen[index]!) > 0.02).length).toBeGreaterThan(0);
            expect(light.map((alpha) => alpha === 0)).toEqual(screen.map((alpha) => alpha === 0));
            hand.move(at(160));
            host.run(1);
            expect(host.images.reduce((sum, image) => sum + image.paints, 0)).toBeGreaterThan(paints);
        });

        it("asks for frames while something moves and stops when all is still", () => {
            // Arrange
            const asked = vi.fn();
            start({ requestRender: asked });
            controls.add(width);
            host.run(10);
            asked.mockClear();

            // Act
            host.run(1);
            const still = asked.mock.calls.length;
            hand.move(at(160));
            host.frames?.(1 / 60);
            const moving = asked.mock.calls.length;
            host.run(5);
            asked.mockClear();
            host.run(1);

            // Assert
            expect(still).toBe(0);
            expect(moving).toBeGreaterThan(1);
            expect(asked).not.toHaveBeenCalled();
        });

        it("is left without a trace of the controls while they are hidden", () => {
            // Arrange
            start({ style: { resting: "dimension" } });
            controls.add(width);
            host.run(1);

            // Act
            controls.setVisible(false);
            host.run(0.1);
            const hidden = { vertices: host.strokes.map(({ vertices }) => vertices), texts: host.texts() };
            hand.down(at(160));
            hand.drag(at(200));
            hand.up(at(200));
            controls.setVisible(true);
            host.run(1);

            // Assert
            expect(hidden).toEqual({ vertices: [0, 0, 0], texts: [] });
            expect(changes).toEqual([]);
            expect(host.texts()).toContain("160");
        });

        it("shows the controls only while the object they belong to is shown, and never when they are hidden", () => {
            // Arrange
            let isShown = true;
            start({ style: { resting: "dimension" }, shownWhile: () => isShown });
            controls.add(width);
            const seen = (): boolean => {
                host.run(1);
                return host.texts().includes("160");
            };
            const before = seen();

            // Act
            isShown = false;
            const withoutObject = [seen(), controls.visible];
            isShown = true;
            const withObject = seen();
            controls.setVisible(false);
            const hidden = seen();

            // Assert
            expect([before, withoutObject, withObject, hidden]).toEqual([true, [false, false], true, false]);
        });

        it("is left as it was after dispose", () => {
            // Arrange
            start({ sound: true });
            controls.add(width);
            hand.move(at(160));
            host.run();
            controls.type("width");

            // Act
            controls.dispose();
            controls.dispose();
            hand.down(at(160));
            hand.drag(at(200));
            press("5");

            // Assert
            expect(host.strokes.every(({ disposed }) => disposed)).toBe(true);
            expect(host.images.every(({ disposed }) => disposed)).toBe(true);
            expect(host.disposed).toBe(true);
            expect(host.frames).toBeUndefined();
            expect(document.querySelector("input")).toBeNull();
            expect(host.element.style.cursor).toBe("");
            expect(changes).toEqual([]);
        });

        it("takes nothing new after dispose, and says why", () => {
            // Arrange
            start();
            controls.dispose();
            const before = [host.strokes.length, host.images.length];

            // Act
            const adding = [(): void => { controls.add(width); }, (): void => { controls.addPart({ id: "wheels", meshes: [] }); }];

            // Assert
            adding.forEach((add) => { expect(add).toThrow("These controls were disposed of."); });
            expect([host.strokes.length, host.images.length]).toEqual(before);
        });
    });

    describe("mistakes", () => {
        beforeEach(() => { start(); });

        it("are named when a control is added", () => {
            // Arrange
            values = new SceneValues({ finish: { value: "oak" } });
            controls.add(width);

            // Act & Assert
            expect(() => controls.add(width)).toThrow("already a control called \"width\"");
            expect(() => controls.add({ ...width, kind: "slider" as "rail", id: "other" })).toThrow("no control of the kind \"slider\"");
            expect(() => new SceneControls(new FakeHost(), { values }).add({ ...width, value: "finish" })).toThrow("changes a number, and the value \"finish\" does not fit that");
        });

        it.each<[string, SceneControlOptions]>([
            ["The scale of a rail", { ...width, place: { from: [0, 0, 0], direction: [1, 0, 0], scale: 0 } }],
            ["The scale of a dial", { kind: "dial", value: "width", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 1, scale: 0 } }],
            ["The radius of a dial", { kind: "dial", value: "width", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 0 } }],
            ["The size of a module", { kind: "repeat", value: "width", place: { from: [0, 0, 0], direction: [1, 0, 0], size: 0 } }],
        ])("are named when it can never be moved: %s", (what, control) => {
            // Act & Assert
            expect(() => controls.add(control)).toThrow(`${what} must not be 0.`);
        });

        it("are named when a style is set", () => {
            // Act & Assert
            expect(() => { controls.setStyle("neon" as "beam"); }).toThrow("no look called \"neon\"");
            expect(() => { controls.setStyle({ accent: "red" }); }).toThrow("\"red\" is not a hex color");
            expect(() => { controls.setStyle({ sound: "boom" as "drift" }); }).toThrow("no set of sounds called \"boom\"");
            expect(controls.style.look).toBe("hairline");
        });

        it.each<[string, object]>([
            ["a look nobody knows", { style: "neon" }],
            ["no values", { values: undefined }],
        ])("that keep the controls from being made leave nothing in the scene: %s", (_, wrong) => {
            // Arrange
            const scene = new FakeHost();
            const listen = vi.spyOn(scene.element, "addEventListener");

            // Act
            const make = (): unknown => new SceneControls(scene, { values, ...wrong });

            // Assert
            expect(make).toThrow();
            expect(scene.disposed).toBe(true);
            expect(scene.strokes.filter(({ disposed }) => !disposed)).toEqual([]);
            expect(listen).not.toHaveBeenCalled();
        });

        it("in a style leave the one before in place, and a look brings its own settings", () => {
            // Act
            controls.setStyle({ look: "beam", accent: "#ff0000" });

            // Assert
            expect(controls.style).toMatchObject({ look: "beam", accent: "#ff0000", glow: 1, playfulness: 1 });
        });
    });
});
