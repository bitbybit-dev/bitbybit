import type * as Resolved from "../../api/resolved-inputs";
import { bindingNamed, refusalNamingWithRange } from "./kernel-refusals";

const THICKENING_BINDING = bindingNamed("ThickenPlanarShell");

export function planarThickeningSettings(resolved: Resolved.OCCT.ThickenPlanarShellDto<unknown>): string {
    return JSON.stringify({ thickness: resolved.thickness, side: resolved.side, output: resolved.output, cuttingHoles: resolved.cuttingHoles });
}

export function planarThickeningRefusal(method: string, inputs: unknown): (message: string) => Error | undefined {
    return refusalNamingWithRange(THICKENING_BINDING, `operations.${method}`, inputs);
}
