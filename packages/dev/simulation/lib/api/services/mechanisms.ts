import type { Base, BitbybitSettings } from "@bitbybit-dev/base";
import { counted, InputError, isFiniteNumber, resolveDto } from "@bitbybit-dev/base";
import { massCenter, supportSides } from "../../kinematics/balance";
import { linkFreedom, mechanismFreedom } from "../../kinematics/freedom";
import { axesOf, copyOf } from "../../kinematics/geometry";
import type { SupportSide } from "../../kinematics/kinematics-types";
import { linkPoses } from "../../kinematics/link-poses";
import { mechanismClosed, mechanismReached } from "../../kinematics/reach";
import { placedMechanism } from "../../kinematics/tree";
import { connectorIssues, jointIssues, linkIssues, mechanismIssues } from "../../mechanisms/check";
import { addOnIssues, shapeIssues } from "../../mechanisms/check-shapes";
import { checkAbove, checkDirection, checkFrame, checkPoint, checkUnit, checkWhole, refuseInputs, refuseIssues, refuseWrong, say } from "../../mechanisms/check-values";
import { atLimits, compiled, stoppedJoints } from "../../mechanisms/compile";
import type { CompiledMechanism } from "../../mechanisms/mechanism-types";
import { ANGLES, FORMAT_VERSION, LIMIT_SLACK, MOST_ATTEMPTS, MOST_PASSES } from "../../mechanisms/mechanisms.constants";
import { isLeftHanded } from "../../mechanisms/handedness";
import { mountedMechanism, ON_THE_GROUND } from "../../mechanisms/moved";
import { closedAt, poseAt } from "../../mechanisms/posed";
import { mechanismWithAddOn, mechanismWithoutAddOns, shapedMechanism } from "../../mechanisms/shapes";
import { connectorNamed, connectorOf, targetIssues, targetsIssues, tasksOf } from "../../mechanisms/targets";
import { mechanismInUnit, scaledMechanism, scaleOfFile } from "../../mechanisms/units";
import { ownOf, standing } from "../../robots/robot-frames";
import { freedomMessage, posesMessage, reachMessage } from "../../mechanisms/wording";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";

/**
 * Mechanisms: links held together by joints, described as plain JSON and solved in real time.
 * `create` puts one together from joints and connectors, `pose` stands it at its joint values, and
 * `reach` finds the values that bring its connectors to targets, near where it stands now.
 *
 * A pose is a list of numbers, one for each joint value in the order `inspect` gives them: angles in
 * degrees, distances in model units. Nothing is kept between calls and no input is changed.
 * No proof that a real machine is safe: have a qualified person check every motion on it.
 * @beta
 */
export class SimulationMechanisms {
    constructor(private readonly settings: () => BitbybitSettings = () => ({})) { }


    /**
     * Describes a joint: which link it moves, on which other link, and how.
     *
     * Its frame stands where the joint is in the finished model: it turns about the frame's normal and
     * slides along it. The least and the most it may go are given here as limits, and for physics how strong
     * its motor is.
     * @param inputs - The name, the kind of joint, the two links, the frame, the limits and the motor
     * @returns A joint for `create`
     * @group describe
     * @shortname joint
     * @drawable false
     * @example
     * ```typescript
     * const elbow = bitbybit.simulation.mechanisms.joint({
     *     name: "elbow",
     *     parent: "upper arm",
     *     child: "forearm",
     *     frame: { origin: [0, 60, 0], normal: [0, 0, 1], direction: [1, 0, 0] },
     *     angleLimits: [-150, 150],
     * });
     * ```
     */
    joint(inputs: Inputs.Simulation.JointDto): Inputs.Simulation.MechanismJoint {
        const { name, type, parent, child, frame, angle, offset, angleLimits, offsetLimits, xLimits, yLimits, zLimits, swingLimit, speedLimit, follows, ratio, shift, closesLoop, passive, childFrame, motorForce, motorGive, damping, friction } = resolveDto(Inputs.Simulation.JointDto, inputs) as Resolved.Simulation.JointDto;
        const limits: Inputs.Simulation.JointLimits = {
            ...(angleLimits === undefined ? {} : { angle: angleLimits }),
            ...(offsetLimits === undefined ? {} : { offset: offsetLimits }),
            ...(xLimits === undefined ? {} : { x: xLimits }),
            ...(yLimits === undefined ? {} : { y: yLimits }),
            ...(zLimits === undefined ? {} : { z: zLimits }),
            ...(swingLimit === undefined ? {} : { swing: swingLimit }),
            ...(speedLimit === undefined ? {} : { speed: speedLimit }),
        };
        const joint: Inputs.Simulation.MechanismJoint = {
            name, type, ...(parent === undefined ? {} : { parent }), child, frame,
            ...(angle === 0 ? {} : { angle }), ...(offset === 0 ? {} : { offset }),
            ...(Object.keys(limits).length === 0 ? {} : { limits }),
            ...(follows === undefined ? {} : { follows: { joint: follows, ratio, shift } }),
            ...(closesLoop ? { closesLoop } : {}), ...(childFrame === undefined ? {} : { childFrame }), ...(passive ? { passive } : {}),
            ...(motorForce === undefined && motorGive === undefined ? {} : { motor: { ...(motorForce === undefined ? {} : { force: motorForce }), ...(motorGive === undefined ? {} : { give: motorGive }) } }),
            ...(damping === 0 ? {} : { damping }), ...(friction === 0 ? {} : { friction }),
        };
        refuseInputs(jointIssues(joint));
        return joint;
    }

