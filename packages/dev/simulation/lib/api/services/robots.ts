import type { BitbybitSettings } from "@bitbybit-dev/base";
import { InputError, isFiniteNumber, resolveDto } from "@bitbybit-dev/base";
import { mechanismIssues } from "../../mechanisms/check";
import { refuseInputs, refuseIssues, say } from "../../mechanisms/check-values";
import type { Issues, Stand } from "../../mechanisms/mechanism-types";
import { scaledMechanism, unitsInMeter } from "../../mechanisms/units";
import { cobot, scara, sixAxisArm } from "../../robots/arms";
import { checkAxes, checkAxis, tableRobot } from "../../robots/axis-table";
import { rail, turntable } from "../../robots/cell-parts";
import { delta } from "../../robots/delta";
import { humanoid } from "../../robots/humanoid";
import type { MakerRobot } from "../../robots/model-types";
import { robotModel, scaledAxis } from "../../robots/models";
import { factsAsked, ofMaker } from "../../robots/of-maker";
import { stanceOf } from "../../robots/stance";
import { checkSizes, checkStand, standingIn } from "../../robots/stand";
import { strongDelta, strongEnough } from "../../robots/strength";
import type { ArmAsked } from "../../robots/strength-types";
import { COBOT_SHARES, SCARA_SHARES, SIX_AXIS_SHARES } from "../../robots/strength.constants";
import { checkedUrdf } from "../../robots/urdf/check-urdf";
import { urdfMechanism } from "../../robots/urdf/urdf-mechanism";
import { infoOf } from "../../robots/urdf/urdf-info";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
import type { SimulationMechanisms } from "./mechanisms";

const armAsked = ({ mass, payload, unit }: Pick<Resolved.Simulation.CobotDto, "mass" | "payload" | "unit">, shares: readonly number[]): ArmAsked => ({ mass, payload, shares, perMeter: unitsInMeter({ unit }) });

/**
 * Robots, made in three ways: `kuka`, `abb` and the commands of the other makers give their arms with
 * the numbers they publish, `fromUrdf` and `fromAxisTable` read the file or the axis table of any other,
 * and the rest are the usual shapes from a few sizes: arms, a SCARA, a delta, a humanoid, and the rail and
 * turntable that go with them. What an arm works with is in `tools`.
 *
 * Each is a plain mechanism, so everything in `mechanisms` and `motion` works with it, and
 * `mechanisms.mount` puts one on another. Fasten drawn parts to its links with `draw.moveWithLink`.
 * No proof that a real machine is safe: have a qualified person check every motion on it.
 * @beta
 */
export class SimulationRobots {
    constructor(private readonly mechanisms: SimulationMechanisms, private readonly settings: () => BitbybitSettings = () => ({})) { }

