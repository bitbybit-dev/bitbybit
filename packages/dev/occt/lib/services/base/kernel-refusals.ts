import type { KernelExceptionReader } from "../../kernel-exception";
import { readKernelException } from "../../kernel-exception";
import { markedReadFromKernel } from "../../kernel-exception-reads";
import { withAllowedRange } from "./allowed-ranges";

const EXCEPTION_TYPE = "(?:[A-Za-z_][A-Za-z0-9_]*: )?";

export function withKernelRefusals<T>(occ: KernelExceptionReader, call: () => T, refusalOf: (message: string) => Error | undefined): T {
    try {
        return call();
    } catch (thrown) {
        const read = readKernelException(occ, thrown);
        throw (read instanceof Error ? refusalOf(read.message) : undefined) ?? read;
    }
}

export function withKernelFailure<T>(occ: KernelExceptionReader, call: () => T, failure: () => Error): T {
    try {
        return call();
    } catch (thrown) {
        const read = readKernelException(occ, thrown);
        throw read === thrown ? thrown : failure();
    }
}

export function withKernelErrorsRead<T>(occ: KernelExceptionReader, call: () => T): T {
    try {
        return call();
    } catch (thrown) {
        throw readKernelException(occ, thrown);
    }
}

export function bindingNamed(name: string): RegExp {
    return new RegExp(`^${EXCEPTION_TYPE}${name}: `);
}

export function bindingsOfFamily(family: string): RegExp {
    return new RegExp(`^${EXCEPTION_TYPE}${family}[A-Z][A-Za-z0-9]*: `);
}

export function inPathWords(message: string, binding: RegExp, path: string): string | undefined {
    const renamed = message.replace(binding, `${path}: `);
    return renamed === message ? undefined : renamed;
}

export function refusalNaming(binding: RegExp, path: string, reworded: (message: string) => string = message => message): (message: string) => Error | undefined {
    return message => {
        const renamed = inPathWords(message, binding, path);
        return renamed === undefined ? undefined : markedReadFromKernel(new Error(reworded(renamed)));
    };
}

export function refusalNamingWithRange(binding: RegExp, path: string, inputs: unknown): (message: string) => Error | undefined {
    return refusalNaming(binding, path, renamed => withAllowedRange(renamed, path, inputs));
}
