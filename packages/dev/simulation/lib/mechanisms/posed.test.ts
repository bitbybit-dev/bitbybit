import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt, FOUR_BAR, GRIPPER, LAMP, SIX_AXIS_ARM, TWO_LINKS } from "../__test__/mechanisms";
import { Simulation } from "../api/inputs/simulation-inputs";
import { SimulationService } from "../api/simulation-service";

const { mechanisms } = new SimulationService();
const { jointTypeEnum } = Simulation;

const linkOf = (pose: Simulation.MechanismPose, name: string): Simulation.LinkPose => pose.links.find(({ link }) => link === name)!;
const linesOf = (pose: Simulation.MechanismPose, name: string): Base.Line3[] => linkOf(pose, name).lines;
const jointOf = (pose: Simulation.MechanismPose, name: string): Simulation.JointPose => pose.joints.find(joint => joint.name === name)!;
const expectPoint = (found: Base.Point3, expected: Base.Point3): void => {
    found.forEach((part, at) => { expect(part).toBeCloseTo(expected[at]!, 9); });
};
const expectLines = (found: Base.Line3[], expected: [Base.Point3, Base.Point3][]): void => {
    expect(found).toHaveLength(expected.length);
    expected.forEach(([start, end], at) => {
        expectPoint(found[at]!.start, start);
        expectPoint(found[at]!.end, end);
    });
};
const bodyWith = (...places: Base.Point3[]): Simulation.Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: "waist", child: "chest", frame: frameAt([0, 0, 0]) })],
    connectors: places.map((origin, at) => mechanisms.connector({ name: `place ${at}`, link: "chest", frame: frameAt(origin) })),
});

describe("what the links of a pose are drawn as", () => {
    it("should be a line from the joint that carries a link to what the link carries, moved along with it", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: TWO_LINKS, values: [90, -90] });

        // Assert
        expectLines(linesOf(pose, "upper arm"), [[[0, 0, 0], [0, 60, 0]]]);
        expectLines(linesOf(pose, "forearm"), [[[0, 60, 0], [50, 60, 0]]]);
    });

    it("should branch off the line to the farthest place where that is clearly shorter than a line of its own", () => {
        // Arrange
        const mechanism = bodyWith([3, 8, 0], [0, 10, 0], [4, 1, 0]);

        // Act
        const pose = mechanisms.pose({ mechanism });

        // Assert
        expectLines(linesOf(pose, "chest"), [[[0, 0, 0], [0, 10, 0]], [[0, 8, 0], [3, 8, 0]], [[0, 0, 0], [4, 1, 0]]]);
    });

    it("should show places that lie together, or on the line already, once", () => {
        // Arrange
        const mechanism = bodyWith([0, 10, 0], [0, 4, 0], [3, 8, 0], [3, 8, 0]);

        // Act
        const pose = mechanisms.pose({ mechanism });

        // Assert
        expectLines(linesOf(pose, "chest"), [[[0, 0, 0], [0, 10, 0]], [[0, 8, 0], [3, 8, 0]]]);
    });

    it("should keep to the same places at every turn when two are equally far", () => {
        // Arrange
        const mechanism = bodyWith([7, 7, 1], [-7, 7, 1], [7, -7, 1]);
        const modelled = linesOf(mechanisms.pose({ mechanism }), "chest");

        // Act
        const turned = Array.from({ length: 24 }, (_, at) => linesOf(mechanisms.pose({ mechanism, values: [at * 15 + 1] }), "chest"));

        // Assert
        const lengthsOf = (lines: Base.Line3[]): string => lines.map(({ start, end }) => Math.hypot(...end.map((part, at) => part - start[at]!)).toFixed(6)).join();
        expect(new Set(turned.map(lengthsOf))).toEqual(new Set([lengthsOf(modelled)]));
    });

    it("should show how far a link slid, and nothing more where it has not", () => {
        // Act
        const [closed, open] = [0, 6].map(value => mechanisms.pose({ mechanism: GRIPPER, values: [value] })) as [Simulation.MechanismPose, Simulation.MechanismPose];
        const modelled = mechanisms.pose({ mechanism: GRIPPER, values: [2] });

        // Assert
        expectLines(linesOf(closed, "left finger"), [[[-5, 0, 0], [-7, 0, 0]]]);
        expectLines(linesOf(open, "right finger"), [[[5, 0, 0], [1, 0, 0]]]);
        expect(linesOf(modelled, "left finger")).toEqual([]);
    });

    it("should run a link that stands still between its connectors and joints", () => {
        // Arrange
        const mechanism = mechanisms.create({
            joints: [mechanisms.joint({ name: "turn", parent: "foot", child: "column", frame: frameAt([0, 0, 40]) })],
            connectors: [mechanisms.connector({ name: "floor", link: "foot", frame: frameAt([0, 0, 0]) })],
            links: [mechanisms.link({ name: "foot" })],
        });

        // Act
        const pose = mechanisms.pose({ mechanism, values: [30] });

        // Assert
        expectLines(linesOf(pose, "foot"), [[[0, 0, 0], [0, 0, 40]]]);
        expect(linesOf(pose, "column")).toEqual([]);
    });

    it("should show nothing of a hidden link, not even the way it slid, and move what it holds as before", () => {
        // Arrange
        const joints = [mechanisms.joint({ name: "slide", type: jointTypeEnum.slider, child: "group", frame: frameAt([0, 0, 0]) }), mechanisms.joint({ name: "bend", parent: "group", child: "arm", frame: frameAt([0, 0, 40]) })];
        const connectors = [mechanisms.connector({ name: "tip", link: "arm", frame: frameAt([10, 0, 40]) })];
        const seen = mechanisms.create({ joints, connectors });
        const hiding = mechanisms.create({ joints, connectors, links: [mechanisms.link({ name: "group", hidden: true })] });

        // Act
        const [shown, hidden] = [seen, hiding].map(mechanism => mechanisms.pose({ mechanism, values: [30, 20] })) as [Simulation.MechanismPose, Simulation.MechanismPose];

        // Assert
        const { matrix } = linkOf(shown, "group");
        expect(linesOf(shown, "group")).toHaveLength(2);
        expect(linkOf(hidden, "group")).toStrictEqual({ link: "group", matrix, lines: [], hidden: true });
        expect(linkOf(hidden, "arm")).toEqual(linkOf(shown, "arm"));
        expect(hidden.connectors).toEqual(shown.connectors);
        expect([shown.linkLength, hidden.linkLength]).toEqual([25, 10]);
    });

    it("should reach the joint that closes a loop from both of its links", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: FOUR_BAR, values: [-40, 0, 0] });

        // Assert
        const { frame, moved } = jointOf(pose, "closing");
        expectPoint(moved.origin, frame.origin);
        expectPoint(linesOf(pose, "swinging bar")[0]!.end, frame.origin);
        expectPoint(linesOf(pose, "long bar")[0]!.end, frame.origin);
    });
});

