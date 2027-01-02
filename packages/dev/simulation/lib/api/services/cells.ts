import type { BitbybitSettings } from "@bitbybit-dev/base";
import { Clock, InputError, isFiniteNumber, isRecord, LiveValue, resolveDto, sizesInUnit } from "@bitbybit-dev/base";
import { playedAt, refuseWrongMotion } from "../../cells/cell-pose";
import type { CellPieces, RackBodies, RackGiven } from "../../cells/cell-types";
import { FEWEST_FORK, MOST_PLACES, RACK_BODIES } from "../../cells/cells.constants";
import { checkedStep, checkSteps } from "../../cells/check-steps";
import { part, pedestal, table } from "../../cells/furniture";
import { loosened } from "../../cells/loose";
import { cellPieces, checkObjectName } from "../../cells/pieces";
import { PlayedCell } from "../../cells/played-cell";
import { programOf } from "../../cells/program";
import { toolRack } from "../../cells/rack";
import { mechanismIssues } from "../../mechanisms/check";
import { shapeIssues } from "../../mechanisms/check-shapes";
import { checkAbove, checkColor, checkFitsGiven, checkUnit, checkWhole, checkWithin, isName, refuseInputs, refuseIssues, refuseWrong, say } from "../../mechanisms/check-values";
import { isLeftHanded } from "../../mechanisms/handedness";
import type { Stand } from "../../mechanisms/mechanism-types";
import { FORMAT_VERSION } from "../../mechanisms/mechanisms.constants";
import { fromMeters, isUnit, mechanismInUnit } from "../../mechanisms/units";
import { checkSizes, standingIn } from "../../robots/stand";
import { tidyNumber } from "../../tools/bodies";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
import type { SimulationMechanisms } from "./mechanisms";

/**
 * Robot cells: robots, tools, racks, tables and parts in one scene, and what passes from hand to hand.
 *
 * A cell names its objects and says what each stands on; a list of steps tells a robot what to take, put
 * down and follow, by name. Everything is made from numbers and named places, so when a size, a place or
 * a count changes, the same steps work out the motion again.
 * No proof that a real machine is safe: have a qualified person check every motion on it.
 * @beta
 */
export class SimulationCells {
    constructor(private readonly mechanisms: SimulationMechanisms, private readonly settings: () => BitbybitSettings = () => ({})) { }

    /**
     * Names one thing of a cell and says what it stands on at the start.
     *
     * Give the list of them to `cells.create`. An object without `on` stands where it is modelled; one with it
     * is brought to a place of another object, such as `place 2` of a rack. With `loose` physics may move it.
     * @param inputs - Its name, its mechanism, and what it stands on
     * @returns The object, as plain JSON
     * @group cell
     * @shortname cell object
     * @drawable false
     * @example
     * ```typescript
     * const { cells, tools } = bitbybit.simulation;
     * const gripper = cells.object({ name: "gripper", mechanism: tools.onChanger({ tool: tools.gripper({}) }), on: "rack", place: "place 1" });
     * ```
     */
    object(inputs: Inputs.Simulation.CellObjectDto): Inputs.Simulation.CellObject {
        const { name, mechanism, on, place, by, loose } = resolveDto(Inputs.Simulation.CellObjectDto, inputs) as Resolved.Simulation.CellObjectDto;
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        refuseWrong(issues => {
            checkObjectName(issues, name, "name");
            Object.entries({ on, place, by }).filter(([, value]) => value !== undefined && !isName(value)).forEach(([field]) => { say(issues, field, "must be a name"); });
        });
        return { name, mechanism: loose ? loosened(mechanism) : mechanism, ...(on === undefined ? {} : { on }), ...(place === undefined ? {} : { place }), ...(by === undefined ? {} : { by }) };
    }

