import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leavePage } from "./__test__/bench";
import { cube, FakeHost, Hand, layOut, press, stubCanvas } from "./__test__/fake-host";
import { SceneControls } from "./scene-controls";
import type { SceneControlEvent } from "./scene-controls-types";
import type { SceneRailMeasure, SceneRailOptions, SceneRailPlace } from "./scene-kinds-types";
import { SceneValues } from "./scene-values";

const width: SceneRailOptions = { kind: "rail", value: "width", place: { from: [-1, 0, 0], direction: [1, 0, 0], scale: 0.01 }, update: "live" };
const height: SceneRailOptions = { kind: "rail", value: "height", place: { from: [1.4, -1, 0], direction: [0, 1, 0], scale: 0.01 } };

describe("a hand that is interrupted", () => {
    let host: FakeHost;
    let hand: Hand;
    let changes: [key: string, value: unknown, final: boolean][];
    let events: SceneControlEvent[];
    let values: SceneValues;
    let controls: SceneControls;

    const at = (value: number): [number, number] => host.screen([-1 + value * 0.01, 0, 0]);
    const field = (): HTMLInputElement => host.element.ownerDocument.querySelector("input")!;
    const write = (text: string): void => {
        field().value = text;
        field().dispatchEvent(new Event("input"));
    };
    const start = (options: Partial<ConstructorParameters<typeof SceneControls>[1]> = {}): void => {
        controls = new SceneControls(host, { values, language: "en", ...options });
        controls.listen((event) => { events.push(event); });
        controls.add(width);
        controls.add(height);
        host.run(0.2);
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
        }, ({ changes: made, final }) => { changes.push(...Object.entries(made).map(([key, value]): [string, unknown, boolean] => [key, value, final])); });
    });

    afterEach(() => { leavePage({ controls }); });

    describe("while it drags", () => {
        beforeEach(() => {
            start();
            hand.down(at(160));
            hand.drag(at(190));
        });

        it.each<[string, () => void]>([
            ["Escape is pressed", () => { press("Escape"); }],
            ["the browser takes the pointer away", () => { hand.send("pointercancel", at(190), 0); }],
            ["something else captures the pointer", () => { hand.send("lostpointercapture", at(190), 1); }],
            ["the value is locked", () => { values.limit("width", { disabled: true, hint: "Sold out" }); host.run(0.1); }],
            ["the controls are hidden", () => { controls.setVisible(false); }],
            ["the control is removed", () => { controls.remove("width"); }],
            ["the controls are disposed", () => { controls.dispose(); }],
        ])("goes back to the start, tells so once and lets go when %s", (_, interrupt) => {
            // Act
            interrupt();
            hand.drag(at(200));
            hand.up(at(200));

            // Assert
            expect(changes).toEqual([["width", 190, false], ["width", 160, true]]);
            expect(events.filter(({ type }) => type === "move")).toEqual([190, 160].map((number) => ({ type: "move", id: "width", changes: { width: number } })));
        });

        it("goes back to the start when the application no longer knows the value", () => {
            // Arrange
            const describeValue = values.describe.bind(values);
            vi.spyOn(values, "describe").mockImplementation((key) => (key === "width" ? undefined : describeValue(key)));

            // Act
            values.limit("height", {});
            host.run(0.1);
            hand.drag(at(200));

            // Assert
            expect(changes.at(-1)).toEqual(["width", 160, true]);
        });

        it("says why when the value was locked", () => {
            // Act
            values.limit("width", { disabled: true, hint: "Sold out" });
            host.run(0.5);

            // Assert
            expect(host.texts()).toContain("SOLD OUT");
        });

        it("follows limits that shrink under it", () => {
            // Act
            values.limit("width", { max: 180 });
            host.run(0.1);
            const kept = values.get("width");
            hand.up(at(190));

            // Assert
            expect(kept).toBe(180);
            expect(changes.at(-1)).toEqual(["width", 180, true]);
        });

        it("ends the drag when the button was let go outside of the window", () => {
            // Act
            hand.move(at(195));
            hand.move(at(210));

            // Assert
            expect(changes.at(-1)).toEqual(["width", 190, true]);
        });

        it("says that Escape is taken, until there is nothing left to end", () => {
            // Arrange
            const dragging = controls.takesEscape;

            // Act
            press("Escape");
            const over = controls.takesEscape;
            hand.up(at(190));
            controls.type("width");
            const typing = controls.takesEscape;
            press("Escape", field());

            // Assert
            expect([dragging, over, typing, controls.takesEscape]).toEqual([true, false, true, false]);
        });

        it("keeps the click that follows Escape from the scene, and only that one", () => {
            // Arrange
            const clicked = vi.fn();
            host.element.addEventListener("click", clicked);
            const click = (): void => { host.element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };

            // Act
            press("Escape");
            hand.up(at(190));
            click();
            const first = clicked.mock.calls.length;
            hand.tap([20, 20]);
            click();

            // Assert
            expect([first, clicked.mock.calls.length]).toEqual([0, 1]);
        });
    });

    it("does not lose the final value when the controls are disposed while the model is still rebuilt", async () => {
        // Arrange
        const waiting: (() => void)[] = [];
        values = new SceneValues({ width: { value: 160, min: 100, max: 220, step: 1 }, height: { value: 74 } }, ({ changes: made, final }) => {
            changes.push(...Object.entries(made).map(([key, value]): [string, unknown, boolean] => [key, value, final]));
            return new Promise((resolve) => { waiting.push(resolve); });
        });
        start();
        hand.down(at(160));
        hand.drag(at(180));
        hand.up(at(180));

        // Act
        controls.dispose();
        waiting[0]!();
        await vi.advanceTimersByTimeAsync(0);

        // Assert
        expect(changes).toEqual([["width", 180, false], ["width", 180, true]]);
    });

    it("works on when a listener of the application throws, and leaves the mistake to be reported", () => {
        // Arrange
        start();
        controls.listen(({ type }) => {
            if (type === "move") {
                throw new Error("The price is not known");
            }
        });
        const heard = vi.fn();
        controls.listen(heard);

        // Act
        hand.down(at(160));
        hand.drag(at(180));
        hand.up(at(180));
        const report = (): void => { vi.advanceTimersByTime(0); };

        // Assert
        expect(report).toThrow("The price is not known");
        expect(changes).toEqual([["width", 180, false], ["width", 180, true]]);
        expect(heard).toHaveBeenCalledWith({ type: "move", id: "width", changes: { width: 180 } });
    });

    it("says nothing more of a control that the application removes while it is pressed", () => {
        // Arrange
        controls = new SceneControls(host, { values, language: "en" });
        controls.add({ ...width, place: { from: [0, 0, 0], direction: [0, 0, 1], scale: 0.01 } });
        const [x, y] = host.screen([0, 0, 1.6]);
        hand.move([x, y]);
        host.run();
        controls.listen((event) => {
            events.push(event);
            if (event.type === "move") {
                controls.remove("width");
            }
        });

        // Act
        hand.down([x + 19, y]);
        hand.up([x + 19, y]);
        host.run(0.2);

        // Assert
        expect(events).toEqual([{ type: "move", id: "width", changes: { width: 165 } }, { type: "wake", id: undefined }]);
    });

    it("gives up a press when the application hides the controls because of it", () => {
        // Arrange
        controls = new SceneControls(host, { values, language: "en" });
        controls.add({ ...width, place: { from: [0, 0, 0], direction: [0, 0, 1], scale: 0.01 } });
        const [x, y] = host.screen([0, 0, 1.6]);
        hand.move([x, y]);
        host.run();
        controls.listen(({ type }) => {
            if (type === "move") {
                controls.setVisible(false);
            }
        });

        // Act
        hand.down([x + 19, y]);

        // Assert
        expect([controls.visible, controls.takesPointer, controls.takesEscape]).toEqual([false, false, false]);
        expect(changes).toEqual([["width", 165, true]]);
    });

    it("asks for no more pictures once it is disposed of", () => {
        // Arrange
        const asked = vi.fn();
        values = new SceneValues({ width: { value: 160, min: 100, max: 220 }, height: { value: 74 } }, ({ final }) => {
            if (final) {
                controls.dispose();
                asked.mockClear();
            }
        });
        start({ requestRender: asked });

        // Act
        hand.move(at(160));
        host.run(0.3);
        hand.down(at(160));
        hand.drag(at(190));
        hand.up(at(190));

        // Assert
        expect(values.get("width")).toBe(190);
        expect(asked).not.toHaveBeenCalled();
    });

    it("removes no other control when the application removes it twice at once", () => {
        // Arrange
        start();
        hand.move(at(160));
        host.run(0.3);
        controls.listen(({ type }) => {
            if (type === "wake") {
                controls.remove("width");
            }
        });

        // Act
        controls.remove("width");
        host.run(0.3);

        // Assert
        expect(controls.type("width")).toBe(false);
        expect(controls.type("height")).toBe(true);
    });

    it("leaves the scene alone with the right button and once the mouse has left", () => {
        // Arrange
        start();
        const right = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientX: at(160)[0] + 10, clientY: at(160)[1] + 20, buttons: 2, button: 2 });
        Object.defineProperties(right, { pointerId: { value: 1 }, pointerType: { value: "mouse" } });

        // Act
        host.element.dispatchEvent(right);
        hand.drag(at(190));
        hand.up(at(190));
        hand.move(at(160));
        host.run(0.5);
        const awake = host.texts();
        hand.send("pointerleave", [-5, 300], 0);
        host.run(1);

        // Assert
        expect(changes).toEqual([]);
        expect(awake).toContain("160");
        expect(host.texts()).toEqual([]);
    });

    describe("while it types", () => {
        beforeEach(() => {
            start();
            controls.type("width");
        });

        it("changes nothing when a field is opened and closed again, however the value is written", () => {
            // Arrange
            values.set("width", 160.004);
            host.run(0.1);
            changes.length = 0;

            // Act
            for (const key of ["Enter", "Tab", "Escape"]) {
                controls.type("width");
                press(key, field());
            }

            // Assert
            expect(changes).toEqual([]);
        });

        it("goes by the limits of now, and not by those of when the field was opened", () => {
            // Act
            values.limit("width", { max: 180 });
            write("200");
            press("Enter", field());

            // Assert
            expect(values.get("width")).toBe(180);
        });

        it("takes no text for a value that was locked a moment before", () => {
            // Act
            values.limit("width", { disabled: true, hint: "Sold out" });
            write("200");
            press("Enter", field());
            host.run(0.5);

            // Assert
            expect(changes).toEqual([]);
            expect(host.texts()).toContain("SOLD OUT");
        });

        it.each<[string, () => void]>([
            ["locked", () => { values.limit("width", { disabled: true }); }],
            ["hidden", () => { controls.setVisible(false); }],
            ["removed", () => { controls.remove("width"); }],
        ])("closes the field without a change when the control is %s", (_, interrupt) => {
            // Act
            write("200");
            interrupt();
            host.run(0.1);

            // Assert
            expect(changes).toEqual([]);
            expect(document.activeElement).not.toBe(field());
        });

        it("goes back to the start with Escape after the arrow keys", () => {
            // Act
            press("ArrowUp", field());
            press("ArrowUp", field());
            press("Escape", field());

            // Assert
            expect(changes).toEqual([["width", 161, true], ["width", 162, true], ["width", 160, true]]);
        });

        it("moves by a hundredth of the range with the arrow keys where there are no steps", () => {
            // Arrange
            values.limit("width", { step: 0, min: 100, max: 300 });

            // Act
            press("ArrowDown", field());

            // Assert
            expect(values.get("width")).toBe(158);
        });

        it("stays open while another window has the focus, and takes the text when the page moves on", () => {
            // Act
            write("170");
            vi.spyOn(document, "hasFocus").mockReturnValue(false);
            field().dispatchEvent(new FocusEvent("blur"));
            const away = [...changes];
            vi.spyOn(document, "hasFocus").mockReturnValue(true);
            field().dispatchEvent(new FocusEvent("blur"));

            // Assert
            expect(away).toEqual([]);
            expect(changes).toEqual([["width", 170, true]]);
        });

        it("goes past a locked control with Tab, in both directions", () => {
            // Arrange
            controls.add({ ...width, id: "locked", value: "height" });
            press("Escape", field());
            values.limit("height", { disabled: true });
            host.run(0.1);
            controls.type("width");
            const names = (): string | null => document.activeElement!.getAttribute("aria-label");

            // Act
            press("Tab", field());
            const forwards = names();
            press("Tab", field(), { shiftKey: true });

            // Assert
            expect([forwards, names()]).toEqual(["Width, 100 – 220 cm", "Width, 100 – 220 cm"]);
        });

        it("tells a screen reader that the number is outside of the limits, and that the field is gone only after it has left", () => {
            // Arrange
            const said = (): string | null => field().getAttribute("aria-invalid");
            controls.type("width");
            const hidden: (string | null)[] = [];
            field().addEventListener("blur", () => { hidden.push(field().getAttribute("aria-hidden")); });

            // Act
            const opened = said();
            write("500");
            const outside = said();
            write("180");
            const inside = said();
            press("Enter", field());

            // Assert
            expect([opened, outside, inside]).toEqual(["false", "true", "false"]);
            expect([...hidden, field().getAttribute("aria-hidden")]).toEqual(["false", "true"]);
        });

        it("gives the focus back to what had it", () => {
            // Arrange
            press("Escape", field());
            const slider = document.createElement("input");
            slider.type = "range";
            document.body.append(slider);
            slider.focus();

            // Act
            controls.type("width");
            const during = document.activeElement;
            press("Enter", field());

            // Assert
            expect(during).not.toBe(slider);
            expect(document.activeElement).toBe(slider);
        });

        it("leaves the focus with what was clicked while the field was open", () => {
            // Arrange
            press("Escape", field());
            const [button, other] = [document.createElement("button"), document.createElement("input")];
            document.body.append(button, other);
            button.focus();
            controls.type("width");
            const pulledBack = vi.spyOn(button, "focus");
            write("170");

            // Act
            other.focus();

            // Assert
            expect(pulledBack).not.toHaveBeenCalled();
            expect(document.activeElement).toBe(other);
            expect(changes).toEqual([["width", 170, true]]);
        });
    });

    it("opens no field for a control that is locked, and none while the controls are hidden", () => {
        // Arrange
        start();
        values.limit("width", { disabled: true });
        host.run(0.1);

        // Act
        const locked = controls.type("width");
        controls.setVisible(false);
        const hidden = controls.type("height");

        // Assert
        expect([locked, hidden]).toEqual([false, false]);
        expect(document.querySelector("input")).toBeNull();
    });

    it("is let through while text is composed or the page has used the key", () => {
        // Arrange
        start();
        hand.move(at(160));
        host.run(0.1);
        const used = (event: KeyboardEvent): void => { event.preventDefault(); };

        // Act
        press("1", document.body, { isComposing: true });
        document.body.addEventListener("keydown", used);
        press("1");
        document.body.removeEventListener("keydown", used);

        // Assert
        expect(document.querySelector("input")).toBeNull();
    });

    it("takes the focus from an input of the page, so that the next digits go to the control it pressed", () => {
        // Arrange
        start();
        const slider = document.createElement("input");
        slider.type = "range";
        slider.addEventListener("focus", () => { controls.highlight("height"); });
        slider.addEventListener("blur", () => { controls.highlight(undefined); });
        document.body.append(slider);
        slider.focus();
        host.run(0.2);

        // Act
        hand.down(at(160));
        const left = document.activeElement;
        hand.up(at(160));
        host.run(0.1);
        press("1");

        // Assert
        expect(left).toBe(document.body);
        expect(document.activeElement?.getAttribute("aria-label")).toContain("Width");
    });

    it("takes the focus from an input in the shadow of the page", () => {
        // Arrange
        start();
        const shadow = document.body.appendChild(document.createElement("div")).attachShadow({ mode: "open" });
        const inside = shadow.appendChild(document.createElement("input"));
        inside.focus();

        // Act
        hand.down(at(160));

        // Assert
        expect(shadow.activeElement).toBeNull();
    });

    it.each<[string, (around: HTMLElement) => ParentNode]>([
        ["holds the scene", (around) => around],
        ["holds the scene in its shadow", (around) => around.attachShadow({ mode: "open" })],
    ])("leaves the focus to an element that %s", (_, roomOf) => {
        // Arrange
        const around = document.body.appendChild(document.createElement("div"));
        around.tabIndex = 0;
        roomOf(around).append(host.element);
        start();
        around.focus();

        // Act
        hand.down(at(160));

        // Assert
        expect(document.activeElement).toBe(around);
    });

    it("disturbs only the one of two scenes on a page that it works in", () => {
        // Arrange
        start();
        const other = new FakeHost();
        const second = new SceneControls(other, { values });
        second.addPart({ id: "body", meshes: ["body"] });
        other.run(0.1);
        second.open("body");
        hand.down(at(160));
        hand.drag(at(190));

        // Act
        press("Escape");
        const first = second.openPart;
        press("Escape");
        const then = second.openPart;
        second.dispose();

        // Assert
        expect(changes.at(-1)).toEqual(["width", 160, true]);
        expect([first, then]).toEqual(["body", undefined]);
    });

    it("finds its grip on a canvas that has a border and is shown at another size", () => {
        // Arrange
        layOut(host.element, { width: 800, height: 600, border: 4 }, { left: 30, top: 50, scale: 0.5 });
        start();
        const seen = (value: number): [number, number] => {
            const [x, y] = at(value);
            return [30 + (x + 4) * 0.5 - 10, 50 + (y + 4) * 0.5 - 20];
        };

        // Act
        hand.down(seen(160));
        hand.drag(seen(180));
        hand.up(seen(180));
        hand.move(seen(180));
        host.run(0.5);
        controls.type("width");
        host.run(0.1);
        const [, left, top] = /translate\((-?\d+)px, (-?\d+)px\)/.exec(field().style.transform)!;

        // Assert
        expect(values.get("width")).toBe(180);
        expect(Math.abs(Number(left) + 35 - (seen(180)[0] + 10))).toBeLessThan(40);
        expect(Math.abs(Number(top) + 15 - (seen(180)[1] + 20))).toBeLessThan(40);
    });

    describe("by a place that has no direction", () => {
        const good: SceneRailMeasure = { from: [-1, -0.5, 0], direction: [1, 0, 0], scale: 0.01 };

        it.each<[string, SceneRailPlace]>([
            ["direction", { start: [-1, -0.5, 0], end: [-1, -0.5, 0] }],
            ["scale", { ...good, scale: 0 }],
        ])("or no %s for a while sees the control go for that frame and come back", (_, bad) => {
            // Arrange
            start();
            let now: SceneRailPlace = good;
            values = new SceneValues({ depth: { value: 50 } });
            controls.dispose();
            controls = new SceneControls(host, { values });
            controls.add({ kind: "rail", value: "depth", place: () => now });
            const [before, during, after] = [good, bad, good].map((each) => {
                now = each;

                // Act
                host.run(0.5);
                return host.strokes.at(-2)!.vertices;
            });

            // Assert
            expect(before).toBeGreaterThan(0);
            expect(during).toBe(0);
            expect(after).toBeGreaterThan(0);
        });

        it("is told so at once when the place never changes", () => {
            // Arrange
            start();

            // Act & Assert
            expect(() => controls.add({ ...width, id: "flat", place: { from: [0, 0, 0], direction: [0, 0, 0] } })).toThrow("The direction of a rail has no direction");
        });
    });

    it("keeps the style it had when a new one has a mistake", () => {
        // Arrange
        start();
        controls.highlight("width");
        host.run(2);
        const paints = (): number => host.images.reduce((sum, image) => sum + image.paints, 0);
        const before = paints();

        // Act
        expect(() => { controls.setStyle({ accent: "#ff0000", sound: "boom" as "drift" }); }).toThrow("no set of sounds");
        host.run(0.5);
        const after = paints();
        controls.setStyle({ accent: "#ff0000" });
        host.run(0.5);

        // Assert
        expect(after).toBe(before);
        expect(paints()).toBeGreaterThan(after);
    });

    it("can be told about a control by the page, on a background the page names", () => {
        // Arrange
        start();
        const awake = (): boolean => host.texts().includes("160");

        // Act
        controls.highlight("width");
        host.run(0.5);
        const lit = awake();
        controls.highlight(undefined);
        host.run(1);
        const rested = awake();
        controls.highlight("width");
        host.run(1);
        const paints = host.images.reduce((sum, image) => sum + image.paints, 0);
        controls.setBackdrop("light");
        host.run(0.2);

        // Assert
        expect([lit, rested]).toEqual([true, false]);
        expect(host.images.reduce((sum, image) => sum + image.paints, 0)).toBeGreaterThan(paints);
    });

    it("can have its sounds switched on and off", () => {
        // Arrange
        start();
        const { sound } = controls;

        // Act
        controls.setSound(true);
        const on = controls.sound;
        controls.setSound(false);

        // Assert
        expect([sound, on, controls.sound]).toEqual([false, true, false]);
    });

    it("lets go of a part that was lit when a finger takes over from the mouse", () => {
        // Arrange
        host.scene = [cube("body", [0, 1, 0], 0.3)];
        start();
        controls.addPart({ id: "body", meshes: ["body"] });
        hand.move(host.screen([0, 1, 0.3]));
        host.run(1);
        const lit = [...host.lit.keys()];

        // Act
        new Hand(host, "touch", 5).tap([20, 20]);
        host.run(1);

        // Assert
        expect(lit).toEqual(["body"]);
        expect(host.lit.size).toBe(0);
    });
});
