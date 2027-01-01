import { Clock } from "@bitbybit-dev/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blockShape } from "../../__test__/collisions";
import { frameAt, Y } from "../../__test__/mechanisms";
import { loadedEngine } from "../../__test__/physics";
import * as Inputs from "../inputs";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const made: (Simulation.LiveMechanism | Simulation.LivePhysics)[] = [];
const { cells, mechanisms, physics } = new SimulationService({ made: live => { made.push(live); }, engine: loadedEngine });
const { jointTypeEnum } = Inputs.Simulation;

const SPACE = { gravity: [0, 0, 0] as [number, number, number], floor: false };
const FRAME = 16;

const puck = cells.part({ length: 0.2, width: 0.2, height: 0.2, mass: 2 });

const PUCK: Simulation.Cell = cells.create({ objects: [cells.object({ name: "puck", mechanism: puck, loose: true })] });

const shove = (force: Simulation.PhysicsPush["force"], time?: number): Simulation.PhysicsPush => ({ link: "puck: part", force, seconds: 0.2, ...(time === undefined ? {} : { time }) });

const started = async (live: Simulation.LivePhysics): Promise<Simulation.LivePhysics> => {
    await vi.waitFor(() => { expect(live.started).toBe(true); });
    return live;
};

const play = (live: Simulation.LivePhysics, seconds: number): number[] => {
    const until = live.clock.time + seconds;
    while (live.clock.time < until - 1e-9) {
        live.clock.advance(Math.min(FRAME, (until - live.clock.time) * 1000));
    }
    return live.values;
};

const rowsOf = ({ cellMotion }: Simulation.PhysicsRun): number[][] => cellMotion!.moves[0]!.motion.values;

const near = (values: readonly number[], digits = 9): unknown[] => values.map(value => expect.closeTo(value, digits));

describe("pushes of a live scene", () => {
    afterEach(() => { made.splice(0).forEach(live => { live.dispose(); }); });

    it("should act at their times when they are given with the scene, and again after a restart", async () => {
        // Arrange
        const pushes = [shove([20, 0, 0], 0.1), shove([0, 0, 30], 0.2)];
        const live = await started(physics.live({ scene: PUCK, clock: new Clock({ playing: true }), pushes, ...SPACE }));
        const ran = rowsOf(await physics.run({ scene: PUCK, seconds: 0.8, pushes, ...SPACE })).at(-1)!;

        // Act
        const first = play(live, 0.8);
        live.restart();
        const again = play(live, 0.8);

        // Assert
        expect(ran[0]!).toBeGreaterThan(0.5);
        expect(ran[2]!).toBeGreaterThan(0.5);
        expect([first, again]).toStrictEqual([near(ran), near(ran)]);
    });

    it("should act from the start when they come before the engine", async () => {
        // Arrange
        const live = physics.live({ scene: PUCK, clock: new Clock({ playing: true }), ...SPACE });
        live.push(shove([20, 0, 0]));
        const ran = rowsOf(await physics.run({ scene: PUCK, seconds: 0.5, pushes: [shove([20, 0, 0], 0)], ...SPACE })).at(-1)!;

        // Act
        const values = play(await started(live), 0.5);

        // Assert
        expect(ran[0]!).toBeGreaterThan(0.5);
        expect(values).toStrictEqual(near(ran));
    });

    it("should each go on when another one comes", async () => {
        // Arrange
        const live = await started(physics.live({ scene: PUCK, clock: new Clock({ playing: true }), ...SPACE }));
        const pushes = [shove([20, 0, 0], 0.1), shove([0, 0, 30], 0.2), shove([0, 10, 0], 0.3)];
        play(live, 0.15);

        // Act
        live.push(pushes[0]!);
        live.push(pushes[1]!);
        play(live, 0.25);
        live.push(pushes[2]!);
        const values = play(live, 0.4);

        // Assert
        const ran = rowsOf(await physics.run({ scene: PUCK, seconds: 0.8, pushes, ...SPACE })).at(-1)!;
        expect(values).toStrictEqual(near(ran));
    });

    it("should begin now when `physics.push` is given no time, without moving what has happened", async () => {
        // Arrange
        const live = await started(physics.live({ scene: PUCK, clock: new Clock({ playing: true }), ...SPACE }));
        play(live, 2);

        // Act
        live.push(physics.push({ link: "puck: part", force: [20, 0, 0], seconds: 0.2 }));
        const [atOnce, later] = [live.values[0]!, play(live, 1)[0]!];

        // Assert
        expect(atOnce).toBeCloseTo(0, 9);
        expect(later).toBeCloseTo(1.8, 1);
    });

    it("should push as it was told, whatever becomes of the list that held its force", async () => {
        // Arrange
        const live = physics.live({ scene: PUCK, clock: new Clock({ playing: true }), pushes: [shove([20, 0, 0], 0)], ...SPACE });
        const forces: [number, number, number][] = [[0, 20, 0], [0, 0, 20]];

        // Act
        live.push(shove(forces[0]!));
        forces[0]!.fill(0);
        await started(live);
        live.push(shove(forces[1]!));
        forces[1]!.fill(0);

        // Assert
        const [x, y, z] = play(live, 0.5);
        expect([y, z]).toStrictEqual(near([x!, x!]));
        expect(x!).toBeGreaterThan(0.5);
    });

    it("should keep the force it was given with the scene while the engine loads", async () => {
        // Arrange
        const force: [number, number, number] = [20, 0, 0];
        const live = physics.live({ scene: PUCK, clock: new Clock({ playing: true }), pushes: [shove(force, 0)], ...SPACE });

        // Act
        force.fill(0);
        await started(live);

        // Assert
        expect(play(live, 0.5)[0]!).toBeGreaterThan(0.5);
    });

    it("should be refused without a force, live as in a run", async () => {
        // Arrange
        const forceless = { link: "puck: part" } as never;
        const live = await started(physics.live({ scene: PUCK, clock: new Clock(), ...SPACE }));

        // Act
        const [pushed, ran] = [(): void => { live.push(forceless); }, physics.run({ scene: PUCK, pushes: [forceless] })];

        // Assert
        expect(pushed).toThrow(/^`force` must be a force of three finite numbers\.$/);
        await expect(ran).rejects.toThrow(/^`pushes\[0\]\.force` must be a force of three finite numbers\.$/);
    });
});

