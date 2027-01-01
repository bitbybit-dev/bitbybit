import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { stableJson } from "./cache";
import { release } from "../base/release";
import type { BaseBitByBit } from "@bitbybit-dev/base";
import type { Matrix } from "./placement";
import { movedFrame } from "./placement";
import type { LibraryEntry } from "./library";
import { sourceEntry, versionIn } from "./library";
import { connectorIdsOf } from "./connectors";
import { cleanedUpOnError, DesignProblem, DesignWaiting, pointer, trapsPlacedUnder } from "./problems";
import { releaseBuild, releasePending } from "./release-build";
import { closingJoints, jointsByComponent, moved, placementOf, placementOrder, replicaPlacing, targetOf } from "./joint-placement";
import type { Connectors, JointEnds, Placing, StandingJoint } from "./joint-placement-types";
import type { JointStand } from "./joint-values-types";
import { closeLoops } from "./loop-closing";
import { assemblyMechanism } from "./assembly-mechanism";
import { weightAt } from "./part-weight";
import type { BuildLibrary, Built, BuiltPart, Gathered, Level, Published } from "./assembly-types";
import type { CarriedComponent, Weight } from "./assembly-mechanism-types";
import { framingOf, runDesignWaiting } from "./runner";
import { ROOT_NODE, structurePartOf, withProperties } from "./export-structure";
import type { DesignRunContext } from "./state";
import type { DesignValues, ParameterChoice } from "./values";
import { MAX_PATTERN_COUNT, countOf, directionOf, formatNumber, isExpressionObject, numberOf, parameterTypeOf, parameterValues, pointOf, propertyValue, textOf, truthOf, valueOf } from "./values";
import { FULL_TURN } from "./constants";

function sourceDocument(library: BuildLibrary, source: Models.OCCT.DesignComponentSource): LibraryEntry<Models.OCCT.DesignDocument> {
    return sourceEntry(library, source.document, source.version, "");
}

/** The most occurrences one build places through every level; a sub-assembly placed many times counts all it holds each time. */
export const MAX_OCCURRENCES = 100_000;

function membersOf(connectors: Connectors | undefined, name: string): string[] {
    const ids = [...(connectors?.keys() ?? [])];
    return ids.includes(name) ? [name] : ids.filter(id => id.startsWith(`${name}.`));
}

function waitsFor(waiting: ReadonlySet<string> | undefined, name: string): boolean {
    return waiting !== undefined && [...waiting].some(id => id === name || id.startsWith(`${name}.`));
}

function isWholeTurns(angle: number): boolean {
    const left = Math.abs(angle) % FULL_TURN;
    return Math.min(left, FULL_TURN - left) < WHOLE_TURN_TOLERANCE;
}

function helicalMoves(helical: Models.OCCT.DesignHelicalComponentPattern, parameters: DesignValues, at: string, base: BaseBitByBit): Inputs.Base.TransformMatrixes[] {
    const count = countOf(helical.count, parameters, pointer(at, "count"), 1, MAX_PATTERN_COUNT);
    const center = pointOf(helical.axis.origin, parameters, pointer(at, "axis", "origin"));
    const axis = directionOf(helical.axis.direction, parameters, pointer(at, "axis", "direction"));
    const unit = base.vector.normalized({ vector: [...axis] });
    if (unit === undefined) {
        throw new DesignProblem(pointer(at, "axis", "direction"), "the direction has no length");
    }
    const angle = numberOf(helical.angle, parameters, pointer(at, "angle"));
    const rise = numberOf(helical.rise, parameters, pointer(at, "rise"));
    const turnsBack = rise === 0 ? Array.from({ length: count - 1 }, (_, index) => index + 1).find(apart => isWholeTurns(angle * apart)) : undefined;
    if (turnsBack !== undefined) {
        throw new DesignProblem(at, `with rise 0, an angle of ${formatNumber(angle)} puts copy ${turnsBack + 1} where copy 1 stands`);
    }
    const start = helical.start === undefined ? 0 : numberOf(helical.start, parameters, pointer(at, "start"));
    return Array.from({ length: count }, (_, index) => [
        ...base.transforms.rotationCenterAxis({ angle: start + angle * index, axis, center }),
        ...base.transforms.translationXYZ({ translation: base.vector.mul({ vector: unit, scalar: rise * index }) as Inputs.Base.Vector3 }),
    ]);
}