    /**
     * Names a frame on a link, such as a gripper, a foot or a handle, for targets to be given for.
     *
     * The frame is given with the mechanism as modelled and moves with its link from there. What it fits,
     * how wide it is held and how it leaves count when things change hands in a cell.
     * @param inputs - The name, the link, the frame, and how it meets others
     * @returns A connector for `create`
     * @group describe
     * @shortname connector
     * @drawable false
     * @example
     * ```typescript
     * const gripper = bitbybit.simulation.mechanisms.connector({
     *     name: "gripper",
     *     link: "forearm",
     *     frame: { origin: [0, 110, 0], normal: [0, 1, 0], direction: [1, 0, 0] },
     * });
     * ```
     */
    connector(inputs: Inputs.Simulation.ConnectorDto): Inputs.Simulation.MechanismConnector {
        const { name, link, frame, fits, width, fingers, holds, sideways } = resolveDto(Inputs.Simulation.ConnectorDto, inputs) as Resolved.Simulation.ConnectorDto;
        const connector = {
            name, link, frame,
            ...(fits === undefined ? {} : { fits }), ...(width === undefined ? {} : { width }), ...(fingers === undefined ? {} : { fingers }), ...(holds ? { holds } : {}), ...(sideways ? { sideways } : {}),
        };
        refuseInputs(connectorIssues(connector));
        return connector;
    }

    /**
     * Says how heavy a link is and where the middle of its mass is, which balance needs, or names a
     * link that stands still and carries joints. A link without a body of its own can stay `hidden`.
     *
     * The middle is given with the mechanism as modelled. Balance takes any one unit of mass, physics kilograms.
     * @param inputs - The link's name, its mass, the middle of it, how it touches and whether it is drawn
     * @returns A link for `create`
     * @group describe
     * @shortname link
     * @drawable false
     * @example
     * ```typescript
     * const forearm = bitbybit.simulation.mechanisms.link({ name: "forearm", mass: 2.4, center: [0, 85, 0] });
     * ```
     */
    link(inputs: Inputs.Simulation.LinkDto): Inputs.Simulation.MechanismLink {
        const { name, mass, center, hidden, inertia, friction, contact } = resolveDto(Inputs.Simulation.LinkDto, inputs) as Resolved.Simulation.LinkDto;
        const link = {
            name, ...(mass === undefined ? {} : { mass }), ...(center === undefined ? {} : { center }), ...(hidden ? { hidden } : {}),
            ...(inertia === undefined ? {} : { inertia }), ...(friction === undefined ? {} : { friction }), ...(contact === undefined ? {} : { contact }),
        };
        refuseInputs(linkIssues(link));
        return link;
    }

