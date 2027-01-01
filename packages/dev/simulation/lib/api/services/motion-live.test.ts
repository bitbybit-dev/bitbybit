import type { Base } from "@bitbybit-dev/base";
import { LiveResult } from "@bitbybit-dev/base";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FOUR_BAR, frameAt, LAMP, SIX_AXIS_ARM, TWO_LINKS, Y } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { base } from "../../kinematics/geometry";
import { Simulation } from "../inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, motion, robots } = new SimulationService();

const distance = (startPoint: Base.Point3, endPoint: Base.Point3): number => base.point.distance({ startPoint, endPoint });

const originOf = ({ pose }: Simulation.LiveMechanism, connector: string): Base.Point3 => pose.connectors.find(({ name }) => name === connector)!.frame.origin;

const CARRIAGE = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "Rail", type: Simulation.jointTypeEnum.slider, child: "carriage", frame: frameAt([50, 0, 0], [1, 0, 0]), offset: 50, offsetLimits: [0, 400] }),
        mechanisms.joint({ name: "Turntable", parent: "carriage", child: "plate", frame: frameAt([50, 0, 20], [0, 0, 1]), angle: 90 }),
        mechanisms.joint({ name: "Lift", type: Simulation.jointTypeEnum.cylindrical, parent: "plate", child: "cup", frame: frameAt([50, 0, 40]) }),
    ],
    connectors: [mechanisms.connector({ name: "tray", link: "plate", frame: frameAt([150, 0, 20]) })],
});