function patternMoves(pattern: Models.OCCT.DesignComponentPattern, parameters: DesignValues, path: string, base: BaseBitByBit): Inputs.Base.TransformMatrixes[] {
    if ("helical" in pattern) {
        return helicalMoves(pattern.helical, parameters, pointer(path, "helical"), base);
    }
    if ("polar" in pattern) {
        const at = pointer(path, "polar");
        const { polar } = pattern;
        const count = countOf(polar.count, parameters, pointer(at, "count"), 1, MAX_PATTERN_COUNT);
        const center = pointOf(polar.axis.origin, parameters, pointer(at, "axis", "origin"));
        const axis = directionOf(polar.axis.direction, parameters, pointer(at, "axis", "direction"));
        const angle = polar.angle === undefined ? FULL_TURN : numberOf(polar.angle, parameters, pointer(at, "angle"));
        if (angle === 0 || Math.abs(angle) > FULL_TURN) {
            throw new DesignProblem(pointer(at, "angle"), `the angle is not 0 and at most ${FULL_TURN} either way, not ${formatNumber(angle)}`);
        }
        const start = polar.start === undefined ? 0 : numberOf(polar.start, parameters, pointer(at, "start"));
        const step = Math.abs(angle) === FULL_TURN ? angle / count : count === 1 ? 0 : angle / (count - 1);
        return Array.from({ length: count }, (_, index) => base.transforms.rotationCenterAxis({ angle: start + step * index, axis, center }));
    }
    const at = pointer(path, "linear");
    const { linear } = pattern;
    const count = countOf(linear.count, parameters, pointer(at, "count"), 1, MAX_PATTERN_COUNT);
    const spacing = numberOf(linear.spacing, parameters, pointer(at, "spacing"));
    const along = directionOf(linear.direction, parameters, pointer(at, "direction"));
    const unit = base.vector.normalized({ vector: [...along] });
    if (unit === undefined) {
        throw new DesignProblem(pointer(at, "direction"), "the direction has no length");
    }
    return Array.from({ length: count }, (_, index) => base.transforms.translationXYZ({ translation: base.vector.mul({ vector: unit, scalar: spacing * index }) as Inputs.Base.Vector3 }));
}

function patternCountOf(component: Models.OCCT.DesignComponent): number {
    const pattern = component.pattern;
    if (pattern === undefined) {
        return 1;
    }
    const count = "polar" in pattern ? pattern.polar.count : "helical" in pattern ? pattern.helical.count : pattern.linear.count;
    return typeof count === "number" ? Math.max(1, count) : 1;
}

function replicasOf(component: Models.OCCT.DesignComponent, document: Models.OCCT.DesignAssemblyDocument, library: BuildLibrary): number {
    const replicate = component.replicate;
    const target = replicate === undefined ? undefined : document.components.find(other => other.id === replicate.to.component);
    if (replicate === undefined || target === undefined) {
        return patternCountOf(component);
    }
    const placed = sourceDocument(library, target.source).document;
    const ids = placed.kind === "assembly" ? (placed.connectors ?? []).map(connector => connector.id) : connectorIdsOf(placed.parts?.find(part => part.id === target.source.part), placed);
    return Math.max(1, ids.filter(id => id === replicate.to.connector || id.startsWith(`${replicate.to.connector}.`)).length);
}

function occurrencesOf(document: Models.OCCT.DesignAssemblyDocument, library: BuildLibrary, counted: Map<number, number>): number {
    let total = 0;
    for (const component of document.components) {
        const entry = sourceDocument(library, component.source);
        const source = entry.document;
        const replicas = replicasOf(component, document, library);
        if (source.kind === "assembly") {
            let inner = counted.get(entry.index);
            if (inner === undefined) {
                inner = occurrencesOf(source, library, counted);
                counted.set(entry.index, inner);
            }
            total += replicas * (1 + inner);
        } else {
            total += replicas;
        }
        if (total > MAX_OCCURRENCES) {
            return total;
        }
    }
    return total;
}