    /**
     * Puts joints, connectors and links together into a mechanism.
     *
     * One joint moves each link, and a joint that holds two moved links together closes a loop and
     * says so with `closesLoop`. The links may be modelled apart there: `childFrame` says where the second one
     * meets the first. Anything wrong throws, with the part and the reason named.
     * @param inputs - The joints, the named frames on the links and the weights of the links
     * @returns A mechanism, as plain JSON
     * @group describe
     * @shortname mechanism
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms } = bitbybit.simulation;
     * const up: Bit.Inputs.Base.Vector3 = [0, 0, 1];
     * const shoulder = mechanisms.joint({ name: "shoulder", child: "upper arm", frame: { origin: [0, 0, 0], normal: up, direction: [1, 0, 0] } });
     * const elbow = mechanisms.joint({ name: "elbow", parent: "upper arm", child: "forearm", frame: { origin: [60, 0, 0], normal: up, direction: [1, 0, 0] } });
     * const hand = mechanisms.connector({ name: "hand", link: "forearm", frame: { origin: [110, 0, 0], normal: up, direction: [1, 0, 0] } });
     * const arm = mechanisms.create({ joints: [shoulder, elbow], connectors: [hand] });
     * ```
     */
    create(inputs: Inputs.Simulation.CreateMechanismDto): Inputs.Simulation.Mechanism {
        const { joints, connectors, links, unit } = resolveDto(Inputs.Simulation.CreateMechanismDto, inputs) as Resolved.Simulation.CreateMechanismDto;
        const mechanism: Inputs.Simulation.Mechanism = { schemaVersion: FORMAT_VERSION, joints, ...(connectors.length === 0 ? {} : { connectors }), ...(links.length === 0 ? {} : { links }), ...(unit === undefined ? {} : { unit }) };
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        return mechanism;
    }

    /**
     * Puts one mechanism on a connector of another, such as a gripper on an arm, and returns both as
     * one.
     *
     * The connector `by` lands on the other and goes away. Names keep, after `prefix`; a connector named
     * as the other replaces it. Different `fits` are refused. Lengths take `mechanism`'s unit; one that names
     * none is in the other's.
     * @param inputs - Both mechanisms and the connectors they meet at
     * @returns The two as one mechanism
     * @group create
     * @shortname mount
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const picker = mechanisms.mount({ mechanism: robots.sixAxisArm({}), mounted: tools.gripper({}) });
     * ```
     */
    mount(inputs: Inputs.Simulation.MountDto): Inputs.Simulation.Mechanism {
        const { mechanism, connector, mounted, by, prefix = "" } = resolveDto(Inputs.Simulation.MountDto, inputs) as Resolved.Simulation.MountDto;
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        refuseIssues(mechanismIssues(mounted), "mounted");
        const fitting = mechanismInUnit(mounted, mechanism.unit);
        return this.create(mountedMechanism(mechanism, connectorNamed(mechanism, connector, "connector"), fitting, connectorNamed(fitting, by, "by"), prefix));
    }

    /**
     * Stands a mechanism made from a design in this scene, with the parts of the design as its shapes.
     *
     * The mechanism and the glb exported from a design are right-handed, with Y up. This places them,
     * and turns them over in a left-handed scene so that they look and move as designed.
     * @param inputs - The mechanism, the glb exported with it, and where it stands
     * @returns The mechanism, as plain JSON
     * @group create
     * @shortname from design
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const { asset, draw, simulation } = bitbybit;
     * const mechanism = JSON.parse(await asset.getTextFile({ fileName: "arm.mechanism.json" }));
     * const file = asset.createObjectURL({ file: await asset.getFile({ fileName: "arm.glb" }) });
     * const arm = simulation.mechanisms.fromDesign({ mechanism, file });
     * draw.drawAny({ entity: simulation.mechanisms.pose({ mechanism: arm }) });
     * ```
     */
    fromDesign(inputs: Inputs.Simulation.FromDesignDto): Inputs.Simulation.Mechanism {
        const { mechanism, file, frame } = resolveDto(Inputs.Simulation.FromDesignDto, inputs);
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        refuseWrong(issues => {
            if (frame !== undefined) {
                checkFrame(issues, frame, "frame");
            }
        });
        const design = file === undefined ? mechanism : this.withShape(mechanism, undefined, { file, frame: copyOf(ON_THE_GROUND), ...scaleOfFile(mechanism, undefined) });
        return this.create({ ...standing(ownOf(design), frame, isLeftHanded(this.settings())), unit: mechanism.unit });
    }