describe("a live scene", () => {
    afterEach(() => { made.splice(0).forEach(live => { live.dispose(); }); });

    it("should go back by less than one frame to where it was", async () => {
        // Arrange
        const pushes = [shove([20, 0, 0], 0)];
        const live = await started(physics.live({ scene: PUCK, clock: new Clock({ playing: true }), pushes, ...SPACE }));
        const rows = rowsOf(await physics.run({ scene: PUCK, seconds: 0.7, pushes, ...SPACE }));
        const speed = 2;
        play(live, 0.7);

        // Act
        live.clock.seek(0.69);

        // Assert
        expect(live.values[0]!).toBeCloseTo(rows.at(-1)![0]! - 0.01 * speed, 4);
    });

    it("should name the links it weighs by their shape once the engine is there", async () => {
        // Arrange
        const { links, ...bare } = puck;
        const weightless = { ...bare, links: links!.map(({ name, shape }) => ({ name, shape: shape! })) };
        const scene = cells.create({ objects: [cells.object({ name: "known", mechanism: puck, loose: true }), cells.object({ name: "guessed", mechanism: weightless, loose: true })] });
        const live = physics.live({ scene, clock: new Clock() });
        const before = live.estimated;

        // Act
        await started(live);

        // Assert
        expect([before, live.estimated]).toStrictEqual([[], ["guessed: part"]]);
    });

    it("should let the clock go on when its engine did not come", async () => {
        // Arrange
        const lost = new SimulationService({ engine: async () => Promise.reject(new Error("no way through")) }).physics;
        const live = lost.live({ scene: PUCK, clock: new Clock({ playing: true }) });
        await vi.waitFor(() => { expect(live.message).toBe("The physics engine did not load: no way through"); });

        // Act
        live.clock.advance(500);

        // Assert
        expect([live.clock.time, live.values, live.started]).toStrictEqual([0.5, [0, 0, 0, 0, 0, 0], false]);
        live.dispose();
    });

    it("should let go once of what was disposed of while whoever asked was told of it", () => {
        // Arrange
        const letGo = vi.fn();
        const watched = new SimulationService({
            made: live => {
                live.dispose();
                return letGo;
            },
            engine: loadedEngine,
        });

        // Act
        const live = watched.physics.live({ scene: PUCK, clock: new Clock(), ...SPACE });
        live.dispose();

        // Assert
        expect(letGo).toHaveBeenCalledTimes(1);
    });

    it("should let go of a scene once, when it is disposed of", () => {
        // Arrange
        const letGo = vi.fn();
        const watched = new SimulationService({ made: () => letGo, engine: loadedEngine });
        const live = watched.physics.live({ scene: PUCK, clock: new Clock(), ...SPACE });

        // Act
        const calls = [1, 2, 3].map(() => {
            const before = letGo.mock.calls.length;
            live.dispose();
            return before;
        });

        // Assert
        expect(calls).toStrictEqual([0, 1, 1]);
    });

    it("should not tell of an engine that fails after it was disposed of", async () => {
        // Arrange
        let fail = (): void => undefined;
        const loading = new Promise<never>((_resolve, reject) => { fail = (): void => { reject(new Error("no way through")); }; });
        const lost = new SimulationService({ engine: async () => await loading }).physics;
        const live = lost.live({ scene: PUCK, clock: new Clock() });
        const told = vi.fn();
        live.subscribe(told);

        // Act
        live.dispose();
        fail();
        await new Promise(resolve => { setTimeout(resolve, 5); });

        // Assert
        expect(told).not.toHaveBeenCalled();
        expect(live.message).toBe("The physics engine is loading.");
    });

    it("should show what a lone mechanism touches with, and nothing on a link that touches with nothing", async () => {
        // Arrange
        const turning = (name: string, x: number): Simulation.MechanismJoint => mechanisms.joint({ name: `${name} pin`, child: name, frame: frameAt([x, 0, 0]) });
        const mechanism = mechanisms.create({
            joints: [turning("bar", 0), turning("ghost", 5)],
            links: [{ name: "bar", mass: 1, center: [0, 0, 0], shape: blockShape(), contact: [blockShape({ size: [0.5, 0.5, 0.5] })] }, { name: "ghost", mass: 1, center: [5, 0, 0], shape: blockShape({ at: [5, 0, 0] }), contact: [] }],
        });

        // Act
        const { links } = (await started(physics.live({ scene: mechanism, clock: new Clock(), showContact: true }))).pose;

        // Assert
        const [bar, ghost] = links;
        const [body] = bar!.shape!.bodies!;
        expect([bar!.link, ghost!.link, "shape" in ghost!]).toStrictEqual(["bar", "ghost", false]);
        expect(bar!.shape!.bodies).toHaveLength(1);
        expect(body!.type === "mesh" ? Math.max(...body!.mesh.positions) : 0).toBeCloseTo(0.25, 9);
    });
});