/** The features of every part document an assembly reaches through its levels, each document counted once. */
export function featuresReached(document: Models.OCCT.DesignAssemblyDocument, library: BuildLibrary, seen = new Set<number>()): number {
    let total = 0;
    for (const component of document.components) {
        const entry = sourceDocument(library, component.source);
        if (!seen.has(entry.index)) {
            seen.add(entry.index);
            total += entry.document.kind === "assembly" ? featuresReached(entry.document, library, seen) : entry.document.features.length;
        }
    }
    return total;
}

function overridesOf(source: Models.OCCT.DesignComponentSource, declared: Readonly<Record<string, unknown>> | undefined, parameters: DesignValues, path: string): Record<string, number | string | boolean> {
    return Object.fromEntries(Object.entries(source.parameters ?? {}).map(([name, value]) => {
        const at = pointer(path, "parameters", name);
        const type = parameterTypeOf(declared?.[name]);
        if (type === "text" || type === "choice") {
            return [name, typeof value === "number" || typeof value === "boolean" ? value : textOf(value, parameters, at)];
        }
        if (isExpressionObject(value)) {
            throw new DesignProblem(at, `"${name}" is a ${type} parameter: give a number, a boolean or an expression, and keep { expr } for text`);
        }
        return [name, valueOf(value, parameters, at)];
    }));
}

function inSource<T>(path: string, run: () => T): T {
    try {
        return run();
    } catch (error) {
        if (error instanceof DesignProblem) {
            throw new DesignProblem(pointer(path, "parameters"), `${error.path}: ${error.message}`);
        }
        throw error;
    }
}

const VERSION_MARK_LENGTH = 8;

const WHOLE_TURN_TOLERANCE = 1e-9;

function builtPart(document: Models.OCCT.DesignPartDocument, index: number, version: string, revisions: number, source: Models.OCCT.DesignComponentSource, overrides: Record<string, number | string | boolean>, gathered: Gathered, path: string, at: string): BuiltPart {
    const choice = { configuration: source.configuration, overrides };
    const values = inSource(path, () => parameterValues(document, choice));
    const variant = stableJson({ document: source.document, version, configuration: source.configuration, values: Object.fromEntries([...values].filter(([name]) => name !== "configuration")) });
    let built = gathered.builds.get(variant);
    const cached = built !== undefined;
    if (built === undefined) {
        const placedAt = pointer("/documents", index);
        const [made, waiting] = inSource(path, () => trapsPlacedUnder(placedAt, () => runDesignWaiting(document, choice, gathered.context)));
        built = made.pending === undefined ? made : { ...made, pending: made.pending.map(script => ({ ...script, path: `${placedAt}${script.path}` })) };
        gathered.builds.set(variant, built);
        gathered.waiting.set(variant, waiting);
        made.issues.forEach(issue => gathered.issues.push({ path: `${placedAt}${issue.path}`, message: issue.message }));
    }
    const messages = built.report.filter(entry => entry.status === "failed").map(entry => `feature "${entry.id}" failed: ${entry.messages.join("; ")}`);
    const found = built.parts.find(part => part.id === source.part);
    if (found === undefined) {
        const body = document.parts?.find(part => part.id === source.part)?.body ?? source.part!;
        if (gathered.waiting.get(variant)?.has(body) === true) {
            const scripts = (built.pending ?? []).map(script => `"${script.id}" at ${script.path}`).join(", ");
            throw new DesignWaiting(pointer(path, "part"), `the part "${source.part}" waits for the outcome of a script: ${scripts}`);
        }
        throw new DesignProblem(pointer(path, "part"), `the part "${source.part}" was not built${messages.length > 0 ? `: ${messages.join("; ")}` : ""}`);
    }
    const id = revisions > 1 ? `${found.id}-${found.itemKey}-${version.slice(0, VERSION_MARK_LENGTH)}` : `${found.id}-${found.itemKey}`;
    if (!gathered.parts.has(id)) {
        const partNumber = found.properties["partNumber"];
        const sharing = partNumber === undefined ? undefined : [...gathered.parts.values()].find(other => other.properties["partNumber"] === partNumber);
        if (sharing !== undefined) {
            gathered.issues.push({ path: `${at}${pointer(path, "part")}`, message: `"${id}" and "${sharing.id}" are different parts with the part number ${JSON.stringify(partNumber)}: its template needs the values that tell them apart` });
        }
        gathered.parts.set(id, { ...found, id, document: source.document });
    }
    return { part: gathered.parts.get(id)!, cached, messages };
}

