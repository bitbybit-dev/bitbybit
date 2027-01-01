export class GlobalCDNProvider {
    /** How the address of a file in Bitbybit's own library starts, such as `bitbybit:robots/franka-hand.glb`. */
    static readonly BITBYBIT_LIBRARY_PREFIX = "bitbybit:";
    /** Where such addresses lead. Point it at your own copy to serve the files yourself. */
    static BITBYBIT_LIBRARY_URL = "https://git-cdn.bitbybit.dev";
    /**
     * The MuJoCo engine `simulation.physics` runs on, loaded the first time it is used. Give the address of your own
     * copy of `mujoco.js`, with `mujoco.wasm` beside it, to serve it yourself.
     */
    static PHYSICS_ENGINE_URL = "bitbybit:physics/mujoco-4.2.0/mujoco.js";
    static BITBYBIT_CDN_URL = "https://git-cdn.bitbybit.dev/v1.8.3";
}
