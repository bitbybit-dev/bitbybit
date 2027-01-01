import { messageOf } from "@bitbybit-dev/base";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { FACE_RENAMING_FEATURES, SKIP_REASONS, SKIP_TEXTS } from "./constants";
import { UNREAD_SKETCH_NOTE, unitOfDocument } from "./helpers";
import type { DesignOutcome } from "./cache";
import { hashText, stableJson } from "./cache";
import type { RebindEntry } from "./hints";
import type { DesignPlan, DesignRun, DesignRunContext, DesignTrace, FailReason, HollowState, SketchState } from "./state";
import { bodyKey, cageKey, isBodyKey, isCageKey, isSketchKey, nameInKey, sketchKey } from "./state";
import { importPlan, localPlan } from "./local-features";
import { freeformPlan } from "./freeform-features";
import { isCageFeature, isConstruction, namedCages, subdPlan } from "./subd-features";
import { cageFeaturesOf, thickenPlan } from "./subd-sources";
import { scriptPlan, suppliedOutcome } from "./scripts";
import { operationPlan } from "./operation-steps";
import { machiningPlan } from "./machining-features";
import { sheetPlan } from "./sheet-features";
import { isSheetType, keepsSheet, maySheet } from "./sheet-kinds";
import { repeatPlan } from "./repeats";
import { bodyPlan, sketchPlan, sweepPlan } from "./steps";
import { cleanedUpOnError, DesignPending, DesignProblem, isKernelTrap, pointer, tagTrap } from "./problems";
import { readKernelException } from "../../kernel-exception";
import { buildParts } from "./parts";
import { releasePending } from "./release-build";
import { builtSketches } from "./built-sketches";
import { release } from "../base/release";
import type { ParameterChoice } from "./values";
import { parameterValues, parametersIn, truthOf } from "./values";

type Feature = Models.OCCT.DesignFeature;

type StepMode = "make" | "plan" | "skip";

interface Planned {
    writes: string;
    reads: string[];
    drills: readonly string[];
    ready: boolean;
}

function drawsNothing(sketch: SketchState | undefined, run: DesignRun): sketch is SketchState {
    return sketch !== undefined && run.occ.CountSubShapes(sketch.shape, run.occ.TopAbs_ShapeEnum.EDGE, false) === 0;
}

function refuseBlank(feature: Feature, plan: DesignPlan, path: string, run: DesignRun): void {
    if (feature.type === "hole") {
        return;
    }
    for (const key of plan.reads.filter(isSketchKey)) {
        const sketch = run.sketches.get(nameInKey(key));
        if (drawsNothing(sketch, run)) {
            throw new DesignProblem(path, `${describeKey(key)} ${sketch.points.length === 0 ? "draws nothing yet" : "has only points, and nothing can be made of those: draw an outline in it"}`);
        }
    }
}

function describeKey(key: string): string {
    const split = key.indexOf(":");
    return `${key.slice(0, split)} "${key.slice(split + 1)}"`;
}

function writesOf(feature: Feature): string {
    if (isConstruction(feature)) {
        return cageKey(feature.id);
    }
    switch (feature.type) {
        case "sketch":
            return sketchKey(feature.id);
        case "import":
        case "sheetPlate":
        case "sheetContour":
        case "sheetLoft":
        case "sheetSweep":
            return bodyKey(feature.id);
        case "extrude":
        case "revolve":
        case "sweep":
        case "subd":
        case "subdThicken":
        case "loft":
        case "operation":
        case "script":
            return bodyKey(feature.body ?? feature.id);
        default:
            return bodyKey(feature.body);
    }
}