    /**
     * Puts robots, tools, racks and parts together into one cell, as plain JSON.
     *
     * Everything is converted to one unit, the first that an object names. Two objects at one place, a tool
     * that does not fit where it stands, and names nobody has are refused in words.
     * @param inputs - The objects, from `cells.object`
     * @returns The cell, with the places and connectors left out filled in
     * @group cell
     * @shortname cell
     * @drawable false
     * @example
     * ```typescript
     * const { cells, robots, tools } = bitbybit.simulation;
     * const robot = cells.object({ name: "robot", mechanism: robots.kuka({}) });
     * const changer = cells.object({ name: "changer", mechanism: tools.changer({}), on: "robot", place: "tool" });
     * const cell = cells.create({ objects: [robot, changer] });
     * ```
     */
    create(inputs: Inputs.Simulation.CreateCellDto): Inputs.Simulation.Cell {
        const { objects } = resolveDto(Inputs.Simulation.CreateCellDto, inputs);
        const sound = Array.isArray(objects) ? objects.filter(object => isRecord(object) && mechanismIssues(object.mechanism).length === 0) : [];
        const unit = sound.map(({ mechanism }) => mechanism.unit).find(isUnit);
        const converted = Array.isArray(objects) ? objects.map(object => (sound.includes(object) ? { ...object, mechanism: mechanismInUnit(object.mechanism, unit) } : object)) : objects;
        const pieces = cellPieces({ schemaVersion: FORMAT_VERSION, objects: converted }, "objects");
        return { schemaVersion: FORMAT_VERSION, objects: [...pieces.values()].map(({ name, mechanism, starts }) => ({ name, mechanism, ...starts })) };
    }

    /**
     * Makes the step in which a robot takes an object: a tool out of a rack, a cutter, or a part.
     *
     * The robot goes above it, straight in, closes its fingers or its changer, and straight out again. Out of
     * a fork it leaves to the side.
     * @param inputs - The object, what holds it, and how long the straight ways are
     * @returns The step, for `cells.program`
     * @group steps
     * @shortname take
     * @drawable false
     * @example
     * ```typescript
     * const step = bitbybit.simulation.cells.takeStep({ object: "gripper" });
     * ```
     */
    takeStep(inputs: Inputs.Simulation.TakeStepDto): Inputs.Simulation.TakeStep {
        const { object, by, hand, distance, unit } = resolveDto(Inputs.Simulation.TakeStepDto, inputs) as Resolved.Simulation.TakeStepDto;
        return checkedStep({ type: "take", object, by, hand, distance, unit });
    }

    /**
     * Makes the step in which a robot puts an object it holds on a named place.
     *
     * The place is a connector of another object, such as `place 3` of a rack or a table. The robot goes
     * straight in, lets go, and goes straight back.
     * @param inputs - The object, the place it is put on, and how long the straight ways are
     * @returns The step, for `cells.program`
     * @group steps
     * @shortname put
     * @drawable false
     * @example
     * ```typescript
     * const step = bitbybit.simulation.cells.putStep({ object: "gripper", on: "rack", place: "place 1" });
     * ```
     */
    putStep(inputs: Inputs.Simulation.PutStepDto): Inputs.Simulation.PutStep {
        const { object, on, place, by, distance, unit } = resolveDto(Inputs.Simulation.PutStepDto, inputs) as Resolved.Simulation.PutStepDto;
        return checkedStep({ type: "put", object, on, place, by, distance, unit });
    }

    /**
     * Makes the step in which a robot brings its tool point to a frame, or its joints to given values.
     *
     * With `on`, the frame is seen from another object and goes along with it when that stands elsewhere.
     * @param inputs - The frame or the joint values, and the way it goes there
     * @returns The step, for `cells.program`
     * @group steps
     * @shortname move
     * @drawable false
     * @example
     * ```typescript
     * const step = bitbybit.simulation.cells.moveStep({ values: [0, -60, 90, 0, 60, 0] });
     * ```
     */
    moveStep(inputs: Inputs.Simulation.MoveStepDto): Inputs.Simulation.MoveStep {
        const { frame, values, travel, on, place, object, connector } = resolveDto(Inputs.Simulation.MoveStepDto, inputs) as Resolved.Simulation.MoveStepDto;
        return checkedStep({ type: "move", frame, values, travel, on, place, object, connector });
    }

    /**
     * Makes the step in which the tool works along a path, such as a milled edge or a line of glue.
     *
     * The robot goes straight in to the first frame, along all of them at an even speed, and straight out.
     * With `on`, the path is seen from another object, such as the part it runs along.
     * @param inputs - The frames of the path, how fast the tool goes, and what they are seen from
     * @returns The step, for `cells.program`
     * @group steps
     * @shortname follow
     * @drawable false
     * @example
     * ```typescript
     * const step = bitbybit.simulation.cells.followStep({
     *     frames: [
     *         { origin: [0, -0.05, 0], normal: [0, 0, -1], direction: [1, 0, 0] },
     *         { origin: [0, 0.05, 0], normal: [0, 0, -1], direction: [1, 0, 0] },
     *     ],
     *     on: "part", place: "top",
     * });
     * ```
     */
    followStep(inputs: Inputs.Simulation.FollowStepDto): Inputs.Simulation.FollowStep {
        const { frames, speed, distance, unit, on, place, object, connector } = resolveDto(Inputs.Simulation.FollowStepDto, inputs) as Resolved.Simulation.FollowStepDto;
        return checkedStep({ type: "follow", frames, speed, distance, unit, on, place, object, connector });
    }