    /**
     * Converts a mechanism to another unit of length: the same real size in other numbers.
     *
     * Everything with a length is converted, its shapes and add-ons included; turns and weights stay.
     * Make targets, paths and stances after it: older ones hold the old unit's numbers.
     * @param inputs - The mechanism, which says its unit, and the unit wanted
     * @returns The mechanism in that unit, as plain JSON
     * @group size
     * @shortname to unit
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const inInches = mechanisms.toUnit({ mechanism: robots.cobot({}), unit: Bit.Inputs.Base.unitOfLengthEnum.inch });
     * ```
     */
    toUnit(inputs: Inputs.Simulation.MechanismUnitDto): Inputs.Simulation.Mechanism {
        const { mechanism, unit } = resolveDto(Inputs.Simulation.MechanismUnitDto, inputs) as Resolved.Simulation.MechanismUnitDto;
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        refuseWrong(issues => { checkUnit(issues, unit, "unit"); });
        if (mechanism.unit === undefined) {
            throw new InputError("`mechanism` does not say which unit it is in; give `mechanisms.create` its `unit`, or use `mechanisms.scale`.", "mechanism");
        }
        return mechanismInUnit(mechanism, unit);
    }

    /**
     * Makes a mechanism larger or smaller, in the same unit.
     *
     * Every length grows by the factor, shapes and how far joints slide included; turns and weights stay.
     * Make targets, paths and stances after it, since they do not grow along. `robots.modelInfo` no
     * longer knows a maker's robot in another size.
     * @param inputs - The mechanism, how many times larger, and the point that stays where it is
     * @returns The mechanism in its new size, as plain JSON
     * @group size
     * @shortname scale mechanism
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const toy = mechanisms.scale({ mechanism: robots.sixAxisArm({}), factor: 0.1 });
     * ```
     */
    scale(inputs: Inputs.Simulation.ScaleMechanismDto): Inputs.Simulation.Mechanism {
        const { mechanism, factor, center } = resolveDto(Inputs.Simulation.ScaleMechanismDto, inputs) as Resolved.Simulation.ScaleMechanismDto;
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        refuseWrong(issues => {
            checkAbove(issues, factor, "factor");
            checkPoint(issues, center, "center");
        });
        const { model: _model, ...resized } = scaledMechanism(mechanism, factor, center);
        return resized;
    }

    /**
     * Gives the links of a mechanism 3D shapes from a glb, STL, Collada or OBJ file, drawn in place of lines.
     *
     * Without `link`, every link gets the part of the file that has its name, so one glb can shape a whole
     * robot. The file is loaded when the mechanism is drawn; if it cannot be, lines are drawn.
     * @param inputs - The mechanism, the file, and where the file's origin goes
     * @returns The mechanism with its shapes, as plain JSON
     * @group create
     * @shortname with shapes
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const arm = mechanisms.withShapes({ mechanism: robots.sixAxisArm({}), file: "https://example.com/my-arm.glb" });
     * bitbybit.draw.drawAny({ entity: mechanisms.pose({ mechanism: arm }) });
     * ```
     */
    withShapes(inputs: Inputs.Simulation.WithShapesDto): Inputs.Simulation.Mechanism {
        const { mechanism, file, link, part, frame = copyOf(ON_THE_GROUND), scale } = resolveDto(Inputs.Simulation.WithShapesDto, inputs);
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        if (link === undefined && part !== undefined) {
            throw new InputError("`part` is the part one link gets; name that link in `link`.", "part");
        }
        const shape: Inputs.Simulation.LinkShape = { file, ...(part === undefined ? {} : { part }), frame, ...scaleOfFile(mechanism, scale), ...(isLeftHanded(this.settings()) ? { mirrored: true } : {}) };
        return this.withShape(mechanism, link, shape);
    }

    /**
     * Fastens something to a link of a mechanism that its shapes do not show, such as a hose package, a
     * valve box or a sensor, from a glb, STL, Collada or OBJ file.
     *
     * It is drawn beside the link's shape or lines and moves with it. Model it on the mechanism as that
     * stands, and its place needs no numbers.
     * @param inputs - The mechanism, the link, the file, and what the add-on is called
     * @returns The mechanism with the add-on, as plain JSON
     * @group create
     * @shortname with add-on
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const { mechanisms, robots } = bitbybit.simulation;
     * const mechanism = robots.kuka({ shapes: true });
     * const equipped = mechanisms.withAddOn({ mechanism, link: "link 3", name: "valve box", file: "https://example.com/valve-box.glb" });
     * ```
     */
    withAddOn(inputs: Inputs.Simulation.WithAddOnDto): Inputs.Simulation.Mechanism {
        const { mechanism, link, name, file, part, frame = copyOf(ON_THE_GROUND), scale } = resolveDto(Inputs.Simulation.WithAddOnDto, inputs) as Resolved.Simulation.WithAddOnDto;
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        const addOn: Inputs.Simulation.LinkAddOn = { name, file, ...(part === undefined ? {} : { part }), frame, ...scaleOfFile(mechanism, scale), ...(isLeftHanded(this.settings()) ? { mirrored: true } : {}) };
        refuseInputs(addOnIssues(addOn));
        return mechanismWithAddOn(mechanism, link, addOn);
    }