describe("a live mechanism", () => {
    let live: Simulation.LiveMechanism;

    beforeEach(() => {
        live = motion.live({ mechanism: SIX_AXIS_ARM, values: [20, 10, 20, 0, 30, 0] });
    });

    describe("what it holds", () => {
        it("should stand at the values it starts from, as `mechanisms.pose` does", () => {
            // Assert
            expect(live.pose).toEqual(mechanisms.pose({ mechanism: SIX_AXIS_ARM, values: [20, 10, 20, 0, 30, 0] }));
            expect([live.reached, live.clock]).toEqual([true, undefined]);
        });

        it("should give each joint value with its limits, for a dial to show", () => {
            // Act
            const value = live.describe("elbow.angle");

            // Assert
            expect(value).toEqual({ value: 20, name: "elbow", min: -150, max: 150, step: 1, typedStep: 0, unit: "°" });
        });

        it("should give the place and the turn of each connector", () => {
            // Act
            const [place, turn] = ["tool.position", "tool.turn"].map(key => live.describe(key));

            // Assert
            const { frame } = live.pose.connectors[0]!;
            expect(place).toEqual({ value: frame.origin, name: "tool" });
            expect(turn).toEqual({ value: base.transforms.quaternionFromFrame({ frame }), name: "tool" });
        });

        it("should have no value under any other name", () => {
            // Act
            const values = ["elbow", "elbow.offset", "tool.angle", ""].map(key => live.describe(key));

            // Assert
            expect(values).toEqual([undefined, undefined, undefined, undefined]);
        });

        it("should not follow a change to the mechanism it was made from", () => {
            // Arrange
            const mechanism = structuredClone(TWO_LINKS);
            const own = motion.live({ mechanism });
            mechanism.joints[1]!.limits!.angle![1] = 10;

            // Act
            own.commit({ "elbow.angle": 90 });

            // Assert
            expect([own.values[1], own.describe("elbow.angle")!.max]).toEqual([expect.closeTo(90, 6), 150]);
        });

        it("should say so when its loops do not close where it is stood", () => {
            // Arrange
            const apart: Readonly<Record<string, [number, number]>> = { crank: [80, 100], coupling: [150, 170] };
            const joints = FOUR_BAR.joints.map(joint => ({ ...joint, ...(apart[joint.name] === undefined ? {} : { limits: { angle: apart[joint.name] } }) }));
            const linkage = motion.live({ mechanism: { ...FOUR_BAR, joints } });

            // Act
            linkage.standAt([90, 160, 0]);

            // Assert
            expect([linkage.reached, linkage.message]).toEqual([false, "The loops cannot close from here."]);
        });

        it("should go back to where it started, with what it said there", () => {
            // Arrange
            const far = mechanisms.pointTarget({ connector: "hand", point: [10_000, 0, 0] });
            const standing = motion.live({ mechanism: TWO_LINKS, targets: [far] });
            const start = [standing.values, standing.reached, standing.message];
            standing.standAt([10, 80]);

            // Act
            standing.goBack();

            // Assert
            expect([standing.values, standing.reached, standing.message]).toEqual(start);
            expect([standing.reached, standing.pulled]).toEqual([false, false]);
        });

        it("should hand out its values as a copy", () => {
            // Act
            live.values[0] = 99;

            // Assert
            expect(live.values[0]).toBe(20);
        });
    });

    describe("limits and steps", () => {
        it("should name the values of a joint that has several, and give an open end room by the mechanism's size", () => {
            // Arrange
            const cart = motion.live({ mechanism: CARRIAGE });
            const { size } = mechanisms.inspect({ mechanism: CARRIAGE });

            // Act
            const values = ["Rail.offset", "Lift.angle", "Lift.offset"].map(key => cart.describe(key)!);

            // Assert
            expect(values.map(({ name }) => name)).toEqual(["Rail", "Lift angle", "Lift offset"]);
            expect(values[0]).toEqual({ value: 50, name: "Rail", min: 0, max: 400, step: 1, typedStep: 0 });
            expect(size).toBeCloseTo(107.7, 1);
            expect(values[2]).toMatchObject({ min: -108, max: 108, step: 1 });
        });

        it("should drag by whole steps from 0 where a limit lies between two, and still stop at the limit itself", () => {
            // Arrange
            const door = motion.live({
                mechanism: mechanisms.create({
                    joints: [
                        mechanisms.joint({ name: "Hinge", child: "door", frame: frameAt([0, 0, 0]), angleLimits: [-85.94366926962348, 90.0002] }),
                        mechanisms.joint({ name: "Bolt", type: Simulation.jointTypeEnum.slider, parent: "door", child: "bolt", frame: frameAt([100, 0, 0]), offsetLimits: [0.3, 44.7] }),
                    ],
                }),
                values: [0, 1],
            });

            // Act
            const ends = ["Hinge.angle", "Bolt.offset"].map(key => door.describe(key)!);
            door.commit({ "Hinge.angle": -86 });

            // Assert
            expect(ends).toMatchObject([{ min: -86, max: 90, step: 1 }, { min: 0, max: 45, step: 0.5 }]);
            expect(door.values[0]).toBeCloseTo(-85.94366926962348, 6);
            expect(door.value.joints.map(({ stopped }) => stopped)).toEqual([true, false]);
            expect(door.describe("Hinge.angle")).toMatchObject({ value: -85.9 });
        });

        it.each([[90, 90], [180, 180], [-180, -180], [181, -179], [-725, -5]])("should write a joint without limits as an angle of one turn: at %d degrees as %d", (angle, value) => {
            // Arrange
            const cart = motion.live({ mechanism: CARRIAGE });

            // Act
            cart.standAt([50, angle, 0, 0]);

            // Assert
            expect(cart.describe("Turntable.angle")).toMatchObject({ value, min: -180, max: 180 });
            expect(cart.values[1]).toBe(angle);
        });

        it("should turn a joint without limits on past half a turn, and what is geared to it too", () => {
            // Arrange
            const geared = mechanisms.create({
                joints: [
                    mechanisms.joint({ name: "Wheel", child: "wheel", frame: frameAt([0, 0, 0]) }),
                    mechanisms.joint({ name: "Pinion", child: "pinion", frame: frameAt([30, 0, 0]), follows: "Wheel", ratio: -0.25 }),
                ],
                connectors: [mechanisms.connector({ name: "mark", link: "pinion", frame: frameAt([40, 0, 0]) })],
            });
            const wheels = motion.live({ mechanism: geared, values: [178] });
            const before = originOf(wheels, "mark");

            // Act
            wheels.preview({ "Wheel.angle": -178 });
            wheels.commit({ "Wheel.angle": -176 });

            // Assert
            expect(wheels.values[0]).toBeCloseTo(184, 9);
            expect(distance(originOf(wheels, "mark"), before)).toBeLessThan(0.3);
            expect(wheels.describe("Wheel.angle")).toMatchObject({ value: -176 });
        });

        it("should give a joint with limits beyond a turn its whole range", () => {
            // Act
            live.commit({ "spin.angle": 300 });

            // Assert
            expect([live.values[5], live.describe("spin.angle")]).toEqual([expect.closeTo(300, 9), { value: 300, name: "spin", min: -360, max: 360, step: 1, typedStep: 0, unit: "°" }]);
        });

        it("should write whole degrees while it moves and one decimal at rest", () => {
            // Act
            live.preview({ "elbow.angle": 33.46 });
            const during = live.describe("elbow.angle")!.value;
            live.commit({ "elbow.angle": 33.46 });

            // Assert
            expect([during, live.describe("elbow.angle")!.value]).toEqual([33, 33.5]);
            expect(live.values[2]).toBeCloseTo(33.46, 9);
        });
    });

    describe("pulling", () => {
        it("should bring a connector to the place it is pulled to, joint limits kept", () => {
            // Arrange
            const goal: Base.Point3 = [450, 200, 600];

            // Act
            live.commit({ "tool.position": goal });

            // Assert
            expect(distance(originOf(live, "tool"), goal)).toBeLessThan(1e-3);
            expect([live.reached, live.message]).toEqual([true, "The target is met."]);
        });

        it("should keep the turn that comes with the place, and the place when only the turn changes", () => {
            // Arrange
            const goal: Base.Point3 = [450, 100, 600];
            const turn = base.transforms.quaternionFromAxisAngle({ axis: Y, angle: 180 });
            live.commit({ "tool.position": goal, "tool.turn": turn });
            const both = live.pose.connectors[0]!.frame;

            // Act
            live.commit({ "tool.turn": base.transforms.quaternionFromAxisAngle({ axis: Y, angle: 150 }) });

            // Assert
            const after = live.pose.connectors[0]!.frame;
            expect([distance(both.origin, goal), distance(both.normal, [0, 0, -1]), distance(after.origin, goal), distance(after.normal, [0.5, 0, -Math.sqrt(3) / 2])].every(miss => miss < 1e-3)).toBe(true);
        });

        it("should turn a connector on the spot where the pull began, also after a turn that took it away from there", () => {
            // Arrange
            const from = originOf(live, "tool");
            const turned = live.describe("tool.turn")!.value as Base.Quaternion;
            const turnedBy = (angle: number): Simulation.LiveChanges =>
                ({ "tool.turn": base.transforms.quaternionCombine({ first: turned, second: base.transforms.quaternionFromAxisAngle({ axis: Y, angle }) }) });

            // Act
            for (let angle = 5; angle <= 120; angle += 5) {
                live.preview(turnedBy(angle));
            }
            const away = distance(originOf(live, "tool"), from);
            live.commit(turnedBy(40));

            // Assert
            expect(away).toBeGreaterThan(50);
            expect(distance(originOf(live, "tool"), from)).toBeLessThan(1e-3);
        });

        it("should follow a pointer step by step and end where it does", () => {
            // Arrange
            const from = originOf(live, "tool");

            // Act
            const misses = Array.from({ length: 40 }, (_, at): number => {
                const goal: Base.Point3 = [from[0] - at * 4, from[1] + at * 5, from[2] - at * 3];
                live.preview({ "tool.position": goal });
                return distance(originOf(live, "tool"), goal);
            });

            // Assert
            expect(Math.max(...misses)).toBeLessThan(0.01);
        });

        it("should turn one joint and leave the others as they are", () => {
            // Act
            live.preview({ "bend.angle": -45 });

            // Assert
            expect(live.values).toEqual([20, 10, 20, 0, expect.closeTo(-45, 9), 0]);
        });

        it("should turn a joint no further than its limit and say so", () => {
            // Act
            live.preview({ "elbow.angle": 170 });

            // Assert
            expect(live.values[2]).toBeCloseTo(150, 6);
            expect(live.reached).toBe(false);
            expect(live.message).toContain("with `elbow` at its limit");
        });

        it("should keep what it holds while something else is pulled", () => {
            // Arrange
            const held = motion.live({ mechanism: SIX_AXIS_ARM, targets: [mechanisms.directionTarget({ connector: "tool", direction: [0, 0, -1], must: true })] });

            // Act
            held.commit({ "tool.position": [500, 150, 450] });

            // Assert
            const { origin, normal } = held.pose.connectors[0]!.frame;
            expect([distance(origin, [500, 150, 450]) < 1e-2, distance(normal, [0, 0, -1]) < 1e-3]).toEqual([true, true]);
        });

        it("should keep the loops of a linkage closed while a joint of it is turned", () => {
            // Arrange
            const linkage = motion.live({ mechanism: FOUR_BAR });

            // Act
            linkage.commit({ "crank.angle": -60 });

            // Assert
            expect([linkage.pose.closed, linkage.describe("crank.angle")!.value]).toEqual([true, -60]);
        });

        it("should turn one motor of a delta robot and leave the others as they are", () => {
            // Arrange
            const robot = motion.live({ mechanism: robots.delta({}) });
            const motorsOf = (): number[] => ["arm 1", "arm 2", "arm 3"].map(name => robot.describe(`${name}.angle`)!.value as number);

            // Act
            robot.preview({ "arm 2.angle": 15 });
            robot.preview({ "arm 2.angle": 30 });
            const during = motorsOf();
            robot.commit({ "arm 2.angle": 30 });

            // Assert
            expect([during, motorsOf(), robot.pose.closed, robot.reached]).toEqual([[0, 30, 0], [0, 30, 0], true, true]);
        });

        it("should turn a joint with a motor before it keeps another one of the same linkage where it was", () => {
            // Arrange
            const joints = FOUR_BAR.joints.map(joint => (joint.name === "coupling" ? { ...joint, passive: true } : joint));
            const linkage = motion.live({ mechanism: { ...FOUR_BAR, joints } });

            // Act
            linkage.commit({ "crank.angle": -60 });

            // Assert
            expect([linkage.values[0], linkage.pose.closed, linkage.message]).toEqual([expect.closeTo(-60, 6), true, "The target is met."]);
        });

        it("should name only the joint that was turned when it cannot be, not the motors that stay", () => {
            // Arrange
            const mechanism = robots.delta({});
            const point = originOf(motion.live({ mechanism }), "tool");
            const robot = motion.live({ mechanism, targets: [mechanisms.pointTarget({ connector: "tool", point, must: true })] });

            // Act
            robot.commit({ "arm 2.angle": 20 });

            // Assert
            expect([robot.reached, robot.message]).toEqual([false, "Stopped 20 degrees away from target 2, the joint `arm 2`."]);
        });

        it("should keep its middle of mass above what it stands on", () => {
            // Arrange
            const support: Base.Point3[] = [[-20, -20, 0], [60, -20, 0], [60, 20, 0], [-20, 20, 0]];
            const standing = motion.live({ mechanism: TWO_LINKS, values: [0, 0], support, up: [0, 0, 1] });

            // Act
            standing.commit({ "hand.position": [0, 110, 0] });

            // Assert
            expect(mechanisms.centerOfMass({ mechanism: TWO_LINKS, values: standing.values })[1]).toBeLessThan(20.001);
            expect([standing.reached, standing.message]).toEqual([false, expect.stringContaining("from target 1, the connector `hand`")]);
        });

        it("should go back to where it stood when the pull is given up, and only then", () => {
            // Arrange
            const before = live.values;
            live.preview({ "tool.position": [450, 200, 600] });
            live.preview({ "tool.position": [400, 250, 600] });

            // Act
            live.cancel();
            const back = live.values;
            live.commit({ "bend.angle": 5 });
            live.cancel();

            // Assert
            expect(back).toEqual(before);
            expect(live.values[4]).toBeCloseTo(5, 9);
        });

        it("should say again what it said before a pull that is given up", () => {
            // Arrange
            live.commit({ "tool.position": [5000, 0, 0] });
            const said = [live.reached, live.message];
            live.preview({ "elbow.angle": 10 });

            // Act
            live.cancel();

            // Assert
            expect(said).toEqual([false, expect.stringContaining("from target 1, the connector `tool`")]);
            expect([live.reached, live.message]).toEqual(said);
        });

        it("should be held from the first move of a hand until that lets go or gives up", () => {
            // Arrange
            const held = [live.held];
            const steps = [
                () => { live.preview({ "bend.angle": 5 }); }, () => { live.commit({ "bend.angle": 6 }); },
                () => { live.preview({ "bend.angle": 7 }); }, () => { live.cancel(); },
            ];

            // Act
            steps.forEach(step => {
                step();
                held.push(live.held);
            });

            // Assert
            expect(held).toEqual([false, true, false, true, false]);
        });

        it.each<[string, Simulation.LiveChanges, string]>([
            ["a name it does not have", { "elbow.angel": 3 }, "`elbow.angel` is no value of the mechanism, which has base.angle"],
            ["a text for an angle", { "elbow.angle": "3" }, "`elbow.angle` must be a finite number"],
            ["two numbers for a place", { "tool.position": [1, 2] }, "`tool.position` must be a point"],
            ["a turn of nothing", { "tool.turn": [0, 0, 0, 0] }, "`tool.turn` must be a turn of four finite numbers"],
        ])("should refuse %s and stay where it is", (_, changes, message) => {
            // Arrange
            const before = live.pose;

            // Act
            const refused = refusal(() => live.preview(changes));

            // Assert
            expect(refused).toMatchObject({ property: "changes", message: expect.stringContaining(message) });
            expect(live.pose).toBe(before);
        });
    });

    describe("telling", () => {
        it("should tell after each move, with the new pose in place", () => {
            // Arrange
            const told: number[] = [];
            live.subscribe(() => told.push(Math.round(live.values[4]!)));

            // Act
            live.preview({ "bend.angle": 1 });
            live.commit({ "bend.angle": 2 });
            live.standAt([0, 0, 0, 0, 3, 0]);
            live.cancel();

            // Assert
            expect(told).toEqual([1, 2, 3]);
        });
    });

    it("should tell when it is let go of, once, and nobody after", () => {
        // Arrange
        const handles: number[] = [];
        live.subscribe(() => { handles.push(live.handles.length); });

        // Act
        live.dispose();
        live.dispose();
        live.standAt([0, 0, 0, 0, 0, 0]);

        // Assert
        expect(handles).toEqual([0]);
    });

    it("should be told to whoever asked about what is made, once it is disposed of", () => {
        // Arrange
        const left = new Set<unknown>();
        const watched = new SimulationService({
            made: made => {
                left.add(made);
                return () => { left.delete(made); };
            },
        });
        const [first, second] = [1, 2].map(() => watched.motion.live({ mechanism: SIX_AXIS_ARM }));
        const before = [...left];

        // Act
        first!.dispose();

        // Assert
        expect([before, [...left]]).toStrictEqual([[first, second], [second]]);
    });

    it("should let go once of what was disposed of while whoever asked was told of it", () => {
        // Arrange
        const letGo = vi.fn();
        const watched = new SimulationService({
            made: made => {
                made.dispose();
                return letGo;
            },
        });

        // Act
        const arm = watched.motion.live({ mechanism: SIX_AXIS_ARM });
        arm.dispose();

        // Assert
        expect(letGo).toHaveBeenCalledTimes(1);
    });

    it("should come to rest with a recipe that reads it and stands it within bounds", () => {
        // Arrange
        const limit = vi.fn(() => { live.standAt(live.values.map(value => Math.min(value, 15))); });
        const limited = new LiveResult(limit);
        const leave = limited.subscribe(() => undefined);

        // Act
        const runs = [1, 2, 3, 4].map(() => {
            void limited.value;
            return limit.mock.calls.length;
        });
        leave();

        // Assert
        expect(live.values).toEqual([15, 10, 15, 0, 15, 0].map(value => expect.closeTo(value, 9) as number));
        expect(runs.at(-1)).toBe(runs.at(-2));
    });

    describe("dials and rails", () => {
        it("should lay a dial round a joint, its 0 where the joint is at 0 degrees", () => {
            // Arrange
            const cart = motion.live({ mechanism: CARRIAGE, values: [250, 30, 0, 0] });

            // Act
            const dial = cart.dialOf("Turntable");

            // Assert
            expect(dial).toEqual({ center: [250, 0, 20], axis: [0, 0, 1], zero: [expect.closeTo(0, 12), expect.closeTo(-1, 12), 0], radius: expect.closeTo(cart.pose.linkLength * 0.3, 9) });
            expect(cart.dialOf("Turntable", 7).radius).toBe(7);
        });

        it("should point a dial's hand where the joint has turned to", () => {
            // Arrange
            const { frame: { direction: atRest } } = CARRIAGE.joints[1]!;
            const cart = motion.live({ mechanism: CARRIAGE, values: [50, 90, 0, 0] });

            // Act
            const { zero, axis } = cart.dialOf("Turntable");

            // Assert
            const hand = base.transforms.quaternionRotateVector({ quaternion: base.transforms.quaternionFromAxisAngle({ axis, angle: 90 }), vector: zero });
            expect(distance(hand, atRest)).toBeLessThan(1e-12);
        });

        it("should start the dial of a planar joint at the direction it slides along, however far it is modelled turned", () => {
            // Arrange
            const mouse = mechanisms.create({ joints: [{ name: "Mouse", type: "planar", child: "mouse", frame: { origin: [5, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, x: 5, angle: 90 }] });

            // Act
            const { zero, center } = motion.live({ mechanism: mouse, values: [8, 2, 45] }).dialOf("Mouse", 1);

            // Assert
            expect(zero).toEqual([1, 0, 0]);
            expect(center).toEqual([8, 2, 0].map(value => expect.closeTo(value, 9) as number));
        });

        it("should slide the dial of a joint that also slides", () => {
            // Arrange
            const cart = motion.live({ mechanism: CARRIAGE, values: [50, 90, 0, 15] });

            // Act
            const { center } = cart.dialOf("Lift");

            // Assert
            expect(distance(center, [50, 0, 55])).toBeLessThan(1e-9);
        });

        it("should start a rail where the offset is 0", () => {
            // Arrange
            const cart = motion.live({ mechanism: CARRIAGE, values: [250, 0, 0, 0] });

            // Act
            const rail = cart.railOf("Rail");

            // Assert
            expect(rail).toEqual({ from: [0, 0, 0], direction: [1, 0, 0] });
        });

        it.each([
            ["a dial of a rail", (): unknown => motion.live({ mechanism: CARRIAGE }).dialOf("Rail"), "`Rail`, which is no joint that turns about one axis: there are `Turntable`, `Lift`"],
            ["a rail where nothing slides", (): unknown => motion.live({ mechanism: TWO_LINKS }).railOf("Elbow"), "no joint that slides along one axis: there is none"],
            ["a rail of a hinge", (): unknown => motion.live({ mechanism: CARRIAGE }).railOf("Turntable"), "no joint that slides along one axis: there are `Rail`, `Lift`"],
            ["a dial of a rail beside one hinge", (): unknown => motion.live({ mechanism: { ...CARRIAGE, joints: CARRIAGE.joints.slice(0, 2) } }).dialOf("Rail"), "no joint that turns about one axis: there is `Turntable`."],
            ["a rail of an arm", (): unknown => motion.live({ mechanism: SIX_AXIS_ARM }).railOf("elbow"), "there is none"],
            ["a dial of nothing", (): unknown => motion.live({ mechanism: LAMP }).dialOf("nose"), "`nose`"],
        ])("should refuse %s and name the joints that have one", (_, act, message) => {
            // Act
            const refused = refusal(act);

            // Assert
            expect(refused).toMatchObject({ property: "joint", message: expect.stringContaining(message) });
        });
    });
});
