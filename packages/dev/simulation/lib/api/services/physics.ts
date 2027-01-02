import { Clock, InputError, LiveValue, resolveDto } from "@bitbybit-dev/base";
import { mechanismIssues } from "../../mechanisms/check";
import { checkAbove, checkWithin, refuseIssues, refuseWrong } from "../../mechanisms/check-values";
import { madeLive } from "../../motion/made-live";
import { LiveScene } from "../../physics/live-scene";
import { loadsOf } from "../../physics/loads";
import { EngineSource } from "../../physics/engine-source";
import { LONGEST_RUN, SLOWEST_CORNER } from "../../physics/physics.constants";
import { ownPush, refusePush } from "../../physics/pushes";
import { physicsRun } from "../../physics/ran";
import { builtScene, physicsSetup, sceneOf, shapesIn } from "../../physics/setup";
import { KnownShapes } from "../../physics/shape-facts";
import { weighedMechanism } from "../../physics/weighed";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";

/**
 * Puts mechanisms and cells under gravity: arms carry their load, parts fall, slide and pile up, and motors give
 * only what they can.
 *
 * Links weigh what they say, or what their shape does; motors follow the same motions that `motion` and `cells` play.
 * Everything touches by simple pieces wrapped round its shapes. It is made for trying out and showing, and
 * is no proof that a real machine is safe.
 * @beta
 */
export class SimulationPhysics {
    private readonly source: EngineSource;
    private readonly shapes: KnownShapes;

    constructor(files?: Inputs.Simulation.ShapeFiles, engine?: Inputs.Simulation.PhysicsEngineLoader, private readonly made?: (live: Inputs.Simulation.LivePhysics) => (() => void) | void) {
        this.source = new EngineSource(engine);
        this.shapes = new KnownShapes(files);
    }

    /**
     * Runs a robot, a mechanism or a cell under gravity by a clock, and shows it as it happens.
     *
     * Its value is a pose: drawn once, the drawing follows. The clock can be set back. `message` names a motor
     * at its limit or a scene too heavy for real time. It runs until it is disposed of, drawn or not.
     * @param inputs - The scene, the clock, and the motion its motors follow
     * @returns The running scene, which can be pushed and started over
     * @group live
     * @shortname live physics
     * @drawable true
     * @example
     * ```typescript
     * const { cells, physics } = bitbybit.simulation;
     * const box = cells.object({ name: "box", mechanism: cells.part({}), on: "table", loose: true });
     * const cell = cells.create({ objects: [cells.object({ name: "table", mechanism: cells.table({}) }), box] });
     * const live = physics.live({ scene: cell, clock: bitbybit.time.clock({ playing: true }) });
     * bitbybit.draw.drawAny({ entity: live });
     * live.push({ link: "box: part", force: [40, 0, 0] });
     * ```
     */
    live(inputs: Inputs.Simulation.LivePhysicsDto): Inputs.Simulation.LivePhysics {
        const { clock, showContact, ...given } = resolveDto(Inputs.Simulation.LivePhysicsDto, inputs) as Resolved.Simulation.LivePhysicsDto;
        if (!(clock instanceof Clock)) {
            throw new InputError("`clock` must be a clock as `time.clock` returns it.", "clock");
        }
        const setup = physicsSetup(given);
        return LiveValue.withoutFollowing(() => madeLive({
            make: over => new LiveScene({ ...setup, clock, showContact }, this.source, this.shapes, over),
            made: this.made,
        }));
    }

    /**
     * Works out at once what happens under gravity, and gives it back as a motion that plays on any clock.
     *
     * The same scene gives the same motion every time. A mechanism gives a `motion` for `motion.live`, a cell a
     * `cellMotion` for `cells.live`.
     * @param inputs - The scene, the motion its motors follow, and how many seconds to work out
     * @returns How everything moved, what the motors gave at most, and a message
     * @group run
     * @shortname run physics
     * @drawable false
     * @example
     * ```typescript
     * const { motion, physics, robots } = bitbybit.simulation;
     * const person = robots.humanoid({});
     * const fall = await physics.run({ scene: person, seconds: 3, pushes: [physics.push({ link: "chest", force: [300, 0, 0] })] });
     * bitbybit.draw.drawAny({ entity: motion.live({ mechanism: person, motion: fall.motion, clock }) });
     * ```
     */
    async run(inputs: Inputs.Simulation.RunPhysicsDto): Promise<Inputs.Simulation.PhysicsRun> {
        const { seconds, ...given } = resolveDto(Inputs.Simulation.RunPhysicsDto, inputs) as Resolved.Simulation.RunPhysicsDto;
        refuseWrong(issues => {
            checkAbove(issues, seconds, "seconds");
            checkWithin(issues, { seconds }, ["seconds"], LONGEST_RUN, "");
        });
        const setup = physicsSetup(given);
        const [engine] = await Promise.all([this.source.arrived(), this.shapes.arrived(shapesIn(setup.given))]);
        return physicsRun(engine, builtScene(setup, this.shapes), setup, seconds);
    }