    /**
     * Takes add-ons off a mechanism again: those that are named, or all of them.
     * @param inputs - The mechanism and the names of the add-ons
     * @returns The mechanism without them, as plain JSON
     * @group create
     * @shortname without add-ons
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const bare = bitbybit.simulation.mechanisms.withoutAddOns({ mechanism: equipped, names: ["valve box"] });
     * ```
     */
    withoutAddOns(inputs: Inputs.Simulation.WithoutAddOnsDto): Inputs.Simulation.Mechanism {
        const { mechanism, names } = resolveDto(Inputs.Simulation.WithoutAddOnsDto, inputs);
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        return mechanismWithoutAddOns(mechanism, names);
    }

    /**
     * Lists what is wrong with a mechanism: names used twice, links nothing carries, frames without a
     * direction, limits the wrong way round, properties that do not exist.
     *
     * Run it on a mechanism from a file or written by hand. The other methods refuse one that has
     * issues.
     * @param inputs - The mechanism
     * @returns What is wrong, each a path such as `joints[2].frame` and a sentence; empty when nothing is
     * @group read
     * @shortname check mechanism
     * @drawable false
     * @example
     * ```typescript
     * const issues = bitbybit.simulation.mechanisms.check({ mechanism: JSON.parse(text) });
     * const usable = issues.length === 0;
     * ```
     */
    check(inputs: Inputs.Simulation.MechanismDto): Inputs.Simulation.MechanismIssue[] {
        return mechanismIssues(inputs.mechanism);
    }

    /**
     * Says what a mechanism is made of: its joint values in the order poses give them, its links, and
     * how many values stay free once its loops are closed.
     *
     * A joint that follows another, closes a loop or is fastened has no value in the list.
     * @param inputs - The mechanism
     * @returns The values with their limits, the names of the links and the freedom left
     * @group read
     * @shortname inspect mechanism
     * @drawable false
     * @example
     * ```typescript
     * const { values, freedom } = bitbybit.simulation.mechanisms.inspect({ mechanism });
     * const names = values.map(value => `${value.joint} ${value.kind}`);
     * ```
     */
    inspect(inputs: Inputs.Simulation.MechanismDto): Inputs.Simulation.MechanismInfo {
        const { model, values, links } = compiled(inputs.mechanism);
        const closed = mechanismClosed(model, values.map(({ modelled }) => modelled)).values;
        const { free, repeated } = mechanismFreedom(model, closed);
        return {
            values: values.map(({ joint, kind, modelled, isPassive, least, most, fastest }) => ({ joint, kind, ...(least === -Infinity ? {} : { least }), ...(most === Infinity ? {} : { most }), ...(fastest === Infinity ? {} : { fastest }), modelled, passive: isPassive })),
            links: [...links], freedom: free, repeatedRules: repeated, size: model.size,
        };
    }

    /**
     * Asks for a connector's origin at a point, turned any way.
     *
     * Mark it with `must` to hold it before the other targets are tried.
     * @param inputs - The connector, the point and how much the target counts
     * @returns A target for `reach`
     * @group targets
     * @shortname point target
     * @drawable false
     * @example
     * ```typescript
     * const target = bitbybit.simulation.mechanisms.pointTarget({ connector: "hand", point: [70, 40, 0] });
     * const { values } = bitbybit.simulation.mechanisms.reach({ mechanism, targets: [target] });
     * ```
     */
    pointTarget(inputs: Inputs.Simulation.PointTargetDto): Inputs.Simulation.PointTarget {
        const { connector, point, weight, must } = resolveDto(Inputs.Simulation.PointTargetDto, inputs) as Resolved.Simulation.PointTargetDto;
        return this.checked({ type: "point", connector, point, weight, must });
    }

