import type * as Models from "../../api/models";
import type { DtoRegistry } from "@bitbybit-dev/base";
import { isRecord } from "@bitbybit-dev/base";
import type { Known } from "./document-check-types";
import { checkBoolean, checkNumber, checkPoint, checkSwitch } from "./value-checks";
import { checkProperties, documentIssues, knownFor, recorderOf } from "./document-check";
import { DOCUMENT_KEYS } from "./document-keys";
import { checkHeader, checkParameters, lengthUnitOf } from "./header-check";
import { checkAxis, checkFrame } from "./reference-checks";
import { DesignProblem, pointer } from "./problems";
import { checkIdList, checkObject, checkText } from "./structure";
import { MAX_PATTERN_COUNT, isExpressionObject, parameterTypeOf } from "./values";
import type { DesignLibrary } from "./library";
import { sourceEntry, sourceOf } from "./library";
import { connectorsOf, idsOf, partOf } from "./component-sources";
import { checkJoints } from "./joint-check";

function checkSource(value: unknown, path: string, known: Known, library: DesignLibrary, lengthUnit: string): void {
    const source = checkObject(value, DOCUMENT_KEYS.source, path, false, "a source { document, part?, version?, configuration?, parameters? }");
    const id = checkText(source["document"], pointer(path, "document"), "a document id");
    const part = source["part"] === undefined ? undefined : checkText(source["part"], pointer(path, "part"), "part");
    const configuration = source["configuration"] === undefined ? undefined : checkText(source["configuration"], pointer(path, "configuration"), "configuration");
    const version = source["version"] === undefined ? undefined : checkText(source["version"], pointer(path, "version"), "a version, the document's SHA-256 or the revision id of the store that keeps it,");
    const parameters = source["parameters"];
    if (parameters !== undefined && !isRecord(parameters)) {
        throw new DesignProblem(pointer(path, "parameters"), "parameters is an object of values by parameter name");
    }
    const document = sourceEntry(library, id, version, path).document;
    if (lengthUnitOf(document) !== lengthUnit) {
        throw new DesignProblem(pointer(path, "document"), `"${id}" is in ${lengthUnitOf(document)} and this assembly in ${lengthUnit}: everything one build places is in one length unit`);
    }
    if (document["kind"] === "assembly") {
        if (part !== undefined) {
            throw new DesignProblem(pointer(path, "part"), "an assembly is placed whole: give no part");
        }
    } else {
        if (part === undefined) {
            throw new DesignProblem(pointer(path, "part"), `the part of "${id}" to place is needed`);
        }
        if (Array.isArray(document["parts"]) && partOf(document, part) === undefined) {
            throw new DesignProblem(pointer(path, "part"), `"${part}" is not a part of "${id}": its parts are ${idsOf(document["parts"]).join(", ")}`);
        }
    }
    if (configuration !== undefined && !idsOf(document["configurations"]).includes(configuration)) {
        throw new DesignProblem(pointer(path, "configuration"), `"${configuration}" is not a configuration of "${id}"`);
    }
    const declaredParameters = isRecord(document["parameters"]) ? document["parameters"] : {};
    const declared = Object.keys(declaredParameters);
    const unknown = Object.keys(isRecord(parameters) ? parameters : {}).find(name => !declared.includes(name));
    if (unknown !== undefined) {
        throw new DesignProblem(pointer(path, "parameters", unknown), `"${unknown}" is not a parameter of "${id}"`);
    }
    Object.entries(isRecord(parameters) ? parameters : {}).forEach(([name, given]) => checkSourceValue(name, given, declaredParameters[name], pointer(path, "parameters", name), known));
}

function checkSourceValue(name: string, given: unknown, declared: unknown, path: string, known: Known): void {
    const type = parameterTypeOf(declared);
    if (type === "text" || type === "choice") {
        if (isExpressionObject(given)) {
            checkNumber(given.expr, pointer(path, "expr"), known);
            return;
        }
        if (typeof given !== "string") {
            throw new DesignProblem(path, `"${name}" is a ${type} parameter: give text, or { expr } to compute it`);
        }
        const options = isRecord(declared) && Array.isArray(declared["options"]) ? declared["options"].flatMap(option => isRecord(option) && typeof option["value"] === "string" ? [option["value"]] : []) : [];
        if (type === "choice" && options.length > 0 && !options.includes(given)) {
            throw new DesignProblem(path, `${JSON.stringify(given)} is not one of the options of "${name}": ${options.join(", ")}`);
        }
        return;
    }
    if (isExpressionObject(given)) {
        throw new DesignProblem(path, `"${name}" is a ${type} parameter: give a number, a boolean or an expression, and keep { expr } for text`);
    }
    if (typeof given !== "boolean") {
        checkNumber(given, path, known);
    }
}