function planOf(feature: Feature, path: string, run: DesignRun): DesignPlan {
    switch (feature.type) {
        case "sketch":
            return sketchPlan(feature, path, run);
        case "extrude":
        case "revolve":
        case "sweep":
        case "loft":
            return sweepPlan(feature, path, run);
        case "shell":
        case "hole":
        case "pushPull":
        case "removeFaces":
        case "boss":
        case "pocket":
            return localPlan(feature, path, run);
        case "freeformFace":
            return freeformPlan(feature, path, run);
        case "subd":
            return subdPlan(feature, path, run);
        case "subdThicken":
            return thickenPlan(feature, path, run);
        case "keyway":
        case "flat":
        case "ringGroove":
        case "knurl":
        case "spline":
        case "thread":
            return machiningPlan(feature, path, run);
        case "import":
            return importPlan(feature, path, run);
        case "operation":
            return operationPlan(feature, path, run);
        case "script":
            return scriptPlan(feature, path, run);
        case "boolean":
        case "fillet":
        case "chamfer":
        case "transform":
            return bodyPlan(feature, path, run);
        case "linearPattern":
        case "polarPattern":
        case "mirror":
            return repeatPlan(feature, path, run);
        default:
            return sheetPlan(feature, path, run);
    }
}

function parametersUsed(feature: unknown, parameters: DesignRun["parameters"]): string {
    return [...parametersIn(feature, parameters)].sort().map(name => `${name}=${JSON.stringify(parameters.get(name))}`).join(",");
}

function stateOf(key: string, run: DesignRun): HollowState {
    if (isCageKey(key)) {
        return run.cageStates.get(nameInKey(key))!;
    }
    return run.hollow.get(key) ?? (isBodyKey(key) ? run.bodies.get(nameInKey(key))! : run.sketches.get(nameInKey(key))!);
}

function readOf(feature: Feature, plan: DesignPlan): unknown {
    return plan.inherited === undefined ? feature : [feature, plan.inherited];
}

function readsOf(feature: Feature, plan: DesignPlan, run: DesignRun): Set<string> {
    return new Set([...parametersIn(readOf(feature, plan), run.parameters), ...plan.reads.flatMap(key => [...stateOf(key, run).reads])]);
}

function cagesOf(feature: Feature, plan: DesignPlan, run: DesignRun): ReadonlySet<string> {
    const read = plan.reads.flatMap(key => [...stateOf(key, run).cages ?? []]);
    const own = isCageFeature(feature) || (read.length > 0 && FACE_RENAMING_FEATURES.has(feature.type));
    return new Set(own ? [...read, feature.id] : read);
}

function hashOf(feature: Feature, plan: DesignPlan, run: DesignRun): string {
    const inputs = plan.reads.map(key => stateOf(key, run).hash);
    const unit = run.unit === Inputs.Base.unitOfLengthEnum.millimetre ? [] : [`unit:${run.unit}`];
    const read = readOf(feature, plan);
    const functions = run.functionsKey === "" ? [] : [run.functionsKey];
    return hashText([stableJson(read), parametersUsed(read, run.parameters), plan.salt ?? "", `rebind:${run.rebinding.mode}`, ...unit, ...functions, ...inputs].join("\n"));
}

function reportMessageOf(error: unknown): string {
    if (error instanceof DesignProblem) {
        return `${error.path}: ${error.message}`;
    }
    return messageOf(error);
}

function usedUp(feature: Feature): string[] {
    return feature.type === "boolean" ? feature.tools : feature.type === "sheetJoin" ? [feature.to.body] : [];
}

function fail(feature: Feature, writes: string, run: DesignRun, reason: FailReason): void {
    run.failed.set(writes, reason);
    if (isCageFeature(feature)) {
        run.failed.set(cageKey(feature.id), reason);
        run.cageStates.delete(feature.id);
    }
    if (isCageKey(writes)) {
        return;
    }
    if (isSketchKey(writes)) {
        run.sketches.delete(feature.id);
        return;
    }
    const name = nameInKey(writes);
    run.bodies.delete(name);
    run.owners.set(feature.id, name);
    usedUp(feature).forEach(tool => run.bodies.delete(tool));
}

function makesItsOwn(feature: Feature): boolean {
    if (isConstruction(feature)) {
        return true;
    }
    switch (feature.type) {
        case "sketch":
        case "import":
        case "sheetPlate":
        case "sheetContour":
        case "sheetLoft":
        case "sheetSweep":
            return true;
        case "extrude":
        case "revolve":
        case "sweep":
        case "subd":
        case "subdThicken":
        case "loft":
        case "operation":
        case "script":
            return feature.body === undefined;
        default:
            return false;
    }
}

