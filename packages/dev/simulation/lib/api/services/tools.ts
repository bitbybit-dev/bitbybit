import type { BitbybitSettings } from "@bitbybit-dev/base";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import { QUARTER_TURN } from "../../kinematics/kinematics.constants";
import { mechanismIssues } from "../../mechanisms/check";
import { shapeIssues } from "../../mechanisms/check-shapes";
import { checkFitsGiven, checkFrame, checkPoint, checkWithin, refuseInputs, refuseIssues } from "../../mechanisms/check-values";
import { compiledSound } from "../../mechanisms/compile";
import { fingerValue } from "../../mechanisms/fingers";
import type { Issues, Stand } from "../../mechanisms/mechanism-types";
import { areFitting } from "../../mechanisms/moved";
import { scaledMechanism } from "../../mechanisms/units";
import type { MakerRobot } from "../../robots/model-types";
import { robotModel } from "../../robots/models";
import { factsAsked, ofMaker } from "../../robots/of-maker";
import { checkSizes, standingIn } from "../../robots/stand";
import { fitting } from "../../tools/bodies";
import { changer, changerPlate, isOnPlate } from "../../tools/changer";
import { checkTip, tipIssues } from "../../tools/check-tip";
import { diamondWire } from "../../tools/diamond-wire";
import { endMill } from "../../tools/end-mill";
import { gripper, suctionCup } from "../../tools/handling";
import { withoutSeat } from "../../tools/holder";
import { hotWire } from "../../tools/hot-wire";
import { gripperInfo, gripperMechanism, makerGripper } from "../../tools/maker-grippers";
import { loadOf, ownTool, toolPointAt } from "../../tools/own-tool";
import { sawBlade } from "../../tools/saw-blade";
import { spindle } from "../../tools/spindle";
import { FLANGE, HOLDER, MOUNT } from "../../tools/tools.constants";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
import type { SimulationMechanisms } from "./mechanisms";

/**
 * Tools for the end of a robot arm: a gripper, those of some makers, a suction cup, a spindle with its
 * cutters, a hot wire, a diamond wire saw, tools of your own, and a changer to swap them with.
 *
 * Each is a plain mechanism with its sizes, its weight and a 3D shape. Its connector `base` goes onto
 * the arm's `tool` with `mechanisms.mount`, and its connector `tcp` is the tool point: where it works,
 * its normal pointing out of the tool. Bring `tcp` to a target and the arm follows.
 * @beta
 */
export class SimulationTools {
    constructor(private readonly mechanisms: SimulationMechanisms, private readonly settings: () => BitbybitSettings = () => ({})) { }

