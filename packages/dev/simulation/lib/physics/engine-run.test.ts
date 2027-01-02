import type { Base } from "@bitbybit-dev/base";
import { beforeAll, describe, expect, it } from "vitest";
import type { Trial } from "../__test__/physics";
import { EARTH, FLOOR, gapsOf, heldPart, loadedEngine, trial, watchedEngine } from "../__test__/physics";
import { blockShape } from "../__test__/collisions";
import { FOUR_BAR, frameAt, GRIPPER, LAMP, LINKED_GRIPPER, Y } from "../__test__/mechanisms";
import { Simulation } from "../api/inputs/simulation-inputs";
import { SimulationService } from "../api/simulation-service";
import { along, distanceOf, gapOf, inRadians, lengthOf, placedPoint, times as scaled, turnedBy, turnFrom, turnVectorOf } from "../kinematics/geometry";
import type { EngineModule } from "./physics-types";
import { STEP } from "./physics.constants";
import { turnBack } from "./places";

const { mechanisms, cells, robots } = new SimulationService();
const { jointTypeEnum } = Simulation;
const PULL = 9.81;
const POINT: Base.InertiaTensor = { xx: 0, yy: 0, zz: 0, xy: 0, xz: 0, yz: 0 };
const STANDING: Base.Frame = { origin: [0, 0, 0], normal: [0, 1, 0], direction: [1, 0, 0] };

const pendulum = mechanisms.create({
    joints: [mechanisms.joint({ name: "pin", child: "rod", frame: frameAt([0, 0, 0]), passive: true })],
    links: [mechanisms.link({ name: "rod", mass: 2, center: [0, -0.5, 0], inertia: POINT })],
});

const leverWith = (motorForce: number): Simulation.Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: "shoulder", child: "arm", frame: frameAt([0, 0, 0]), motorForce, motorGive: 1 })],
    links: [mechanisms.link({ name: "arm", mass: 20, center: [1, 0, 0] })],
});

const looseBox = (perMeter = 1): Simulation.Cell => cells.create({
    objects: [cells.object({ name: "box", mechanism: { ...cells.part({ length: 0.2 * perMeter, width: 0.2 * perMeter, height: 0.1 * perMeter, mass: 2, frame: STANDING }), ...(perMeter === 1 ? {} : { unit: "mm" as const }) }, loose: true })],
});

const lumpAt = (origin: Base.Point3, normal: Base.Vector3): Simulation.Cell => cells.create({
    objects: [cells.object({ name: "lump", mechanism: cells.part({ length: 0.06, width: 0.04, height: 0.03, mass: 0.3, frame: { origin, normal, direction: [1, 0, 0] } }), loose: true })],
});

const placedCenter = ({ started: { scene: { nodes } }, run }: Trial, name: string): Base.Point3 => {
    const at = nodes.findIndex(({ piece, body }) => piece.name === name && body !== undefined);
    return placedPoint(run.places()[at]!, nodes[at]!.body!.center);
};

const SPIN_IN_STATE = 11;

const thrown = (engine: EngineModule, spin: Base.Vector3): Trial => {
    const flying = trial(engine, lumpAt([0, 0, 0], [0, 0, 1]), { gravity: [0, 0, 0] });
    const state = flying.run.state();
    state.set(spin, SPIN_IN_STATE);
    flying.run.restore(state);
    return flying;
};

const downhill = (degrees: number): Base.Vector3 => [PULL * Math.sin(inRadians(degrees)), -PULL * Math.cos(inRadians(degrees)), 0];

