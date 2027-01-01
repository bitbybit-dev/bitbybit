import type { BitbybitSettings } from "@bitbybit-dev/base";
import type { Simulation } from "./inputs/simulation-inputs";

/**
 * What a `SimulationService` works with. Everything may be left out.
 * @beta Fields may be added.
 */
export interface SimulationServiceOptions {
    /**
     * Called with every live mechanism and every live physics scene made here, for whoever disposes of what a
     * script leaves behind. What it returns is called once that one is disposed of.
     */
    readonly made?: ((live: Simulation.LiveMechanism | Simulation.LivePhysics) => (() => void) | void) | undefined;
    /**
     * Tells the settings in force, for the coordinate system robots and shapes are made in: right-handed when it
     * names none.
     */
    readonly settings?: (() => BitbybitSettings) | undefined;
    /**
     * Gives the meshes of shape files, for the collision check and physics. Without it, only shapes modelled from
     * bodies count.
     */
    readonly files?: Simulation.ShapeFiles | undefined;
    /**
     * Loads the MuJoCo physics engine when `physics` first needs it, such as `() => loadMujoco()` of the mujoco package.
     */
    readonly engine?: Simulation.PhysicsEngineLoader | undefined;
}
