import { describe, expect, it } from "vitest";
import type { Base } from "@bitbybit-dev/base";
import { BaseBitByBit } from "@bitbybit-dev/base";
import { frameAt, Z } from "../../__test__/mechanisms";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const base = new BaseBitByBit();
const { mechanisms } = new SimulationService();

const QUARTER = 90;
const LENGTHS = { ground: 40, crank: 10, coupler: 45, rocker: 30 };

const openFourBar = (crankAngle = 0): Simulation.Mechanism => {
    const { ground, crank, coupler, rocker } = LENGTHS;
    return mechanisms.create({
        joints: [
            mechanisms.joint({ name: "crank", child: "crank bar", frame: frameAt([0, 0, 0]), angle: crankAngle }),
            mechanisms.joint({ name: "coupling", parent: "crank bar", child: "coupler bar", frame: frameAt([crank, 0, 0]), passive: true }),
            mechanisms.joint({ name: "rocker", child: "rocker bar", frame: frameAt([ground, 0, 0]), passive: true }),
            mechanisms.joint({ name: "pin", parent: "coupler bar", child: "rocker bar", frame: frameAt([crank + coupler, 0, 0]), childFrame: frameAt([ground, rocker, 0]), closesLoop: true }),
        ],
        connectors: [
            mechanisms.connector({ name: "coupler end", link: "coupler bar", frame: frameAt([crank + coupler, 0, 0]) }),
            mechanisms.connector({ name: "rocker end", link: "rocker bar", frame: frameAt([ground, rocker, 0]) }),
        ],
    });
};

const endsOf = ({ connectors }: Simulation.MechanismPose): Base.Point3[] => connectors.map(({ frame }) => frame.origin);

const distanceBetween = ([startPoint, endPoint]: Base.Point3[]): number => base.point.distance({ startPoint: startPoint!, endPoint: endPoint! });

const placed = ({ links }: Simulation.MechanismPose, link: string, point: Base.Point3): Base.Point3 =>
    base.point.transformPoint({ point, transformation: [links.find(({ link: name }) => name === link)!.matrix] });

const expectPoint = (received: Base.Point3, expected: Base.Point3): void => {
    expected.forEach((part, at) => expect(received[at]).toBeCloseTo(part, 8));
};

describe("a loop that is open where the mechanism is modelled", () => {
    it.each([0, 45, 170, 300])("should close with the crank at %s degrees", crank => {
        // Arrange
        const mechanism = openFourBar();

        // Act
        const pose = mechanisms.pose({ mechanism, values: [crank, 60, 30] });

        // Assert
        expect(pose.closed).toBe(true);
        expect(pose.values[0]).toBeCloseTo(crank, 9);
        expect(distanceBetween(endsOf(pose))).toBeLessThan(1e-6);
    });

    it("should keep every bar as long as it is modelled", () => {
        // Arrange
        const mechanism = openFourBar();

        // Act
        const pose = mechanisms.pose({ mechanism, values: [70, 60, 30] });
        const [end] = endsOf(pose);
        const crankEnd = placed(pose, "crank bar", [LENGTHS.crank, 0, 0]);

        // Assert
        expect(distanceBetween([[0, 0, 0], crankEnd])).toBeCloseTo(LENGTHS.crank, 8);
        expect(distanceBetween([crankEnd, end!])).toBeCloseTo(LENGTHS.coupler, 6);
        expect(distanceBetween([[LENGTHS.ground, 0, 0], end!])).toBeCloseTo(LENGTHS.rocker, 6);
    });

    it("should show the closing joint on both of its links", () => {
        // Act
        const { joints } = mechanisms.pose({ mechanism: openFourBar(), values: [20, 60, 30] });
        const pin = joints.find(({ name }) => name === "pin")!;

        // Assert
        expectPoint(pin.moved.origin, pin.frame.origin);
    });

    it("should stay the same linkage in another unit, at another size and in another place", () => {
        // Arrange
        const mechanism = { ...openFourBar(), unit: "mm" as const };
        const carrier = mechanisms.create({ joints: [], links: [mechanisms.link({ name: "bench" })], connectors: [mechanisms.connector({ name: "bracket", link: "bench", frame: { origin: [5, 6, 7], normal: [1, 0, 0], direction: [0, 1, 0] } })] });
        const standing = { ...mechanism, connectors: [...mechanism.connectors!, mechanisms.connector({ name: "foot", link: "frame", frame: frameAt([0, 0, 0]) })], links: [mechanisms.link({ name: "frame" })] };

        // Act
        const own = mechanisms.pose({ mechanism, values: [20, 60, 30] });
        const poses = [
            mechanisms.pose({ mechanism: mechanisms.toUnit({ mechanism, unit: "cm" as Base.unitOfLengthEnum }), values: [20, 60, 30] }),
            mechanisms.pose({ mechanism: mechanisms.scale({ mechanism, factor: 3 }), values: [20, 60, 30] }),
            mechanisms.pose({ mechanism: mechanisms.mount({ mechanism: carrier, connector: "bracket", mounted: standing, by: "foot" }), values: [20, 60, 30] }),
        ];

        // Assert
        poses.forEach(({ closed, values }) => {
            expect(closed).toBe(true);
            values.forEach((value, at) => expect(value).toBeCloseTo(own.values[at]!, 6));
        });
    });

    it("should refuse a frame of the child on a joint that closes no loop", () => {
        // Act
        const making = (): unknown => mechanisms.joint({ name: "crank", child: "crank bar", frame: frameAt([0, 0, 0]), childFrame: frameAt([1, 0, 0]) });

        // Assert
        expect(making).toThrow("`childFrame` does not apply to a joint that closes no loop");
    });
});

