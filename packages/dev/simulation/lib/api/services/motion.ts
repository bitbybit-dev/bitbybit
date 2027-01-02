import { Clock, InputError, LiveValue, isFiniteNumber, resolveDto } from "@bitbybit-dev/base";
import type { Base } from "@bitbybit-dev/base";
import { base } from "../../kinematics/geometry";
import { checkAbove, checkFrame, checkPoint, refuseInputs, refuseIssues, say } from "../../mechanisms/check-values";
import { compiled, turningSize } from "../../mechanisms/compile";
import { FORMAT_VERSION } from "../../mechanisms/mechanisms.constants";
import { connectorOf } from "../../mechanisms/targets";
import type { Issues } from "../../mechanisms/mechanism-types";
import { checkKeys, checkTimes, motionIssues, valuesAt } from "../../motion/motion-at";
import type { PathCorner } from "../../motion/motion-types";
import { FIRST_ATTEMPTS } from "../../motion/motion.constants";
import { madeLive } from "../../motion/made-live";
import { MovedMechanism } from "../../motion/moved-mechanism";
import { pathMessage, pathStations } from "../../motion/path";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
import type { SimulationMechanisms } from "./mechanisms";

const { frame: frames, transforms } = base;

/**
 * Mechanisms that move over time. `create` makes a motion from poses, `alongPoints` and
 * `alongFrames` work out the motion that takes a connector along a path, and `valuesAt` gives the
 * joint values at any time of it, which `mechanisms.pose` stands the mechanism at.
 *
 * A motion is plain JSON: a row of times and the joint values at each. `live` holds a mechanism that
 * a clock plays and people pull.
 * No proof that a real machine is safe: have a qualified person check every motion on it.
 * @beta
 */
export class SimulationMotion {
    private readonly mechanisms: SimulationMechanisms;
    private readonly made: ((live: Inputs.Simulation.LiveMechanism) => (() => void) | void) | undefined;

    constructor(mechanisms: SimulationMechanisms, made?: (live: Inputs.Simulation.LiveMechanism) => (() => void) | void) {
        this.mechanisms = mechanisms;
        this.made = made;
    }

    /**
     * Makes a motion from the poses it goes through, given as joint values.
     *
     * Leave out `times` to share them out evenly over `seconds`. Between two poses every value changes
     * evenly. The poses can come from `mechanisms.reach`, or be typed in the order `mechanisms.inspect`
     * gives the values in.
     * @param inputs - The joint values of each pose, and when each is reached
     * @returns The motion, as plain JSON
     * @group create
     * @shortname motion
     * @drawable false
     * @example
     * ```typescript
     * // Swings out and back in four seconds
     * const swing = bitbybit.simulation.motion.create({ values: [[0, 0], [60, -40], [0, 0]], seconds: 4 });
     * ```
     */
    create(inputs: Inputs.Simulation.CreateMotionDto): Inputs.Simulation.MechanismMotion {
        const { values, times: given, seconds } = resolveDto(Inputs.Simulation.CreateMotionDto, inputs) as Resolved.Simulation.CreateMotionDto;
        const issues: Issues = [];
        checkKeys(issues, values, undefined, "values");
        checkAbove(issues, seconds, "seconds");
        refuseInputs(issues);
        const times = given ?? values.map((_, at) => seconds * at / (values.length - 1));
        checkTimes(issues, times, values.length, "times");
        refuseInputs(issues);
        return { schemaVersion: FORMAT_VERSION, times: [...times], values: values.map(key => [...key]) };
    }