describe("a run", () => {
    it.each([
        { time: 0.101, seconds: 0.002, name: "shorter than a step of the engine" },
        { time: 0.1, seconds: 0.002, name: "at the start of a step and shorter than it" },
        { time: 0.0985, seconds: 0.003, name: "across two steps and shorter than one" },
        { time: 0.1, seconds: 0.1, name: "of many whole steps" },
    ])("should give the speed that force and time make for a push $name", async ({ time, seconds }) => {
        // Arrange
        const push: Simulation.PhysicsPush = { link: "puck: part", force: [20, 0, 0], time, seconds };

        // Act
        const { cellMotion } = await physics.run({ scene: PUCK, seconds: 1, pushes: [push], ...SPACE });

        // Assert
        const { times, values } = cellMotion!.moves[0]!.motion;
        const speed = (values.at(-1)![0]! - values.at(-26)![0]!) / (times.at(-1)! - times.at(-26)!);
        expect(speed).toBeCloseTo(20 * seconds / 2, 6);
    });

    it("should begin with a push that is given no time", async () => {
        // Arrange
        const push = physics.push({ link: "puck: part", force: [20, 0, 0], seconds: 0.2 });

        // Act
        const end = rowsOf(await physics.run({ scene: PUCK, seconds: 0.5, pushes: [push], ...SPACE })).at(-1)!;

        // Assert
        expect(push).toStrictEqual({ link: "puck: part", force: [20, 0, 0], seconds: 0.2 });
        expect(end[0]!).toBeCloseTo(0.8, 1);
    });

    it("should end where it became unstable, and say so", async () => {
        // Arrange
        const pushes = [shove([1e15, 0, 0], 0.1)];

        // Act
        const { ok, message, cellMotion } = await physics.run({ scene: PUCK, seconds: 1, pushes, ...SPACE });

        // Assert
        expect(ok).toBe(false);
        expect(message).toContain("It became unstable after 0.1 s and stopped there: something is pressed together, or pulled, faster than it can follow.");
        expect(cellMotion!.seconds).toBeLessThanOrEqual(0.1);
        expect(cellMotion!.moves[0]!.motion.values.flat().every(value => Math.abs(value) < 10)).toBe(true);
    });

    it("should lay its floor flat below a scene without gravity", async () => {
        // Arrange
        const pushes: Simulation.PhysicsPush[] = [{ link: "puck: part", force: [0, -20, 0], seconds: 2 }];

        // Act
        const ran = await physics.run({ scene: PUCK, seconds: 2, gravity: [0, 0, 0], floor: true, floorHeight: -0.5, pushes });

        // Assert
        expect(rowsOf(ran).at(-1)![1]!).toBeCloseTo(-0.5, 3);
    });

    it.each([["a text", "high"], ["no number", Number.NaN], ["no end", Infinity]])("should refuse a floor at %s", async (_case, floorHeight) => {
        // Act
        const ran = physics.run({ scene: PUCK, floorHeight: floorHeight as never });

        // Assert
        await expect(ran).rejects.toThrow("`floorHeight` must be a finite number");
    });

    it("should name the link of a lone mechanism that starts inside the floor", async () => {
        // Arrange
        const crate = mechanisms.create({
            joints: [mechanisms.joint({ name: "flight", type: jointTypeEnum.free, child: "crate", frame: frameAt([0, 0, 0], Y) })],
            links: [{ name: "crate", mass: 1, center: [0, 0, 0], shape: blockShape() }],
        });

        // Act
        const { message } = await physics.run({ scene: crate, seconds: 0.1 });

        // Assert
        expect(message).toBe("It ran for 0.1 s. `crate` and the floor start inside each other, so they are thrown apart.");
    });
});

