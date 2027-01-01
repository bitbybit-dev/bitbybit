import * as Inputs from "../../api/inputs";
import { isRecord } from "@bitbybit-dev/base";
import { OPERATION_API_MAJOR, OPERATION_KERNEL, versionProblem } from "./format";
import { DesignProblem, pointer } from "./problems";
import { checkIdList, checkKeys, checkLabel, checkObject, checkText } from "./structure";
import type { Known } from "./document-check-types";
import { designFunctions, parameterTypeOf, parameterValues } from "./values";
import { DOCUMENT_KEYS, UUID } from "./document-keys";
import { oneOf } from "./value-checks";

/** Checks what every document starts with: its version, its properties, its kind, id, units, up axis, meta, the extensions it requires and the kernel APIs its operations were written against. */
export function checkHeader(document: Record<string, unknown>, record: (run: () => void) => void, keys: readonly string[] = DOCUMENT_KEYS.document, kind: "part" | "assembly" = "part"): void {
    record(() => {
        const problem = versionProblem(document["schemaVersion"]);
        if (problem !== undefined) {
            throw new DesignProblem("/schemaVersion", problem);
        }
    });
    record(() => checkKeys(document, keys, "", true));
    record(() => {
        if (document["$schema"] !== undefined) {
            checkText(document["$schema"], "/$schema", "$schema, the address of the schema the document follows,");
        }
    });
    record(() => oneOf([kind], kind === "part")(document["kind"], "/kind"));
    record(() => {
        if (document["id"] !== undefined && (typeof document["id"] !== "string" || !UUID.test(document["id"]))) {
            throw new DesignProblem("/id", "a document id is a UUID, such as 3f2c9a1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b");
        }
    });
    record(() => {
        if (document["units"] !== undefined) {
            const units = checkObject(document["units"], DOCUMENT_KEYS.units, "/units", false, "units");
            oneOf(Object.values(Inputs.Base.unitOfLengthEnum), true)(units["length"], "/units/length");
            oneOf(["deg"], true)(units["angle"], "/units/angle");
        }
    });
    record(() => oneOf(["y", "z"], true)(document["up"], "/up"));
    record(() => {
        if (document["meta"] !== undefined) {
            const meta = checkObject(document["meta"], DOCUMENT_KEYS.meta, "/meta", false, "meta");
            for (const key of ["name", "description", "license", "generator", "revision"]) {
                if (meta[key] !== undefined) {
                    checkText(meta[key], pointer("/meta", key), key);
                }
            }
            const authors = meta["authors"];
            if (authors !== undefined && (!Array.isArray(authors) || !authors.every(author => typeof author === "string"))) {
                throw new DesignProblem("/meta/authors", "authors is a list of names");
            }
        }
    });
    record(() => {
        const requires = document["requires"];
        if (requires === undefined) {
            return;
        }
        if (!Array.isArray(requires)) {
            throw new DesignProblem("/requires", "requires is a list of extension names");
        }
        if (requires.length > 0) {
            throw new DesignProblem("/requires/0", `this runner supports no extensions, so it cannot build a document that requires ${JSON.stringify(requires[0])}`);
        }
    });
    record(() => checkApis(document["apis"]));
}

function checkApis(apis: unknown): void {
    if (apis === undefined) {
        return;
    }
    if (!isRecord(apis)) {
        throw new DesignProblem("/apis", `apis names the API version each kernel's operations were written against, such as { "${OPERATION_KERNEL}": ${OPERATION_API_MAJOR} }`);
    }
    for (const [kernel, major] of Object.entries(apis)) {
        const path = pointer("/apis", kernel);
        if (kernel !== OPERATION_KERNEL) {
            throw new DesignProblem(path, `this runner runs ${OPERATION_KERNEL} operations, not ${kernel} ones`);
        }
        if (typeof major !== "number" || !Number.isInteger(major) || major < 1) {
            throw new DesignProblem(path, `an API version is a whole number, such as ${OPERATION_API_MAJOR}`);
        }
        if (major !== OPERATION_API_MAJOR) {
            throw new DesignProblem(path, `the operations were written against ${kernel} API ${major}; this runner runs ${kernel} API ${OPERATION_API_MAJOR}`);
        }
    }
}

/** A document's length unit as it states it, millimetres when it states none. */
export function lengthUnitOf(document: Readonly<Record<string, unknown>>): string {
    const units = document["units"];
    return isRecord(units) && typeof units["length"] === "string" ? units["length"] : "mm";
}

function checkParameterUnit(declared: unknown, path: string, lengthUnit: string): void {
    if (!isRecord(declared) || typeof declared["unit"] !== "string") {
        return;
    }
    if (parameterTypeOf(declared) !== "number") {
        throw new DesignProblem(path, "a unit is for number parameters");
    }
    if (![lengthUnit, "deg", "none"].includes(declared["unit"])) {
        throw new DesignProblem(path, `a parameter's unit is ${lengthUnit}, the document's length unit, deg or none`);
    }
}

export function checkParameters(document: Record<string, unknown>, known: Known, record: (run: () => void) => void): void {
    const functions = document["functions"];
    Object.entries(isRecord(functions) ? functions : {}).forEach(([name, declared]) => {
        const args = isRecord(declared) ? declared["args"] : undefined;
        known.functions.set(name, Array.isArray(args) ? args.length : undefined);
    });
    record(() => designFunctions(functions));
    record(() => parameterValues(document, {}).forEach((_, name) => known.parameters.add(name)));
    Object.keys(isRecord(document["parameters"]) ? document["parameters"] : {}).forEach(name => known.parameters.add(name));
    Object.entries(isRecord(document["parameters"]) ? document["parameters"] : {}).forEach(([name, declared]) => record(() => checkParameterUnit(declared, pointer("/parameters", name, "unit"), lengthUnitOf(document))));
    known.parameters.add("configuration");
    const configurations = document["configurations"];
    if (configurations === undefined) {
        return;
    }
    record(() => {
        checkIdList(configurations, "/configurations", "configurations").forEach((configuration, index) => {
            const path = pointer("/configurations", index);
            checkKeys(configuration, DOCUMENT_KEYS.configuration, path, true);
            if (configuration["name"] !== undefined) {
                checkLabel(configuration["name"], pointer(path, "name"));
            }
            parameterValues(document, { configuration: String(configuration["id"]) });
        });
    });
}