    /**
     * Makes the step in which one joint in the cell goes to a value: a turntable, a rail or a finger.
     * @param inputs - The object, its joint, the value, and how long it takes
     * @returns The step, for `cells.program`
     * @group steps
     * @shortname set joint
     * @drawable false
     * @example
     * ```typescript
     * const step = bitbybit.simulation.cells.setStep({ object: "turntable", joint: "turntable", value: 90 });
     * ```
     */
    setStep(inputs: Inputs.Simulation.SetStepDto): Inputs.Simulation.SetStep {
        const { object, joint, value, seconds } = resolveDto(Inputs.Simulation.SetStepDto, inputs) as Resolved.Simulation.SetStepDto;
        return checkedStep({ type: "set", object, joint, value, seconds });
    }

    /**
     * Makes the step in which everything stands still for a while, such as while glue hardens.
     * @param inputs - How long it waits, in seconds
     * @returns The step, for `cells.program`
     * @group steps
     * @shortname wait
     * @drawable false
     * @example
     * ```typescript
     * const step = bitbybit.simulation.cells.waitStep({ seconds: 2 });
     * ```
     */
    waitStep(inputs: Inputs.Simulation.WaitStepDto): Inputs.Simulation.WaitStep {
        const { seconds } = resolveDto(Inputs.Simulation.WaitStepDto, inputs) as Resolved.Simulation.WaitStepDto;
        return checkedStep({ type: "wait", seconds });
    }

    /**
     * Works out the motion in which one robot of a cell does a list of steps, one after the other.
     *
     * A tool that does not fit, or a place that is taken, is refused in words. Where the robot cannot reach
     * what it should take or put down, the program ends and `message` says why. Obstacles are not avoided.
     * @param inputs - The cell, the robot, its steps, and how fast it goes
     * @returns The motion of every object, the handovers, when each step begins, and what is not reached
     * @group time
     * @shortname program
     * @drawable false
     * @example
     * ```typescript
     * const { cells } = bitbybit.simulation;
     * const steps = [cells.takeStep({ object: "gripper" }), cells.takeStep({ object: "part" }), cells.putStep({ object: "part", on: "table", place: "place 2" })];
     * const program = cells.program({ cell, steps });
     * ```
     */
    program(inputs: Inputs.Simulation.CellProgramDto): Inputs.Simulation.CellProgram {
        const resolved = resolveDto(Inputs.Simulation.CellProgramDto, inputs) as Resolved.Simulation.CellProgramDto;
        const { cell, robot, steps, values, turnSpeed, changeSeconds } = resolved;
        const pieces = cellPieces(cell);
        refuseWrong(issues => {
            checkUnit(issues, resolved.unit, "unit");
            Object.entries({ speed: resolved.speed, turnSpeed, changeSeconds }).forEach(([name, value]) => { checkAbove(issues, value, name); });
            checkSteps(issues, steps);
        });
        const unit = [...pieces.values()].map(({ mechanism }) => mechanism.unit).find(isUnit) ?? resolved.unit;
        const { speed } = sizesInUnit(Inputs.Simulation.CellProgramDto, resolved, unit);
        const { speed: workingSpeed, distance } = resolveDto(Inputs.Simulation.FollowStepDto, { unit }) as Resolved.Simulation.FollowStepDto;
        const converted = steps.map(step => sizesInUnit(Inputs.Simulation.FollowStepDto, step, unit));
        return programOf(this.mechanisms, pieces, { robot, steps: converted, values, turnSpeed, changeSeconds, speed, workingSpeed, distance, isLeftHanded: isLeftHanded(this.settings()) });
    }

