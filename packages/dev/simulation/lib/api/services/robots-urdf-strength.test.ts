import { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { jointText, linkText, robotText, visualText } from "../../__test__/urdf";
import type { Simulation } from "../inputs";
import { SimulationService } from "../simulation-service";

const { robots } = new SimulationService();
const Z_UP: Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };
const QUARTER = "1.5707963267948966";
const ROD = "<inertia ixx=\"0.001\" iyy=\"0.3\" izz=\"0.3\" ixy=\"0\" ixz=\"0\" iyz=\"0\"/>";

const rod = (inertia = ROD, turn = "0 0 0"): string => `<inertial><origin xyz="0.5 0 0" rpy="${turn}"/><mass value="4"/>${inertia}</inertial>`;

const armOf = (link: string, more = "", jointTurn = "0 0 0"): string => robotText(linkText("base"), linkText("rod", link), linkText("finger"), linkText("thumb"),
    jointText("turn", "revolute", "base", "rod", `<origin xyz="0 0 1" rpy="${jointTurn}"/><axis xyz="0 1 0"/><limit lower="-1" upper="1" effort="87" velocity="2"/><dynamics damping="0.7" friction="0.2"/>`),
    jointText("close", "prismatic", "rod", "finger", `<limit lower="0" upper="0.04" effort="20" velocity="0.1"/>${more}`), jointText("other", "prismatic", "rod", "thumb", "<mimic joint=\"close\"/><limit lower=\"0\" upper=\"0.04\" effort=\"20\"/>"));

const read = (urdf: string, more: Partial<Simulation.FromUrdfDto> = {}): Simulation.Mechanism => robots.fromUrdf({ urdf, frame: Z_UP, ...more });
const linkOf = ({ links = [] }: Simulation.Mechanism, name: string): Simulation.MechanismLink => links.find(link => link.name === name)!;

describe("the strength and the weight of a robot from a URDF", () => {
    it("should give each joint its motor, its brake and its seals, and a follower no motor of its own", () => {
        // Act
        const [turn, close, other] = read(armOf(rod())).joints;

        // Assert
        expect(turn).toMatchObject({ motor: { force: 87 }, damping: 0.7, friction: 0.2 });
        expect(close!.motor).toStrictEqual({ force: 20 });
        expect(close).not.toHaveProperty("damping");
        expect(other).not.toHaveProperty("motor");
    });

    it.each<readonly [string, string, string, keyof Base.InertiaTensor]>([
        ["as it is", "0 0 0", "0 0 0", "xx"], ["turned in its own link", `0 0 ${QUARTER}`, "0 0 0", "yy"], ["in a link that is turned", "0 0 0", `0 ${QUARTER} 0`, "zz"],
    ])("should turn the inertia along with the link: %s", (_, turn, jointTurn, easy) => {
        // Act
        const { inertia, mass } = linkOf(read(armOf(rod(ROD, turn), "", jointTurn)), "rod");

        // Assert
        const [about, ...across] = [easy, ...(["xx", "yy", "zz"] as const).filter(axis => axis !== easy)].map(axis => inertia![axis]);
        expect(mass).toBe(4);
        expect(about).toBeCloseTo(0.001, 12);
        across.forEach(value => { expect(value).toBeCloseTo(0.3, 12); });
    });

    it("should write the inertia in the unit the robot is made in, and mirror it in a left-handed scene", () => {
        // Arrange
        const leftHanded = new SimulationService({ settings: () => ({ coordinateSystem: Base.coordinateSystemEnum.leftHanded }) });
        const urdf = armOf(rod("<inertia ixx=\"0.2\" iyy=\"0.3\" izz=\"0.3\" ixy=\"0.01\" ixz=\"0.02\" iyz=\"0.03\"/>"));

        // Act
        const right = linkOf(read(urdf, { unit: Base.unitOfLengthEnum.centimetre }), "rod").inertia!;
        const left = linkOf(leftHanded.robots.fromUrdf({ urdf, frame: Z_UP }), "rod").inertia!;

        // Assert
        expect([right.xx, right.xy, right.yz].map(value => Number(value.toFixed(9)))).toStrictEqual([2000, 100, 300]);
        expect([left.xy, left.xz, left.yz].map(value => Number(value.toFixed(12)))).toStrictEqual([-0.01, 0.02, -0.03]);
    });

    it.each([["no body has", "<inertia ixx=\"1\" iyy=\"1\" izz=\"3\"/>"], ["is nothing at all", "<inertia ixx=\"0\" iyy=\"0\" izz=\"0\"/>"]])("should leave out an inertia that %s and say so", (_, inertia) => {
        // Arrange
        const urdf = armOf(rod(inertia));

        // Act
        const link = linkOf(read(urdf), "rod");
        const { notes } = robots.urdfInfo({ urdf });

        // Assert
        expect(link).not.toHaveProperty("inertia");
        expect(link.mass).toBe(4);
        expect(notes).toStrictEqual(["`link \"rod\"` has an inertia that no body has; physics works it out from its shape."]);
    });

    it("should touch with the simple shapes the file gives for it, and with nothing where it gives none", () => {
        // Arrange
        const feet = visualText("<sphere radius=\"0.01\"/>", "<origin xyz=\"0.2 0 0\"/>", "collision") + visualText("<box size=\"1 1 1\"/>", "", "collision");

        // Act
        const mechanism = read(armOf(visualText("<box size=\"1 1 1\"/>") + feet));

        // Assert
        const [contact] = linkOf(mechanism, "rod").contact!;
        expect(contact!.frame.origin).toStrictEqual([0, 0, 1]);
        expect(contact!.bodies!.map(({ type, frames }) => [type, frames![0]!.origin])).toStrictEqual([["revolved", [0.2, 0, 0]], ["extruded", [0, 0, -0.5]]]);
        expect(linkOf(mechanism, "finger").contact).toStrictEqual([]);
    });

    it.each([["a mesh", visualText("<sphere radius=\"1\"/>") + visualText("<mesh filename=\"a.stl\"/>", "", "collision")], ["nothing anywhere", visualText("<sphere radius=\"1\"/>")]])("should leave it to the drawn shape where the file gives %s to touch with", (_, link) => {
        // Act
        const mechanism = read(armOf(link));

        // Assert
        expect(linkOf(mechanism, "rod")).not.toHaveProperty("contact");
    });
});
