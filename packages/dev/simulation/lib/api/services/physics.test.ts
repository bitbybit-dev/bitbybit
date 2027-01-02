import { Clock, InputError } from "@bitbybit-dev/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import { frameAt, TWO_LINKS } from "../../__test__/mechanisms";
import { loadedEngine } from "../../__test__/physics";
import { refusal } from "../../__test__/refusal";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const made: (Simulation.LiveMechanism | Simulation.LivePhysics)[] = [];
const { cells, mechanisms, motion, physics, robots } = new SimulationService({ made: live => { made.push(live); }, engine: loadedEngine });

const boxesAt = (heights: Readonly<Record<string, number>>): Simulation.Cell => cells.create({
    objects: Object.entries(heights).map(([name, height]) => cells.object({ name, mechanism: cells.part({ length: 0.2, width: 0.2, height: 0.2, mass: 2, frame: { origin: [0, height, 0], normal: [0, 1, 0], direction: [1, 0, 0] } }), loose: true })),
});

const boxOn = (height: number): Simulation.Cell => boxesAt({ box: height });

const lever = (motorForce: number): Simulation.Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: "shoulder", child: "arm", frame: frameAt([0, 0, 0]), motorForce })], links: [mechanisms.link({ name: "arm", mass: 20, center: [1, 0, 0] })],
});

const startedLive = async (given: Omit<Parameters<typeof physics.live>[0], "clock">): Promise<Simulation.LivePhysics> => {
    const live = physics.live({ ...given, clock: new Clock({ playing: true }) });
    await vi.waitFor(() => { expect(live.started).toBe(true); });
    return live;
};

const play = (live: Simulation.LivePhysics, seconds: number): number[] => {
    const until = live.clock.time + seconds;
    while (live.clock.time < until - 1e-9) {
        live.clock.advance(Math.min(16, (until - live.clock.time) * 1000));
    }
    return live.values;
};

const cellMotionOf = ({ cellMotion }: Simulation.PhysicsRun): Simulation.CellMotion => cellMotion!;