    /**
     * Stands every object of a cell where it is at one moment of a motion.
     *
     * It depends on the cell, the motion and the time alone, so any moment can be shown, back as well. Drawn,
     * the whole cell is one object whose parts move. Links, joints and connectors are named after their object:
     * `robot: tool`.
     * @param inputs - The cell, its motion and the time in seconds
     * @returns Where every link, joint and connector is, and what each object stands on
     * @group time
     * @shortname cell pose
     * @drawable true
     * @example
     * ```typescript
     * const pose = bitbybit.simulation.cells.pose({ cell, motion: program, time: 4.5 });
     * const drawn = bitbybit.draw.drawAny({ entity: pose });
     * ```
     */
    pose(inputs: Inputs.Simulation.CellPoseDto): Inputs.Simulation.CellPose {
        const { cell, motion, time, loops } = resolveDto(Inputs.Simulation.CellPoseDto, inputs) as Resolved.Simulation.CellPoseDto;
        const pieces = this.playable(cell, motion);
        if (!isFiniteNumber(time)) {
            throw new InputError("`time` must be a finite number of seconds.", "time");
        }
        return playedAt(pieces, motion, time, loops).pose;
    }

    /**
     * Holds a cell that a clock plays while people watch: robots work, and tools and parts change hands.
     *
     * It is a live value whose value is the cell's pose: drawn once, its drawing follows it.
     * @param inputs - The cell, its motion and the clock
     * @returns The cell, ready to be played
     * @group live
     * @shortname live cell
     * @drawable true
     * @example
     * ```typescript
     * const clock = bitbybit.time.clock({ seconds: program.seconds, loops: true });
     * bitbybit.draw.drawAny({ entity: bitbybit.simulation.cells.live({ cell, motion: program, clock }) });
     * ```
     */
    live(inputs: Inputs.Simulation.LiveCellDto): Inputs.Simulation.LiveCell {
        const { cell, motion, clock, loops } = resolveDto(Inputs.Simulation.LiveCellDto, inputs) as Resolved.Simulation.LiveCellDto;
        this.playable(cell, motion);
        if (!(clock instanceof Clock)) {
            throw new InputError("`clock` must be a clock as `time.clock` returns it.", "clock");
        }
        return LiveValue.withoutFollowing(() => new PlayedCell(cellPieces(structuredClone(cell)), structuredClone(motion), clock, loops));
    }

