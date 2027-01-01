import type { Base } from "@bitbybit-dev/base";
import { Clock, LiveResult } from "@bitbybit-dev/base";
import { describe, expect, it, vi } from "vitest";
import { SIX_AXIS_ARM, TWO_LINKS } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { base } from "../../kinematics/geometry";
import type { Simulation } from "../inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, motion } = new SimulationService();

const distance = (startPoint: Base.Point3, endPoint: Base.Point3): number => base.point.distance({ startPoint, endPoint });

const originOf = ({ pose }: Simulation.LiveMechanism, connector: string): Base.Point3 => pose.connectors.find(({ name }) => name === connector)!.frame.origin;

const mostChanged = (poses: readonly (readonly number[])[]): number =>
    Math.max(...poses.slice(1).map((values, at) => Math.max(...values.map((value, joint) => Math.abs(value - poses[at]![joint]!)))));

const playedPoses = (played: Simulation.LiveMechanism, frames: number, milliseconds: number): number[][] => {
    const poses = [played.values];
    played.clock!.play();
    for (let frame = 0; frame < frames; frame++) {
        played.clock!.advance(milliseconds);
        poses.push(played.values);
    }
    return poses;
};

describe("a live mechanism that plays a motion", () => {
    const swing = motion.create({ values: [[0, 0], [60, -40]], seconds: 2 });

    it("should follow its motion by the clock", () => {
        // Arrange
        const clock = new Clock({ seconds: 2 });
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock });
        const start = played.values;
        clock.play();

        // Act
        clock.advance(500);

        // Assert
        expect({ start, now: played.values, clock: played.clock, message: played.message }).toEqual({ start: [0, 0], now: [15, -10], clock, message: "" });
    });

    it("should stay the same in a recipe while its clock runs, since it follows the clock by itself", () => {
        // Arrange
        const clock = new Clock({ seconds: 2 });
        const recipe = new LiveResult(() => motion.live({ mechanism: TWO_LINKS, motion: swing, clock }));
        recipe.subscribe(() => undefined);
        const before = recipe.value;
        clock.play();

        // Act
        clock.advance(500);

        // Assert
        expect(recipe.value).toBe(before);
        expect(before.values).toEqual([15, -10]);
    });

    it("should stand at the start of its motion without a clock", () => {
        // Act
        const still = motion.live({ mechanism: TWO_LINKS, motion: motion.create({ values: [[20, 30], [60, -40]], seconds: 2 }) });

        // Assert
        expect([still.values, still.clock]).toEqual([[20, 30], undefined]);
    });

    it("should be pulled from the moment it is let go somewhere until it is back at its motion", () => {
        // Arrange
        const clock = new Clock({ seconds: 2 });
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock });
        const pulled = [played.pulled];
        const note = (): void => { pulled.push(played.pulled); };

        // Act
        played.preview({ "elbow.angle": 90 });
        note();
        played.cancel();
        note();
        played.commit({ "elbow.angle": 90 });
        note();
        clock.play();
        clock.advance(100);
        note();
        clock.advance(900);
        note();

        // Assert
        expect(pulled).toEqual([false, false, false, true, true, false]);
    });

    it("should start where its motion is at the clock's time", () => {
        // Arrange
        const clock = new Clock({ seconds: 4 });
        clock.seek(1);

        // Act
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock });

        // Assert
        expect(played.values).toEqual([30, -20]);
    });

    it.each<[string, (played: Simulation.LiveMechanism) => void]>([
        ["it was pulled", played => played.commit({ "elbow.angle": 90 })],
        ["it was stood somewhere", played => played.standAt([0, 90])],
        ["it is still held", played => played.preview({ "elbow.angle": 90 })],
    ])("should go back to where its motion has it by then, after %s", (_after, pull) => {
        // Arrange
        const clock = new Clock({ seconds: 2, playing: true });
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock });
        clock.advance(500);
        pull(played);
        const changed = vi.fn();
        played.subscribe(changed);

        // Act
        played.goBack();
        const back = [played.values, played.pulled, changed.mock.calls.length];
        clock.play();
        clock.advance(500);

        // Assert
        expect({ back, later: played.values }).toEqual({ back: [[15, -10], false, 1], later: [30, -20] });
    });

    it("should play several by one clock and stop them all when one is pulled", () => {
        // Arrange
        const clock = new Clock({ seconds: 2, loops: true });
        const [first, second] = [motion.live({ mechanism: TWO_LINKS, motion: swing, clock }), motion.live({ mechanism: TWO_LINKS, motion: swing, clock })];
        clock.play();
        clock.advance(1000);

        // Act
        first.preview({ "elbow.angle": 90 });
        const during = [first.values[1], second.values[1], clock.isPlaying];
        clock.advance(500);

        // Assert
        expect(during).toEqual([expect.closeTo(90, 6), -20, false]);
        expect(first.values[1]).toBeCloseTo(90, 6);
    });

    it("should have everything worked out from it follow the clock and the hand", () => {
        // Arrange
        const clock = new Clock({ seconds: 2, playing: true });
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock });
        const elbow = new LiveResult(() => played.value.values[1]);
        const written = new LiveResult(() => [played.describe("elbow.angle")!.value, played.message, played.reached]);
        const start = [elbow.value, written.value];

        // Act
        clock.advance(1000);
        const playing = [elbow.value, written.value];
        played.commit({ "elbow.angle": 30 });

        // Assert
        expect({ start, playing, pulled: [elbow.value, written.value] }).toEqual({
            start: [0, [0, "Every loop is closed and every limit kept.", true]],
            playing: [-20, [-20, "", true]],
            pulled: [expect.closeTo(30, 6), [expect.closeTo(30, 6), "The target is met.", true]],
        });
    });

    it("should go back to its motion at once when the clock jumps after a pull", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.commit({ "elbow.angle": 90 });
        const pulled = played.values[1];

        // Act
        played.clock!.seek(1);

        // Assert
        expect([pulled, played.values]).toEqual([expect.closeTo(90, 6), [30, -20]]);
    });

    it.each<[string, (played: Simulation.LiveMechanism) => void]>([
        ["it was pulled", played => played.commit({ "elbow.angle": 90 })],
        ["it was stood", played => played.standAt([0, 90])],
    ])("should glide back to its motion when it is played from where %s", (_, leave) => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        leave(played);
        const elbow = [played.values[1]!];
        played.clock!.play();
        elbow.push(played.values[1]!);

        // Act
        for (let frame = 0; frame < 60; frame++) {
            played.clock!.advance(10);
            elbow.push(played.values[1]!);
        }

        // Assert
        const steps = elbow.slice(1).map((angle, at) => Math.abs(angle - elbow[at]!));
        expect(elbow[1]).toBeCloseTo(90, 6);
        expect(Math.max(...steps)).toBeLessThan(4);
        expect(elbow.at(-1)).toBeCloseTo(-12, 9);
        expect([played.message, played.reached]).toEqual(["", true]);
    });

    it("should glide from the values it was started at, wherever the clock stands", () => {
        // Arrange
        const clock = new Clock({ seconds: 2 });
        clock.seek(1);
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock, values: [0, 90] });
        clock.play();

        // Act
        clock.advance(250);

        // Assert
        expect(played.values[1]).toBeCloseTo((90 - 25) / 2, 6);
    });

    it("should wait on its way back while the clock is paused, and go on from there", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.commit({ "elbow.angle": 90 });
        const clock = played.clock!;
        clock.play();
        clock.advance(250);
        const halfway = played.values[1]!;

        // Act
        clock.pause();
        const waiting = played.values[1]!;
        clock.play();
        const again = played.values[1]!;
        clock.advance(250);

        // Assert
        expect(halfway).toBeCloseTo((90 - 5) / 2, 6);
        expect([waiting, again]).toEqual([expect.closeTo(halfway, 6), expect.closeTo(halfway, 6)]);
        expect(played.values[1]).toBeCloseTo(-10, 9);
    });

    it.each([
        { clockIs: "a paused clock", arrange: (clock: Clock): void => { clock.pause(); } },
        { clockIs: "a running clock", arrange: (): void => undefined },
    ])("should give up its way back when $clockIs jumps on the way", ({ arrange }) => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.commit({ "elbow.angle": 90 });
        const clock = played.clock!;
        clock.play();
        clock.advance(100);
        arrange(clock);

        // Act
        clock.seek(0.2);

        // Assert
        expect(played.values).toEqual([expect.closeTo(6, 9), expect.closeTo(-4, 9)]);
    });

    it.each([
        { when: "again after an earlier way back", before: 1000 },
        { when: "on the way back", before: 200 },
    ])("should glide from where it was pulled $when", ({ before }) => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        const clock = played.clock!;
        played.commit({ "elbow.angle": 90 });
        clock.play();
        clock.advance(before);
        played.commit({ "elbow.angle": 60 });
        const pulled = played.values;
        clock.play();
        const started = played.values;

        // Act
        clock.advance(250);

        // Assert
        const aim = motion.valuesAt({ mechanism: TWO_LINKS, motion: swing, time: clock.time });
        expect(started).toEqual(pulled.map(value => expect.closeTo(value, 6)));
        expect(played.values).toEqual(pulled.map((value, at) => expect.closeTo((value + aim[at]!) / 2, 6)));
        expect(played.message).toBe("");
    });

    it("should glide back when a finished motion starts over, and only once for each pull", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        const clock = played.clock!;
        clock.seek(2);
        played.commit({ "elbow.angle": 90 });
        clock.play();
        const started = [clock.time, played.values[1]];
        clock.advance(1000);
        clock.pause();

        // Act
        clock.play();
        clock.advance(100);

        // Assert
        expect(started).toEqual([0, expect.closeTo(90, 6)]);
        expect(played.values[1]).toBeCloseTo(-22, 9);
    });

    it("should follow its motion straight on after a pull that was given up", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.preview({ "elbow.angle": 90 });
        played.cancel();
        played.clock!.play();

        // Act
        played.clock!.advance(100);

        // Assert
        expect(played.values).toEqual([3, -2]);
    });

    it.each([
        { held: "must hold", must: true, most: 1e-3 },
        { held: "only wants to hold", must: false, most: Infinity },
    ])("should glide smoothly while it keeps a tool that $held", ({ must, most }) => {
        // Arrange
        const start = originOf(motion.live({ mechanism: SIX_AXIS_ARM }), "tool");
        const turned = motion.create({ values: [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 90]], seconds: 2 });
        const played = motion.live({ mechanism: SIX_AXIS_ARM, motion: turned, clock: new Clock({ seconds: 2 }), targets: [mechanisms.pointTarget({ connector: "tool", point: start, must })] });
        played.commit({ "elbow.angle": 25 });
        const [poses, strays] = [[played.values], [0]];
        played.clock!.play();

        // Act
        for (let frame = 0; frame < 50; frame++) {
            played.clock!.advance(10);
            poses.push(played.values);
            strays.push(distance(originOf(played, "tool"), start));
        }

        // Assert
        expect(mostChanged(poses)).toBeLessThan(4);
        expect(Math.max(...strays)).toBeLessThan(most);
        expect(played.values).toEqual([0, 0, 0, 0, 0, expect.closeTo(22.5, 9)]);
    });

    it("should stay in the hand of who pulls it when the clock is started or stopped", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.preview({ "elbow.angle": 90 });

        // Act
        played.clock!.play();
        played.clock!.pause();
        const during = played.values[1];
        played.cancel();

        // Assert
        expect([during, played.values]).toEqual([expect.closeTo(90, 6), [0, 0]]);
    });

    it("should follow a clock that jumps during a pull, and have nothing left to give up", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.preview({ "elbow.angle": 90 });

        // Act
        played.clock!.seek(1);
        const during = played.values;
        played.cancel();

        // Assert
        expect([during, played.values]).toEqual([[30, -20], [30, -20]]);
    });

    it("should glide to its motion from a pull that the clock runs away with", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.preview({ "elbow.angle": 90 });

        // Act
        const poses = playedPoses(played, 60, 10);

        // Assert
        expect(mostChanged(poses)).toBeLessThan(4);
        expect(played.values).toEqual([expect.closeTo(18, 9), expect.closeTo(-12, 9)]);
    });

    it.each([
        { when: "over the end of a clock that starts over", seek: 1.8, speed: 1, loops: true, frames: 60, most: 4, end: [24, -16] },
        { when: "in the time that is left before the clock stops", seek: 1.7, speed: 1, loops: false, frames: 30, most: 7, end: [60, -40] },
        { when: "for half a second when a slow clock stops later than that", seek: 1.7, speed: 0.5, loops: false, frames: 50, most: 5, end: [58.5, -39] },
        { when: "for half a second at twice the speed", seek: 0, speed: 2, loops: false, frames: 50, most: 5, end: [30, -20] },
        { when: "for half a second at a tenth of the speed", seek: 0, speed: 0.1, loops: false, frames: 50, most: 5, end: [1.5, -1] },
        { when: "back towards the start", seek: 2, speed: -1, loops: false, frames: 50, most: 5, end: [45, -30] },
        { when: "in the time that is left before the start", seek: 0.3, speed: -1, loops: false, frames: 30, most: 7, end: [0, 0] },
    ])("should glide smoothly $when", ({ seek, speed, loops, frames, most, end }) => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: loops ? motion.create({ values: [[0, 0], [60, -40], [0, 0]], seconds: 2 }) : swing, clock: new Clock({ seconds: 2 }) });
        const clock = played.clock!;
        Object.assign(clock, { loops, speed });
        clock.seek(seek);
        played.commit({ "elbow.angle": 90 });

        // Act
        const poses = playedPoses(played, frames, 10);

        // Assert
        const [before, last] = poses.slice(-2) as [number[], number[]];
        expect(mostChanged(poses)).toBeLessThan(most);
        expect(before[1]).not.toBeCloseTo(end[1]! - (last[1]! - end[1]!), 9);
        expect(last).toEqual(end.map(value => expect.closeTo(value, 6)));
    });

    it("should be back at its motion when the clock is sped up on the way and stops early", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        const clock = played.clock!;
        played.commit({ "elbow.angle": 90 });
        clock.play();
        clock.advance(100);
        clock.speed = 100;

        // Act
        clock.advance(100);

        // Assert
        expect([clock.isPlaying, played.values]).toEqual([false, [60, -40]]);
    });

    it("should count the time that has just passed to a glide that starts while the clock runs", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        const clock = played.clock!;
        clock.seek(1.9);
        clock.play();
        played.standAt([0, 90]);

        // Act
        clock.advance(50);

        // Assert
        expect(played.values[1]).toBeCloseTo((90 - 39) / 2, 6);
    });

    it("should start a glide slowly and end it slowly", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.commit({ "elbow.angle": 90 });

        // Act
        const elbow = playedPoses(played, 50, 10).map(([, angle]) => angle!);

        // Assert
        const [first, middle, last] = [0, 25, 49].map(at => Math.abs(elbow[at + 1]! - elbow[at]!)) as [number, number, number];
        expect([first < middle / 4, last < middle / 4]).toEqual([true, true]);
    });

    it("should glide from the start when what it holds took it away from its motion", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }), targets: [mechanisms.pointTarget({ connector: "hand", point: [60, 50, 0] })] });

        // Act
        const poses = playedPoses(played, 60, 10);

        // Assert
        expect(poses[0]![1]).toBeCloseTo(90, 3);
        expect(mostChanged(poses)).toBeLessThan(4);
    });

    it("should stand still when it is stood somewhere while the clock runs and the clock is then stopped", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.clock!.play();
        played.clock!.advance(500);
        played.standAt([10, 80]);

        // Act
        played.clock!.pause();

        // Assert
        expect(played.values).toEqual([10, 80]);
    });

    it("should say what it misses when it cannot hold on its way back what it must", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }), targets: [mechanisms.pointTarget({ connector: "hand", point: [300, 0, 0], must: true })] });
        played.commit({ "elbow.angle": 90 });
        played.clock!.play();

        // Act
        played.clock!.advance(100);
        const during = [played.reached, played.message];
        played.clock!.advance(900);

        // Assert
        expect(during).toEqual([false, expect.stringContaining("the connector `hand`")]);
        expect([played.reached, played.message]).toEqual([true, ""]);
    });

    it("should solve nothing on its way back when nothing must hold", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.commit({ "elbow.angle": 90 });
        const reach = vi.spyOn(mechanisms, "reach");

        // Act
        playedPoses(played, 60, 10);

        // Assert
        expect(reach).not.toHaveBeenCalled();
        reach.mockRestore();
    });

    it("should let the clock run on once it is let go, also when it is moved after", () => {
        // Arrange
        const clock = new Clock({ seconds: 2 });
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock });
        clock.play();
        played.dispose();

        // Act
        played.preview({ "elbow.angle": 5 });

        // Assert
        expect([clock.isPlaying, played.values[1]]).toEqual([true, expect.closeTo(5, 6)]);
    });

    it("should write whole degrees while its clock runs", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.clock!.play();

        // Act
        played.clock!.advance(512);
        const during = played.describe("shoulder.angle")!.value;
        played.clock!.pause();

        // Assert
        expect([during, played.describe("shoulder.angle")!.value]).toEqual([15, 15.4]);
    });

    it("should leave the clock once it is let go", () => {
        // Arrange
        const played = motion.live({ mechanism: TWO_LINKS, motion: swing, clock: new Clock({ seconds: 2 }) });
        played.dispose();

        // Act
        played.clock!.seek(1);

        // Assert
        expect(played.values).toEqual([0, 0]);
    });

    it.each<[string, Partial<Simulation.LiveMechanismDto>, string]>([
        ["clock", { clock: new Clock({ seconds: 2 }) }, "needs a `motion`"],
        ["clock", { motion: swing, clock: JSON.parse("{\"time\":0}") as Clock }, "must be a clock as `time.clock` returns it"],
        ["motion", { motion: JSON.parse("null") as Simulation.MechanismMotion }, "it must be a motion as the methods of `motion` return it"],
        ["motion", { motion: { times: [0, 1], values: [[0], [1]] } }, "holds 1 of 2 joint values"],
        ["values", { values: [1] }, "the mechanism has 2 joint values"],
        ["targets", { targets: [mechanisms.pointTarget({ connector: "foot", point: [0, 0, 0] })] }, "names `foot`"],
    ])("should refuse a `%s` it cannot start with", (property, inputs, message) => {
        // Act
        const refused = refusal(() => motion.live({ mechanism: TWO_LINKS, ...inputs }));

        // Assert
        expect(refused).toMatchObject({ property, message: expect.stringContaining(message) });
    });
});