function checkComponent(value: unknown, path: string, known: Known, library: DesignLibrary, lengthUnit: string): void {
    const component = checkObject(value, DOCUMENT_KEYS.component, path, true, "a component");
    if (component["name"] !== undefined) {
        checkText(component["name"], pointer(path, "name"), "a name");
    }
    if (component["suppressed"] !== undefined) {
        checkSwitch(component["suppressed"], pointer(path, "suppressed"), known);
    }
    checkProperties(component["properties"], pointer(path, "properties"), known);
    checkSource(component["source"], pointer(path, "source"), known, library, lengthUnit);
    if (component["at"] !== undefined) {
        checkFrame(component["at"], pointer(path, "at"), known);
    }
}

function checkPublished(connectors: unknown, library: DesignLibrary, byId: ReadonlyMap<string, Record<string, unknown>>, record: (check: () => void) => void): void {
    if (connectors === undefined) {
        return;
    }
    if (!Array.isArray(connectors)) {
        record(() => {
            throw new DesignProblem("/connectors", "connectors is a list");
        });
        return;
    }
    record(() => checkIdList(connectors, "/connectors", "connectors"));
    connectors.forEach((value: unknown, index) => record(() => {
        const path = pointer("/connectors", index);
        const connector = checkObject(value, DOCUMENT_KEYS.assemblyConnector, path, true, "a connector { id, component, connector }");
        const id = checkText(connector["component"], pointer(path, "component"), "a component id");
        const component = byId.get(id);
        if (component === undefined) {
            throw new DesignProblem(pointer(path, "component"), `"${id}" is not a component of this assembly`);
        }
        if (component["replicate"] !== undefined) {
            throw new DesignProblem(pointer(path, "component"), `"${id}" is replicated, so it has no one connector to publish`);
        }
        if (component["pattern"] !== undefined) {
            throw new DesignProblem(pointer(path, "component"), `"${id}" is patterned, so it has no one connector to publish`);
        }
        const name = checkText(connector["connector"], pointer(path, "connector"), "a connector id");
        const theirs = connectorsOf(component, library);
        if (theirs !== undefined && !theirs.includes(name)) {
            throw new DesignProblem(pointer(path, "connector"), `"${name}" is not a connector of "${id}": its connectors are ${theirs.join(", ") || "none"}`);
        }
    }));
}

function checkReplicate(component: Record<string, unknown>, path: string, known: Known, library: DesignLibrary, byId: ReadonlyMap<string, Record<string, unknown>>): void {
    const replicate = checkObject(component["replicate"], DOCUMENT_KEYS.replicate, path, false, "replicate { connector, to, flip?, angle?, offset? }");
    const moved = String(component["id"]);
    if (component["at"] !== undefined) {
        throw new DesignProblem(path, "a replicated component is placed on its set, not at a frame: give it at or replicate");
    }
    const connector = checkText(replicate["connector"], pointer(path, "connector"), "a connector id");
    const own = connectorsOf(component, library);
    if (own !== undefined && !own.includes(connector)) {
        throw new DesignProblem(pointer(path, "connector"), `"${connector}" is not a connector of the part "${moved}" places: its connectors are ${own.join(", ") || "none"}`);
    }
    const target = checkObject(replicate["to"], ["component", "connector"], pointer(path, "to"), false, "a target { component, connector }");
    const id = checkText(target["component"], pointer(path, "to", "component"), "a component id");
    const other = byId.get(id);
    if (other === undefined || id === moved) {
        throw new DesignProblem(pointer(path, "to", "component"), `"${id}" is not another component of this assembly`);
    }
    if (other["replicate"] !== undefined) {
        throw new DesignProblem(pointer(path, "to", "component"), `"${id}" is replicated itself: replicate onto a component placed once`);
    }
    if (other["pattern"] !== undefined) {
        throw new DesignProblem(pointer(path, "to", "component"), `"${id}" is patterned: replicate onto a component placed once`);
    }
    const name = checkText(target["connector"], pointer(path, "to", "connector"), "a connector id");
    const theirs = connectorsOf(other, library);
    if (theirs !== undefined && !theirs.some(theirId => theirId === name || theirId.startsWith(`${name}.`))) {
        throw new DesignProblem(pointer(path, "to", "connector"), `"${name}" is neither a connector nor a set of connectors of "${id}": its connectors are ${theirs.join(", ") || "none"}`);
    }
    if (replicate["flip"] !== undefined) {
        checkBoolean(replicate["flip"], pointer(path, "flip"));
    }
    for (const key of ["angle", "offset"]) {
        if (replicate[key] !== undefined) {
            checkNumber(replicate[key], pointer(path, key), known);
        }
    }
}

function checkCount(value: unknown, path: string, known: Known): void {
    checkNumber(value, path, known);
    if (typeof value === "number" && (!Number.isInteger(value) || value < 1 || value > MAX_PATTERN_COUNT)) {
        throw new DesignProblem(path, `a count is a whole number from 1 to ${MAX_PATTERN_COUNT}, not ${value}`);
    }
}