describe("a scene in the physics engine", () => {
    let engine: EngineModule;

    beforeAll(async () => { engine = await loadedEngine(); });

    const valuesAfter = (scene: Simulation.Mechanism | Simulation.Cell, seconds: number, asked: Parameters<typeof trial>[2]): number[] => [...trial(engine, scene, asked).until(seconds).values().values()].flat();

    it("starts where its values put it, whatever the joints are", () => {
        const values = [10, 20, 5, 3, 4, 50, 1, 2, 3, 40, 50, 60, 15, 5];

        const [started] = [...trial(engine, LAMP, { values, gravity: [0, 0, 0] }).run.values().values()];

        started!.forEach((value, at) => { expect(value).toBeCloseTo(values[at]!, 6); });
    });

    it("reads a loose part against what it stands on, wherever that is", () => {
        const arm = robots.sixAxisArm({});
        const cell = cells.create({ objects: [cells.object({ name: "robot", mechanism: arm }), cells.object({ name: "part", mechanism: cells.part({}), on: "robot", place: "tool", by: "base", loose: true })] });

        const values = trial(engine, cell, { values: [20, -40, 60, 10, 30, 0, 0, 0, 0, 0, 0, 0] }).run.values();

        values.get("part")!.forEach(value => { expect(value).toBeCloseTo(0, 6); });
    });

    it("swings a pendulum in the time the textbook gives", () => {
        const [degrees, length] = [5, 0.5];
        const swing = trial(engine, pendulum, { values: [degrees] });
        const passed: number[] = [];
        let before = degrees;

        swing.until(20, run => {
            const now = run.values().get("mechanism")![0]!;
            if (before > 0 && now <= 0) {
                passed.push(run.time);
            }
            before = now;
        });

        const period = (passed.at(-1)! - passed[0]!) / (passed.length - 1);
        const textbook = 2 * Math.PI * Math.sqrt(length / PULL) * (1 + inRadians(degrees) ** 2 / 16);
        expect(Math.abs(period / textbook - 1)).toBeLessThan(2e-4);
    });

    it("swings from the smallest angle too", () => {
        const swung = trial(engine, pendulum, { values: [0.5] }).until(Math.PI * Math.sqrt(0.5 / PULL));

        expect(swung.values().get("mechanism")![0]!).toBeCloseTo(-0.5, 2);
    });

    it("lets a part fall as far as the textbook says", () => {
        const [, height] = valuesAfter(looseBox(), 0.5, {});

        expect(Math.abs(height! / (-PULL * 0.5 ** 2 / 2) - 1)).toBeLessThan(0.01);
    });

    it("stays on a slope its friction can hold", () => {
        const [along] = valuesAfter(looseBox(), 2, { gravity: downhill(30), floor: FLOOR });

        expect(Math.abs(along!)).toBeLessThan(1e-3);
    });

    it("slides down a steeper one, held back by its friction as the textbook says", () => {
        const [slope, seconds] = [inRadians(33), 2];

        const [along] = valuesAfter(looseBox(), seconds, { gravity: downhill(33), floor: FLOOR });

        const friction = Math.tan(slope) - (2 * along!) / (PULL * seconds ** 2 * Math.cos(slope));
        expect(Math.abs(friction / 0.6 - 1)).toBeLessThan(0.005);
    });

    it.each([[20, 0.01], [60, 0.02], [200, 0.1]])("keeps the energy of a part that tumbles freely at %s radians a second", (spin, share) => {
        const flying = thrown(engine, [0.3 * spin, spin, 0.2 * spin]);
        const { xx, yy, zz } = flying.started.scene.nodes.find(({ joint }) => joint !== undefined)!.body!.inertia;
        const energies: number[] = [];
        let before = flying.run.places().at(-1)!.turn;

        flying.until(4, run => {
            const { turn } = run.places().at(-1)!;
            const turning = scaled(turnedBy(turnBack(turn), turnVectorOf(turnFrom(before, turn))), 1 / STEP);
            energies.push(along(turning.map(part => part ** 2), [xx, yy, zz]));
            before = turn;
        });

        expect(Math.max(...energies) / energies[0]!).toBeLessThan(1 + share);
        expect(Math.min(...energies) / energies[0]!).toBeGreaterThan(1 - share);
    });

    it("moves a part the same however far from the origin it was modelled", () => {
        const [near, far]: [Base.Point3, Base.Point3] = [[0, 0.3, 0], [7, 0.3, -5]];

        const moved = [near, far].map(origin => {
            const falling = trial(engine, lumpAt(origin, [0.3, 1, 0.2]), { floor: FLOOR });
            const before = placedCenter(falling, "lump");
            falling.until(0.6);
            return gapOf(placedCenter(falling, "lump"), before);
        });

        expect(distanceOf(moved[0]!, moved[1]!)).toBeLessThan(1e-5);
    });

    it("keeps a heap of parts that fell on each other in its tray", () => {
        const [half, deep] = [0.2, 0.3];
        const wall = (at: Base.Point3, length: number, width: number, height: number): Simulation.Mechanism => cells.part({ length, width, height, frame: { origin: at, normal: [0, 1, 0], direction: [1, 0, 0] } });
        const sides = [-1, 1].flatMap(side => [wall([side * (half + 0.05), 0, 0], 0.1, 4 * half, deep), wall([0, 0, side * (half + 0.05)], 2 * half, 0.1, deep)]);
        const lumps = Array.from({ length: 48 }, (_, at) => cells.object({
            name: `lump ${at}`, loose: true,
            mechanism: cells.part({ length: 0.08, width: 0.05, height: 0.03, mass: 0.5, frame: { origin: [0.12 * (at % 3 - 1), 0.2 + 0.1 * Math.floor(at / 9), 0.12 * (Math.floor(at / 3) % 3 - 1)], normal: [Math.sin(at), 1, Math.cos(2 * at)], direction: [1, 0, 0] } }),
        }));
        const cell = cells.create({ objects: [...sides.map((mechanism, at) => cells.object({ name: `wall ${at}`, mechanism })), ...lumps] });

        const fallen = trial(engine, cell, { floor: FLOOR });
        fallen.until(6);

        const lying = fallen.run.values();
        expect(fallen.run.isSound).toBe(true);
        expect(fallen.until(6.5).values()).toStrictEqual(lying);
        expect(lumps.map(({ name }) => placedCenter(fallen, name)).filter(([x, y, z]) => Math.max(Math.abs(x), Math.abs(z)) > half || y < 0 || y > deep)).toStrictEqual([]);
    });

    it("should let a large heap fall just as a small one does", () => {
        const scene = (count: number): Simulation.Cell => cells.create({ objects: Array.from({ length: count }, (_, at) => cells.object({ name: `box ${at}`, mechanism: cells.part({ frame: { ...STANDING, origin: [at, 1, 0] } }), loose: true })) });

        const [few, many] = [120, 121].map(count => trial(engine, scene(count), {}));

        expect([few!.text, many!.text].map(text => text.includes("solver=\"CG\""))).toStrictEqual([false, true]);
        expect(many!.until(0.2).values().get("box 7")![1]).toBeCloseTo(few!.until(0.2).values().get("box 7")![1]!, 9);
    });

    it.each([[0.8, 0.03, 0.3], [1.2, 0.03, 0], [1.8, 0.05, 0]])("stops a part that fell %s m on a thin sheet", (drop, height, lean) => {
        const sheet = cells.part({ length: 1, width: 1, height: 0.012, gripDepth: 0.01, frame: STANDING });
        const part = cells.part({ length: 0.06, width: 0.05, height, mass: 0.5, frame: { origin: [0, drop, 0], normal: [lean, 1, lean / 2], direction: [1, 0, 0] } });
        const cell = cells.create({ objects: [cells.object({ name: "sheet", mechanism: sheet }), cells.object({ name: "part", mechanism: part, loose: true })] });

        const fallen = trial(engine, cell);
        fallen.until(3);

        expect(placedCenter(fallen, "part")[1]).toBeCloseTo(0.012 + height / 2, 3);
    });

    it("gives the same in millimeters as in meters", () => {
        const asked = { gravity: downhill(33), floor: FLOOR };

        const [inMeters, inMillimeters] = [looseBox(), looseBox(1000)].map(cell => valuesAfter(cell, 1, asked));

        inMeters!.slice(0, 3).forEach((value, at) => { expect(inMillimeters![at]! / 1000).toBeCloseTo(value, 9); });
        inMeters!.slice(3).forEach((value, at) => { expect(inMillimeters![at + 3]!).toBeCloseTo(value, 6); });
    });

    it("gives the same numbers, to the last digit, when it is run again", () => {
        const asked = { gravity: downhill(33), floor: FLOOR };

        expect(valuesAfter(looseBox(), 1, asked)).toStrictEqual(valuesAfter(looseBox(), 1, asked));
    });

    it("goes on the same from a moment it remembers", () => {
        const sliding = trial(engine, looseBox(), { gravity: downhill(33), floor: FLOOR });
        const remembered = sliding.until(0.5).state();
        const first = sliding.until(1).values();

        sliding.run.restore(remembered);

        expect(sliding.run.time).toBeCloseTo(0.5, 9);
        expect(sliding.until(1).values()).toStrictEqual(first);
    });

    it("holds a weight with the force the lever asks for, and gives way by the motor's own measure", () => {
        const held = trial(engine, leverWith(400), {}).until(3);

        expect(held.forces[0]!).toBeCloseTo(20 * PULL * Math.cos(inRadians(held.values().get("mechanism")![0]!)), 1);
        expect(held.values().get("mechanism")![0]!).toBeCloseTo(-20 * PULL / 400, 2);
    });

    it("lets a weight down that its motor cannot hold", () => {
        const sunk = trial(engine, leverWith(150), {}).until(1);

        expect(sunk.forces).toStrictEqual([150]);
        expect(sunk.values().get("mechanism")![0]!).toBeLessThan(-3);
    });

    it("follows a motion closely, in meters as in degrees", () => {
        const wave = (time: number): number => 20 * (1 - Math.cos(Math.PI * time));
        const times = Array.from({ length: 401 }, (_, at) => at / 100);
        const arm = robots.sixAxisArm({});
        const follows = trial(engine, arm, { motion: { times, values: times.map(time => Array.from({ length: 6 }, () => wave(time))) } as Simulation.MechanismMotion });
        let farthest = 0;

        follows.until(4, run => { farthest = Math.max(farthest, ...[...run.values().values()][0]!.map(value => Math.abs(value - wave(run.time)))); });

        expect(farthest).toBeLessThan(1);
    });

    it.each([[0.2, 60], [2, 125], [5, 250]])("holds %s kg between fingers through friction alone, shaken for ten seconds", (mass, force) => {
        const { cell, motion } = heldPart(mass, force);
        const shaken = trial(engine, cell, { gravity: [0, PULL, 0], motion });
        const held = shaken.until(1).values().get("part")!.slice(0, 3) as Base.Point3;
        let slipped = 0;

        shaken.until(10, run => { slipped = Math.max(slipped, distanceOf(run.values().get("part")!.slice(0, 3) as Base.Point3, held)); });

        expect(slipped).toBeLessThan(5e-4);
    });

    it("drops a part the fingers press too weakly", () => {
        const { cell, motion } = heldPart(5, 40);

        const [, height] = trial(engine, cell, { gravity: [0, PULL, 0], motion }).until(3).values().get("part")!;

        expect(Math.abs(height!)).toBeGreaterThan(1);
    });

    it.each<[string, Partial<Simulation.MechanismJoint>]>([["straight", {}], ["turned by 10 degrees", { turnX: 10 }], ["turned by -20 degrees about another axis", { turnZ: -20 }]])("should stop a ball joint at its limit, measured from where its turns are 0: modelled %s", (_case, modelled) => {
        // Arrange
        const limit = 30;
        const hanging = mechanisms.create({
            joints: [{ ...mechanisms.joint({ name: "neck", type: jointTypeEnum.ball, child: "head", frame: frameAt([0, 0, 0]), swingLimit: limit, passive: true }), ...modelled }],
            links: [mechanisms.link({ name: "head", mass: 2, center: [0.5, 0, 0], inertia: { xx: 0.1, yy: 0.1, zz: 0.1, xy: 0, xz: 0, yz: 0 } })],
        });
        const falling = trial(engine, hanging, { values: [0, 0, 0] });
        let farthest = 0;

        // Act
        falling.until(1, run => { farthest = Math.max(farthest, lengthOf(run.values().get("mechanism") as Base.Vector3)); });

        // Assert
        expect(farthest).toBeGreaterThan(limit - 0.5);
        expect(farthest).toBeLessThan(limit + 1);
    });

    it("should start a ball joint modelled turned where its values put it", () => {
        // Arrange
        const turned = { ...LAMP, joints: LAMP.joints.map(joint => (joint.name === "neck" ? { ...joint, turnX: 15, turnY: -10, turnZ: 5 } : joint)) };
        const values = [10, 20, 5, 3, 4, 50, 1, 2, 3, 40, 50, 60, 15, 5];
        const modelled = mechanisms.pose({ mechanism: turned, values });

        // Act
        const started = trial(engine, turned, { values, gravity: [0, 0, 0] });

        // Assert
        [...started.run.values().values()][0]!.forEach((value, at) => { expect(value).toBeCloseTo(values[at]!, 6); });
        const head = started.run.places()[started.started.scene.nodes.findIndex(({ name }) => name === "head")]!;
        expect(distanceOf(placedPoint(head, [0, 0, 70]), modelled.connectors.find(({ name }) => name === "bulb")!.frame.origin)).toBeLessThan(1e-6);
    });

    it("keeps closed linkages closed while they carry and move", () => {
        const times = Array.from({ length: 301 }, (_, at) => at / 100);
        const motion = { times, values: times.map(time => [30 * Math.sin(Math.PI * time), 0, 0]) } as Simulation.MechanismMotion;

        const gaps = [[LINKED_GRIPPER, 0.04], [FOUR_BAR, 40]].map(([mechanism, size]) => {
            const moving = trial(engine, mechanism as Simulation.Mechanism, { motion });
            let widest = 0;
            moving.until(3, () => { widest = Math.max(widest, ...gapsOf(moving)); });
            return widest / (size as number);
        });

        gaps.forEach(gap => { expect(gap).toBeLessThan(2e-3); });
    });

    it("moves a joint that follows another with it", () => {
        const times = [0, 1, 2];
        const closing = trial(engine, GRIPPER, { motion: { times, values: [[2], [6], [6]] } as Simulation.MechanismMotion, gravity: [0, 0, 0] });

        const [left, right] = closing.until(2).places().slice(-2);

        expect(left!.move[0]).toBeCloseTo(4, 2);
        expect(right!.move[0]).toBeCloseTo(-4, 2);
    });

    it("keeps parts on a table and on each other, still and asleep", () => {
        const block = cells.part({ length: 0.2, width: 0.08, height: 0.1 });
        const cell = cells.create({ objects: [
            cells.object({ name: "table", mechanism: cells.table({ length: 1, height: 0.5, columns: 2 }) }),
            cells.object({ name: "lower", mechanism: block, on: "table", loose: true }), cells.object({ name: "upper", mechanism: block, on: "lower", place: "top", loose: true }),
        ] });
        const stands = trial(engine, cell, { floor: FLOOR });

        const values = [...stands.until(5).values().values()].flat();

        expect(Math.max(...values.slice(0, 3).map(Math.abs), ...values.slice(6, 9).map(Math.abs))).toBeLessThan(1e-3);
    });

    it("refuses a loop closed by a joint the engine cannot hold", () => {
        const slid = { ...FOUR_BAR, joints: FOUR_BAR.joints.map(joint => (joint.name === "closing" ? { ...joint, type: jointTypeEnum.slider } : joint)) };

        expect(() => trial(engine, slid, { gravity: EARTH })).toThrow("`scene` has `closing`, a slider joint that closes a loop, which physics cannot hold together yet; close the loop at a revolute, ball or fastened joint of it.");
    });

    it("should run an engine that gives its kinds as plain numbers as one that gives them wrapped", () => {
        // Arrange
        const plain = <Name extends string>(kinds: Readonly<Record<Name, number | { readonly value: number }>>, name: Name): number => {
            const kind = kinds[name];
            return typeof kind === "number" ? kind : kind.value;
        };
        const { mjtObj, mjtState } = engine;
        const numbered = watchedEngine(engine, {
            mjtObj: { mjOBJ_BODY: plain(mjtObj, "mjOBJ_BODY"), mjOBJ_JOINT: plain(mjtObj, "mjOBJ_JOINT") }, mjtState: { mjSTATE_INTEGRATION: plain(mjtState, "mjSTATE_INTEGRATION") },
        });

        // Act
        const [wrapped, bare] = [engine, numbered.engine].map(own => trial(own, FOUR_BAR).until(0.5));

        // Assert
        expect(bare!.values()).toStrictEqual(wrapped!.values());
        expect(bare!.state()).toStrictEqual(wrapped!.state());
    });

    it("should let a slippery part slide where the floor alone would hold it, as the textbook says", () => {
        // Arrange
        const [slope, seconds, slippery] = [inRadians(15), 1, 0.05];
        const { objects } = looseBox();
        const scene = { objects: objects.map(object => ({ ...object, mechanism: { ...object.mechanism, links: object.mechanism.links!.map(link => ({ ...link, friction: slippery })) } })) };

        // Act
        const [[held], [slid]] = [looseBox(), scene].map(cell => valuesAfter(cell, seconds, { gravity: downhill(15), floor: FLOOR })) as [number[], number[]];

        // Assert
        const textbook = PULL * (Math.sin(slope) - slippery * Math.cos(slope)) * seconds ** 2 / 2;
        expect(Math.abs(held!)).toBeLessThan(1e-3);
        expect(Math.abs(slid! / textbook - 1)).toBeLessThan(0.01);
    });

    it("should let a ball roll down a slope as fast as the textbook says", () => {
        // Arrange
        const [radius, seconds] = [0.1, 1];
        const ball: Simulation.ShapeBody = { type: "revolved", profile: [[0, 0], [radius, 0], [radius, 2 * radius], [0, 2 * radius]], rounding: radius, segments: 64, frames: [frameAt([0, 0, 0], Y)] };
        const mechanism: Simulation.Mechanism = { schemaVersion: 1, joints: [], connectors: [{ name: "base", link: "ball", frame: frameAt([0, 0, 0], Y) }], links: [{ name: "ball", mass: 1, center: [0, radius, 0], shape: { bodies: [ball], frame: frameAt([0, 0, 0]) } }] };
        const scene = cells.create({ objects: [cells.object({ name: "ball", mechanism, loose: true })] });
        const rolling = trial(engine, scene, { gravity: downhill(20), floor: FLOOR });
        const before = placedCenter(rolling, "ball");

        // Act
        rolling.until(seconds);

        // Assert
        const [far, up] = gapOf(placedCenter(rolling, "ball"), before);
        const textbook = 5 / 7 * PULL * Math.sin(inRadians(20)) * seconds ** 2 / 2;
        expect(Math.abs(far / textbook - 1)).toBeLessThan(0.02);
        expect(Math.abs(up)).toBeLessThan(1e-3);
    });

    it("should let a ball joint swing as far as it likes without a limit, and no further than its limit with one", () => {
        // Arrange
        const hanging = (swingLimit?: number): Simulation.Mechanism => mechanisms.create({
            joints: [mechanisms.joint({ name: "socket", type: jointTypeEnum.ball, child: "bob", frame: frameAt([0, 0, 0]), passive: true, ...(swingLimit === undefined ? {} : { swingLimit }) })],
            links: [mechanisms.link({ name: "bob", mass: 1, center: [0, 0, -1] })],
        });
        const widest = (mechanism: Simulation.Mechanism): number => {
            const swinging = trial(engine, mechanism, { gravity: [PULL, 0, 0] });
            let most = 0;
            swinging.until(2, () => { most = Math.max(most, Math.acos(-placedCenter(swinging, "mechanism")[2]) / inRadians(1)); });
            return most;
        };

        // Act
        const [free, limited] = [widest(hanging()), widest(hanging(40))];

        // Assert
        expect(free).toBeGreaterThan(170);
        expect(limited).toBeGreaterThan(39);
        expect(limited).toBeLessThan(42);
    });

    it.each<[string, Partial<Simulation.MechanismJoint>]>([
        ["a hinge", { type: jointTypeEnum.revolute, limits: { angle: [0, 0] } }],
        ["a hinge away from where it is modelled", { type: jointTypeEnum.revolute, angle: 20, limits: { angle: [20, 20] } }],
        ["a slider", { type: jointTypeEnum.slider, limits: { offset: [0, 0] } }],
        ["a ball joint", { type: jointTypeEnum.ball, limits: { swing: 0 } }],
    ])("should hold %s whose limits are one value", (_case, joint) => {
        // Arrange
        const locked: Simulation.Mechanism = {
            schemaVersion: 1, joints: [{ name: "pin", type: jointTypeEnum.revolute, child: "rod", frame: frameAt([0, 0, 0], [1, 0, 0]), passive: true, ...joint }],
            links: [{ name: "rod", mass: 2, center: [0, 0.5, 0.5] }],
        };
        const hanging = trial(engine, locked, { gravity: [-PULL, -PULL, 0] });
        const before = placedCenter(hanging, "mechanism");

        // Act
        hanging.until(1);

        // Assert
        expect(distanceOf(placedCenter(hanging, "mechanism"), before)).toBeLessThan(0.002);
    });

    const [crank, coupling, rocker, closing] = FOUR_BAR.joints as [Simulation.MechanismJoint, Simulation.MechanismJoint, Simulation.MechanismJoint, Simulation.MechanismJoint];

    const onARing = [crank, coupling, rocker, { ...closing, name: "eye", parent: "swinging bar", child: "ring", closesLoop: false }, { ...closing, type: jointTypeEnum.fastened, child: "ring" }];

    const turnOf = ({ run, started: { scene: { nodes } } }: Trial, name: string): Base.Quaternion => run.places()[nodes.findIndex(node => node.name === name)]!.turn;

    const degreesBetween = (first: Base.Quaternion, second: Base.Quaternion): number => lengthOf(turnVectorOf(turnFrom(first, second))) / inRadians(1);

    const cranked = (joints: Simulation.MechanismJoint[]): Trial => {
        const still = joints.filter(({ closesLoop }) => closesLoop !== true).slice(1).map(() => 0);
        return trial(engine, { ...FOUR_BAR, joints }, { motion: { schemaVersion: 1, times: [0, 1], values: [[0, ...still], [30, ...still]] } });
    };

    it.each<[string, Simulation.MechanismJoint[], string]>([
        ["a ball joint", [crank, coupling, rocker, { ...closing, type: jointTypeEnum.ball }], "connect"],
        ["a link fastened to another", onARing, "weld"],
        ["a joint to the ground", [crank, coupling, { ...closing, name: "end", closesLoop: false }, { ...rocker, closesLoop: true }], "connect"],
    ])("should keep a linkage closed by %s closed while it moves", (_case, joints, kept) => {
        // Arrange
        const moving = cranked(joints);
        const start = turnOf(moving, "swinging bar");
        let widest = 0;

        // Act
        moving.until(1, () => { widest = Math.max(widest, ...gapsOf(moving)); });

        // Assert
        expect(moving.text).toContain(`<${kept} `);
        expect(widest).toBeLessThan(40 * 2e-3);
        expect(degreesBetween(start, turnOf(moving, "swinging bar"))).toBeGreaterThan(3);
    });

    it("should turn a link with the one it is fastened to where that closes a loop", () => {
        // Arrange
        const moving = cranked(onARing);

        // Act
        moving.until(1);

        // Assert
        expect(degreesBetween(turnOf(moving, "long bar"), turnOf(moving, "swinging bar"))).toBeGreaterThan(3);
        expect(degreesBetween(turnOf(moving, "long bar"), turnOf(moving, "ring"))).toBeLessThan(0.1);
    });

    it("should let an arm turn that is modelled halfway in the floor", () => {
        // Arrange
        const sweeping = (height: number): Simulation.Mechanism => mechanisms.create({
            joints: [mechanisms.joint({ name: "post", child: "arm", frame: frameAt([0, 0, 0], Y), motorForce: 50 })],
            links: [{ name: "arm", mass: 1, center: [0.5, height, 0], shape: blockShape({ size: [1, 0.2, 0.2], at: [0.5, height, 0] }) }],
        });
        const motion: Simulation.MechanismMotion = { schemaVersion: 1, times: [0, 1], values: [[0], [90]] };

        // Act
        const [sunk, above] = [0, 0.3].map(height => trial(engine, sweeping(height), { motion, floor: FLOOR }));

        // Assert
        expect([sunk!, above!].map(({ text }) => text.includes("<exclude body1=\"world\" body2=\"arm\"/>"))).toStrictEqual([true, false]);
        expect(sunk!.run.inside).toStrictEqual([]);
        expect(sunk!.until(1.5).values().get("mechanism")![0]!).toBeCloseTo(above!.until(1.5).values().get("mechanism")![0]!, 3);
        expect(Math.abs(sunk!.run.values().get("mechanism")![0]! - 90)).toBeLessThan(0.5);
    });
});