describe("the motion of a cell", () => {
    it("should be followed, and asked of the motors, as the same motion of its one object alone", async () => {
        // Arrange
        const lever = mechanisms.create({
            joints: [mechanisms.joint({ name: "shoulder", child: "arm", frame: frameAt([0, 0, 0]), motorForce: 2000 })], links: [mechanisms.link({ name: "arm", mass: 20, center: [1, 0, 0] })],
        });
        const own: Simulation.MechanismMotion = { schemaVersion: 1, times: [0, 1, 2], values: [[0], [45], [90]] };
        const scene = cells.create({ objects: [cells.object({ name: "lever", mechanism: lever })] });
        const motion: Simulation.CellMotion = { schemaVersion: 1, seconds: 2, moves: [{ object: "lever", motion: own }], handovers: [] };
        const nameIn = (loads: readonly Simulation.MotorLoad[]): Simulation.MotorLoad[] => loads.map(load => ({ ...load, joint: `lever: ${load.joint}` }));

        // Act
        const [inCell, alone] = await Promise.all([physics.run({ scene, motion, seconds: 2, floor: false }), physics.run({ scene: lever, motion: own, seconds: 2, floor: false })]);
        const [asked, askedAlone] = await Promise.all([physics.checkLoads({ scene, motion }), physics.checkLoads({ scene: lever, motion: own })]);

        // Assert
        expect(rowsOf(inCell)).toStrictEqual(alone.motion!.values);
        expect(Math.abs(rowsOf(inCell).at(-1)![0]! - 90)).toBeLessThan(1);
        expect(asked.loads).toStrictEqual(nameIn(askedAlone.loads));
        expect(asked.loads[0]!.most).toBeGreaterThan(20 * 9.81 * 0.99);
    });
});