function noteCageValues(feature: Feature, outcome: DesignOutcome, run: DesignRun): void {
    if (outcome.kind !== "sketch" && outcome.cage !== undefined) {
        run.cageValues.set(feature.id, outcome.cage.cage);
    }
    if (outcome.kind === "body" && outcome.uvPatches !== undefined) {
        run.uvPatches.set(feature.id, outcome.uvPatches);
    }
}

function apply(feature: Feature, writes: string, outcome: DesignOutcome | undefined, hash: string, reads: Set<string>, cages: ReadonlySet<string>, run: DesignRun): void {
    run.failed.delete(writes);
    run.hollow.delete(writes);
    if (isCageFeature(feature)) {
        run.failed.delete(cageKey(feature.id));
        run.cageStates.set(feature.id, { hash, reads });
    }
    if (outcome !== undefined) {
        noteCageValues(feature, outcome, run);
    }
    if (outcome?.kind === "cage") {
        run.cages?.set(feature.id, outcome.cage);
    }
    if (isCageKey(writes)) {
        return;
    }
    if (outcome === undefined) {
        run.hollow.set(writes, { hash, reads, cages });
    }
    if (outcome?.kind === "sketch") {
        const face = feature.type === "sketch" && "face" in feature.on ? feature.on.face : undefined;
        run.sketches.set(feature.id, { shape: outcome.shape, commands: outcome.commands, normal: outcome.normal, frame: outcome.frame, points: outcome.points, hash, reads, face });
        return;
    }
    if (isSketchKey(writes)) {
        return;
    }
    const name = nameInKey(writes);
    if (outcome?.kind === "body") {
        run.bodies.set(name, { shape: outcome.shape, names: outcome.names, hash, reads, cages, ...(outcome.sheet === undefined ? {} : { sheet: outcome.sheet }) });
        if (outcome.net !== undefined) {
            run.nets?.set(feature.id, outcome.net);
        }
        if (outcome.cage !== undefined) {
            run.cages?.set(feature.id, outcome.cage);
        }
    }
    if (!run.order.includes(name)) {
        run.order.push(name);
    }
    run.owners.set(feature.id, name);
    const tools = usedUp(feature);
    tools.forEach(tool => {
        run.bodies.delete(tool);
        run.hollow.delete(bodyKey(tool));
    });
    run.owners.forEach((owner, id) => {
        if (tools.includes(owner)) {
            run.owners.set(id, name);
        }
    });
}

function withRebinds(report: Models.OCCT.DesignFeatureReport, entries: readonly RebindEntry[]): Models.OCCT.DesignFeatureReport {
    const rebound = entries.filter(entry => entry.kind === "rebound");
    const repairs = entries.filter(entry => entry.kind === "repair");
    const status = report.status === "ok" && rebound.length > 0 ? "rebound" : report.status;
    const listed = status === "failed" ? repairs : status === "rebound" ? rebound : [];
    return {
        ...report,
        status,
        messages: [...report.messages, ...rebound.map(entry => `${entry.path}: its faces were lost, and it took faces ${entry.faces.join(", ")}, the most like its hint (score ${entry.score})`)],
        ...(listed.length > 0 ? { repairs: listed.map(entry => ({ path: entry.path, faces: entry.faces, score: entry.score, clear: entry.kind === "rebound" || entry.clear === true })) } : {}),
    };
}