function propertiesOf(properties: Models.OCCT.DesignProperties | undefined, parameters: DesignValues, path: string, gathered: Gathered): Record<string, string | number | boolean> {
    return Object.fromEntries(Object.entries(properties ?? {}).flatMap(([name, value]) => {
        try {
            return [[name, propertyValue(value, parameters, pointer(path, "properties", name))] as const];
        } catch (error) {
            if (!(error instanceof DesignProblem)) {
                throw error;
            }
            reportOnce(gathered.issues, { path: error.path, message: error.message });
            return [];
        }
    }));
}

function reportOnce(issues: Models.OCCT.DesignIssue[], issue: Models.OCCT.DesignIssue): void {
    if (!issues.some(({ path, message }) => path === issue.path && message === issue.message)) {
        issues.push(issue);
    }
}

function assemble({ document, parameters, prefix, parent, at }: Level, gathered: Gathered): Published {
    const base = gathered.context.base;
    const levelStart = { components: gathered.components.length, joints: gathered.joints.length };
    const placed = new Map<string, Connectors>();
    const waits = new Map<string, ReadonlySet<string>>();
    const unplaced = new Map<string, "failed" | "suppressed" | "pending">();
    const moving = jointsByComponent(document);
    for (const index of placementOrder(document.components, moving)) {
        const component = document.components[index]!;
        const path = `${prefix}${component.id}`;
        const documentPath = pointer("/components", index);
        const started = performance.now();
        const listed = gathered.components.length;
        const jointsListed = gathered.joints.length;
        const reported = gathered.report.length;
        const entry: Models.OCCT.DesignFeatureReport = { id: path, type: "component", status: "ok", ms: 0, cached: false, messages: [] };
        const placing = moving.get(component.id);
        const joinedTo = placing !== undefined && "component" in placing.joint.to ? placing.joint.to.component : undefined;
        const reason = joinedTo === undefined ? undefined : unplaced.get(joinedTo);
        const targetConnector = placing !== undefined && "component" in placing.joint.to ? placing.joint.to.connector : undefined;
        const targetWaits = joinedTo !== undefined && targetConnector !== undefined && membersOf(placed.get(joinedTo), targetConnector).length === 0 && waitsFor(waits.get(joinedTo), targetConnector);
        let waitingInside: ReadonlySet<string> = new Set();
        try {
            if (component.suppressed !== undefined && truthOf(component.suppressed, parameters, pointer(documentPath, "suppressed"))) {
                entry.status = "suppressed";
                unplaced.set(component.id, "suppressed");
            } else if (reason !== undefined) {
                entry.status = "skipped";
                entry.messages.push(`the component "${joinedTo}" ${reason === "suppressed" ? "was suppressed" : reason === "pending" ? "waits for a script" : "failed earlier"}`);
                unplaced.set(component.id, reason);
            } else if (targetWaits) {
                entry.status = "skipped";
                entry.messages.push(`the connector "${targetConnector}" of "${joinedTo}" waits for a script`);
                unplaced.set(component.id, "pending");
            } else {
                const placedEntry = sourceDocument(gathered.library, component.source);
                const { document: source, index: sourceIndex } = placedEntry;
                const sourcePath = pointer(documentPath, "source");
                const overrides = overridesOf(component.source, source.parameters, parameters, sourcePath);
                const properties = propertiesOf(component.properties, parameters, `${at}${documentPath}`, gathered);
                const place = (occurrencePath: string, name: string, how: Placing | undefined, move?: Inputs.Base.TransformMatrixes): Connectors => {
                    const after = (matrix: Matrix): Matrix => move === undefined ? matrix : gathered.context.occt.transforms.multiplyTransforms({ transformation: [matrix, ...move] });
                    const target = how === undefined ? undefined : targetOf(how, placed, parameters, base);
                    const joined = (stand: JointStand | undefined, own: Connectors): void => {
                        if (how === undefined || target === undefined || stand === undefined) {
                            return;
                        }
                        const to = "component" in how.joint.to ? { to: `${prefix}${how.joint.to.component}` } : {};
                        const ends: JointEnds = { ...target, connectorOn: own.get(how.joint.connector)!.on };
                        gathered.joints.push({
                            joint: { path: `${prefix}${how.joint.id}`, type: how.joint.type, component: occurrencePath, ...to, ...stand.values, limits: stand.limits, ...(how.joint.passive === true ? { passive: true } : {}) },
                            ...ends, ...(parent === undefined ? {} : { parent }), declaredAt: how.path, ...(how.isReplica === true ? { isReplica: true } : {}),
                        });
                    };
                    const occurrence = { path: occurrencePath, name, ...(parent === undefined ? {} : { parent }), matrix: base.transforms.identity(), world: base.transforms.identity(), properties };
                    if (source.kind === "assembly") {
                        const listedComponent: Models.OCCT.DesignBuiltComponent = { ...occurrence, assembly: true };
                        gathered.components.push(listedComponent);
                        const inner = inSource(sourcePath, () => parameterValues(source, { configuration: component.source.configuration, overrides }));
                        gathered.products.set(occurrencePath, propertiesOf(source.properties, inner, pointer("/documents", sourceIndex), gathered));
                        const published = assemble({ document: source, parameters: inner, prefix: `${occurrencePath}/`, parent: occurrencePath, at: pointer("/documents", sourceIndex) }, gathered);
                        if (how !== undefined && !published.connectors.has(how.joint.connector) && waitsFor(published.waiting, how.joint.connector)) {
                            throw new DesignWaiting(pointer(how.path, "connector"), `the connector "${how.joint.connector}" waits for a script`);
                        }
                        const placement = placementOf(component, published.connectors, how, target?.target, parameters, documentPath, base);
                        listedComponent.matrix = after(placement.matrix);
                        joined(placement.stand, published.connectors);
                        waitingInside = published.waiting;
                        return moved(listedComponent.matrix, published.connectors, base);
                    }
                    const revisions = gathered.library.get(component.source.document)?.length ?? 1;
                    const { part, cached, messages } = builtPart(source, sourceIndex, versionIn(placedEntry), revisions, component.source, overrides, gathered, sourcePath, at);
                    entry.cached = cached;
                    entry.messages.push(...messages.filter(message => !entry.messages.includes(message)));
                    const own: Connectors = new Map(part.connectors.map(connector => [connector.id, { frame: connector.frame, on: occurrencePath }]));
                    const placement = placementOf(component, own, how, target?.target, parameters, documentPath, base);
                    const matrix = after(placement.matrix);
                    gathered.components.push({ ...occurrence, part: part.id, matrix });
                    joined(placement.stand, own);
                    return moved(matrix, own, base);
                };
                const replicate = component.replicate;
                const pattern = component.pattern;
                if (pattern !== undefined) {
                    const name = component.name ?? component.id;
                    patternMoves(pattern, parameters, pointer(documentPath, "pattern"), base).forEach((move, index) => {
                        place(`${path}.${index + 1}`, `${name} ${index + 1}`, placing, move);
                        if (gathered.components.length > MAX_OCCURRENCES) {
                            throw new DesignProblem(pointer(documentPath, "pattern"), `the assembly places more than ${MAX_OCCURRENCES} occurrences through its levels`);
                        }
                    });
                } else if (replicate === undefined) {
                    placed.set(component.id, place(path, component.name ?? component.id, placing));
                    waits.set(component.id, waitingInside);
                } else {
                    const members = membersOf(placed.get(replicate.to.component), replicate.to.connector);
                    if (members.length === 0) {
                        throw new DesignProblem(pointer(documentPath, "replicate", "to", "connector"), `"${replicate.to.connector}" is neither a connector nor a set of connectors of "${replicate.to.component}" in this build`);
                    }
                    for (const member of members) {
                        const suffix = member === replicate.to.connector ? "" : member.slice(replicate.to.connector.length + 1);
                        const id = suffix === "" ? component.id : `${component.id}.${suffix}`;
                        const name = component.name ?? component.id;
                        place(`${prefix}${id}`, suffix === "" ? name : `${name} ${suffix}`, replicaPlacing(component, replicate, index, id, member));
                    }
                }
            }
        } catch (error) {
            if (!(error instanceof DesignProblem)) {
                throw error;
            }
            gathered.components.length = listed;
            gathered.joints.length = jointsListed;
            const unmade = error instanceof DesignWaiting ? "pending" : "failed";
            entry.status = unmade;
            entry.messages.push(`${error.path}: ${error.message}`);
            unplaced.set(component.id, unmade);
            for (const inner of gathered.report.slice(reported)) {
                if (inner.status === "ok") {
                    inner.status = "skipped";
                    inner.messages.push(`the assembly "${path}" ${unmade === "pending" ? "waits for a script" : "failed"}`);
                }
            }
        }
        entry.ms = performance.now() - started;
        gathered.report.push(entry);
    }
    gathered.joints.push(...closeLoops(closingJoints(document), {
        parameters, prefix, ...(parent === undefined ? {} : { parent }), base, placed,
        components: gathered.components.slice(levelStart.components).filter(component => component.parent === parent),
        joints: gathered.joints.slice(levelStart.joints).filter(joint => joint.parent === parent),
        isLeftOut: (component, connector) => unplaced.has(component) || (placed.get(component)?.has(connector) !== true && waitsFor(waits.get(component), connector)),
        problem: (path, message) => reportOnce(gathered.issues, { path: `${at}${path}`, message }),
    }));
    const published = document.connectors ?? [];
    return {
        connectors: new Map(published.flatMap(connector => {
            const found = placed.get(connector.component)?.get(connector.connector);
            return found === undefined ? [] : [[connector.id, found] as const];
        })),
        waiting: new Set(published.filter(connector => placed.get(connector.component)?.get(connector.connector) === undefined
            && (unplaced.get(connector.component) === "pending" || waitsFor(waits.get(connector.component), connector.connector))).map(connector => connector.id)),
    };
}