    /**
     * Makes a gripper with two fingers that open and close together.
     *
     * Its tool point `tcp` lies between the fingertips. Its joint is `left finger`, whose offset is half
     * the opening; the right one follows. In `simulation.physics` it grips with `force`.
     * @param inputs - Its length, how far it opens, its force, its weight, and where it stands
     * @returns The gripper, as a mechanism, open
     * @group handling
     * @shortname gripper
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const picker = mechanisms.mount({ mechanism: robots.sixAxisArm({}), mounted: tools.gripper({ opening: 0.08 }) });
     * ```
     */
    gripper(inputs: Inputs.Simulation.GripperDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.GripperDto, inputs) as Resolved.Simulation.GripperDto;
        const { length, opening, mass, force } = resolved;
        checkSizes({ length, opening, mass, force }, resolved);
        return this.made(gripper(resolved), resolved);
    }

    /**
     * Makes a gripper of Robotiq, with the sizes and the weight it publishes, the coupling to the arm included.
     *
     * Its tool point `tcp` is where the fingertips `left tip` and `right tip` meet. Those of 2F-85 and
     * 2F-140 swing with `left knuckle`; wide open they stand a little farther back. Those of Hand-E slide
     * with `left finger`.
     * @param inputs - Which gripper, whether it has shapes, the unit it is made in, and where it stands
     * @returns The gripper, as a mechanism, open
     * @group makers
     * @shortname Robotiq gripper
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const { twoFinger140 } = Bit.Inputs.Simulation.robotiqGripperEnum;
     * const gripper = tools.robotiq({ model: twoFinger140, shapes: true });
     * const picker = mechanisms.mount({ mechanism: robots.universalRobots({ shapes: true }), mounted: gripper });
     * ```
     */
    robotiq(inputs: Inputs.Simulation.RobotiqGripperDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.RobotiqGripperDto, inputs) as Resolved.Simulation.RobotiqGripperDto;
        return this.ofMaker(resolved, Object.values(Inputs.Simulation.robotiqGripperEnum));
    }

    /**
     * Makes the hand of Franka Robotics, with the sizes and the weight it publishes.
     *
     * Its tool point `tcp` is where the fingertips `left tip` and `right tip` meet. Its joint is `left
     * finger`, whose offset is half the opening; the right one follows. On the arm it stands turned by 45
     * degrees, as the real one does.
     * @param inputs - Which gripper, whether it has shapes, the unit it is made in, and where it stands
     * @returns The gripper, as a mechanism, open
     * @group makers
     * @shortname Franka gripper
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const picker = mechanisms.mount({ mechanism: robots.franka({ shapes: true }), mounted: tools.franka({ shapes: true }) });
     * ```
     */
    franka(inputs: Inputs.Simulation.FrankaGripperDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.FrankaGripperDto, inputs) as Resolved.Simulation.FrankaGripperDto;
        return this.ofMaker(resolved, Object.values(Inputs.Simulation.frankaGripperEnum));
    }

    /**
     * Makes a gripper of UFACTORY, with the opening and the weight it publishes.
     *
     * Its tool point `tcp` is where the fingertips `left tip` and `right tip` meet. Its fingers swing with
     * the joint `left knuckle`; wide open the tips stand a little farther back. `fingerValue` gives the
     * angle for a width.
     * @param inputs - Which gripper, whether it has shapes, the unit it is made in, and where it stands
     * @returns The gripper, as a mechanism, open
     * @group makers
     * @shortname UFACTORY gripper
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const picker = mechanisms.mount({ mechanism: robots.ufactory({ shapes: true }), mounted: tools.ufactory({ shapes: true }) });
     * ```
     */
    ufactory(inputs: Inputs.Simulation.UfactoryGripperDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.UfactoryGripperDto, inputs) as Resolved.Simulation.UfactoryGripperDto;
        return this.ofMaker(resolved, Object.values(Inputs.Simulation.ufactoryGripperEnum));
    }

    /**
     * Tells what its maker publishes about a gripper: how far it opens, how heavy it is, what it carries and
     * how hard it grips.
     *
     * The numbers are in meters, kilograms and newtons, whatever unit the gripper is made in. Makers change
     * them, so check the data sheet before you plan with them.
     * @param inputs - The gripper, as `tools.robotiq` or the command of another maker returns it
     * @returns Its model, its maker, its opening, its weight, its payload, its force and where they come from
     * @group makers
     * @shortname gripper model info
     * @drawable false
     * @example
     * ```typescript
     * const { tools } = bitbybit.simulation;
     * const { maker, opening, mass } = tools.modelInfo({ mechanism: tools.robotiq({}) });
     * ```
     */
    modelInfo(inputs: Inputs.Simulation.MechanismDto): Inputs.Simulation.GripperModelInfo {
        const { mechanism } = inputs;
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        return gripperInfo(factsAsked(mechanism, makerGripper, "gripper"));
    }

    /**
     * Gives the value of the joint that closes a gripper's fingers for a width between them.
     *
     * That is an angle for fingers that swing and a distance for those that slide. It goes into `values` of
     * `mechanisms.pose` for a gripper by itself, and into `cells.setStep` for one in a cell. A width the
     * fingers do not reach is an error.
     * @param inputs - The gripper, how far apart its fingers are to stand, and its tool point
     * @returns The angle in degrees, or the offset in the unit of `tool`
     * @group handling
     * @shortname finger value
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, tools } = bitbybit.simulation;
     * const gripper = tools.robotiq({ shapes: true });
     * const half = tools.fingerValue({ tool: gripper, width: 0.04 });
     * bitbybit.draw.drawAny({ entity: mechanisms.pose({ mechanism: gripper, values: [half] }) });
     * ```
     */
    fingerValue(inputs: Inputs.Simulation.FingerValueDto): number {
        const { tool, width, connector } = resolveDto(Inputs.Simulation.FingerValueDto, inputs) as Resolved.Simulation.FingerValueDto;
        refuseIssues(mechanismIssues(tool), "tool");
        const issues: Issues = [];
        checkWithin(issues, { width }, ["width"], [0, Infinity], "");
        refuseInputs(issues);
        const fingers = tool.connectors?.find(({ name }) => name === connector)?.fingers;
        if (fingers === undefined) {
            throw new InputError(`\`connector\` names \`${connector}\`, which is no tool point with fingers.`, "connector");
        }
        const value = fingerValue(fingers, width, compiledSound(tool).values.find(({ joint }) => joint === fingers.joint)!);
        if (value === undefined) {
            throw new InputError(`\`width\` is ${width}, and the fingers do not go that far apart or together.`, "width");
        }
        return value;
    }

    /**
     * Makes a suction cup on a stem, for flat and smooth parts.
     *
     * Its tool point `tcp` is the middle of its lip.
     * @param inputs - The width of its lip, its length, its weight, and where it stands
     * @returns The suction cup, as a mechanism
     * @group handling
     * @shortname suction cup
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const lifter = mechanisms.mount({ mechanism: robots.cobot({}), mounted: tools.suctionCup({ diameter: 0.06 }) });
     * ```
     */
    suctionCup(inputs: Inputs.Simulation.SuctionCupDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.SuctionCupDto, inputs) as Resolved.Simulation.SuctionCupDto;
        const { diameter, length, mass } = resolved;
        checkSizes({ diameter, length, mass }, resolved);
        return this.made(suctionCup(resolved), resolved);
    }

    /**
     * Makes a motor spindle, with a cutter in it when one is given.
     *
     * The tool point `tcp` is the cutter's; without a cutter there is none, and the connector `holder` is
     * free for one. The cutter turns freely about its axis, so an arm needs one joint less to reach.
     * @param inputs - Its sizes, how its axis leans, the cutter, its weight, and where it stands
     * @returns The spindle, as a mechanism
     * @group cutting
     * @shortname spindle
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const cutter = tools.endMill({ diameter: 0.012 });
     * const mill = mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.spindle({ cutter }) });
     * ```
     */
    spindle(inputs: Inputs.Simulation.SpindleDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.SpindleDto, inputs) as Resolved.Simulation.SpindleDto;
        const { length, diameter, angle, cutter, fits, mass } = resolved;
        checkSizes({ length, diameter, mass }, resolved, issues => {
            checkWithin(issues, { angle }, ["angle"], [0, QUARTER_TURN], "");
            checkFitsGiven(issues, fits);
        });
        const made = this.made(spindle(resolved, fits), resolved);
        if (cutter === undefined) {
            return made;
        }
        refuseIssues(mechanismIssues(cutter), "cutter");
        const base = cutter.connectors?.find(({ name }) => name === MOUNT);
        if (base !== undefined && !areFitting({ ...base, ...fitting(fits) }, base)) {
            throw new InputError(`\`cutter\` is in a \`${base.fits}\` holder, and the spindle takes \`${fits}\`: name the same in both.`, "cutter");
        }
        try {
            return this.mechanisms.mount({ mechanism: made, connector: HOLDER, mounted: withoutSeat(cutter) });
        } catch (thrown) {
            throw thrown instanceof InputError ? new InputError("`cutter` does not fit into a spindle; give one that `tools.endMill`, `tools.sawBlade` or `tools.create` makes.", "cutter") : thrown;
        }
    }

    /**
     * Makes an end mill in its holder, for a spindle.
     *
     * Its `tip` is flat, a ball, flat with a round corner, tapered or a V, with sizes to match, and its
     * shape shows it. Its tool point `tcp` is the very end of the cutter, on its axis.
     * @param inputs - How wide it cuts, its length with the holder, its tip, its weight, and where it stands
     * @returns The cutter, as a mechanism
     * @group cutting
     * @shortname end mill
     * @drawable false
     * @example
     * ```typescript
     * const { tools } = bitbybit.simulation;
     * const { ball } = Bit.Inputs.Simulation.endMillTipEnum;
     * const spindle = tools.spindle({ cutter: tools.endMill({ diameter: 0.02, length: 0.14, tip: ball }) });
     * ```
     */
    endMill(inputs: Inputs.Simulation.EndMillDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.EndMillDto, inputs) as Resolved.Simulation.EndMillDto;
        const { diameter, length, collar, fits, mass } = resolved;
        checkSizes({ diameter, length, collar, mass }, resolved, issues => {
            checkTip(issues, resolved);
            checkFitsGiven(issues, fits);
        });
        refuseInputs(tipIssues(resolved));
        return this.made(endMill(resolved, fits), resolved);
    }

    /**
     * Makes a round saw blade with diamond segments on its arbor, for a spindle.
     *
     * Its tool point `tcp` lies on the rim, its normal pointing out of the blade and its direction along
     * the cut. In a spindle any point of the rim can be the one that cuts.
     * @param inputs - How wide and thick the blade is, its weight, and where it stands
     * @returns The cutter, as a mechanism
     * @group cutting
     * @shortname saw blade
     * @drawable false
     * @example
     * ```typescript
     * const { tools } = bitbybit.simulation;
     * const saw = tools.spindle({ angle: 45, cutter: tools.sawBlade({ diameter: 0.35 }) });
     * ```
     */
    sawBlade(inputs: Inputs.Simulation.SawBladeDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.SawBladeDto, inputs) as Resolved.Simulation.SawBladeDto;
        const { diameter, thickness, collar, fits, mass } = resolved;
        checkSizes({ diameter, thickness, collar, mass }, resolved, issues => { checkFitsGiven(issues, fits); });
        return this.made(sawBlade(resolved, fits), resolved);
    }

    /**
     * Makes a bow with a hot wire, which cuts foam.
     *
     * Its tool point `tcp` lies on the wire, its normal pointing out of the bow and its direction along the
     * wire. Any point of the wire cuts, so it slides along the wire and turns about it, by up to 80
     * degrees either way, wherever the arm needs it to.
     * @param inputs - The length of the wire, its distance from the arm, its thickness, its weight, and where it stands
     * @returns The hot wire, as a mechanism
     * @group cutting
     * @shortname hot wire
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const cutter = mechanisms.mount({ mechanism: robots.sixAxisArm({}), mounted: tools.hotWire({ width: 0.8 }) });
     * ```
     */
    hotWire(inputs: Inputs.Simulation.HotWireDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.HotWireDto, inputs) as Resolved.Simulation.HotWireDto;
        const { width, depth, wireDiameter, mass } = resolved;
        checkSizes({ width, depth, wireDiameter, mass }, resolved);
        return this.made(hotWire(resolved), resolved);
    }

    /**
     * Makes a saw whose wire carries diamond beads and runs over four wheels, which cuts stone.
     *
     * Its tool point `tcp` lies on the wire, its normal pointing out of the bow and its direction along the
     * wire. Any point of the wire cuts, so it slides along the wire and turns about it, up to 80 degrees
     * either way.
     * @param inputs - The length of the straight wire, its distance from the arm, its thickness, its weight, and where it stands
     * @returns The saw, as a mechanism
     * @group cutting
     * @shortname diamond wire
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const saw = mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.diamondWire({ width: 1 }) });
     * ```
     */
    diamondWire(inputs: Inputs.Simulation.DiamondWireDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.DiamondWireDto, inputs) as Resolved.Simulation.DiamondWireDto;
        const { width, depth, wireDiameter, mass } = resolved;
        checkSizes({ width, depth, wireDiameter, mass }, resolved);
        return this.made(diamondWire(resolved), resolved);
    }

    /**
     * Makes the half of a tool changer that stays on a robot, so that it can change whole tools in a cell.
     *
     * Mount it on the arm: its connector `tool` takes the place of the arm's. Give each tool the other half
     * with `tools.onChanger`.
     * @param inputs - How wide and high it is, what it fits, its weight, and where it stands
     * @returns The robot's half, as a mechanism with the connectors `base` and `tool`
     * @group changing
     * @shortname tool changer
     * @drawable false
     * @example
     * ```typescript
     * const { mechanisms, robots, tools } = bitbybit.simulation;
     * const robot = mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.changer({}) });
     * ```
     */
    changer(inputs: Inputs.Simulation.ChangerDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.ChangerDto, inputs) as Resolved.Simulation.ChangerDto;
        const { diameter, height, fits, mass } = resolved;
        checkSizes({ diameter, height, mass }, resolved, issues => { checkFitsGiven(issues, fits); });
        return this.made(changer(resolved, fits), resolved);
    }

    /**
     * Puts a tool on the plate that a robot's tool changer takes, and that a rack holds it by.
     *
     * Its connector `base` goes onto the changer of a robot, and `seat`, the middle of the plate's groove, onto
     * a place of `cells.toolRack`. The tool point stays the tool's own.
     * @param inputs - The tool, how wide and high its plate is, what it fits, the plate's weight, and where it stands
     * @returns The tool on its plate, as one mechanism
     * @group changing
     * @shortname tool on changer
     * @drawable false
     * @example
     * ```typescript
     * const { tools } = bitbybit.simulation;
     * const gripper = tools.onChanger({ tool: tools.gripper({ opening: 0.08 }) });
     * ```
     */
    onChanger(inputs: Inputs.Simulation.ToolOnChangerDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.ToolOnChangerDto, inputs) as Resolved.Simulation.ToolOnChangerDto;
        const { tool, diameter, height, fits, mass } = resolved;
        checkSizes({ diameter, height, mass }, resolved, issues => { checkFitsGiven(issues, fits); });
        refuseIssues(mechanismIssues(tool), "tool");
        if (isOnPlate(tool)) {
            throw new InputError("`tool` is on a changer plate already.", "tool");
        }
        const plate = this.made(changerPlate(resolved, fits), resolved);
        const isKept = tool.connectors?.some(({ name }) => name === FLANGE);
        try {
            const { connectors = [], ...mounted } = this.mechanisms.mount({ mechanism: plate, connector: FLANGE, mounted: withoutSeat(tool) });
            return { ...mounted, connectors: connectors.filter(({ name }) => isKept || name !== FLANGE) };
        } catch (thrown) {
            throw thrown instanceof InputError ? new InputError("`tool` does not go onto a changer plate: it needs a connector `base` on a link that stands still.", "tool") : thrown;
        }
    }

    /**
     * Makes a tool of your own from its tool point, its weight and its shape.
     *
     * The shape is a glb, STL, Collada or OBJ file, or a few bodies given by their sizes; without one the tool is drawn
     * as lines. Everything is seen from its mounting face, whose Z points away from the robot.
     * @param inputs - The tool point, the weight and its middle, the shape, and where the tool stands
     * @returns The tool, as a mechanism with the connectors `base` and `tcp`
     * @group own tool
     * @shortname create tool
     * @drawable false
     * @example
     * ```typescript
     * const { tools } = bitbybit.simulation;
     * const toolPoint = tools.toolPoint({ position: [0, 0, 0.35], angles: [0, 45, 0] });
     * const torch = tools.create({ toolPoint, mass: 3.2, file: "https://example.com/torch.glb" });
     * ```
     */
    create(inputs: Inputs.Simulation.CreateToolDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.CreateToolDto, inputs) as Resolved.Simulation.CreateToolDto;
        const { toolPoint, mass, center, scale } = resolved;
        checkSizes({ scale }, resolved, issues => {
            checkFrame(issues, toolPoint, "toolPoint");
            checkWithin(issues, { mass }, ["mass"], [0, Infinity], "");
            if (center !== undefined) {
                checkPoint(issues, center, "center");
            }
        });
        const tool = ownTool(resolved);
        tool.links?.forEach(({ shape }) => { refuseInputs(shape === undefined ? [] : shapeIssues(shape)); });
        return this.made(tool, resolved);
    }

    /**
     * Gives the tool point from the numbers a robot's screen shows for a tool, a position and three angles.
     *
     * The angles turn about X, then Y, then Z of the mounting face: W, P and R on a FANUC, C, B and A on
     * a KUKA. Rotation vectors and quaternions are other numbers.
     * @param inputs - How far the tool point is from the mounting face, and how it is turned
     * @returns The tool point, seen from the mounting face, for `tools.create`
     * @group own tool
     * @shortname tool point
     * @drawable false
     * @example
     * ```typescript
     * const toolPoint = bitbybit.simulation.tools.toolPoint({ position: [0.05, 0, 0.35], angles: [0, 45, 0] });
     * ```
     */
    toolPoint(inputs: Inputs.Simulation.ToolPointDto): Inputs.Base.Frame {
        const { position, angles } = resolveDto(Inputs.Simulation.ToolPointDto, inputs) as Resolved.Simulation.ToolPointDto;
        const issues: Issues = [];
        checkPoint(issues, position, "position");
        checkPoint(issues, angles, "angles", "a list");
        refuseInputs(issues);
        return toolPointAt(position, angles);
    }

    /**
     * Compares a tool's weight with what a robot's maker says it carries.
     *
     * Only the weight is looked at. How much an arm carries also depends on how far out the weight is,
     * which its maker's load diagram shows.
     * @param inputs - The robot as its maker's command returns it, and the tool
     * @returns The weights in kilograms, what is left for a part, and a sentence
     * @group own tool
     * @shortname check load
     * @drawable false
     * @example
     * ```typescript
     * const { robots, tools } = bitbybit.simulation;
     * const { left, message } = tools.checkLoad({ robot: robots.universalRobots({}), tool: tools.gripper({}) });
     * ```
     */
    checkLoad(inputs: Inputs.Simulation.ToolLoadDto): Inputs.Simulation.ToolLoad {
        const { robot, tool } = inputs;
        refuseIssues(mechanismIssues(robot), "robot");
        refuseIssues(mechanismIssues(tool), "tool");
        return loadOf(robotModel(robot.model), tool);
    }

    private ofMaker(asked: MakerRobot, models: readonly string[]): Inputs.Simulation.Mechanism {
        return ofMaker({ made: (tool, stand) => this.made(tool, stand), withShapes: inputs => this.mechanisms.withShapes(inputs) }, asked, {
            models, factsOf: makerGripper, build: (gripper, scale) => scaledMechanism(gripperMechanism(gripper), scale),
        });
    }

    private made(tool: Inputs.Simulation.Mechanism, stand: Stand): Inputs.Simulation.Mechanism {
        return this.mechanisms.create(standingIn(this.settings(), tool, stand));
    }
}
