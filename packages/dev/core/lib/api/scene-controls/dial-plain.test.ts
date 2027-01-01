import type { Base } from "@bitbybit-dev/base";
import { polar2, scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bench, leavePage, readyPage } from "./__test__/bench";
import { poseLooking } from "./__test__/fake-host";
import type { SceneControlLook } from "./scene-controls-types";
import type { SceneDialOptions } from "./scene-kinds-types";
import type { SceneValueInfo } from "./scene-values-types";

const TURN = Math.PI / 180;
const FREE: SceneValueInfo = { value: 60, min: -180, max: 180, step: 1 };
const LIMITED: SceneValueInfo = { value: 60, min: -37.5, max: 100, step: 1 };

const onDial = (value: number): Base.Point3 => [...polar2(1, value * TURN), 0];

describe("a plain dial", () => {
    let bench: Bench;

    const start = (info: SceneValueInfo, more: Partial<SceneDialOptions> = {}, eye: Base.Point3 = [0, 0, 6], look: SceneControlLook = "hairline"): void => {
        bench = new Bench({ turn: info }, { style: { look } });
        bench.host.pose = poseLooking(eye, [0, 0, 0]);
        bench.controls.add({ kind: "dial", value: "turn", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 1 }, update: "live", plain: true, ...more });
        bench.host.run(0.5);
    };
    const turnNow = (): number => bench.values.get("turn") as number;
    const at = (value: number, away: number = 1): [number, number] => bench.host.screen(scale3(onDial(value), away));
    const hold = (value: number = turnNow()): void => {
        bench.hand.move(at(value));
        bench.host.run(0.6);
        bench.hand.down(at(value));
        bench.host.run(0.6);
    };
    const turnTo = (value: number, away: number = 1): void => {
        const from = turnNow();
        Array.from({ length: 18 }, (_, step) => at(from + (value - from) * (step + 1) / 18, away)).forEach((place) => {
            bench.hand.drag(place);
            bench.host.run(0.02);
        });
    };

    beforeEach(() => { readyPage(); });

    afterEach(() => { leavePage(bench); });

    it.each([true, false])("has one color all the way round when it is plain, and two when it fills up to its number: plain %s", (plain) => {
        // Arrange
        start(FREE, { plain });

        // Act
        hold();

        // Assert
        const looks = new Set([-150, -100, -20, 20, 110, 160].map((value) => bench.host.inksNear(at(value), 8).join()));
        expect(looks.size === 1).toBe(plain);
    });

    it("has ticks of the color of its ring, there on all sides from the moment it opens", () => {
        // Arrange
        start(FREE);
        const colorsAt = (value: number): string[] => [...new Set(bench.host.inksNear(at(value), 8).map((ink) => ink.slice(0, ink.lastIndexOf(" "))))];

        // Act
        bench.hand.move(at(60));
        bench.host.run(0.05);
        const [passed, coming] = [bench.host.inksNear(at(20), 8), bench.host.inksNear(at(110), 8)];
        hold();

        // Assert
        expect(coming).toEqual(passed);
        expect([colorsAt(20), colorsAt(110)].map((colors) => colors.length)).toEqual([2, 2]);
    });

    it("has its long ticks at the quarter turns, counted from its zero", () => {
        // Arrange
        start({ ...FREE, min: -137, max: 160, value: 20 });
        hold();

        // Act
        const reached = [0, 90, -90, 10, 50, 100].map((value) => bench.host.seenNear(at(value, 1 + 6 / 119), 1) > 0);

        // Assert
        expect(reached).toEqual([true, true, true, false, false, false]);
    });

    it.each([["as large as usual", 6], ["small", 23]])("has the same long ticks on a ring that is %s, whatever its limits are", (_, away) => {
        // Arrange
        start(LIMITED, {}, [0, 0, away]);
        hold();
        const pixels = bench.host.screen([1, 0, 0])[0] - 400;

        // Act
        const reached = [0, 90, 45, -30].map((value) => bench.host.seenNear(at(value, 1 + 6.5 / pixels), 1) > 0);

        // Assert
        expect(reached).toEqual([true, true, false, false]);
    });

    it("has its ticks where it can stop when its steps are wide apart", () => {
        // Arrange
        start({ ...FREE, step: 15 });
        hold();
        const pixels = bench.host.screen([1, 0, 0])[0] - 400;

        // Act
        const reached = [15, 30, 5, 10, 20].map((value) => bench.host.seenNear(at(value, 1 + 3 / pixels), 1) > 0);

        // Assert
        expect(reached).toEqual([true, true, false, false, false]);
    });

    it("keeps its ticks while it turns, seen aslant", () => {
        // Arrange
        start({ ...FREE, value: 0 }, {}, [0, -19.8, 6.6]);
        hold();
        const drawn = (): number[] => bench.host.strokes.map(({ vertices }) => vertices);
        const before = drawn();

        // Act
        turnTo(90);
        bench.host.run(1);

        // Assert
        expect(turnNow()).toBe(90);
        expect(drawn()).toEqual(before);
    });

    it.each([270, 360, 1080])("is one ring where it may turn %d degrees to each side", (most) => {
        // Arrange
        const drawn = (info: SceneValueInfo): number[] => {
            start(info);
            hold();
            return bench.host.strokes.map(({ vertices }) => vertices);
        };
        const once = drawn(FREE);
        leavePage(bench);
        readyPage();

        // Act
        const more = drawn({ ...FREE, min: -most, max: most });

        // Assert
        expect(more).toEqual(once);
        expect([1, 2, 5].map((corner) => bench.host.seenNear(at(corner * 360 / 56), 2.5) > 0)).toEqual([true, true, true]);
    });

    it.each<[SceneControlLook]>([["hairline"], ["line"], ["beam"], ["beads"]])("never swings past its end, in the look of %s too", (look) => {
        // Arrange
        start(LIMITED, { marks: [{ value: 100 }] }, [0, 0, 6], look);
        hold();

        // Act
        bench.hand.drag(at(100));
        const across = Array.from({ length: 60 }, () => {
            bench.host.run(0.01);
            return bench.host.label("100.0")?.center[0] ?? 1;
        });

        // Assert
        expect(turnNow()).toBe(100);
        expect(Math.min(...across)).toBeGreaterThanOrEqual(onDial(100)[0] - 1e-6);
    });

    it.each([1, 2.2, 4])("follows the hand both ways alike, %d times as far away as the ring", (away) => {
        // Arrange
        start({ ...FREE, value: 40, step: 0.1 }, {}, [0, 0, 12]);
        hold();

        // Act
        const reached = [50, 58, 50].map((value) => {
            turnTo(value, away);
            return turnNow();
        });

        // Assert
        [50, 58, 50].forEach((value, index) => { expect(Math.abs(reached[index]! - value)).toBeLessThan(0.21); });
    });

    it("turns by the direction of the hand, from far away as from near", () => {
        // Arrange
        start(FREE);
        hold();

        // Act
        bench.hand.drag(at(60, 2.2));
        turnTo(130, 2.2);

        // Assert
        expect(Math.abs(turnNow() - 130)).toBeLessThanOrEqual(1);
    });

    it("looks at its end as it does anywhere, and stays there when the hand goes on", () => {
        // Arrange
        start(LIMITED, { marks: [{ value: 100 }] });
        hold();
        turnTo(80);
        const looks = (): unknown[] => [bench.host.strokes.map(({ vertices }) => vertices), bench.host.label(turnNow().toFixed(1))?.up.map((size) => size.toFixed(6))];
        const before = looks();

        // Act
        turnTo(100);
        const reached = looks();
        turnTo(125);

        // Assert
        expect([reached, looks()]).toEqual([before, before]);
        expect(bench.host.label("100.0")?.center[0]).toBeCloseTo(onDial(100)[0], 3);
    });

    it.each([[0.1, 0], [2.6, 2.5], [99.9, 100], [99.6, 99.5]])("takes the number nearest to %d, a mark or a step alike", (reached, value) => {
        // Arrange
        start(LIMITED, { marks: [{ value: 0 }, { value: 100 }] });
        hold();

        // Act
        turnTo(reached);

        // Assert
        expect(turnNow()).toBe(value);
    });

    it("rests as the size of its angle, and takes its number to the grip when a hand comes near", () => {
        // Arrange
        start(FREE, { resting: "dimension" });
        const resting = bench.host.label("60")?.center;

        // Act
        bench.hand.move(at(60));
        bench.host.run(1);

        // Assert
        expect([resting?.[0], bench.host.label("60")?.center[0]].map((across) => across?.toFixed(5))).toEqual([30, 60].map((value) => onDial(value)[0].toFixed(5)));
        expect(bench.host.texts().filter((text) => text === "60")).toHaveLength(1);
        expect(bench.host.inksNear(at(20), 8)).toEqual(bench.host.inksNear(at(-150), 8));
    });

    it("leaves the place of its resting number to a neighbor once it has taken the number to its grip", () => {
        // Arrange
        bench = new Bench({ turn: { ...FREE, value: 90 }, next: { ...FREE, value: 91 } });
        bench.host.pose = poseLooking([0, 0, 6], [0, 0, 0]);
        [["turn", 1] as const, ["next", 1.12] as const].forEach(([value, radius]) => {
            bench.controls.add({ kind: "dial", value, place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius }, update: "live", plain: true, resting: "dimension" });
        });
        bench.host.run(0.6);
        const before = bench.host.texts();

        // Act
        bench.hand.move(at(90));
        bench.host.run(1);

        // Assert
        expect(before).toEqual(["90"]);
        expect(bench.host.texts().sort()).toEqual(["90", "91"]);
    });

    it("is typed at its grip", () => {
        // Arrange
        start(FREE, { resting: "dimension" });
        hold();
        bench.hand.up(at(60));
        bench.host.run(1);

        // Act
        bench.controls.type("turn");
        bench.host.run(0.5);

        // Assert
        const entry = bench.host.images.find(({ canvas, shown }) => shown && canvas.texts.includes("60"))?.shown;
        expect(entry?.center[0]).toBeCloseTo(onDial(60)[0], 5);
    });
});