function step(feature: Feature, path: string, run: DesignRun, mode: StepMode, noted?: (planned: Planned) => void): Models.OCCT.DesignFeatureReport {
    const started = performance.now();
    const before = run.rebinding.entries.length;
    const notesBefore = run.notes.length;
    const report: Models.OCCT.DesignFeatureReport = { id: feature.id, type: feature.type, status: "ok", ms: 0, cached: false, messages: [] };
    const writes = writesOf(feature);
    let hash = "";
    run.features.set(feature.id, { feature, path });
    try {
        if (feature.suppressed !== undefined && truthOf(feature.suppressed, run.parameters, pointer(path, "suppressed"))) {
            report.status = "suppressed";
            run.suppressed.add(feature.id);
            if (makesItsOwn(feature)) {
                fail(feature, writes, run, "suppressed");
            } else {
                if (isCageFeature(feature)) {
                    run.failed.set(cageKey(feature.id), "suppressed");
                    run.cageStates.delete(feature.id);
                }
                const held = run.hollow.get(writes) ?? run.bodies.get(nameInKey(writes));
                parametersIn(feature.suppressed, run.parameters).forEach(name => held?.reads.add(name));
            }
        } else {
            const plan = planOf(feature, path, run);
            const unbuilt = plan.reads.filter(key => run.failed.has(key) && run.failed.get(key) !== "unread");
            const missing = unbuilt[0];
            if (missing === undefined) {
                refuseBlank(feature, plan, path, run);
            }
            if (missing === undefined && mode !== "make") {
                hash = hashOf(feature, plan, run);
                noted?.({ writes, reads: plan.reads, drills: plan.drills ?? [], ready: run.cache.has(hash) || (isBodyKey(writes) && suppliedFor(feature, plan, hash, run) !== undefined) });
                const kept = mode === "skip" ? run.cache.take(hash) : undefined;
                if (kept !== undefined) {
                    run.used.add(hash);
                    run.rebinding.entries.push(...kept.rebinds ?? []);
                    run.notes.push(...kept.notes ?? []);
                    noteCageValues(feature, kept, run);
                }
                report.cached = true;
                apply(feature, writes, undefined, hash, readsOf(feature, plan, run), cagesOf(feature, plan, run), run);
            } else if (missing === undefined) {
                hash = hashOf(feature, plan, run);
                let outcome = run.cache.take(hash);
                report.cached = outcome !== undefined;
                if (outcome === undefined) {
                    const supplied = isBodyKey(writes) ? suppliedFor(feature, plan, hash, run) : undefined;
                    const wasSheet = isBodyKey(writes) && run.bodies.get(nameInKey(writes))?.sheet !== undefined;
                    const made = supplied === undefined ? plan.make() : { ...plan.listing?.(), ...suppliedOutcome(feature, supplied, path, run) };
                    if (wasSheet && made.kind === "body" && made.sheet === undefined && !isSheetType(feature.type)) {
                        run.notes.push(`"${nameInKey(writes)}" is no longer a sheet body: ${feature.type} keeps no sheet record, so a sheet feature after it refuses the body`);
                    }
                    outcome = withRunNotes(made, run.rebinding.entries.slice(before), run.notes.slice(notesBefore));
                    run.cache.keep(hash, outcome);
                } else {
                    run.rebinding.entries.push(...outcome.rebinds ?? []);
                    run.notes.push(...outcome.notes ?? []);
                }
                run.used.add(hash);
                apply(feature, writes, outcome, hash, readsOf(feature, plan, run), cagesOf(feature, plan, run), run);
            } else {
                const cause = unbuilt.includes(writes) ? writes : SKIP_REASONS.flatMap(reason => unbuilt.filter(key => run.failed.get(key) === reason))[0]!;
                const reason = run.failed.get(cause) as keyof typeof SKIP_TEXTS;
                report.status = "skipped";
                report.messages.push(`${describeKey(cause)} ${SKIP_TEXTS[reason]}`);
                fail(feature, writes, run, reason === "suppressed" && cause !== writes && !makesItsOwn(feature) ? "skipped" : reason);
            }
        }
    } catch (error) {
        if (isKernelTrap(error)) {
            tagTrap(error, feature.id, path);
            throw error;
        }
        if (error instanceof DesignPending) {
            report.status = "pending";
            report.messages.push("its script has not run: the caller runs it and builds again with its outcome");
            run.pending.push({ ...error.pending, hash });
            fail(feature, writes, run, "pending");
        } else {
            report.status = "failed";
            report.messages.push(reportMessageOf(readKernelException(run.occ, error)));
            fail(feature, writes, run, "failed");
        }
    }
    report.ms = performance.now() - started;
    if (report.status === "ok") {
        report.messages.push(...new Set(run.notes.slice(notesBefore)));
    }
    return withRebinds(report, run.rebinding.entries.slice(before));
}

