import { GlobalCDNProvider, InputError, isRecord, messageOf } from "@bitbybit-dev/base";
import { urlOf } from "./library-address";

const failures = new Map<string, number>();

const fileAt = async (address: string): Promise<unknown> => {
    const failed = failures.get(address) ?? 0;
    const asked = failed === 0 ? address : `${address}#${failed + 1}`;
    try {
        return await import(/* webpackIgnore: true */ /* @vite-ignore */ asked);
    } catch (thrown) {
        failures.set(address, failed + 1);
        throw new Error(`${address} could not be loaded: ${messageOf(thrown)}`, { cause: thrown });
    }
};

/**
 * Loads the MuJoCo physics engine from `GlobalCDNProvider.PHYSICS_ENGINE_URL`, which leads to Bitbybit's own copy
 * unless you point it elsewhere. Only the first use of `simulation.physics` asks for it.
 * @beta
 */
export const physicsEngineFromCDN = async (): Promise<unknown> => {
    const address = urlOf(GlobalCDNProvider.PHYSICS_ENGINE_URL);
    const file = await fileAt(address);
    const start = isRecord(file) ? file["default"] : undefined;
    if (typeof start !== "function") {
        throw new InputError(`${address} is not MuJoCo's \`mujoco.js\`.`, "PHYSICS_ENGINE_URL");
    }
    return await (start as () => Promise<unknown>)();
};
