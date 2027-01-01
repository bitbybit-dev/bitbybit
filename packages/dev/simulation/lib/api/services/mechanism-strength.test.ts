import type { Base } from "@bitbybit-dev/base";
import { Base as BaseInputs } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt } from "../../__test__/mechanisms";
import { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms } = new SimulationService();
const { jointTypeEnum } = Simulation;
const LYING_ROD: Base.InertiaTensor = { xx: 0, yy: 300, zz: 300, xy: 0, xz: 0, yz: 0 };
const BLOCK: Simulation.LinkShape = { bodies: [{ type: "extruded", outline: [[0, 0], [30, 0], [30, 20], [0, 20]], depth: 10 }], frame: frameAt([10, 0, 0]) };

const sliding = (): Simulation.Mechanism => mechanisms.create({
    unit: "mm",
    joints: [
        mechanisms.joint({ name: "turn", child: "arm", frame: frameAt([0, 0, 0]), motorForce: 80, motorGive: 0.5, damping: 2, friction: 1 }),
        mechanisms.joint({ name: "push", type: jointTypeEnum.slider, parent: "arm", child: "rod", frame: frameAt([100, 0, 0], [1, 0, 0]), motorForce: 500, motorGive: 2 }),
    ],
    connectors: [mechanisms.connector({ name: "foot", link: "base", frame: frameAt([0, 0, 0]) })],
    links: [mechanisms.link({ name: "base" }), mechanisms.link({ name: "rod", mass: 2, center: [150, 0, 0], inertia: LYING_ROD, friction: 1, contact: [BLOCK] })],
});

const rodOf = ({ links = [] }: Simulation.Mechanism): Simulation.MechanismLink => links.find(({ name }) => name.endsWith("rod"))!;

describe("the strength and the weight of a mechanism", () => {
    it("should say in a joint what was given and nothing else", () => {
        // Act
        const [turn, push] = sliding().joints;

        // Assert
        expect(turn).toMatchObject({ motor: { force: 80, give: 0.5 }, damping: 2, friction: 1 });
        expect(Object.keys(push!)).toStrictEqual(["name", "type", "parent", "child", "frame", "motor"]);
    });

    it.each<readonly [string, Partial<Simulation.JointDto>]>([["motorForce", { motorForce: -1 }], ["motorGive", { motorForce: 1, motorGive: 0 }], ["damping", { damping: -1 }], ["friction", { friction: Number.NaN }]])("should name the input `%s` when it refuses it", (input, given) => {
        // Act
        const act = (): unknown => mechanisms.joint({ name: "turn", child: "arm", frame: frameAt([0, 0, 0]), ...given });

        // Assert
        expect(act).toThrow(new RegExp(`^\`${input}\``));
    });

    it("should turn the inertia and what touches along when it is mounted", () => {
        // Arrange
        const wall = mechanisms.create({ joints: [mechanisms.joint({ name: "lift", type: jointTypeEnum.slider, child: "plate", frame: frameAt([0, 0, 0]) })], connectors: [mechanisms.connector({ name: "tool", link: "plate", frame: { origin: [0, 0, 500], normal: [0, 0, 1], direction: [0, 1, 0] } })] });

        // Act
        const rod = rodOf(mechanisms.mount({ mechanism: wall, connector: "tool", mounted: sliding(), by: "foot" }));

        // Assert
        expect(rod.center!.map(value => Math.round(value * 1e9) / 1e9)).toStrictEqual([0, 150, 500]);
        expect(rod.inertia!.xx).toBeCloseTo(300, 9);
        expect(rod.inertia!.yy).toBeCloseTo(0, 9);
        expect(rod.inertia!.zz).toBeCloseTo(300, 9);
        expect(rod.contact![0]!.frame.origin[1]).toBeCloseTo(10, 9);
    });

    it("should keep weights and forces in another unit and convert what has a length", () => {
        // Act
        const inMeters = mechanisms.toUnit({ mechanism: sliding(), unit: BaseInputs.unitOfLengthEnum.metre });

        // Assert
        const [turn, push] = inMeters.joints;
        const rod = rodOf(inMeters);
        expect(turn!.motor).toStrictEqual({ force: 80, give: 0.5 });
        expect(push!.motor!.force).toBe(500);
        expect(push!.motor!.give).toBeCloseTo(0.002, 12);
        expect(rod.mass).toBe(2);
        expect(rod.inertia!.yy).toBeCloseTo(3e-4, 15);
        expect(rod.contact![0]).toMatchObject({ scale: 0.001, frame: { origin: [0.01, 0, 0] } });
    });
});
