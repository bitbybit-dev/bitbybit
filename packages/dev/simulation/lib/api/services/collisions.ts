import type { Base } from "@bitbybit-dev/base";
import { InputError, isRecord, LiveResult, LiveValue, resolveDto } from "@bitbybit-dev/base";
import { CollisionWatch } from "../../collisions/collision-watch";
import { PreparedShapes } from "../../collisions/prepared-shapes";
import { shapeIssues } from "../../mechanisms/check-shapes";
import { checkUnit, checkWithin, isName, recordsOf, refuseWrong, say, within } from "../../mechanisms/check-values";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
import { copyOf } from "../../kinematics/geometry";
import { OWN_FRAME } from "../../mechanisms/mechanisms.constants";

const LISTS = ["links", "joints", "connectors"] as const;

const isPose = (value: unknown): value is Inputs.Simulation.MechanismPose => isRecord(value) && LISTS.every(name => Array.isArray(value[name]));

const itemsNow = (value: unknown): unknown[] => (value instanceof LiveValue ? itemsNow(value.value) : Array.isArray(value) ? value.flatMap(itemsNow) : [value]);

const posesNow = (given: unknown): Inputs.Simulation.MechanismPose[] => {
    const poses = itemsNow(given);
    if (poses.length === 0 || !poses.every(isPose)) {
        throw new InputError("`poses` must hold poses as `mechanisms.pose` or `cells.pose` returns them, live mechanisms or cells, or obstacles.", "poses");
    }
    return poses;
};

/**
 * Tells which bodies of a scene touch or come too near each other: the links of robots, their tools and
 * add-ons, racks, tables, parts, and any mesh you give as an obstacle.
 *
 * It measures the shapes as they stand at that moment, so it warns and never says that a way is free, or that
 * a real machine is safe.
 * Links on one joint, what is held or stands on something, and what cannot move against each other are
 * not compared; anything else that may touch is named with `mayTouch`.
 * @beta
 */
export class SimulationCollisions {
    private readonly shapes: PreparedShapes;

    constructor(files?: Inputs.Simulation.ShapeFiles) {
        this.shapes = new PreparedShapes(files);
    }

    /**
     * Finds the bodies that touch or are nearer than a distance, at the poses given.
     *
     * It waits until the 3D shapes are loaded. A link without a shape is listed as not checked.
     * @param inputs - The poses of everything in the scene, how near counts, and what may touch
     * @returns The pairs with their distance, their nearest points and the outline where they cross, and a message
     * @group check
     * @shortname check collisions
     * @drawable true
     * @example
     * ```typescript
     * const { collisions, mechanisms, robots } = bitbybit.simulation;
     * const pose = mechanisms.pose({ mechanism: robots.universalRobots({ shapes: true }), values: [0, -90, 160, 0, 0, 0] });
     * const report = await collisions.check({ poses: [pose], distance: 0.02 });
     * console.log(report.message);
     * ```
     */
    async check(inputs: Inputs.Simulation.CheckCollisionsDto): Promise<Inputs.Simulation.CollisionReport> {
        const resolved = resolveDto(Inputs.Simulation.CheckCollisionsDto, inputs) as Resolved.Simulation.CheckCollisionsDto;
        const watch = this.watch(resolved);
        const poses = posesNow(resolved.poses);
        const report = watch.reportAt(poses);
        if (!watch.isWaiting) {
            return report;
        }
        await this.shapes.settled();
        return watch.reportAt(poses);
    }