    /**
     * Works out the motion that takes a connector through points at an even speed, along the straight
     * lines between them.
     *
     * The connector turns as it likes; a direction in `targets` holds it. Where a place is out of
     * reach the motion goes as near as it can, and `misses` says why. To follow a curve, divide it.
     * @param inputs - The mechanism, the connector, the points and how long it takes
     * @returns The motion, with what came of it
     * @group path
     * @shortname along points
     * @drawable false
     * @example
     * ```typescript
     * const points = await bitbybit.occt.shapes.wire.divideWireByEqualDistanceToPoints({ shape: seam, nrOfDivisions: 60 });
     * const weld = bitbybit.simulation.motion.alongPoints({ mechanism: arm, connector: "tool", points, seconds: 8 });
     * if (!weld.reached) { console.log(weld.message); }
     * ```
     */
    alongPoints(inputs: Inputs.Simulation.AlongPointsDto): Inputs.Simulation.PathMotion {
        const resolved = resolveDto(Inputs.Simulation.AlongPointsDto, inputs) as Resolved.Simulation.AlongPointsDto;
        const { points, connector } = resolved;
        this.checkPlaces(points, "points", checkPoint);
        return this.alongPath(resolved, points.map(origin => ({ origin })), "points", ({ origin }) => this.mechanisms.pointTarget({ connector, point: origin }));
    }

    /**
     * Works out the motion that stands a connector on frames in turn: it moves straight from one to
     * the next and turns evenly on the way.
     *
     * Use it when the tool's direction matters at every place. Where one is out of reach the motion
     * goes as near as it can, and `misses` says why.
     * @param inputs - The mechanism, the connector, the frames and how long it takes
     * @returns The motion, with what came of it
     * @group path
     * @shortname along frames
     * @drawable false
     * @example
     * ```typescript
     * const carry = bitbybit.simulation.motion.alongFrames({ mechanism: arm, connector: "tool", frames: [pick, above, place], seconds: 3 });
     * ```
     */
    alongFrames(inputs: Inputs.Simulation.AlongFramesDto): Inputs.Simulation.PathMotion {
        const resolved = resolveDto(Inputs.Simulation.AlongFramesDto, inputs) as Resolved.Simulation.AlongFramesDto;
        const { frames: asked, connector } = resolved;
        this.checkPlaces(asked, "frames", checkFrame);
        const corners = asked.map((frame): PathCorner => ({ origin: frame.origin, turn: transforms.quaternionFromFrame({ frame }) }));
        return this.alongPath(resolved, corners, "frames", ({ origin, turn }) => this.mechanisms.frameTarget({ connector, frame: frames.fromQuaternion({ origin, quaternion: turn! }) }));
    }

    /**
     * Gives the joint values of a mechanism at one time of a motion.
     *
     * Stand it there with `mechanisms.pose`; a time from a slider plays the motion by hand. Before the
     * start and after the end it stands still. The turn of a ball or free joint takes the shorter way
     * round.
     * @param inputs - The mechanism, the motion and the time in seconds
     * @returns The joint values, in the order poses are given in
     * @group time
     * @shortname values at time
     * @drawable false
     * @example
     * ```typescript
     * const values = bitbybit.simulation.motion.valuesAt({ mechanism: arm, motion: weld, time: 2.5 });
     * const pose = bitbybit.simulation.mechanisms.pose({ mechanism: arm, values });
     * ```
     */
    valuesAt(inputs: Inputs.Simulation.MotionTimeDto): number[] {
        const { mechanism, motion, time } = resolveDto(Inputs.Simulation.MotionTimeDto, inputs) as Resolved.Simulation.MotionTimeDto;
        const { values } = compiled(mechanism);
        refuseIssues(motionIssues(motion, values.length), "motion");
        if (!isFiniteNumber(time)) {
            throw new InputError("`time` must be a finite number of seconds.", "time");
        }
        return valuesAt(values, motion, time);
    }