describe("what a pose says for drawing", () => {
    it("should give each joint its kind and its frame on both links it holds together", () => {
        // Act
        const pose = mechanisms.pose({ mechanism: LAMP, values: [0, 0, 0, 12, 5, 90, 0, 0, 0, 0, 0, 0, 45, 10] });

        // Assert
        const { type, frame, moved } = jointOf(pose, "tray");
        expect(type).toBe(jointTypeEnum.planar);
        expect(frame).toEqual(frameAt([100, 0, 0]));
        expectPoint(moved.origin, [112, 5, 0]);
        expectPoint(moved.direction, [0, 1, 0]);
        expectPoint(jointOf(pose, "plunger").moved.origin, [0, 100, 10]);
    });

    it("should give the average length of its links, the same at every pose", () => {
        // Act
        const lengths = [[0, 0, 0, 0, 0, 0], [90, -40, 60, 0, 30, 0]].map(values => mechanisms.pose({ mechanism: SIX_AXIS_ARM, values }).linkLength);

        // Assert
        const [column, upperArm, forearm, flange] = [Math.hypot(100, 400), 450, 460, 100];
        const average = expect.closeTo((column + upperArm + forearm + flange) / 6, 9);
        expect(lengths).toEqual([average, average]);
    });

    it("should give the size of a mechanism none of whose links has a length", () => {
        // Arrange
        const mechanism = mechanisms.create({ joints: [mechanisms.joint({ name: "hinge", child: "leaf", frame: frameAt([3, 0, 0]) })] });

        // Act
        const { linkLength } = mechanisms.pose({ mechanism });

        // Assert
        expect(linkLength).toBe(mechanisms.inspect({ mechanism }).size);
    });
});