/**
 * Builds an assembly: its parameters, then each component in an order that places every joint's
 * target first, each part built once per document, configuration and parameter values,
 * sub-assemblies laid out before they are placed. Returns the parts it placed, the components with
 * their placements, the bill of materials, the structure the assembly builders take and the scripts
 * the documents it places wait for, once per outcome, under `/documents/<position>`. A component
 * that fails is reported and left out with everything inside it, which is reported skipped; one
 * whose part waits for a script, or a sub-assembly joined by a connector it publishes from such a
 * part, is reported pending and left out; the components joined to either, to a connector a placed
 * sub-assembly publishes from such a part, or to one that was suppressed, are skipped, as features are. A kernel trap in a placed document
 * is thrown on with its feature's path under the document's position.
 */
export function runAssembly(document: Models.OCCT.DesignAssemblyDocument, choice: ParameterChoice, library: BuildLibrary, context: DesignRunContext): Built {
    const parameters = parameterValues(document, choice);
    if (occurrencesOf(document, library, new Map()) > MAX_OCCURRENCES) {
        throw new DesignProblem("/components", `the assembly places more than ${MAX_OCCURRENCES} occurrences through its levels`);
    }
    const usedOutcomes = new Set<string>();
    const gathered: Gathered = { context: { ...context, used: usedOutcomes, digests: new Map(), sketches: false, nets: false, cages: false }, library, builds: new Map(), waiting: new Map(), parts: new Map(), components: [], products: new Map(), joints: [], report: [], issues: [] };
    return cleanedUpOnError(() => assembled(document, choice, parameters, gathered, usedOutcomes), () => gathered.builds.forEach(releaseBuild));
}