    /**
     * Asks for a connector's normal along a direction, wherever the connector is, such as a back that
     * stays upright or a tray that stays level.
     *
     * Mark it with `must` to hold it before the other targets are tried, or give it a low `weight` to
     * make it a preference.
     * @param inputs - The connector, the direction and how much the target counts
     * @returns A target for `reach`
     * @group targets
     * @shortname direction target
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms } = bitbybit.simulation;
     * const level = mechanisms.directionTarget({ connector: "tray", direction: [0, 1, 0], must: true });
     * const hand = mechanisms.pointTarget({ connector: "tray", point: [40, 90, 20] });
     * const { values } = mechanisms.reach({ mechanism, targets: [level, hand] });
     * ```
     */
    directionTarget(inputs: Inputs.Simulation.DirectionTargetDto): Inputs.Simulation.DirectionTarget {
        const { connector, direction, weight, must } = resolveDto(Inputs.Simulation.DirectionTargetDto, inputs) as Resolved.Simulation.DirectionTargetDto;
        return this.checked({ type: "direction", connector, direction, weight, must });
    }

    /**
     * Asks for a connector's origin at a point and its normal along a direction, turned any way about
     * it, as a drill or a vacuum cup may be.
     *
     * Mark it with `must` to hold it before the other targets are tried.
     * @param inputs - The connector, the point, the direction and how much the target counts
     * @returns A target for `reach`
     * @group targets
     * @shortname axis target
     * @drawable false
     * @example
     * ```typescript
     * const drill = bitbybit.simulation.mechanisms.axisTarget({ connector: "tool", point: [400, 0, 120], direction: [0, 0, -1] });
     * const { values } = bitbybit.simulation.mechanisms.reach({ mechanism, targets: [drill] });
     * ```
     */
    axisTarget(inputs: Inputs.Simulation.AxisTargetDto): Inputs.Simulation.AxisTarget {
        const { connector, point, direction, weight, must } = resolveDto(Inputs.Simulation.AxisTargetDto, inputs) as Resolved.Simulation.AxisTargetDto;
        return this.checked({ type: "axis", connector, point, direction, weight, must });
    }

    /**
     * Asks for a connector on a whole frame: its origin, its normal and its direction.
     *
     * Mark it with `must` to hold it before the other targets are tried, such as a foot that stays on
     * the ground.
     * @param inputs - The connector, the frame and how much the target counts
     * @returns A target for `reach`
     * @group targets
     * @shortname frame target
     * @drawable false
     * @example
     * ```typescript
     * const frame = bitbybit.frame.create({ origin: [400, 0, 120], normal: [0, 0, -1], direction: [1, 0, 0] });
     * const target = bitbybit.simulation.mechanisms.frameTarget({ connector: "tool", frame });
     * const { values } = bitbybit.simulation.mechanisms.reach({ mechanism, targets: [target] });
     * ```
     */
    frameTarget(inputs: Inputs.Simulation.FrameTargetDto): Inputs.Simulation.FrameTarget {
        const { connector, frame, weight, must } = resolveDto(Inputs.Simulation.FrameTargetDto, inputs) as Resolved.Simulation.FrameTargetDto;
        return this.checked({ type: "frame", connector, frame, weight, must });
    }

    /**
     * Asks for a joint at a value, such as a crank turned to an angle or a pose to stay near.
     *
     * A low `weight` makes it a preference the other targets win against.
     * @param inputs - The joint, the value and how much the target counts
     * @returns A target for `reach`
     * @group targets
     * @shortname value target
     * @drawable false
     * @example
     * ```typescript
     * const crank = bitbybit.simulation.mechanisms.valueTarget({ joint: "crank", value: 45, must: true });
     * const { values } = bitbybit.simulation.mechanisms.reach({ mechanism, targets: [crank] });
     * ```
     */
    valueTarget(inputs: Inputs.Simulation.ValueTargetDto): Inputs.Simulation.ValueTarget {
        const { joint, value, kind, weight, must } = resolveDto(Inputs.Simulation.ValueTargetDto, inputs) as Resolved.Simulation.ValueTargetDto;
        return this.checked({ type: "value", joint, value, ...(kind === undefined ? {} : { kind }), weight, must });
    }