    /**
     * Makes a rack with as many places as you say, for whole tools on changer plates.
     *
     * Its places are the connectors `place 1`, `place 2` and so on, from left to right seen from its front. A
     * robot puts a tool in from the front, and takes it out the same way. `cutterRack` holds the cutters of a
     * spindle.
     * @param inputs - How many places, its sizes, and where it stands
     * @returns The rack, as a mechanism without joints
     * @group furniture
     * @shortname tool rack
     * @drawable false
     * @example
     * ```typescript
     * const rack = bitbybit.simulation.cells.toolRack({ places: 4, spacing: 0.35 });
     * ```
     */
    toolRack(inputs: Inputs.Simulation.ToolRackDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.ToolRackDto, inputs) as Resolved.Simulation.ToolRackDto;
        return this.rack(resolved, RACK_BODIES.tools);
    }

    /**
     * Makes a rack with as many places as you say, for cutters in their holders, which a spindle takes.
     *
     * Its places are the connectors `place 1`, `place 2` and so on, from left to right seen from its front. A
     * fork holds a cutter by the groove in the collar of its holder.
     * @param inputs - How many places, its sizes, and where it stands
     * @returns The rack, as a mechanism without joints
     * @group furniture
     * @shortname cutter rack
     * @drawable false
     * @example
     * ```typescript
     * const rack = bitbybit.simulation.cells.cutterRack({ places: 6, fits: "HSK-F63" });
     * ```
     */
    cutterRack(inputs: Inputs.Simulation.CutterRackDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.CutterRackDto, inputs) as Resolved.Simulation.CutterRackDto;
        return this.rack(resolved, RACK_BODIES.cutters);
    }

    /**
     * Makes a table with places in rows and columns, for the parts a robot works on.
     *
     * Its places are the connectors `place 1`, `place 2` and so on, row by row from its front, each from left
     * to right. With one row and one column, `place 1` is its middle.
     * @param inputs - Its sizes, its rows and columns, and where it stands
     * @returns The table, as a mechanism without joints
     * @group furniture
     * @shortname cell table
     * @drawable false
     * @example
     * ```typescript
     * const table = bitbybit.simulation.cells.table({ length: 1.2, rows: 2, columns: 3 });
     * ```
     */
    table(inputs: Inputs.Simulation.CellTableDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.CellTableDto, inputs) as Resolved.Simulation.CellTableDto;
        const { length, width, height, rows, columns } = resolved;
        checkSizes({ length, width, height }, resolved, issues => {
            checkWhole(issues, rows, MOST_PLACES, "rows");
            checkWhole(issues, columns, MOST_PLACES, "columns");
            if (rows * columns > MOST_PLACES) {
                say(issues, "rows", `and \`columns\` make ${rows * columns} places; ${MOST_PLACES} are the most`);
            }
        });
        return this.made(table(resolved, rows, columns), resolved);
    }

    /**
     * Makes a pedestal that lifts a robot off the floor.
     *
     * The robot stands on its connector `top`.
     * @param inputs - How wide and how high it is, and where it stands
     * @returns The pedestal, as a mechanism without joints
     * @group furniture
     * @shortname pedestal
     * @drawable false
     * @example
     * ```typescript
     * const { cells, mechanisms, robots } = bitbybit.simulation;
     * const raised = mechanisms.mount({ mechanism: cells.pedestal({ height: 0.6 }), connector: "top", mounted: robots.universalRobots({}) });
     * ```
     */
    pedestal(inputs: Inputs.Simulation.PedestalDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.PedestalDto, inputs) as Resolved.Simulation.PedestalDto;
        const { width, height } = resolved;
        checkSizes({ width, height }, resolved);
        return this.made(pedestal(resolved), resolved);
    }

    /**
     * Makes a part that a robot can take: a plain block, or your own shape.
     *
     * It is held by its connector `grip`, which tells a gripper how far to close, and stands on its `base`. Its
     * connector `top` is the middle of its top, to see working paths from.
     * @param inputs - Its sizes, its weight, its look, and where it stands
     * @returns The part, as a mechanism without joints
     * @group furniture
     * @shortname part
     * @drawable false
     * @example
     * ```typescript
     * const block = bitbybit.simulation.cells.part({ length: 0.16, width: 0.05, height: 0.08, mass: 0.7 });
     * ```
     */
    part(inputs: Inputs.Simulation.CellPartDto): Inputs.Simulation.Mechanism {
        const resolved = resolveDto(Inputs.Simulation.CellPartDto, inputs) as Resolved.Simulation.CellPartDto;
        const { length, width, height, gripDepth, mass, color, scale } = resolved;
        checkSizes({ length, width, height, mass, scale }, resolved, issues => {
            checkWithin(issues, { gripDepth }, ["gripDepth"], [0, Infinity], "");
            checkColor(issues, color, "color");
        });
        if (tidyNumber(gripDepth) > tidyNumber(height)) {
            throw new InputError(`\`gripDepth\` is ${tidyNumber(gripDepth)} and must be at most ${tidyNumber(height)}, the height of the part.`, "gripDepth");
        }
        const block = part(resolved);
        block.links?.forEach(({ shape }) => { refuseInputs(shape === undefined ? [] : shapeIssues(shape)); });
        return this.made(block, resolved);
    }

    private rack(resolved: RackGiven, ownBodies: RackBodies): Inputs.Simulation.Mechanism {
        const { places, spacing, height, opening, reach, fits, unit } = resolved;
        checkSizes({ spacing, height, opening, reach }, resolved, issues => {
            checkWhole(issues, places, MOST_PLACES, "places");
            checkFitsGiven(issues, fits);
        });
        const sizes = { ...resolved, ...fromMeters(ownBodies, unit) };
        refuseWrong(issues => {
            const wide = sizes.opening + 2 * sizes.arm;
            if (places > 1 && sizes.spacing <= wide) {
                say(issues, "spacing", `is ${tidyNumber(sizes.spacing)}, and each fork is ${tidyNumber(wide)} wide: the forks would meet`);
            }
            if (sizes.reach < sizes.opening * FEWEST_FORK) {
                say(issues, "reach", `is ${tidyNumber(sizes.reach)}, too little for an opening of ${tidyNumber(sizes.opening)}: it must be at least ${tidyNumber(sizes.opening * FEWEST_FORK)}`);
            }
            if (sizes.height <= sizes.beam) {
                say(issues, "height", `is ${tidyNumber(sizes.height)}, too low for a beam of ${tidyNumber(sizes.beam)}: it must be more`);
            }
        });
        return this.made(toolRack(sizes, places, fits), resolved);
    }

    private playable(cell: Inputs.Simulation.Cell, motion: Inputs.Simulation.CellMotion | undefined): CellPieces {
        const pieces = cellPieces(cell);
        if (motion !== undefined) {
            refuseWrongMotion(pieces, motion);
        }
        return pieces;
    }

    private made(furniture: Inputs.Simulation.Mechanism, stand: Stand): Inputs.Simulation.Mechanism {
        return this.mechanisms.create(standingIn(this.settings(), furniture, stand));
    }
}
