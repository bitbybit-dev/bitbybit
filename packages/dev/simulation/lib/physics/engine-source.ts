import { InputError, messageOf } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { isEngineModule } from "./engine-run";
import type { EngineModule } from "./physics-types";

const NO_ENGINE = "Physics runs on the MuJoCo engine, and none was given: hand `new SimulationService` an `engine`, a function that loads `@mujoco/mujoco`.";

export class EngineSource {
    private loading: Promise<EngineModule> | undefined;

    constructor(private readonly load?: Simulation.PhysicsEngineLoader) { }

    async arrived(): Promise<EngineModule> {
        this.loading ??= this.fetched();
        try {
            return await this.loading;
        } catch (thrown) {
            this.loading = undefined;
            throw thrown;
        }
    }

    private async fetched(): Promise<EngineModule> {
        if (this.load === undefined) {
            throw new InputError(NO_ENGINE);
        }
        const loaded = await this.load().catch((thrown: unknown) => { throw new Error(`The physics engine did not load: ${messageOf(thrown)}`); });
        if (!isEngineModule(loaded)) {
            throw new Error("The physics engine did not load: what came is no MuJoCo module.");
        }
        return loaded;
    }
}