function pendingOf(builds: ReadonlyMap<string, Built>): Models.OCCT.DesignPendingScript<TopoDS_Shape>[] {
    const byHash = new Map<string, Models.OCCT.DesignPendingScript<TopoDS_Shape>>();
    builds.forEach(built => built.pending?.forEach(waiting => {
        if (byHash.has(waiting.hash)) {
            releasePending([waiting]);
        } else {
            byHash.set(waiting.hash, waiting);
        }
    }));
    return [...byHash.values()];
}

function weightOf({ part: placed, world }: Models.OCCT.DesignBuiltComponent, { parts, context }: Gathered): Weight | undefined {
    const part = placed === undefined ? undefined : parts.get(placed);
    return part === undefined ? undefined : weightAt(world, part, context);
}

function mechanismOf(gathered: Gathered, joints: readonly StandingJoint[], published: Connectors, unit: NonNullable<Models.OCCT.DesignUnits["length"]>): Built["mechanism"] {
    if (joints.every(({ joint }) => joint.type === "fastened")) {
        return undefined;
    }
    const base = gathered.context.base;
    const components = gathered.components.map((component): CarriedComponent => {
        const { path, parent, world, part } = component;
        const weight = weightOf(component, gathered);
        return { path, matrix: world, ...(parent === undefined ? {} : { parent }), ...(weight === undefined ? {} : { weight }), ...(part === undefined ? { isGroup: true } : {}) };
    });
    const connectors = [...published].map(([name, { frame, on }]) => ({ name, on, frame }));
    const mechanism = assemblyMechanism({ components, joints, connectors, unit }, base);
    return mechanism.joints.some(({ type, closesLoop }) => type !== "fastened" && closesLoop !== true) ? mechanism : undefined;
}