function suppliedFor(feature: Feature, plan: DesignPlan, hash: string, run: DesignRun): Models.OCCT.DesignSuppliedOutcome<TopoDS_Shape> | undefined {
    const supplied = run.supplied.get(hash);
    const unlisted = plan.listing === undefined && isListed(feature, run.nets !== undefined, run.cages !== undefined);
    return supplied === undefined || unlisted || (run.sheetOutcomes.has(feature.id) && supplied.sheet === undefined) ? undefined : supplied;
}

function isListed(feature: Feature, nets: boolean, cages: boolean): boolean {
    return (nets && feature.type === "freeformFace") || (cages && isCageFeature(feature));
}

function sheetOutcomesOf(features: readonly Feature[]): Set<string> {
    const sheets = new Set<string>();
    const outcomes = new Set<string>();
    features.filter(feature => isBodyKey(writesOf(feature))).forEach(feature => {
        const body = nameInKey(writesOf(feature));
        const was = sheets.has(body);
        if (keepsSheet(feature, was)) {
            outcomes.add(feature.id);
        }
        if (maySheet(feature, was)) {
            sheets.add(body);
        } else {
            sheets.delete(body);
        }
        usedUp(feature).forEach(tool => sheets.delete(tool));
    });
    return outcomes;
}

function withRunNotes(made: DesignOutcome, rebinds: readonly RebindEntry[], notes: readonly string[]): DesignOutcome {
    if (rebinds.length === 0 && notes.length === 0) {
        return made;
    }
    return {
        ...made,
        ...(rebinds.length === 0 ? {} : { rebinds }),
        ...(notes.length === 0 ? {} : { notes }),
    };
}

/** A run of a part document's features, and the report of each feature. */
export interface FeaturesRun {
    run: DesignRun;
    report: Models.OCCT.DesignFeatureReport[];
}

/**
 * A run of a checked document's features: its parameters with the chosen configuration and
 * overrides, then each feature in order. A feature that fails or is suppressed takes the body or
 * sketch it makes with it, and every feature that reads that one is skipped, so one fault never
 * stops the rest. With `trace`, each feature records what it resolved.
 */
export function runFeatures(document: Models.OCCT.DesignPartDocument, choice: ParameterChoice, context: DesignRunContext, trace?: Map<string, DesignTrace>): FeaturesRun {
    const run = newRun(document, choice, context, trace);
    const cached = run.supplied.size > 0 || context.cache.size > 0;
    const mayLeaveUnread = context.sketches !== true && document.features.some(feature => feature.suppressed !== undefined && feature.suppressed !== false);
    const planned = trace === undefined && (cached || mayLeaveUnread) ? plannedOf(document, choice, { ...context, digests: run.digests }) : undefined;
    const modes = planned !== undefined && cached ? modesOf(planned, context, document.features) : undefined;
    const unread = planned !== undefined && mayLeaveUnread ? unreadSketches(document, planned) : new Set<number>();
    context.progress?.starting(document, document.features.length);
    const report = document.features.map((feature, index) => {
        const path = pointer("/features", index);
        const made = unread.has(index) ? unreadStep(feature, run) : step(feature, path, run, modes?.[index] ?? "make");
        context.progress?.stepped();
        return made;
    });
    return { run, report };
}

export interface GrowingRun {
    run: DesignRun;
    add(feature: Models.OCCT.DesignFeature, index: number): Models.OCCT.DesignFeatureReport;
}

export function growingRun(document: Models.OCCT.DesignPartDocument, context: DesignRunContext): GrowingRun {
    const run = newRun(document, {}, context, undefined);
    return { run, add: (feature, index) => step(feature, pointer("/features", index), run, "make") };
}

interface Planning {
    entries: (Planned | undefined)[];
    made: string[];
    readBySuppressed: Set<string>;
    isComplete: boolean;
}