function checkPattern(component: Record<string, unknown>, path: string, known: Known): void {
    const pattern = checkObject(component["pattern"], ["polar", "helical", "linear"], path, false, "a pattern { polar }, { helical } or { linear }");
    const kinds = Object.keys(pattern);
    if (kinds.length !== 1) {
        throw new DesignProblem(path, "a pattern is one of { polar }, { helical } or { linear }");
    }
    if (component["replicate"] !== undefined) {
        throw new DesignProblem(path, "a component is placed by replicate or by a pattern, not both");
    }
    if (pattern["polar"] !== undefined) {
        const at = pointer(path, "polar");
        const polar = checkObject(pattern["polar"], DOCUMENT_KEYS.polarComponentPattern, at, false, "a polar pattern { axis, count, angle?, start? }");
        checkAxis(polar["axis"], pointer(at, "axis"), known);
        checkCount(polar["count"], pointer(at, "count"), known);
        for (const key of ["angle", "start"]) {
            if (polar[key] !== undefined) {
                checkNumber(polar[key], pointer(at, key), known);
            }
        }
        return;
    }
    if (pattern["helical"] !== undefined) {
        const at = pointer(path, "helical");
        const helical = checkObject(pattern["helical"], DOCUMENT_KEYS.helicalComponentPattern, at, false, "a helical pattern { axis, count, angle, rise, start? }");
        checkAxis(helical["axis"], pointer(at, "axis"), known);
        checkCount(helical["count"], pointer(at, "count"), known);
        for (const key of ["angle", "rise"]) {
            checkNumber(helical[key], pointer(at, key), known);
        }
        if (helical["start"] !== undefined) {
            checkNumber(helical["start"], pointer(at, "start"), known);
        }
        return;
    }
    const at = pointer(path, "linear");
    const linear = checkObject(pattern["linear"], DOCUMENT_KEYS.linearComponentPattern, at, false, "a linear pattern { direction, spacing, count }");
    checkPoint(linear["direction"], pointer(at, "direction"), known);
    checkNumber(linear["spacing"], pointer(at, "spacing"), known);
    checkCount(linear["count"], pointer(at, "count"), known);
}

/**
 * Every problem of an assembly document found without building it: its header, parameters and
 * configurations, each component's source and placement against the documents given in `library`,
 * its joints and their limits, the loops they close, the connectors it publishes, and the problems
 * of every document it places, reported under `/documents/<position>` in the list they were given in.
 * Each document placed is checked once, however many paths reach it.
 */
export function assemblyIssues(document: Record<string, unknown>, registry: DtoRegistry, library: DesignLibrary, stack: readonly string[] = [], checked = new Map<number, Models.OCCT.DesignIssue[]>()): Models.OCCT.DesignIssue[] {
    const issues: Models.OCCT.DesignIssue[] = [];
    const record = recorderOf(issues);
    checkHeader(document, record, DOCUMENT_KEYS.assembly, "assembly");
    const known = knownFor(registry);
    checkParameters(document, known, record);
    const components = document["components"];
    if (!Array.isArray(components)) {
        issues.push({ path: "/components", message: "components is a list" });
        return issues;
    }
    record(() => checkIdList(components, "/components", "components"));
    const byId = new Map<string, Record<string, unknown>>();
    components.forEach((component: unknown) => {
        if (isRecord(component) && typeof component["id"] === "string" && !byId.has(component["id"])) {
            byId.set(component["id"], component);
        }
    });
    components.forEach((component: unknown, index) => record(() => checkComponent(component, pointer("/components", index), known, library, lengthUnitOf(document))));
    components.forEach((component: unknown, index) => record(() => {
        if (isRecord(component) && component["replicate"] !== undefined) {
            checkReplicate(component, pointer("/components", index, "replicate"), known, library, byId);
        }
    }));
    components.forEach((component: unknown, index) => record(() => {
        if (isRecord(component) && component["pattern"] !== undefined) {
            checkPattern(component, pointer("/components", index, "pattern"), known);
        }
    }));
    checkJoints(document["joints"], known, library, byId, record);
    checkPublished(document["connectors"], library, byId, record);
    record(() => checkProperties(document["properties"], "/properties", known));
    const placed = new Set([...byId.values()].flatMap(component => {
        const entry = sourceOf(library, component["source"]);
        return entry === undefined ? [] : [entry];
    }));
    for (const entry of placed) {
        const id = String(entry.document["id"]);
        if (stack.includes(id)) {
            issues.push({ path: pointer("/documents", entry.index), message: `the assembly "${id}" contains itself` });
            continue;
        }
        let inner = checked.get(entry.index);
        if (inner === undefined) {
            const own = entry.document["kind"] === "assembly" ? assemblyIssues(entry.document, registry, library, [...stack, id], checked) : documentIssues(entry.document, registry);
            inner = own.map(issue => ({ path: issue.path.startsWith("/documents/") ? issue.path : `${pointer("/documents", entry.index)}${issue.path}`, message: issue.message }));
            checked.set(entry.index, inner);
        }
        issues.push(...inner);
    }
    return issues;
}