function assembled(document: Models.OCCT.DesignAssemblyDocument, choice: ParameterChoice, parameters: DesignValues, gathered: Gathered, usedOutcomes: ReadonlySet<string>): Built {
    const context = gathered.context;
    const published = assemble({ document, parameters, prefix: "", at: "" }, gathered);
    context.cache.trim(usedOutcomes);
    const worlds = new Map<string, Matrix>();
    const counts = new Map<string, number>();
    gathered.components.forEach(component => {
        component.world = component.parent === undefined ? component.matrix : context.occt.transforms.multiplyTransforms({ transformation: [component.matrix, worlds.get(component.parent)!] });
        worlds.set(component.path, component.world);
        if (component.part !== undefined) {
            counts.set(component.part, (counts.get(component.part) ?? 0) + 1);
        }
    });
    const parts = [...gathered.parts.values()].filter(part => counts.has(part.id));
    const used = new Set(parts.map(part => part.shape));
    gathered.builds.forEach(built => built.parts.forEach(part => {
        if (!used.has(part.shape)) {
            release(part.shape);
        }
    }));
    const pending = pendingOf(gathered.builds);
    const bom = parts.map(part => ({ part: part.id, name: part.name, quantity: counts.get(part.id)!, properties: part.properties }));
    const properties = propertiesOf(document.properties, parameters, "", gathered);
    const structure: Models.OCCT.AssemblyStructureDef<TopoDS_Shape> = {
        parts: parts.map(part => structurePartOf(part, context.occ)),
        nodes: [
            { id: ROOT_NODE, type: "assembly", name: document.meta?.name ?? "Assembly", ...withProperties(properties) },
            ...gathered.components.map((component): Models.OCCT.AssemblyNodeDef => ({
                id: component.path,
                type: component.part === undefined ? "assembly" : "instance",
                name: component.name,
                parentId: component.parent ?? ROOT_NODE,
                ...(component.part === undefined ? withProperties(gathered.products.get(component.path)) : { partId: component.part }),
                matrix: component.matrix,
            })),
        ],
        clearDocument: false,
        lengthUnit: document.units?.length ?? "mm",
    };
    const inWorld = (parent: string | undefined, frame: Inputs.Base.Frame): Inputs.Base.Frame => parent === undefined ? frame : movedFrame(worlds.get(parent)!, frame, context.base);
    const joints = gathered.joints.map(({ closing, ...standing }): StandingJoint => ({
        ...standing, target: inWorld(standing.parent, standing.target),
        ...(closing === undefined ? {} : { closing: { ...closing, frame: inWorld(standing.parent, closing.frame), childFrame: inWorld(standing.parent, closing.childFrame) } }),
    }));
    const mechanism = mechanismOf(gathered, joints, published.connectors, document.units?.length ?? "mm");
    const values = Object.fromEntries([...parameters].filter(([name]) => name !== "configuration"));
    return {
        parts,
        report: gathered.report,
        issues: gathered.issues,
        ...(choice.configuration === undefined ? {} : { configuration: choice.configuration }),
        parameters: values,
        components: gathered.components,
        joints: joints.map(({ joint, target }) => ({ ...joint, frame: target })),
        ...(mechanism === undefined ? {} : { mechanism }),
        bom,
        structure,
        ...(Object.keys(properties).length === 0 ? {} : { properties }),
        ...framingOf(document),
        ...(pending.length === 0 ? {} : { pending }),
    };
}