describe("physics", () => {
    afterEach(() => {
        made.splice(0).forEach(live => { live.dispose(); });
        vi.restoreAllMocks();
    });

    describe("live", () => {
        it("stands at its start until the engine is there, and the clock waits", async () => {
            const clock = new Clock({ playing: true });
            const live = physics.live({ scene: boxOn(1), clock });

            clock.advance(500);

            expect([live.started, live.message, clock.time, live.values]).toStrictEqual([false, "The physics engine is loading.", 0, [0, 0, 0, 0, 0, 0]]);
            await vi.waitFor(() => { expect(live.started).toBe(true); });
            expect(live.message).toBe("");
        });

        it("tells why when the engine does not come", async () => {
            const lost = new SimulationService({ engine: async () => Promise.reject(new Error("no way through")) }).physics;
            const live = lost.live({ scene: boxOn(1), clock: new Clock() });

            await vi.waitFor(() => { expect(live.message).toBe("The physics engine did not load: no way through"); });
            live.dispose();
        });

        it("should ask for the engine again when it starts over after the engine did not come", async () => {
            // Arrange
            const engine = vi.fn(loadedEngine).mockRejectedValueOnce(new Error("no way through"));
            const live = new SimulationService({ engine }).physics.live({ scene: boxOn(1), clock: new Clock({ playing: true }) });
            await vi.waitFor(() => { expect(live.message).toBe("The physics engine did not load: no way through"); });

            // Act
            live.restart();
            const waiting = live.message;
            await vi.waitFor(() => { expect(live.started).toBe(true); });
            const fallen = play(live, 0.3);
            live.dispose();

            // Assert
            expect([waiting, live.message, engine.mock.calls.length]).toStrictEqual(["The physics engine is loading.", "", 2]);
            expect(fallen[1]!).toBeCloseTo(-9.81 * 0.3 ** 2 / 2, 1);
        });

        it("lets a box fall to the floor with its clock, and tells those who listen", async () => {
            const live = await startedLive({ scene: boxOn(1) });
            const told = vi.fn();
            live.subscribe(told);

            const falling = play(live, 0.3);
            const lying = play(live, 1.5);

            expect(falling[1]!).toBeCloseTo(-9.81 * 0.3 ** 2 / 2, 1);
            expect(lying[1]!).toBeCloseTo(-1, 3);
            expect(told.mock.calls.length).toBeGreaterThan(100);
        });

        it("gives the numbers that physics.run gives, between the steps too", async () => {
            const scene = boxOn(1);
            const live = await startedLive({ scene });
            const ran = cellMotionOf(await physics.run({ scene, seconds: 1 }));

            const values = play(live, 0.8);

            const expected = motion.valuesAt({ mechanism: scene.objects[0]!.mechanism, motion: ran.moves[0]!.motion, time: 0.8 });
            values.forEach((value, at) => { expect(value).toBeCloseTo(expected[at]!, 9); });
        });

        it("plays back what it remembers, and goes on as if nothing had happened", async () => {
            const [live, other] = [await startedLive({ scene: boxOn(1) }), await startedLive({ scene: boxOn(1) })];
            play(live, 0.2);
            const early = live.values;
            play(live, 0.5);

            live.clock.seek(0.2);
            const again = live.values;
            live.clock.seek(0.7);
            play(live, 0.2);

            again.forEach((value, at) => { expect(Math.abs(value - early[at]!)).toBeLessThan(0.0004); });
            play(other, 0.9).forEach((value, at) => { expect(live.values[at]!).toBeCloseTo(value, 9); });
        });

        it("takes a push now, and one in the past, as run does when it is told beforehand", async () => {
            const scene = boxOn(0);
            const shove = physics.push({ link: "box: part", force: [60, 0, 0], time: 0.3, seconds: 0.2 });
            const live = await startedLive({ scene });
            play(live, 1);

            live.push(shove);
            const pushed = play(live, 0.5);

            const ran = cellMotionOf(await physics.run({ scene, seconds: 1.5, pushes: [shove] }));
            expect(pushed[0]!).toBeGreaterThan(0.05);
            expect(pushed[0]!).toBeCloseTo(ran.moves[0]!.motion.values.at(-1)![0]!, 9);
        });

        it("should refuse a push of an unknown link at once, whether the engine is there or not", async () => {
            // Arrange
            const live = physics.live({ scene: boxOn(1), clock: new Clock() });
            const refused = new InputError("`link` names `crate`, which is no link of the scene: it has `box: part`.", "link");

            // Act
            const early = refusal(() => { live.push({ link: "crate", force: [1, 0, 0] }); });
            await vi.waitFor(() => { expect(live.started).toBe(true); });
            const late = refusal(() => { live.push({ link: "crate", force: [1, 0, 0] }); });

            // Assert
            expect([early, late]).toStrictEqual([refused, refused]);
            expect(live.message).toBe("");
        });

        it("should start over without the pushes it got before the engine was there", async () => {
            // Arrange
            const live = physics.live({ scene: boxOn(0), clock: new Clock({ playing: true }) });
            live.push({ link: "box: part", force: [100, 0, 0] });

            // Act
            live.restart();
            await vi.waitFor(() => { expect(live.started).toBe(true); });

            // Assert
            expect(Math.abs(play(live, 0.5)[0]!)).toBeLessThan(1e-4);
        });

        it("starts over without the pushes", async () => {
            const live = await startedLive({ scene: boxOn(0) });
            live.push({ link: "box: part", force: [100, 0, 0] });
            const pushed = play(live, 0.5);

            live.restart();
            const calm = play(live, 0.5);

            expect(pushed[0]!).toBeGreaterThan(0.05);
            expect(Math.abs(calm[0]!)).toBeLessThan(1e-4);
        });

        it("makes the clock wait for a scene that is too heavy, and says so", async () => {
            const live = await startedLive({ scene: boxOn(1) });
            let now = 0;
            vi.spyOn(performance, "now").mockImplementation(() => now += 6);

            live.clock.advance(100);

            expect(live.clock.time).toBeLessThan(0.05);
            expect(live.clock.time).toBeGreaterThan(0);
            expect(live.message).toBe("This scene takes longer than real time, so the clock waits for it.");
        });

        it("names a motor that gives all it can", async () => {
            const live = await startedLive({ scene: lever(150), floor: false });

            play(live, 0.5);

            expect(live.message).toBe("`shoulder` gives all of its 150 Nm.");
            expect(live.loads).toMatchObject([{ joint: "shoulder", turns: true, most: 150, limit: 150, share: 1 }]);
        });

        it("should give the loads and the message of the moment its clock stands at, also when it is set back", async () => {
            // Arrange
            const arm = mechanisms.create({
                joints: [mechanisms.joint({ name: "shoulder", child: "arm", frame: frameAt([0, 0, 0]), motorForce: 500, motorGive: 0.1 })], links: [mechanisms.link({ name: "arm", mass: 20, center: [1, 0, 0] })],
            });
            const live = await startedLive({ scene: arm, floor: false, pushes: [physics.push({ link: "arm", force: [0, -2000, 0], time: 0.6, seconds: 0.3 })] });
            play(live, 0.5);
            const [calm] = live.loads;
            play(live, 0.35);
            const pushed = [live.loads[0]!.most, live.message];

            // Act
            live.clock.seek(0.5);

            // Assert
            expect(pushed).toStrictEqual([500, "`shoulder` gives all of its 500 Nm."]);
            expect([live.loads[0]!.time, live.message]).toStrictEqual([0.5, ""]);
            expect(live.loads[0]!.most).toBeCloseTo(calm!.most, 0);
        });

        it("stops where it became unstable and says what to look for", async () => {
            const live = await startedLive({ scene: boxOn(1) });
            live.push({ link: "box: part", force: [1e15, 0, 0], time: 0.1 });

            play(live, 0.05);
            live.clock.advance(1000);

            expect(live.message).toContain("It became unstable after 0.1 s and stopped there");
            expect(live.clock.time).toBeCloseTo(0.1, 2);
            expect(live.values.every(value => Math.abs(value) < 10)).toBe(true);
        });

        it("says that two parts start inside each other, and starts from where they were put", async () => {
            const live = await startedLive({ scene: boxesAt({ low: 1, high: 1.15 }) });

            expect([live.message, live.values.every(value => value === 0)]).toStrictEqual(["`low` and `high` start inside each other, so they are thrown apart.", true]);
        });

        it("shows what touches instead of the shapes when asked", async () => {
            const live = await startedLive({ scene: boxOn(1), showContact: true });

            const [link] = live.pose.links;

            expect(link!.shape!.bodies).toHaveLength(1);
            expect(link!.shape!.bodies![0]!.type).toBe("mesh");
        });

        it("keeps its last pose and answers no clock once it is disposed of", async () => {
            const live = await startedLive({ scene: boxOn(1) });
            const last = play(live, 0.2);
            const told = vi.fn();
            live.subscribe(told);

            live.dispose();
            live.clock.advance(100);

            expect(told).not.toHaveBeenCalled();
            expect(live.values).toStrictEqual(last);
        });

        it("should keep its last loads and message once it is disposed of, and take no push and no restart", async () => {
            // Arrange
            const live = await startedLive({ scene: lever(150), floor: false });
            const last = play(live, 0.5);
            const { loads, message, clock: { time } } = live;

            // Act
            live.dispose();
            live.push({ link: "arm", force: [0, 1000, 0] });
            live.restart();

            // Assert
            expect([live.loads, live.message, live.values, live.clock.time]).toStrictEqual([loads, message, last, time]);
            expect(message).toBe("`shoulder` gives all of its 150 Nm.");
        });

        it("should stay as it was when it is disposed of before the engine is there", async () => {
            // Arrange
            const live = physics.live({ scene: boxOn(1), clock: new Clock() });

            // Act
            live.dispose();
            live.push({ link: "box: part", force: [1, 0, 0] });
            await loadedEngine();

            // Assert
            expect([live.started, live.loads, live.message]).toStrictEqual([false, [], "The physics engine is loading."]);
        });

        it.each([
            [{ scene: boxOn(1), clock: undefined }, "`clock` must be a clock as `time.clock` returns it."],
            [{ scene: boxOn(1), clock: new Clock(), values: [1, 2] }, "`values` must be a list of 6 finite numbers, one for each joint value, in the order a pose gives them."],
            [{ scene: boxOn(1), clock: new Clock(), gravity: [0, 1] }, "`gravity` must be a direction with the strength of the pull of three finite numbers."],
            [{ scene: boxOn(1), clock: new Clock(), pushes: [{ link: "", force: [1, 0, 0] }] }, "`pushes[0].link` must be the name of a link."],
            [{ scene: boxOn(1), clock: new Clock(), pushes: [{ link: "crate", force: [1, 0, 0] }] }, "`pushes[0].link` names `crate`, which is no link of the scene: it has `box: part`."],
        ])("refuses %#", (given, message) => {
            expect(() => physics.live(given as never)).toThrow(message);
        });
    });

    describe("run", () => {
        it("gives a mechanism a motion that plays, and weighs by shape what says no weight", async () => {
            const made = robots.sixAxisArm({});
            const arm = { ...made, links: made.links!.map(({ name }) => ({ name })) };

            const ran = await physics.run({ scene: arm, seconds: 0.5, floor: false });

            expect(ran).toMatchObject({ ok: true });
            expect(ran.cellMotion).toBeUndefined();
            expect(ran.motion!.times.at(-1)).toBeCloseTo(0.5, 9);
            expect(ran.estimated.length).toBeGreaterThan(5);
            expect(ran.message).toContain("It ran for 0.5 s. No weight is given for");
            expect(mechanisms.pose({ mechanism: arm, values: motion.valuesAt({ mechanism: arm, motion: ran.motion!, time: 0.3 }) }).values).toHaveLength(6);
        });

        it("names the links it knows when a push names none of them", async () => {
            await expect(physics.run({ scene: boxOn(1), pushes: [physics.push({ link: "crate" })] })).rejects.toThrow("`pushes[0].link` names `crate`, which is no link of the scene: it has `box: part`.");
        });

        it("refuses a motion in which something changes hands", async () => {
            const scene = cells.create({ objects: [...boxOn(0).objects, cells.object({ name: "other", mechanism: cells.part({}) })] });

            await expect(physics.run({ scene, motion: { seconds: 1, moves: [], handovers: [{ time: 0.5, object: "box", on: "other", place: "top", by: "base" }] } })).rejects.toThrow("`motion` passes objects from hand to hand, which physics does not play yet");
        });

        it.each([
            ["two that overlap", { low: 1, high: 1.15 }, "It ran for 0.1 s. `low` and `high` start inside each other, so they are thrown apart."],
            ["three in one place", { first: 1, second: 1, third: 1 }, "It ran for 0.1 s. `first` and `second`, and 2 more pairs, start inside each other, so they are thrown apart."],
            ["one that is sunk into the floor", { box: -0.1 }, "It ran for 0.1 s. `box` and the floor start inside each other, so they are thrown apart."],
            ["nothing where they stand on each other and on the floor", { low: 0, high: 0.2 }, "It ran for 0.1 s."],
            ["nothing where one is only pressed a little into the other", { low: 0, high: 0.199 }, "It ran for 0.1 s."],
        ])("names what starts inside each other: %s", async (_case, heights, said) => {
            expect((await physics.run({ scene: boxesAt(heights), seconds: 0.1 })).message).toBe(said);
        });

        it("lets a part drift on however slowly where nothing pulls it", async () => {
            const { cellMotion } = await physics.run({ scene: boxOn(1), seconds: 2, gravity: [0, 0, 0], floor: false, pushes: [{ link: "box: part", force: [0.05, 0, 0], seconds: 0.2 }] });

            expect(cellMotion!.moves[0]!.motion.values.at(-1)![0]!).toBeCloseTo(0.05 * 0.2 / 2 * 1.9, 4);
        });

        it("lets a loose arm tip over that is bolted down otherwise", async () => {
            const arm = (loose: boolean): Simulation.Cell => cells.create({ objects: [cells.object({ name: "arm", mechanism: robots.sixAxisArm({}), loose })] });
            const push = physics.push({ link: "arm: upper arm", force: [0, 0, 20000], seconds: 0.5 });

            const [free, bolted] = await Promise.all([true, false].map(async loose => physics.run({ scene: arm(loose), seconds: 2, pushes: [push] })));

            expect(bolted!.cellMotion!.moves[0]!.motion.values.at(-1)).toHaveLength(6);
            expect(Math.abs(free!.cellMotion!.moves[0]!.motion.values.at(-1)![2]!)).toBeGreaterThan(0.3);
        });
    });

    describe("names", () => {
        const refused = (path: string): InputError => new InputError(`\`scene\` cannot be used: \`${path}\` must not hold a line break or another control character.`, "scene");
        const arm = lever(150);

        it.each<[string, Simulation.Mechanism]>([
            ["joints[0].name", { ...arm, joints: arm.joints.map(joint => ({ ...joint, name: "shoulder\r" })) }],
            ["links[1].name", { ...arm, connectors: [mechanisms.connector({ name: "base", link: "a\nb", frame: frameAt([0, 0, 0]) })], links: [...arm.links!, { name: "a\nb" }] }],
            ["model", { ...arm, model: "an arm\0" }],
        ])("should be refused with a control character in `%s`, alone and in a cell", async (path, scene) => {
            // Arrange
            const cell: Simulation.Cell = { objects: [...boxOn(1).objects, { name: "arm", mechanism: scene }] };

            // Act
            const answers = await Promise.allSettled([physics.run({ scene }), physics.toMjcf({ scene }), physics.checkLoads({ scene }), ...(path === "model" ? [] : [physics.run({ scene: cell })])]);

            // Assert
            const inCell = path === "model" ? [] : [refused(`objects[1].mechanism.${path}`)];
            expect(answers.map(answer => (answer.status === "rejected" ? answer.reason as unknown : answer.value))).toStrictEqual([refused(path), refused(path), refused(path), ...inCell]);
        });

        it("should be refused with a control character in the name of an object", async () => {
            // Arrange
            const scene: Simulation.Cell = { objects: boxOn(1).objects.map(object => ({ ...object, name: "a\tb" })) };

            // Act
            const text = physics.toMjcf({ scene });

            // Assert
            await expect(text).rejects.toThrow(refused("objects[0].name"));
        });

        it("should be taken with quotes, brackets and letters of any language", async () => {
            // Arrange
            const name = "žalia \"<&>' 腕";

            // Act
            const ran = await physics.run({ scene: { ...arm, joints: arm.joints.map(joint => ({ ...joint, name })) }, seconds: 0.1, floor: false });

            // Assert
            expect(ran.loads.map(({ joint }) => joint)).toStrictEqual([name]);
        });
    });

    describe("weigh", () => {
        it("should weigh a link whose bodies stand nowhere as one without a shape", async () => {
            // Arrange
            const part = cells.part({});
            const shaped = (shape?: Simulation.LinkShape): Simulation.Mechanism => ({ ...part, links: part.links!.map(({ name }) => ({ name, ...(shape === undefined ? {} : { shape }) })) });
            const { shape } = part.links![0]!;
            const nowhere = shaped({ ...shape!, bodies: shape!.bodies!.map(body => ({ ...body, frames: [] })) });

            // Act
            const [weighed, bare] = await Promise.all([nowhere, shaped()].map(async mechanism => physics.weigh({ mechanism })));
            const ran = await physics.run({ scene: nowhere, seconds: 0.1 });

            // Assert
            expect(weighed!.links![0]).toMatchObject(bare!.links![0]!);
            expect(ran.ok).toBe(true);
        });

        it("should weigh a shape as it is now, though it was weighed before it was changed", async () => {
            // Arrange
            const part = cells.part({ length: 0.2, width: 0.1, height: 0.1 });
            const shape = structuredClone(part.links![0]!.shape!);
            const mechanism = { ...part, links: [{ name: part.links![0]!.name, shape }] };
            const before = await physics.weigh({ mechanism });
            const [body] = shape.bodies as [Simulation.ExtrudedBody];

            // Act
            body.depth *= 2;
            const after = await physics.weigh({ mechanism });

            // Assert
            expect(after.links![0]!.mass! / before.links![0]!.mass!).toBeCloseTo(2, 1);
        });

        it("fills in weight, middle and inertia from the shape, and keeps what is known", async () => {
            const part = cells.part({ length: 0.2, width: 0.1, height: 0.1 });
            const bare = { ...part, links: part.links!.map(({ name, shape }) => ({ name, shape })) };

            const [weighed] = (await physics.weigh({ mechanism: bare, density: 2700 })).links!;
            const [kept] = (await physics.weigh({ mechanism: part, density: 2700 })).links!;

            expect(weighed!.mass).toBeCloseTo(2700 * 0.2 * 0.1 * 0.1, 0);
            expect(weighed!.center![1]).toBeCloseTo(0.05, 6);
            expect(weighed!.inertia!.xx).toBeGreaterThan(0);
            expect(kept!.mass).toBe(1);
        });
    });

    describe("toMjcf", () => {
        it("writes the scene in meters with its start", async () => {
            const text = await physics.toMjcf({ scene: { ...TWO_LINKS, unit: "cm" }, values: [90, 0], floor: false });

            expect(text).toContain("<joint name=\"elbow\" type=\"hinge\" pos=\"0.6 0 0\" axis=\"0 0 1\" ref=\"0\" range=\"-2.61799388 2.61799388\"");
            expect(text).toContain("<key name=\"start\" qpos=\"1.57079633 0\" ctrl=\"1.57079633 0\"/>");
            expect(text).not.toContain("floor");
        });
    });
});