    /**
     * Stands a mechanism at its joint values and says where every link, connector and joint is.
     *
     * Each link comes with the matrix that moves it there. Values beyond a limit stop at it and loops
     * are closed; `values` holds what came of it. Drawn, a pose shows links as lines, joints as axes
     * and connectors as frames.
     * @param inputs - The mechanism and its joint values
     * @returns Where each link, connector and joint stands
     * @group pose
     * @shortname pose
     * @drawable true
     * @example
     * ```typescript
     * const pose = bitbybit.simulation.mechanisms.pose({ mechanism, values: [30, 45] });
     * const hand = pose.connectors.find(connector => connector.name === "hand")?.frame;
     * const drawn = bitbybit.draw.drawAny({ entity: pose });
     * ```
     */
    pose(inputs: Inputs.Simulation.MechanismValuesDto): Inputs.Simulation.MechanismPose {
        const own = compiled(inputs.mechanism);
        return poseAt(own, closedAt(own, this.startOf(own, inputs.values)));
    }

    /**
     * Finds joint values that bring a mechanism to its targets and stay close to where it starts.
     *
     * Loops stay closed first, then targets marked `must` hold, then the others come as near as they
     * can. Another start may give another pose. To follow a moving target, pass the values back in, and
     * those before them as `before`.
     * @param inputs - The mechanism, its targets, the values it starts from and what it stands on
     * @returns The values, how near each target came, and a sentence saying what happened
     * @group reach
     * @shortname reach
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms } = bitbybit.simulation;
     * const target = mechanisms.pointTarget({ connector: "hand", point: [70, 40, 0] });
     * const { values, reached, message } = mechanisms.reach({ mechanism, targets: [target], values: [30, 45] });
     * const { links } = mechanisms.pose({ mechanism, values });
     * ```
     */
    reach(inputs: Inputs.Simulation.ReachDto): Inputs.Simulation.MechanismReach {
        const { mechanism, targets, values: start, before, support, up, attempts, passes } = resolveDto(Inputs.Simulation.ReachDto, inputs) as Resolved.Simulation.ReachDto;
        const own = compiled(mechanism);
        refuseInputs(targetsIssues(targets));
        refuseWrong(issues => {
            checkWhole(issues, attempts, MOST_ATTEMPTS, "attempts");
            checkWhole(issues, passes, MOST_PASSES, "passes");
        });
        const tasks = tasksOf(own, targets);
        const sides = support === undefined ? undefined : this.supportOf(own, support, up);
        const { values, isReached, isClosed, isWithinLimits, isSettled, misses } = mechanismReached(own.model, tasks, this.startOf(own, start), { support: sides, before: before && this.startOf(own, before, "before"), attempts, passes });
        const near = misses.map(({ distance, angle, isMet }) => ({ distance, angle, reached: isMet }));
        const stopped = isReached ? [] : stoppedJoints(own, tasks, values, sides);
        const angles = new Set(tasks.flatMap((task, at) => (task.task === "value" && ANGLES.has(own.values[task.value]!.kind) ? [at] : [])));
        const isBalanced = isWithinLimits || sides === undefined;
        const message = reachMessage({ targets, misses: near, isReached, isClosed, isBalanced, isSettled, stopped, angles, size: own.model.size });
        return { values, reached: isReached, targets: near, atLimits: atLimits(own, values, LIMIT_SLACK), stopped, closed: isClosed, balanced: isBalanced, settled: isSettled, message };
    }

    /**
     * Lists every pose that stands a connector on a frame, such as an elbow up and an elbow down.
     *
     * Six-axis arms of the two common builds get all, up to eight; others are searched, and one with a
     * spare joint gives none. Each joint stands at its turn nearest to `values`. Poses whose motors
     * stand the same count once.
     * @param inputs - The mechanism, the connector, the frame and the values to sort by nearness to
     * @returns The poses within the joint limits, the nearest first, and whether these are all there are
     * @group reach
     * @shortname poses for frame
     * @drawable false
     * @example
     * ```typescript
     * const frame = bitbybit.frame.create({ origin: [400, 0, 120], normal: [0, 0, -1], direction: [1, 0, 0] });
     * const { poses, message } = bitbybit.simulation.mechanisms.posesFor({ mechanism, connector: "tool", frame });
     * ```
     */
    posesFor(inputs: Inputs.Simulation.PosesForDto): Inputs.Simulation.MechanismPoses {
        const own = compiled(inputs.mechanism);
        refuseWrong(issues => checkFrame(issues, inputs.frame, "frame"));
        const { link, axes } = connectorOf(own, inputs.connector, "connector");
        const { poses, isComplete, isEndless, beyondLimits } = linkPoses(own.model, { task: "frame", link, axes, goal: axesOf(inputs.frame), weight: 1, isKept: false }, this.startOf(own, inputs.values));
        return { poses: [...poses], complete: isComplete, beyondLimits, message: posesMessage(poses.length, isComplete, isEndless, beyondLimits) };
    }