    /**
     * Makes an arm of Universal Robots, with the sizes, joint limits and strength that are published for it.
     *
     * Its connectors are `base` and `tool`, the bare flange, and its links `arm foot`, `link 1` and on. A real
     * arm differs a little from its data sheet. The shapes `shapes` asks for can go away.
     * @param inputs - Which arm, whether it has shapes, the unit it is made in, and where it stands
     * @returns The robot, as a mechanism
     * @group makers
     * @shortname Universal Robots arm
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const mechanism = robots.universalRobots({ model: Bit.Inputs.Simulation.universalRobotsModelEnum.ur10e });
     * const part = mechanisms.pointTarget({ connector: "tool", point: [0.8, 0.3, 0.2] });
     * const { reached, message } = mechanisms.reach({ mechanism, targets: [part] });
     * ```
     */
    universalRobots(inputs: Inputs.Simulation.UniversalRobotsDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.UniversalRobotsDto, inputs) as Resolved.Simulation.UniversalRobotsDto;
        return this.ofMaker(resolved, Object.values(Inputs.Simulation.universalRobotsModelEnum));
    }

    /**
     * Makes an arm of Franka Robotics, with the sizes, joint limits and strength that are published for it.
     *
     * Its connectors are `base` and `tool`, the bare flange, and its links `arm foot`, `link 1` and on. A real
     * arm differs a little from its data sheet. The shapes `shapes` asks for can go away.
     * @param inputs - Which arm, whether it has shapes, the unit it is made in, and where it stands
     * @returns The robot, as a mechanism
     * @group makers
     * @shortname Franka arm
     * @drawable false
     * @example
     * ```typescript
     * const arm = bitbybit.simulation.robots.franka({ shapes: true });
     * bitbybit.draw.drawAny({ entity: bitbybit.simulation.mechanisms.pose({ mechanism: arm }) });
     * ```
     */
    franka(inputs: Inputs.Simulation.FrankaDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.FrankaDto, inputs) as Resolved.Simulation.FrankaDto;
        return this.ofMaker(resolved, Object.values(Inputs.Simulation.frankaModelEnum));
    }

    /**
     * Makes an arm of KUKA, with the sizes, joint limits and strength that are published for it.
     *
     * Its connectors are `base` and `tool`, the bare flange, and its links `arm foot`, `link 1` and on. A real
     * arm differs a little from its data sheet. The shapes `shapes` asks for can go away.
     * @param inputs - Which arm, whether it has shapes, the unit it is made in, and where it stands
     * @returns The robot, as a mechanism
     * @group makers
     * @shortname KUKA arm
     * @drawable false
     * @example
     * ```typescript
     * const model = Bit.Inputs.Simulation.kukaModelEnum.kr210_r3100_2;
     * const arm = bitbybit.simulation.robots.kuka({ model, shapes: true, unit: Bit.Inputs.Base.unitOfLengthEnum.millimetre });
     * bitbybit.draw.drawAny({ entity: bitbybit.simulation.mechanisms.pose({ mechanism: arm }) });
     * ```
     */
    kuka(inputs: Inputs.Simulation.KukaDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.KukaDto, inputs) as Resolved.Simulation.KukaDto;
        return this.ofMaker(resolved, Object.values(Inputs.Simulation.kukaModelEnum));
    }

    /**
     * Makes an arm of ABB, with the sizes, joint limits and weight it publishes.
     *
     * Its connectors are `base` and `tool`, the bare flange, and its links `arm foot`, `link 1` and on. A real
     * arm differs a little from its data sheet. Bitbybit has no shapes for these yet and draws lines.
     * @param inputs - Which arm, whether it has shapes, the unit it is made in, and where it stands
     * @returns The robot, as a mechanism
     * @group makers
     * @shortname ABB arm
     * @drawable false
     * @example
     * ```typescript
     * const scara = bitbybit.simulation.robots.abb({ model: Bit.Inputs.Simulation.abbModelEnum.irb910sc_3_55 });
     * bitbybit.draw.drawAny({ entity: bitbybit.simulation.mechanisms.pose({ mechanism: scara }) });
     * ```
     */
    abb(inputs: Inputs.Simulation.AbbDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.AbbDto, inputs) as Resolved.Simulation.AbbDto;
        return this.ofMaker(resolved, Object.values(Inputs.Simulation.abbModelEnum));
    }

    /**
     * Makes an arm of UFACTORY, with the sizes, joint limits and strength that are published for it.
     *
     * Its connectors are `base` and `tool`, the bare flange, and its links `arm foot`, `link 1` and on. A real
     * arm differs a little from its data sheet. The shapes `shapes` asks for can go away.
     * @param inputs - Which arm, whether it has shapes, the unit it is made in, and where it stands
     * @returns The robot, as a mechanism
     * @group makers
     * @shortname UFACTORY arm
     * @drawable false
     * @example
     * ```typescript
     * const arm = bitbybit.simulation.robots.ufactory({ model: Bit.Inputs.Simulation.ufactoryModelEnum.xArm7, shapes: true });
     * bitbybit.draw.drawAny({ entity: bitbybit.simulation.mechanisms.pose({ mechanism: arm }) });
     * ```
     */
    ufactory(inputs: Inputs.Simulation.UfactoryDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.UfactoryDto, inputs) as Resolved.Simulation.UfactoryDto;
        return this.ofMaker(resolved, Object.values(Inputs.Simulation.ufactoryModelEnum));
    }

    /**
     * Tells what is published about a robot: what it carries and weighs, how far it reaches, and how fast and
     * how strong its joints are.
     *
     * The numbers are in meters, kilograms and degrees a second, whatever unit the robot is made in.
     * Makers change them, so check the data sheet before you plan with them.
     * @param inputs - The robot, as `robots.kuka` or the command of another maker returns it
     * @returns Its model, maker, payload, reach, speeds, torques and weight, and where they come from
     * @group makers
     * @shortname robot model info
     * @drawable false
     * @example
     * ```typescript
     * const { robots } = bitbybit.simulation;
     * const { maker, payload, reach } = robots.modelInfo({ mechanism: robots.kuka({}) });
     * ```
     */
    modelInfo(inputs: Inputs.Simulation.MechanismDto): Inputs.Simulation.RobotModelInfo {
        const { mechanism } = inputs;
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        const { model, maker, payload, reach, speeds, torques, movingMass, sources } = factsAsked(mechanism, robotModel, "robot");
        return { model, maker, payload, reach, speeds, ...(torques === undefined ? {} : { torques }), movingMass, sources };
    }

    /**
     * Describes one axis of a robot by the four numbers makers print, those of Denavit and Hartenberg.
     *
     * The rows go to `fromAxisTable` in their order, from the ground to the tool. Take the angles in
     * degrees; tables often print them in radians.
     * @param inputs - The axis's name, its four numbers and how far it may go
     * @returns A row for `fromAxisTable`
     * @group axis table
     * @shortname robot axis
     * @drawable false
     * @example
     * ```typescript
     * const shoulder = bitbybit.simulation.robots.axis({ name: "shoulder", d: 0.1625, alpha: 90, limits: [-360, 360] });
     * ```
     */
    axis(inputs: Inputs.Simulation.RobotAxisDto): Inputs.Simulation.RobotAxis {
        const { name, a, alpha, d, theta, limits, value, slides, ...more } = resolveDto(Inputs.Simulation.RobotAxisDto, inputs) as Resolved.Simulation.RobotAxisDto;
        const axis: Inputs.Simulation.RobotAxis = { name, a, alpha, d, theta, ...(limits === undefined ? {} : { limits }), ...(value === 0 ? {} : { value }), ...(slides ? { slides } : {}), ...Object.fromEntries(Object.entries(more).filter(([, given]) => given !== undefined)) };
        const issues: Issues = [];
        checkAxis(issues, { ...axis }, "");
        refuseInputs(issues);
        return axis;
    }

    /**
     * Makes a robot arm from the axis table of its data sheet, the Denavit-Hartenberg parameters.
     *
     * In the standard way the first axis points up at the foot and each row places the next; in the
     * modified way each row places its own. Its connectors are `base` and `tool`, where the rows end,
     * its links `arm foot`, `link 1` and on.
     * @param inputs - The rows, which way they are written, their unit, and where the robot stands
     * @returns The robot, as a mechanism
     * @group axis table
     * @shortname from axis table
     * @drawable false
     * @example
     * ```typescript
     * const { robots } = bitbybit.simulation;
     * const mechanism = robots.fromAxisTable({
     *     axes: [
     *         robots.axis({ name: "base", d: 0.3, alpha: 90 }),
     *         robots.axis({ name: "shoulder", a: 0.4, value: 60 }),
     *         robots.axis({ name: "elbow", a: 0.35, limits: [-150, 150], value: -90 }),
     *     ],
     * });
     * ```
     */
    fromAxisTable(inputs: Inputs.Simulation.RobotAxisTableDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.RobotAxisTableDto, inputs) as Resolved.Simulation.RobotAxisTableDto;
        const { axes, convention } = resolved;
        const { standard, modified } = Inputs.Simulation.axisConventionEnum;
        const issues: Issues = [];
        checkAxes(issues, axes);
        if (convention !== standard && convention !== modified) {
            say(issues, "convention", "must be standard or modified");
        }
        checkStand(issues, resolved);
        refuseInputs(issues);
        return this.made(tableRobot(axes, convention === modified), resolved);
    }

    /**
     * Makes a robot from a URDF, the file ROS and most robot tools describe a robot by.
     *
     * Links, joints, limits, speeds, joints that follow others, weights, motors and what it touches with come
     * along, and shapes from `folder`. Its connectors are `base`, `tool` and the last link of every branch.
     * @param inputs - The URDF as text, where its mesh files are, the tool point, the unit and where it stands
     * @returns The robot, as a mechanism
     * @group urdf
     * @shortname from urdf
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const urdf = await (await fetch("https://example.com/robots/my_robot/urdf/arm.urdf")).text();
     * const mechanism = robots.fromUrdf({ urdf, folder: "https://example.com/robots" });
     * bitbybit.draw.drawAny({ entity: mechanisms.pose({ mechanism }) });
     * ```
     */
    fromUrdf(inputs: Inputs.Simulation.FromUrdfDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.FromUrdfDto, inputs) as Resolved.Simulation.FromUrdfDto;
        const { folder, tip, unit } = resolved;
        const robot = checkedUrdf(resolved, issues => { checkStand(issues, resolved); });
        return this.made(scaledMechanism(urdfMechanism(robot, folder, tip), unitsInMeter({ unit })), resolved);
    }

    /**
     * Tells what a URDF holds before a robot is made of it: its links and joints, the mesh files it asks
     * for and what of it is not read.
     * @param inputs - The URDF as text
     * @returns Its names, its files as it writes them, and what is left out in words
     * @group urdf
     * @shortname urdf info
     * @drawable false
     * @example
     * ```typescript
     * const { robots } = bitbybit.simulation;
     * const urdf = "<robot name=\"door\"><link name=\"wall\"/><link name=\"leaf\"/><joint name=\"hinge\" type=\"continuous\"><parent link=\"wall\"/><child link=\"leaf\"/><axis xyz=\"0 0 1\"/></joint></robot>";
     * const { files, notes } = robots.urdfInfo({ urdf });
     * ```
     */
    urdfInfo(inputs: Inputs.Simulation.UrdfDto): Inputs.Simulation.UrdfInfo {
        return infoOf(checkedUrdf(resolveDto(Inputs.Simulation.UrdfDto, inputs)));
    }

    /**
     * Makes a robot arm with six turning axes, the usual shape in factories.
     *
     * Its joints are `base`, `shoulder`, `elbow`, `roll`, `bend` and `spin`, and its connectors `base`
     * and `tool`. It is modelled with the upper arm upright, the forearm level and the tool pointing
     * down. Its motors hold `payload` with the arm stretched out.
     * @param inputs - Its sizes, its weight, what it carries, and where it stands
     * @returns The robot, as a mechanism
     * @group arms
     * @shortname six axis arm
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const arm = robots.sixAxisArm({ upperArm: 0.6, forearm: 0.6 });
     * const pose = mechanisms.pose({ mechanism: arm });
     * ```
     */
    sixAxisArm(inputs: Inputs.Simulation.SixAxisArmDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.SixAxisArmDto, inputs) as Resolved.Simulation.SixAxisArmDto;
        const { baseHeight, shoulderOffset, upperArm, forearm, flange, mass, payload } = resolved;
        checkSizes({ baseHeight, upperArm, forearm, flange, mass, payload }, resolved, issues => {
            if (!isFiniteNumber(shoulderOffset) || shoulderOffset < 0) {
                say(issues, "shoulderOffset", "must be a finite number, 0 or above");
            }
        });
        return this.made(strongEnough(sixAxisArm(resolved), armAsked(resolved, SIX_AXIS_SHARES)), resolved);
    }

    /**
     * Makes a collaborative robot arm: six turning axes, three of them side by side, and a wrist whose
     * axes are set apart.
     *
     * Its joints are `base`, `shoulder`, `elbow`, `wrist 1`, `wrist 2` and `wrist 3`, and its
     * connectors `base` and `tool`, which points down. Its motors hold `payload` with the arm stretched out.
     * @param inputs - Its sizes, its weight, what it carries, and where it stands
     * @returns The robot, as a mechanism
     * @group arms
     * @shortname cobot
     * @drawable false
     * @example
     * ```typescript
     * const cobot = bitbybit.simulation.robots.cobot({ upperArm: 0.45, forearm: 0.4 });
     * ```
     */
    cobot(inputs: Inputs.Simulation.CobotDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.CobotDto, inputs) as Resolved.Simulation.CobotDto;
        const { baseHeight, upperArm, forearm, wrist, mass, payload } = resolved;
        checkSizes({ baseHeight, upperArm, forearm, wrist, mass, payload }, resolved);
        return this.made(strongEnough(cobot(resolved), armAsked(resolved, COBOT_SHARES)), resolved);
    }

    /**
     * Makes a SCARA robot: two arms that swing level, and a quill at the end that slides down and
     * spins, for picking and placing on a table.
     *
     * Its joints are `shoulder`, `elbow` and `quill`, and its connectors `base` and `tool`. The tool
     * always points down. Its motors are made for its `payload`.
     * @param inputs - Its sizes, its weight, what it carries, and where it stands
     * @returns The robot, as a mechanism
     * @group arms
     * @shortname scara
     * @drawable false
     * @example
     * ```typescript
     * const scara = bitbybit.simulation.robots.scara({ upperArm: 0.3, forearm: 0.3, stroke: 0.2 });
     * ```
     */
    scara(inputs: Inputs.Simulation.ScaraDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.ScaraDto, inputs) as Resolved.Simulation.ScaraDto;
        const { height, upperArm, forearm, stroke, mass, payload } = resolved;
        checkSizes({ height, upperArm, forearm, stroke, mass, payload }, resolved);
        return this.made(strongEnough(scara(resolved), armAsked(resolved, SCARA_SHARES)), resolved);
    }

    /**
     * Makes a delta robot: three arms on a plate overhead carry a small platform on pairs of rods, so
     * that it moves fast and stays level.
     *
     * Its motors are the joints `arm 1`, `arm 2` and `arm 3`, and its connectors `base` and `tool`.
     * The rods stay joined in every pose. Its motors are made for its `payload`.
     * @param inputs - Its sizes, its weight, what it carries, and where its base plate is
     * @returns The robot, as a mechanism
     * @group arms
     * @shortname delta
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const delta = robots.delta({ upperArm: 0.5, rods: 1.2 });
     * const pick = mechanisms.pointTarget({ connector: "tool", point: [0.2, 0.1, 0] });
     * const { values } = mechanisms.reach({ mechanism: delta, targets: [pick] });
     * ```
     */
    delta(inputs: Inputs.Simulation.DeltaDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.DeltaDto, inputs) as Resolved.Simulation.DeltaDto;
        const { baseRadius, upperArm, platformRadius, rodSpacing, mass, payload, unit } = resolved;
        checkSizes({ baseRadius, upperArm, rods: resolved.rods, platformRadius, rodSpacing, mass, payload }, resolved);
        const { frame = { origin: [0, resolved.rods, 0], normal: [0, 1, 0], direction: [1, 0, 0] } satisfies Inputs.Base.Frame } = resolved;
        return this.made(strongDelta(delta(resolved), armAsked(resolved, [])), { frame, unit });
    }

    /**
     * Makes a straight rail with a carriage on it, for a robot that travels.
     *
     * Its joint is `rail`, whose offset is how far the carriage has gone, and its connector
     * `carriage` carries what is mounted.
     * @param inputs - How far the carriage travels, and where the rail starts
     * @returns The rail, as a mechanism
     * @group cell
     * @shortname rail
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const travelling = mechanisms.mount({ mechanism: robots.rail({ length: 3 }), connector: "carriage", mounted: robots.sixAxisArm({}) });
     * ```
     */
    rail(inputs: Inputs.Simulation.RailDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.RailDto, inputs) as Resolved.Simulation.RailDto;
        checkSizes({ length: resolved.length }, resolved);
        return this.made(rail(resolved.length), resolved);
    }

    /**
     * Makes a turntable that turns without end, for a part that is worked on from all sides.
     *
     * Its joint is `turntable`, and its connector `table` carries what is mounted.
     * @param inputs - How high the table is, and where it stands
     * @returns The turntable, as a mechanism
     * @group cell
     * @shortname turntable
     * @drawable false
     * @example
     * ```typescript
     * const table = bitbybit.simulation.robots.turntable({ height: 0.4 });
     * ```
     */
    turntable(inputs: Inputs.Simulation.TurntableDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.TurntableDto, inputs) as Resolved.Simulation.TurntableDto;
        checkSizes({ height: resolved.height }, resolved);
        return this.made(turntable(resolved.height), resolved);
    }

    /**
     * Makes a humanoid with arms, legs, a waist and a neck, its masses and its strength shared out as a
     * person's are.
     *
     * It is modelled standing straight. Its connectors are `head`, `chest`, `hips`, and `left hand`,
     * `left sole`, `left heel` and `left toe` with the same on the right. `humanoidStance` keeps it on
     * its feet while something pulls it.
     * @param inputs - Its height and mass, and where it stands
     * @returns The humanoid, as a mechanism
     * @group humanoid
     * @shortname humanoid
     * @drawable false
     * @example
     * ```typescript
     * const { robots, motion } = bitbybit.simulation;
     * const mechanism = robots.humanoid({ height: 1.6 });
     * const live = motion.live({ mechanism, ...robots.humanoidStance({ mechanism }) });
     * ```
     */
    humanoid(inputs: Inputs.Simulation.HumanoidDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.HumanoidDto, inputs) as Resolved.Simulation.HumanoidDto;
        const { height, mass, shapes } = resolved;
        checkSizes({ height, mass }, resolved);
        return this.made(humanoid(height, mass, unitsInMeter(resolved), shapes), resolved);
    }

    /**
     * Stands a humanoid on its feet, knees and elbows a little bent, and says what keeps it there.
     *
     * Its feet stay where they are, its back stays upright as far as it can, and its center of mass
     * stays above its feet. Pass the result on to `motion.live` or `mechanisms.reach`, and add the
     * targets that pull it.
     * @param inputs - The humanoid and how far it bends
     * @returns The values it stands at and what holds it
     * @group humanoid
     * @shortname humanoid stance
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const mechanism = robots.humanoid({});
     * const { targets, ...stance } = robots.humanoidStance({ mechanism });
     * const wave = mechanisms.pointTarget({ connector: "right hand", point: [0.3, 1.7, 0.3] });
     * const { values } = mechanisms.reach({ mechanism, ...stance, targets: [...targets, wave] });
     * ```
     */
    humanoidStance(inputs: Inputs.Simulation.HumanoidStanceDto): Inputs.Simulation.HumanoidStance {
        const { mechanism, knees, elbows } = resolveDto(Inputs.Simulation.HumanoidStanceDto, inputs) as Resolved.Simulation.HumanoidStanceDto;
        [["knees", knees] as const, ["elbows", elbows] as const].forEach(([name, angle]) => {
            if (!isFiniteNumber(angle)) {
                throw new InputError(`\`${name}\` must be a finite number of degrees.`, name);
            }
        });
        return stanceOf(this.mechanisms, mechanism, knees, elbows);
    }

    private ofMaker(asked: MakerRobot, models: readonly string[]): Inputs.Simulation.Mechanism {
        return ofMaker({ made: (robot, stand) => this.made(robot, stand), withShapes: inputs => this.mechanisms.withShapes(inputs) }, asked, {
            models, factsOf: robotModel, build: ({ axes, speeds, isModified = false, isToolTurned }, scale) => tableRobot(axes.map((axis, at) => scaledAxis({ ...axis, speed: speeds[at]! }, scale)), isModified, isToolTurned),
        });
    }

    private made(robot: Inputs.Simulation.Mechanism, stand: Stand): Inputs.Simulation.Mechanism {
        return this.mechanisms.create(standingIn(this.settings(), robot, stand));
    }
}