function plannedOf(document: Models.OCCT.DesignPartDocument, choice: ParameterChoice, context: DesignRunContext): Planning {
    const dry = newRun(document, choice, { ...context, used: new Set() }, undefined);
    let isComplete = true;
    const readBySuppressed = new Set<string>();
    const entries = document.features.map((feature, index): Planned | undefined => {
        let noted: Planned | undefined;
        const path = pointer("/features", index);
        const report = step(feature, path, dry, "plan", entry => {
            noted = entry;
        });
        isComplete &&= report.status !== "failed";
        if (report.status === "suppressed") {
            readsOfSuppressed(feature, path, dry).forEach(key => readBySuppressed.add(key));
        }
        return noted;
    });
    return { entries, made: [...dry.hollow.keys()], readBySuppressed, isComplete };
}

function readsOfSuppressed(feature: Feature, path: string, run: DesignRun): string[] {
    try {
        return planOf(feature, path, run).reads;
    } catch {
        return [];
    }
}

function unreadSketches(document: Models.OCCT.DesignPartDocument, planning: Planning): Set<number> {
    if (!planning.isComplete) {
        return new Set();
    }
    const read = new Set(planning.entries.flatMap(entry => entry?.reads ?? []));
    return new Set(document.features.flatMap((feature, index) => {
        const key = sketchKey(feature.id);
        return feature.type === "sketch" && planning.entries[index] !== undefined && !read.has(key) && planning.readBySuppressed.has(key) ? [index] : [];
    }));
}

function unreadStep(feature: Feature, run: DesignRun): Models.OCCT.DesignFeatureReport {
    fail(feature, writesOf(feature), run, "unread");
    return { id: feature.id, type: feature.type, status: "suppressed", ms: 0, cached: false, messages: [UNREAD_SKETCH_NOTE] };
}

function modesOf(planning: Planning, context: DesignRunContext, features: readonly Feature[]): StepMode[] {
    const planned = planning.entries;
    const listed = (index: number): boolean => isListed(features[index]!, context.nets === true, context.cages === true);
    const required = new Set(planning.made.filter(key => isBodyKey(key) || context.sketches === true));
    const shadowed = new Set<string>();
    const drilledAgain = new Set<string>();
    const modes = planned.map((): StepMode => "make");
    for (let index = planned.length - 1; index >= 0; index--) {
        const entry = planned[index];
        if (entry === undefined) {
            continue;
        }
        const wanted = required.delete(entry.writes) || listed(index);
        const covered = shadowed.delete(entry.writes);
        if (!wanted && covered) {
            modes[index] = "skip";
            entry.reads.forEach(key => shadowed.add(key));
        } else {
            entry.reads.forEach(key => (entry.ready ? shadowed : required).add(key));
            if (!entry.ready) {
                entry.drills.forEach(id => drilledAgain.add(id));
            }
        }
        if (drilledAgain.has(features[index]!.id)) {
            entry.reads.forEach(key => required.add(key));
        }
    }
    return modes;
}

function functionsKeyOf(functions: Readonly<Record<string, Models.OCCT.DesignFunction>> | undefined): string {
    const entries = Object.entries(functions ?? {});
    return entries.length === 0 ? "" : `functions:${stableJson(Object.fromEntries(entries.map(([name, own]) => [name, { args: own.args, expr: own.expr }])))}`;
}

function newRun(document: Models.OCCT.DesignPartDocument, choice: ParameterChoice, context: DesignRunContext, trace: Map<string, DesignTrace> | undefined): DesignRun {
    const derived = new Map<string, readonly string[]>();
    return {
        ...context,
        unit: unitOfDocument(document),
        parameters: parameterValues(document, choice, derived),
        functionsKey: functionsKeyOf(document.functions),
        derived,
        bodies: new Map(),
        sketches: new Map(),
        nets: context.nets === true ? new Map() : undefined,
        cages: context.cages === true ? new Map() : undefined,
        hollow: new Map(),
        failed: new Map(),
        suppressed: new Set(),
        owners: new Map(),
        declaredAssets: document.assets ?? [],
        materials: document.materials ?? [],
        sheetDefaults: document.sheet,
        sheetOutcomes: sheetOutcomesOf(document.features),
        features: new Map(),
        drillings: new Map(),
        cageFeatures: cageFeaturesOf(document),
        cageStates: new Map(),
        cageValues: new Map(),
        uvPatches: new Map(),
        order: [],
        used: context.used ?? new Set(),
        digests: context.digests ?? new Map(),
        trace,
        rebinding: { mode: context.rebind ?? "never", entries: [], hints: context.hints },
        supplied: new Map((context.outcomes ?? []).map(outcome => [outcome.hash, outcome])),
        pending: [],
        notes: [],
    };
}

