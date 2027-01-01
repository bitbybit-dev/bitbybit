import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { base } from "../../kinematics/geometry";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;

const { mechanisms, motion, robots, tools } = new SimulationService();

const { kr70_r2100 } = Inputs.Simulation.kukaModelEnum;

const TOOLS: [string, () => Mechanism][] = [
    ["gripper", () => tools.gripper({})], ["suction cup", () => tools.suctionCup({})], ["mill", () => tools.spindle({ cutter: tools.endMill({}) })], ["straight mill", () => tools.spindle({ angle: 0, cutter: tools.endMill({}) })],
    ["saw", () => tools.spindle({ angle: 45, cutter: tools.sawBlade({}) })], ["hot wire", () => tools.hotWire({})], ["diamond wire", () => tools.diamondWire({})],
    ["torch", () => tools.create({ toolPoint: tools.toolPoint({ position: [0.05, 0, 0.35], angles: [0, 45, 0] }) })],
];

const ARMS: [string, () => Mechanism][] = [["six-axis arm", () => robots.sixAxisArm({ upperArm: 1, forearm: 1 })], ["cobot", () => robots.cobot({ upperArm: 0.7, forearm: 0.6 })], ["KUKA", () => robots.kuka({ model: kr70_r2100 })]];

const PAIRS = ARMS.flatMap(([arm, makeArm]) => TOOLS.map(([tool, makeTool]) => ({ arm, tool, make: () => mechanisms.mount({ mechanism: makeArm(), mounted: makeTool() }) })));

const tcpOf = (mechanism: Mechanism, values: number[]): Base.Frame => mechanisms.pose({ mechanism, values }).connectors.find(({ name }) => name === "tcp")!.frame;

const apart = (first: readonly number[], second: readonly number[]): number => base.point.distance({ startPoint: first as Base.Point3, endPoint: second as Base.Point3 });

describe.each(PAIRS)("a $tool on a $arm", ({ make }) => {
    const mechanism = make();
    const { values: info } = mechanisms.inspect({ mechanism });
    const within = (share: number): number[] => info.map(({ least = -180, most = 180, modelled }, at) => modelled + (share * ((at % 3) - 1 || 0.5)) * Math.min(most - modelled, modelled - least, 60));

    it.each([0.3, -0.4, 0.6])("should bring the tool point back to where it was seen, its free joints within their limits (%d)", (share) => {
        // Arrange
        const meant = tcpOf(mechanism, within(share));

        // Act
        const { reached, values } = mechanisms.reach({ mechanism, targets: [mechanisms.frameTarget({ connector: "tcp", frame: meant })] });

        // Assert
        const { origin, normal, direction } = tcpOf(mechanism, values);
        expect(reached).toBe(true);
        expect([apart(origin, meant.origin), apart(normal, meant.normal), apart(direction, meant.direction)].every(gap => gap < 1e-6)).toBe(true);
        expect(info.every(({ least = -Infinity, most = Infinity }, at) => values[at]! >= least - 1e-9 && values[at]! <= most + 1e-9)).toBe(true);
    });

    it("should be pulled by its tool point alone, one handle for the whole tool", () => {
        // Act
        const { handles } = motion.live({ mechanism });

        // Assert
        const carried = info.filter(({ passive }) => passive).map(({ joint }) => joint);
        expect(handles.filter(({ kind }) => kind === "moveAndTurn" || kind === "move").map(({ name }) => name)).toEqual(["tcp"]);
        expect(handles.filter(({ name }) => carried.includes(name))).toEqual([]);
    });
});

describe("a tool that turns freely", () => {
    it("should spare the arm a joint: a milling spindle stands at a point and a direction in more than one way", () => {
        // Arrange
        const mechanism = mechanisms.mount({ mechanism: robots.sixAxisArm({ upperArm: 1, forearm: 1 }), mounted: tools.spindle({ cutter: tools.endMill({}) }) });

        // Act
        const { freedom } = mechanisms.inspect({ mechanism });

        // Assert
        expect(freedom).toBe(7);
    });

    it("should let a wire be met anywhere along it", () => {
        // Arrange
        const mechanism = mechanisms.mount({ mechanism: robots.sixAxisArm({ upperArm: 1, forearm: 1 }), mounted: tools.hotWire({ width: 0.8 }) });
        const { values: info } = mechanisms.inspect({ mechanism });
        const { origin, normal, direction } = tcpOf(mechanism, info.map(({ modelled }) => modelled));
        const moved = base.vector.add({ first: origin, second: base.vector.mul({ vector: direction, scalar: 0.3 }) }) as Base.Point3;

        // Act
        const held = info.flatMap(({ joint, passive, modelled }) => (passive ? [] : [mechanisms.valueTarget({ joint, value: modelled })]));
        const { reached, values } = mechanisms.reach({ mechanism, targets: [...held, mechanisms.frameTarget({ connector: "tcp", frame: { origin: moved, normal, direction } })] });

        // Assert
        expect(reached).toBe(true);
        expect(values.slice(-2)).toEqual([expect.closeTo(0.3, 6), expect.closeTo(0, 6)]);
    });
});

describe.each<[string, () => Mechanism]>([["SCARA", () => robots.scara({})], ["delta", () => robots.delta({})]])("a gripper on a %s", (_, makeArm) => {
    it("should reach a place on the table, facing down", () => {
        // Arrange
        const mechanism = mechanisms.mount({ mechanism: makeArm(), mounted: tools.gripper({ length: 0.1 }) });
        const { origin } = tcpOf(mechanism, mechanisms.inspect({ mechanism }).values.map(({ modelled }) => modelled));
        const point: Base.Point3 = [origin[0] - 0.1, origin[1] - 0.05, origin[2] + 0.1];

        // Act
        const { reached, values } = mechanisms.reach({ mechanism, targets: [mechanisms.pointTarget({ connector: "tcp", point })] });

        // Assert
        const found = tcpOf(mechanism, values);
        expect(reached).toBe(true);
        expect(apart(found.origin, point)).toBeLessThan(1e-6);
        expect(apart(found.normal, [0, -1, 0])).toBeLessThan(1e-6);
    });
});