    /**
     * Says in how many ways a connector can move from where a mechanism stands, and how close it is to
     * losing one of them.
     *
     * Where two axes of an arm line up or the arm is stretched out, one way is lost: a singularity.
     * `margin` runs down to 0 there, and `message` names the way.
     * @param inputs - The mechanism, the connector and the joint values
     * @returns The ways it moves, the margin, and the direction that takes the most effort
     * @group reach
     * @shortname freedom
     * @drawable false
     * @example
     * ```typescript
     * const { margin, message } = bitbybit.simulation.mechanisms.freedom({ mechanism, connector: "tool", values });
     * const isNearSingularity = margin < 0.02;
     * ```
     */
    freedom(inputs: Inputs.Simulation.FreedomDto): Inputs.Simulation.ConnectorFreedom {
        const own = compiled(inputs.mechanism);
        const { link, axes } = connectorOf(own, inputs.connector, "connector");
        const { values } = mechanismClosed(own.model, this.startOf(own, inputs.values));
        const { ways, directions, share, slowest } = linkFreedom(own.model, link, axes, values);
        return { ways, directions, margin: share, move: [...slowest.move], turn: [...slowest.turn], message: freedomMessage(ways, share, slowest) };
    }

    /**
     * Finds the middle of the mass of a whole mechanism where it stands.
     *
     * It counts the links that have a mass in `links`, and throws when none has.
     * @param inputs - The mechanism and its joint values
     * @returns The middle of the mass
     * @group pose
     * @shortname center of mass
     * @drawable true
     * @example
     * ```typescript
     * const center = bitbybit.simulation.mechanisms.centerOfMass({ mechanism, values: [30, 45] });
     * ```
     */
    centerOfMass(inputs: Inputs.Simulation.MechanismValuesDto): Base.Point3 {
        const own = compiled(inputs.mechanism);
        this.requireMass(own, "finding the middle of its mass");
        const { values } = mechanismClosed(own.model, this.startOf(own, inputs.values));
        return massCenter(own.model, placedMechanism(own.model, values));
    }

    private checked<T extends Inputs.Simulation.MechanismTarget>(target: T): T {
        refuseInputs(targetIssues(target));
        return target;
    }

    private withShape(mechanism: Inputs.Simulation.Mechanism, link: string | undefined, shape: Inputs.Simulation.LinkShape): Inputs.Simulation.Mechanism {
        refuseInputs(shapeIssues(shape));
        return shapedMechanism(mechanism, link, name => (link === undefined ? { ...shape, part: name, frame: copyOf(shape.frame) } : shape));
    }

    private requireMass({ model }: CompiledMechanism, what: string): void {
        if (model.masses.length === 0) {
            throw new InputError(`No link of the mechanism has a mass, which ${what} needs; list the links with a \`mass\` and a \`center\` in \`links\`.`, "mechanism");
        }
    }

    private startOf({ values }: CompiledMechanism, given: number[] | undefined, path = "values"): number[] {
        if (given === undefined) {
            return values.map(({ modelled }) => modelled);
        }
        if (!Array.isArray(given) || !given.every(isFiniteNumber)) {
            throw new InputError(`\`${path}\` must be a list of finite numbers.`, path);
        }
        if (given.length !== values.length) {
            throw new InputError(`\`${path}\` holds ${counted(given.length, "number")}; the mechanism has ${counted(values.length, "joint value")}: ${values.map(({ joint, kind }) => `${joint} ${kind}`).join(", ")}.`, path);
        }
        return given;
    }

    private supportOf(own: CompiledMechanism, support: Base.Point3[], up: Base.Vector3): SupportSide[] {
        this.requireMass(own, "keeping it above `support`");
        refuseWrong(issues => {
            checkDirection(issues, up, "up");
            if (Array.isArray(support)) {
                support.forEach((corner, at) => checkPoint(issues, corner, `support[${at}]`));
            } else {
                say(issues, "support", "must be a list of points");
            }
        });
        const sides = supportSides(support, up);
        if (sides === undefined) {
            throw new InputError("`support` needs at least three points that do not lie on one line seen from above.", "support");
        }
        return sides;
    }
}
