import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt, SIX_AXIS_ARM, Y, Z } from "../../__test__/mechanisms";
import { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, robots } = new SimulationService();
const { jointTypeEnum } = Simulation;
const X: Base.Vector3 = [1, 0, 0];

const connectorAt = (mechanism: Simulation.Mechanism, values: number[]): Base.Frame => mechanisms.pose({ mechanism, values }).connectors[0]!.frame;
const limited = (most: Readonly<Record<string, number>>): Simulation.Mechanism => ({
    ...SIX_AXIS_ARM, joints: SIX_AXIS_ARM.joints.map(joint => (most[joint.name] === undefined ? joint : { ...joint, limits: { angle: [-most[joint.name]!, most[joint.name]!] } })),
});
const nearTo = (values: readonly number[], wanted: readonly number[]): boolean => values.every((value, at) => Math.abs(value - wanted[at]!) < 1e-4);
const joint = (name: string, parent: string | undefined, child: string, origin: Base.Point3, normal: Base.Vector3): Simulation.MechanismJoint =>
    mechanisms.joint({ name, child, frame: frameAt(origin, normal), ...(parent === undefined ? {} : { parent }) });

describe("every pose for a frame at the edges", () => {
    it("should share a turn between two joints of a straight wrist when one alone would pass its limit", () => {
        // Arrange
        const mechanism = limited({ roll: 10, spin: 10 });
        const frame = connectorAt(mechanism, [10, 20, 30, 8, 0, 8]);

        // Act
        const { poses, complete } = mechanisms.posesFor({ mechanism, connector: "tool", frame, values: [10, 20, 30, 0, 0, 0] });

        // Assert
        const [, , , roll, bend, spin] = poses[0]!;
        expect(roll! + spin!).toBeCloseTo(16, 6);
        expect(Math.max(roll!, spin!)).toBeLessThanOrEqual(10);
        expect(bend).toBeCloseTo(0, 6);
        expect(complete).toBe(false);
    });

    it("should not call an empty list complete when a straight wrist leaves its poses open", () => {
        // Arrange
        const frame = connectorAt(SIX_AXIS_ARM, [10, 20, 30, 40, 0, 40]);

        // Act
        const found = mechanisms.posesFor({ mechanism: limited({ base: 5, roll: 10, spin: 10 }), connector: "tool", frame });

        // Assert
        expect(found).toMatchObject({ poses: [], complete: false });
        expect(found.beyondLimits).toBeGreaterThan(0);
        expect(found.message).toMatch(/^No pose was found that stands the connector there\./);
    });

    it("should count the poses beyond the limits when the list is complete and empty", () => {
        // Arrange
        const frame = connectorAt(SIX_AXIS_ARM, [60, 20, 30, 40, 50, 60]);

        // Act
        const found = mechanisms.posesFor({ mechanism: limited({ base: 5 }), connector: "tool", frame });

        // Assert
        expect(found).toMatchObject({ poses: [], complete: true });
        expect(found.beyondLimits).toBeGreaterThan(1);
    });

    it("should say that three upright axes in a row leave no end of poses, though the wrist meets in a point", () => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                joint("first", undefined, "a", [0, 0, 0], Z), joint("second", "a", "b", [300, 0, 0], Z), joint("third", "b", "c", [600, 0, 0], Z),
                joint("roll", "c", "d", [900, 0, 100], X), joint("bend", "d", "e", [900, 0, 100], Y), joint("spin", "e", "f", [900, 0, 100], X),
            ],
            connectors: [mechanisms.connector({ name: "tool", link: "f", frame: frameAt([1000, 0, 100], X) })],
        });
        const values = [10, 40, 30, 20, 40, 10];

        // Act
        const found = mechanisms.posesFor({ mechanism, connector: "tool", frame: connectorAt(mechanism, values), values });

        // Assert
        expect(found).toMatchObject({ poses: [], complete: false });
        expect(found.message).toMatch(/^There is no end of poses/);
    });

    it("should turn a lead screw by whole turns only where the nut it drives comes round with it, which it does not", () => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "screw", child: "spindle", frame: frameAt([0, 0, 0]) }),
                mechanisms.joint({ name: "nut", type: jointTypeEnum.slider, child: "slide", frame: frameAt([0, 0, 0]), follows: "screw", ratio: 5 / 360 }),
            ],
            connectors: [mechanisms.connector({ name: "table", link: "slide", frame: frameAt([0, 0, 0]) })],
        });

        // Act
        const found = [4, 23, -11].map(height => mechanisms.posesFor({ mechanism, connector: "table", frame: frameAt([0, 0, height]) }).poses);

        // Assert
        found.forEach(poses => expect(poses).toHaveLength(1));
        expect(nearTo(found.map(([pose]) => pose![0]!), [288, 1656, -792])).toBe(true);
    });

    it("should stand what a slower gear turns at the frame, whichever turn of the faster one it takes", () => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "motor", child: "pinion", frame: frameAt([0, 0, 0]) }),
                mechanisms.joint({ name: "table", child: "wheel", frame: frameAt([0, 0, 0]), follows: "motor", ratio: 0.25 }),
            ],
            connectors: [mechanisms.connector({ name: "tool", link: "wheel", frame: frameAt([10, 0, 0]) })],
        });
        const frame = connectorAt(mechanism, [480]);

        // Act
        const { poses } = mechanisms.posesFor({ mechanism, connector: "tool", frame });

        // Assert
        expect(poses.length).toBeGreaterThan(0);
        poses.forEach(pose => expect(nearTo(connectorAt(mechanism, pose).origin, frame.origin)).toBe(true));
    });

    it("should find poses of an arm with three parallel axes where its wrist stands straight, and not call the list complete", () => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                joint("base", undefined, "a", [0, 0, 0], Z), joint("shoulder", "a", "b", [0, 0, 89], Y), joint("elbow", "b", "c", [425, 0, 89], Y),
                joint("tilt", "c", "d", [817, 109, 89], Y), joint("turn", "d", "e", [817, 109, -6], Z), joint("spin", "e", "f", [817, 191, -6], Y),
            ],
            connectors: [mechanisms.connector({ name: "tool", link: "f", frame: frameAt([817, 191, -6], Y) })],
        });
        const frame = connectorAt(mechanism, [22, -42, 30, -87, 0, 119]);

        // Act
        const { poses, complete, message } = mechanisms.posesFor({ mechanism, connector: "tool", frame });

        // Assert
        expect(poses.length).toBeGreaterThan(0);
        expect(poses.length).toBeLessThanOrEqual(8);
        poses.forEach(pose => expect(nearTo(connectorAt(mechanism, pose).origin, frame.origin)).toBe(true));
        expect(complete).toBe(false);
        expect(message).toMatch(/there may be more\.$/);
    });

    it("should list half a turn to the left and to the right as one pose of an arm that is searched", () => {
        // Arrange
        const mechanism = robots.ufactory({});

        // Act
        const { poses } = mechanisms.posesFor({ mechanism, connector: "tool", frame: mechanisms.pose({ mechanism }).connectors.find(({ name }) => name === "tool")!.frame });

        // Assert
        const turned = poses.map(pose => pose.map(value => Math.round(((value % 360) + 360) % 360) % 360).join(" "));
        expect(poses.length).toBeGreaterThan(1);
        expect(new Set(turned).size).toBe(poses.length);
    });

    it("should list a height of a lift once, whichever way the folding arm beside it bends", () => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [
                mechanisms.joint({ name: "lift", type: jointTypeEnum.slider, child: "platform", frame: frameAt([0, 10, 0], Y) }),
                { ...joint("shoulder", undefined, "lower", [10, 0, 0], Z), passive: true }, { ...joint("elbow", "lower", "upper", [15, 5, 0], Z), passive: true },
                mechanisms.joint({ name: "hinge", parent: "upper", child: "platform", frame: frameAt([10, 10, 0], Z), closesLoop: true }),
            ],
            connectors: [mechanisms.connector({ name: "top", link: "platform", frame: frameAt([0, 10, 0], Y) })],
        });

        // Act
        const { poses } = mechanisms.posesFor({ mechanism, connector: "top", frame: frameAt([0, 12, 0], Y) });

        // Assert
        expect(poses.map(([height]) => height)).toStrictEqual([expect.closeTo(2, 6)]);
    });

    it("should list the poses of an arm that starts with its wrist straight", () => {
        // Arrange
        const values = [20, 10, 30, 40, 50, 60];

        // Act
        const found = mechanisms.posesFor({ mechanism: SIX_AXIS_ARM, connector: "tool", frame: connectorAt(SIX_AXIS_ARM, values), values: [0, 0, 0, 0, 0, 0] });

        // Assert
        expect(found.complete).toBe(true);
        expect(found.poses.some(pose => pose.every((value, at) => Math.abs(value - values[at]!) < 1e-6))).toBe(true);
    });
});