describe("a plain rail", () => {
    let bench: Bench;

    beforeEach(() => { readyPage(); });

    afterEach(() => { leavePage(bench); });

    it.each([true, false])("has one color from end to end when it is plain, and two when it fills up to its number: plain %s", (plain) => {
        // Arrange
        bench = new Bench({ slide: { value: 0, min: -1, max: 1, step: 0.01 } });
        bench.host.pose = poseLooking([0, 0, 6], [0, 0, 0]);
        bench.controls.add({ kind: "rail", value: "slide", place: { from: [0, 0, 0], direction: [1, 0, 0] }, update: "live", plain });
        bench.host.run(0.5);

        // Act
        bench.hand.move(bench.host.screen([0, 0, 0]));
        bench.host.run(1);

        // Assert
        const looks = new Set([-1, 1].map((value) => bench.host.inksNear(bench.host.screen([value, 0, 0]), 14).join()));
        expect(looks.size === 1).toBe(plain);
    });
});

describe("a dial with a radius in pixels", () => {
    let bench: Bench;

    beforeEach(() => { readyPage(); });

    afterEach(() => { leavePage(bench); });

    it.each([3, 30])("is as large on the screen, and turns alike, %d away", (distance) => {
        // Arrange
        bench = new Bench({ turn: FREE });
        bench.host.pose = poseLooking([0, 0, distance], [0, 0, 0]);
        bench.controls.add({ kind: "dial", value: "turn", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 60, inPixels: true }, update: "live", plain: true });
        const at = (value: number): [number, number] => {
            const [across, along] = polar2(60, value * TURN);
            return [400 + across, 300 - along];
        };
        bench.host.run(0.5);

        // Act
        bench.hand.move(at(60));
        bench.host.run(0.6);
        bench.hand.down(at(60));
        bench.sweep(at(60), at(75));
        bench.sweep(at(75), at(90));

        // Assert
        expect(bench.values.get("turn")).toBe(90);
        expect(bench.host.inksNear(at(-90), 1.5)).not.toHaveLength(0);
    });

    it.each([false, true])("keeps its size when the camera goes away, in parallel %s", (parallel) => {
        // Arrange
        bench = new Bench({ turn: FREE });
        bench.host.pose = poseLooking([0, 0, 3], [0, 0, 0], { parallel, span: 1 });
        bench.controls.add({ kind: "dial", value: "turn", place: { center: [0, 0, 0], axis: [0, 0, 1], zero: [1, 0, 0], radius: 60, inPixels: true }, update: "live", plain: true });
        bench.host.run(0.5);
        bench.hand.move([430, 300 - 60 * Math.sin(60 * TURN)]);
        bench.host.run(0.6);

        // Act
        bench.host.pose = poseLooking([0, 0, 30], [0, 0, 0], { parallel, span: 8 });
        bench.host.run(1 / 60);

        // Assert
        const reached = [48, 60, 90].map((pixels) => bench.host.inksNear([400 - pixels, 300], 1.5).length > 0);
        expect(reached).toEqual([false, true, false]);
    });
});