    /**
     * Holds a robot or another mechanism that moves while people watch: a clock plays its motion, and
     * people pull it by the handles it is drawn with, which pauses the clock.
     *
     * It is a live value whose value is its pose: drawn once, its drawing follows it. In code, `standAt`
     * stands it anywhere and `dispose` lets go of everything.
     * @param inputs - The mechanism, what holds while it is pulled, and the motion it plays
     * @returns The mechanism, ready to be pulled and played
     * @group live
     * @shortname live mechanism
     * @drawable true
     * @example
     * ```typescript
     * const clock = bitbybit.time.clock({ seconds: 8, loops: true });
     * const robot = bitbybit.simulation.motion.live({ mechanism: arm, motion: weld, clock });
     * bitbybit.draw.drawAny({ entity: robot });
     * ```
     */
    live(inputs: Inputs.Simulation.LiveMechanismDto): Inputs.Simulation.LiveMechanism {
        const { motion, clock, handles, handleNames, handleOffset, values, ...given } = resolveDto(Inputs.Simulation.LiveMechanismDto, inputs) as Resolved.Simulation.LiveMechanismDto;
        const own = compiled(given.mechanism);
        if (motion === undefined && clock !== undefined) {
            throw new InputError("`clock` needs a `motion` that runs by it.", "clock");
        }
        if (motion !== undefined) {
            refuseIssues(motionIssues(motion, own.values.length), "motion");
        }
        if (clock !== undefined && !(clock instanceof Clock)) {
            throw new InputError("`clock` must be a clock as `time.clock` returns it.", "clock");
        }
        const issues: Issues = [];
        checkPoint(issues, handleOffset, "handleOffset", "an offset");
        refuseInputs(issues);
        return LiveValue.withoutFollowing(() => {
            const start = values ?? (motion === undefined || clock !== undefined ? undefined : valuesAt(own.values, motion, 0));
            return madeLive({
                make: over => new MovedMechanism(this.mechanisms, {
                    ...structuredClone({ ...given, values: start }),
                    handles: { which: handles, names: handleNames, offset: structuredClone(handleOffset) },
                    ...(motion === undefined || clock === undefined ? {} : { played: { motion: structuredClone(motion), clock } }),
                }, over),
                made: this.made,
            });
        });
    }

    private alongPath(settings: Resolved.Simulation.AlongPointsDto | Resolved.Simulation.AlongFramesDto, corners: PathCorner[], property: string, targetAt: (corner: PathCorner) => Inputs.Simulation.MechanismTarget): Inputs.Simulation.PathMotion {
        const { mechanism, connector, seconds, targets, spacing, support, up, values: start } = settings;
        const issues: Issues = [];
        checkAbove(issues, seconds, "seconds");
        if (spacing !== undefined) {
            checkAbove(issues, spacing, "spacing");
        }
        refuseInputs(issues);
        const own = compiled(mechanism);
        connectorOf(own, connector, "connector");
        const { values: from, linkLength } = this.mechanisms.pose({ mechanism, ...(start === undefined ? {} : { values: start }) });
        const stations = pathStations(corners, { linkLength, size: turningSize(own) }, spacing, property);
        const misses: Inputs.Simulation.PathMiss[] = [];
        const times = stations.map(({ share }) => share * seconds);
        let last = from;
        const values = stations.map((station, at) => {
            const reach = this.mechanisms.reach({
                mechanism, targets: [...targets, targetAt(station)], values: last, up, attempts: at === 0 ? FIRST_ATTEMPTS : 1, ...(support === undefined ? {} : { support }),
            });
            if (!reach.reached) {
                misses.push({ time: times[at]!, message: reach.message });
            }
            last = reach.values;
            return last;
        });
        return { schemaVersion: FORMAT_VERSION, times, values, reached: misses.length === 0, message: pathMessage(stations.length, misses), misses };
    }

    private checkPlaces<T extends Base.Point3 | Base.Frame>(places: T[], property: string, check: (issues: Issues, place: T, path: string) => void): void {
        const issues: Issues = [];
        if (!Array.isArray(places) || places.length < 2) {
            say(issues, property, `must be a list of at least two ${property}`);
        } else {
            places.forEach((place, at) => check(issues, place, `${property}[${at}]`));
        }
        refuseInputs(issues);
    }
}