    /**
     * Tells how much each motor has to give along a motion, beside what it can give.
     *
     * It counts the weight of every link, tool and part, what speeding up and slowing down costs, and the damping and
     * friction of the joints. It needs no physics engine. Friction in passive joints is not counted.
     * @param inputs - The scene and its motion, or only the values it stands at
     * @returns What each motor needs at most, when, and a message
     * @group check
     * @shortname check motor loads
     * @drawable false
     * @example
     * ```typescript
     * const { physics, robots } = bitbybit.simulation;
     * const report = await physics.checkLoads({ scene: robots.universalRobots({}), values: [0, 0, 0, 0, 0, 0] });
     * console.log(report.message);
     * ```
     */
    async checkLoads(inputs: Inputs.Simulation.CheckLoadsDto): Promise<Inputs.Simulation.MotorLoads> {
        const { cornerSeconds, ...given } = resolveDto(Inputs.Simulation.CheckLoadsDto, inputs) as Resolved.Simulation.CheckLoadsDto;
        refuseWrong(issues => { checkWithin(issues, { cornerSeconds }, ["cornerSeconds"], SLOWEST_CORNER, ""); });
        const setup = physicsSetup(given);
        await this.shapes.arrived(shapesIn(setup.given));
        return loadsOf(sceneOf(setup, this.shapes), setup.start, { motion: setup.motion, gravity: setup.asked.gravity, cornerSeconds });
    }

    /**
     * Gives every link of a mechanism its weight, center of mass and inertia, from its shape.
     *
     * Numbers a link has already stay. A link without a shape counts as thin rods along its lines, and one whose
     * shape does not load is refused. Look them over and change what you know better.
     * @param inputs - The mechanism, and what a cubic meter of it weighs
     * @returns The mechanism with its weights filled in
     * @group weight
     * @shortname weigh mechanism
     * @drawable false
     * @example
     * ```typescript
     * const heavy = await bitbybit.simulation.physics.weigh({ mechanism: arm, density: 2700 });
     * ```
     */
    async weigh(inputs: Inputs.Simulation.WeighDto): Promise<Inputs.Simulation.Mechanism> {
        const { mechanism, density } = resolveDto(Inputs.Simulation.WeighDto, inputs) as Resolved.Simulation.WeighDto;
        refuseIssues(mechanismIssues(mechanism), "mechanism");
        refuseWrong(issues => { checkAbove(issues, density, "density"); });
        await this.shapes.arrived((mechanism.links ?? []).flatMap(({ shape, addOns = [] }) => [...(shape === undefined ? [] : [shape]), ...addOns]));
        return weighedMechanism(mechanism, shape => this.shapes.of(shape), density);
    }

    /**
     * Describes a push against one link, for the `pushes` of `live` and `run`.
     *
     * It acts at the link's center of mass, along the axes of the scene, for as long as it says. Without a `time`
     * it begins at the start, and at once when it is given to the `push` of a live scene.
     * @param inputs - The link, the force in newtons, when it begins and how long it lasts
     * @returns The push, as plain JSON
     * @group setup
     * @shortname push
     * @drawable false
     * @example
     * ```typescript
     * const shove = bitbybit.simulation.physics.push({ link: "chest", force: [150, 0, 0], time: 1, seconds: 0.2 });
     * ```
     */
    push(inputs: Inputs.Simulation.PhysicsPushDto): Inputs.Simulation.PhysicsPush {
        const { link, force, time, seconds } = resolveDto(Inputs.Simulation.PhysicsPushDto, inputs) as Resolved.Simulation.PhysicsPushDto;
        const push = { link, force, seconds, ...(time === undefined ? {} : { time }) };
        refusePush(push);
        return ownPush(push);
    }

    /**
     * Writes a scene in the format of MuJoCo, for its own tools and for training robots elsewhere.
     *
     * Lengths are in meters, weights in kilograms and angles in radians. It holds the settings this physics runs with,
     * and a keyframe named `start`.
     * @param inputs - The scene and how it starts
     * @returns The MJCF text
     * @group write
     * @shortname to mjcf
     * @drawable false
     * @example
     * ```typescript
     * const mjcf = await bitbybit.simulation.physics.toMjcf({ scene: bitbybit.simulation.robots.humanoid({}) });
     * ```
     */
    async toMjcf(inputs: Inputs.Simulation.PhysicsTextDto): Promise<string> {
        const resolved = resolveDto(Inputs.Simulation.PhysicsTextDto, inputs) as Resolved.Simulation.PhysicsTextDto;
        const setup = physicsSetup(resolved);
        await this.shapes.arrived(shapesIn(setup.given));
        return builtScene(setup, this.shapes).model.text;
    }
}
