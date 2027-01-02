import { SimulationCells } from "./services/cells";
import { SimulationCollisions } from "./services/collisions";
import { SimulationMechanisms } from "./services/mechanisms";
import { SimulationMotion } from "./services/motion";
import { SimulationPhysics } from "./services/physics";
import { SimulationRobots } from "./services/robots";
import { SimulationTools } from "./services/tools";
import type { SimulationServiceOptions } from "./simulation-service-types";

export type { SimulationServiceOptions } from "./simulation-service-types";

/**
 * Things that move. `mechanisms` describes links and the joints between them as plain JSON, stands
 * them at their joint values, and finds the values that bring a connector to a target. `motion` moves
 * them over time or by hand.
 * `robots` makes the usual robots from a few sizes, and those of known makers from their data sheets, and
 * `tools` what they work with. `cells` lets robots, tools and parts change hands, `collisions` tells what
 * touches or comes too near, and `physics` adds gravity.
 *
 * No proof that a real machine is safe: have a qualified person check every motion on it.
 *
 * It runs where it is called, with no kernel; only `physics` loads an engine.
 * Experimental: names and inputs may change.
 * @beta
 */
export class SimulationService {
    /**
     * Describes mechanisms, poses them and brings their connectors to targets.
     */
    readonly mechanisms: SimulationMechanisms;
    /**
     * Moves mechanisms over time, along paths and while people pull them.
     */
    readonly motion: SimulationMotion;
    /**
     * Makes robot arms, humanoids and the parts of a robot cell from a few sizes.
     */
    readonly robots: SimulationRobots;
    /**
     * Makes grippers, spindles, wires and other tools for the end of a robot arm.
     */
    readonly tools: SimulationTools;
    /**
     * Puts robots, tools, racks and parts into one cell, and works out what a robot does in it step by step.
     */
    readonly cells: SimulationCells;
    /**
     * Tells which bodies touch or come too near each other, now and while they move.
     */
    readonly collisions: SimulationCollisions;
    /**
     * Runs mechanisms and cells under gravity, and tells what their motors have to give.
     */
    readonly physics: SimulationPhysics;

    /**
     * @param options - The settings it goes by, the meshes of shape files, the physics engine, and who is told of what is made
     */
    constructor({ made, settings, files, engine }: SimulationServiceOptions = {}) {
        this.mechanisms = new SimulationMechanisms(settings);
        this.motion = new SimulationMotion(this.mechanisms, made);
        this.robots = new SimulationRobots(this.mechanisms, settings);
        this.tools = new SimulationTools(this.mechanisms, settings);
        this.cells = new SimulationCells(this.mechanisms, settings);
        this.collisions = new SimulationCollisions(files);
        this.physics = new SimulationPhysics(files, engine, made);
    }
}