    /**
     * Watches live mechanisms and cells, and tells at every moment what touches or comes too near.
     *
     * Its value is the report: drawn once, the drawing points out the bodies as they come near. Until a
     * shape is loaded its link is listed as not checked. A shape is read once: to change one, give a new object.
     * @param inputs - The live poses, how near counts, and what may touch
     * @returns The report, worked out again whenever something has moved
     * @group live
     * @shortname live collisions
     * @drawable true
     * @example
     * ```typescript
     * const { collisions, motion } = bitbybit.simulation;
     * const live = motion.live({ mechanism: robot, motion: way, clock });
     * bitbybit.draw.drawAny({ entity: live });
     * bitbybit.draw.drawAny({ entity: collisions.live({ poses: [live, collisions.obstacle({ name: "machine", mesh: machine })] }) });
     * ```
     */
    live(inputs: Inputs.Simulation.WatchCollisionsDto): LiveValue<Inputs.Simulation.CollisionReport> {
        const resolved = resolveDto(Inputs.Simulation.WatchCollisionsDto, inputs) as Resolved.Simulation.WatchCollisionsDto;
        const watch = this.watch(resolved);
        return new LiveResult(() => {
            this.shapes.read();
            return watch.reportAt(posesNow(resolved.poses));
        });
    }

    /**
     * Names two things that may touch each other, such as a cutter and the part it mills.
     *
     * The name of an object of a cell stands for all its links. Of several links with one name, each is
     * named as the report tells it, such as `cutter (2)`.
     * @param inputs - The two names
     * @returns The pair, for the `allowed` of `check` and `live`
     * @group setup
     * @shortname may touch
     * @drawable false
     * @example
     * ```typescript
     * const allowed = [bitbybit.simulation.collisions.mayTouch({ first: "cutter", second: "part" })];
     * ```
     */
    mayTouch(inputs: Inputs.Simulation.MayTouchDto): Inputs.Simulation.AllowedContact {
        const { first, second } = inputs;
        refuseWrong(issues => {
            Object.entries({ first, second }).filter(([, name]) => !isName(name)).forEach(([field]) => { say(issues, field, "must be a name"); });
        });
        return { first, second };
    }

    /**
     * Makes a pose of something that only stands in the way, such as a machine or a building from a CAD
     * kernel.
     *
     * Its triangles stay where they are in the scene. Drawn, it shows them in a light gray.
     * @param inputs - Its name and its triangles
     * @returns The pose, for the `poses` of `check` and `live`
     * @group setup
     * @shortname obstacle
     * @drawable true
     * @example
     * ```typescript
     * const mesh = bitbybit.mesh.toIndexed({ mesh: bitbybit.mesh.frustum({ center: [1, 0, 0], bottomRadius: 0.2, topRadius: 0.2, height: 1.5 }) });
     * const pillar = bitbybit.simulation.collisions.obstacle({ name: "pillar", mesh });
     * ```
     */
    obstacle(inputs: Inputs.Simulation.ObstacleDto): Inputs.Simulation.MechanismPose {
        const { name, mesh } = resolveDto(Inputs.Simulation.ObstacleDto, inputs) as Resolved.Simulation.ObstacleDto;
        const shape: Inputs.Simulation.LinkShape = { bodies: [{ type: "mesh", mesh }], frame: copyOf(OWN_FRAME) };
        refuseWrong(issues => {
            if (!isName(name)) {
                say(issues, "name", "must be a name");
            }
            issues.push(...shapeIssues(shape).map(({ message }) => ({ path: "mesh", message })));
        });
        const matrix: Base.TransformMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        return { values: [], closed: true, linkLength: 1, links: [{ link: name, matrix, lines: [], shape }], connectors: [], joints: [] };
    }

    private watch({ distance, unit, allowed = [] }: Omit<Resolved.Simulation.CheckCollisionsDto, "poses">): CollisionWatch {
        refuseWrong(issues => {
            checkUnit(issues, unit, "unit");
            checkWithin(issues, { distance }, ["distance"], [0, Infinity], "");
            recordsOf(issues, allowed, "allowed", "pairs of names").forEach(({ first, second }, at) => {
                Object.entries({ first, second }).filter(([, name]) => !isName(name)).forEach(([field]) => { say(issues, within(`allowed[${at}]`, field), "must be a name"); });
            });
        });
        this.shapes.forgetFailures();
        return new CollisionWatch(this.shapes, { distance, unit, allowed });
    }
}
