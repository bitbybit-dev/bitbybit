import type * as Resolved from "../../api/resolved-inputs";
import { markedReadFromKernel } from "../../kernel-exception-reads";
import { withAllowedRange } from "./allowed-ranges";

const BINDING_PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]*: )?ThickenPlanarShell: /;

export function planarThickeningSettings(resolved: Resolved.OCCT.ThickenPlanarShellDto<unknown>): string {
    return JSON.stringify({ thickness: resolved.thickness, side: resolved.side, output: resolved.output, cuttingHoles: resolved.cuttingHoles });
}

export function planarThickeningRefusal(method: string, inputs: unknown): (message: string) => Error | undefined {
    const path = `operations.${method}`;
    return message => {
        const renamed = message.replace(BINDING_PREFIX, `${path}: `);
        return renamed === message ? undefined : markedReadFromKernel(new Error(withAllowedRange(renamed, path, inputs)));
    };
}