describe("a joint modelled away from its zero", () => {
    const modelled = (joint: Partial<Simulation.MechanismJoint>): Simulation.Mechanism => mechanisms.create({ joints: [{ name: "joint", type: "ball", child: "part", frame: frameAt([10, 0, 0]), ...joint }] });

    it("should leave a ball joint's link where it is at the turn it is modelled with", () => {
        // Arrange
        const mechanism = modelled({ turnX: 20, turnY: -35, turnZ: 50 });

        // Act
        const pose = mechanisms.pose({ mechanism });

        // Assert
        expect(pose.values).toEqual([20, -35, 50]);
        expectPoint(placed(pose, "part", [13, 4, 5]), [13, 4, 5]);
    });

    it("should turn a ball joint's link back to its zero", () => {
        // Arrange
        const mechanism = modelled({ turnX: QUARTER });

        // Act
        const pose = mechanisms.pose({ mechanism, values: [0, 0, 0] });

        // Assert
        expectPoint(placed(pose, "part", [10, 0, 5]), [10, 5, 0]);
    });

    it("should turn a ball joint's link from the turn it is modelled with to any other", () => {
        // Arrange
        const mechanism = modelled({ turnX: QUARTER });

        // Act
        const pose = mechanisms.pose({ mechanism, values: [0, 0, QUARTER] });

        // Assert
        expectPoint(placed(pose, "part", [10, 0, 5]), [5, 0, 0]);
    });

    it("should count the slides of a planar joint from where it is modelled", () => {
        // Arrange
        const mechanism = modelled({ type: "planar", x: 3, y: 4, angle: QUARTER });

        // Act
        const [atRest, moved] = [undefined, [5, 4, 2 * QUARTER]].map(values => mechanisms.pose({ mechanism, ...(values === undefined ? {} : { values }) }));

        // Assert
        expect(atRest!.values).toEqual([3, 4, QUARTER]);
        expectPoint(placed(atRest!, "part", [12, 0, 0]), [12, 0, 0]);
        expectPoint(placed(moved!, "part", [12, 0, 0]), [12, 2, 0]);
    });

    it("should bring a free joint's link home from every value it is modelled with", () => {
        // Arrange
        const mechanism = modelled({ type: "free", x: 1, y: 2, z: 3, turnZ: QUARTER });

        // Act
        const pose = mechanisms.pose({ mechanism, values: [0, 0, 0, 0, 0, 0] });

        // Assert
        expectPoint(placed(pose, "part", [10, 5, 0]), [14, -2, -3]);
    });

    it("should reach a target as well from there", () => {
        // Arrange
        const mechanism = { ...modelled({ turnX: 30, turnY: 10 }), connectors: [mechanisms.connector({ name: "tip", link: "part", frame: frameAt([10, 0, 8]) })] };
        const goal: Base.Point3 = [10 + 8 / Math.SQRT2, 8 / Math.SQRT2, 0];

        // Act
        const { values, reached } = mechanisms.reach({ mechanism, targets: [mechanisms.pointTarget({ connector: "tip", point: goal })] });
        const { connectors } = mechanisms.pose({ mechanism, values });

        // Assert
        expect(reached).toBe(true);
        expectPoint(connectors[0]!.frame.origin.map(part => Math.round(part * 1e5) / 1e5) as Base.Point3, goal.map(part => Math.round(part * 1e5) / 1e5) as Base.Point3);
    });

    it("should hold a ball joint's swing from its zero, wherever it is modelled", () => {
        // Arrange
        const mechanism = modelled({ turnX: 30, limits: { swing: 40 } });

        // Act
        const { values } = mechanisms.pose({ mechanism, values: [60, 0, 0] });

        // Assert
        expect(values[0]).toBeCloseTo(40, 6);
    });

    it("should convert its slides with its unit", () => {
        // Arrange
        const mechanism = { ...modelled({ type: "planar", x: 30, y: 40 }), unit: "mm" as const };

        // Act
        const { joints } = mechanisms.toUnit({ mechanism, unit: "cm" as Base.unitOfLengthEnum });

        // Assert
        expect(joints[0]).toMatchObject({ x: 3, y: 4 });
    });

    it.each<readonly [keyof typeof Simulation.jointTypeEnum, Partial<Simulation.MechanismJoint>, string]>([
        ["revolute", { x: 3 }, "x"],
        ["planar", { turnX: 3 }, "turnX"],
        ["fastened", { z: 3 }, "z"],
    ])("should take no value a %s joint does not have", (type, value, name) => {
        // Act
        const issues = mechanisms.check({ mechanism: { joints: [{ name: "joint", type, child: "part", frame: { origin: [0, 0, 0], normal: Z, direction: [1, 0, 0] }, ...value }] } });

        // Assert
        expect(issues).toEqual([{ path: `joints[0].${name}`, message: expect.stringContaining(`does not apply to a ${type} joint`) }]);
    });
});
