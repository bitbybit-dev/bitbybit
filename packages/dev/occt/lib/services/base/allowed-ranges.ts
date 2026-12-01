import { checkStructure } from "@bitbybit-dev/base";
import { occtDtoRegistry } from "../../api/dto-registry";

const OUT_OF_RANGE = /^([A-Za-z][A-Za-z0-9]*) is not a number in its allowed range$/;

export function withAllowedRange(message: string, path: string, inputs: unknown): string {
    const prefix = `${path}: `;
    const property = message.startsWith(prefix) ? OUT_OF_RANGE.exec(message.slice(prefix.length))?.[1] : undefined;
    const constraint = property === undefined ? undefined : occtDtoRegistry[path]?.constraints?.[property];
    if (property === undefined || constraint?.bounds === undefined) {
        return message;
    }
    const [outside] = checkStructure({ [property]: constraint }, inputs);
    return outside === undefined ? message : `${prefix}${property} ${outside.message}`;
}