/** The units and up axis a document's build reports: the document's, with the defaults filled in. */
export function framingOf(document: Pick<Models.OCCT.DesignPartDocument, "units" | "up">): Pick<Models.OCCT.DesignBuildResult<TopoDS_Shape>, "units" | "up"> {
    return { units: { length: document.units?.length ?? "mm", angle: "deg" }, up: document.up ?? "y" };
}

/**
 * Builds a checked document: its features as `runFeatures` runs them, then its parts. Outcomes are
 * kept in the cache by what they were made from; the parts handed back hold new handles the caller
 * owns.
 */
export function runDesign(document: Models.OCCT.DesignPartDocument, choice: ParameterChoice, context: DesignRunContext): Models.OCCT.DesignBuildResult<TopoDS_Shape> {
    return runDesignWaiting(document, choice, context)[0];
}

/**
 * Builds a checked document as `runDesign` does, and names the bodies it could not make because they
 * wait for an outcome the caller has still to make, such as a script's.
 */
export function runDesignWaiting(document: Models.OCCT.DesignPartDocument, choice: ParameterChoice, context: DesignRunContext): readonly [Models.OCCT.DesignBuildResult<TopoDS_Shape>, ReadonlySet<string>] {
    const { run, report } = runFeatures(document, choice, context);
    if (context.used === undefined) {
        run.cache.trim(run.used);
    }
    const issues: Models.OCCT.DesignIssue[] = [];
    const before = run.rebinding.entries.length;
    const parts = cleanedUpOnError(() => buildParts(document, run, issues), () => releasePending(run.pending));
    run.rebinding.entries.slice(before).forEach(entry => issues.push({
        path: entry.path,
        message: entry.kind === "rebound"
            ? `its faces were lost, and it took faces ${entry.faces.join(", ")}, the most like its hint (score ${entry.score})`
            : `faces ${entry.faces.join(", ")} are the most like its hint (score ${entry.score}); ${entry.clear === true ? "a build with rebind \"report\" takes them" : "they do not stand clear of the others, so no build takes them"}`,
    }));
    const parameters = Object.fromEntries([...run.parameters].filter(([name]) => name !== "configuration"));
    const sketches = context.sketches === true ? cleanedUpOnError(() => builtSketches(document, run), () => {
        releasePending(run.pending);
        parts.forEach(part => release(part.shape));
    }) : undefined;
    const nets = run.nets === undefined ? undefined : inDocumentOrder(document, run.nets);
    const cages = run.cages === undefined ? undefined : namedCages(inDocumentOrder(document, run.cages), run);
    const waiting = new Set([...run.failed].filter(([key, reason]) => reason === "pending" && isBodyKey(key)).map(([key]) => nameInKey(key)));
    return [{
        parts,
        report,
        issues,
        ...(choice.configuration === undefined ? {} : { configuration: choice.configuration }),
        parameters,
        ...framingOf(document),
        ...(run.pending.length === 0 ? {} : { pending: run.pending }),
        ...(sketches === undefined ? {} : { sketches }),
        ...(nets === undefined ? {} : { nets }),
        ...(cages === undefined ? {} : { cages }),
    }, waiting];
}

function inDocumentOrder<T>(document: Models.OCCT.DesignPartDocument, listed: ReadonlyMap<string, T>): T[] {
    return document.features.flatMap(feature => {
        const entry = listed.get(feature.id);
        return entry === undefined ? [] : [structuredClone(entry)];
    });
}
