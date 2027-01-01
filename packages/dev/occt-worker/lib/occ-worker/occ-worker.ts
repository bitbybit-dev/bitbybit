import type { BitbybitOcctModule, Handle_TDocStd_Document } from "@bitbybit-dev/occt/bitbybit-dev-occt/bitbybit-dev-occt";
import { OccHelper, OCCTService, occtDtoRegistry, occtDtoRules, readKernelException } from "@bitbybit-dev/occt";
import type { BitbybitSettings } from "@bitbybit-dev/base";
import { InputError, describeKernelFailure, isRecord, prepareKernelCall, setKernelStepSink, settingsCacheKey } from "@bitbybit-dev/base";
import { CacheHelper } from "./cache-helper";
import type { DocumentChange } from "./cache-helper";
import type { DocumentReferences } from "./constants";
import { WorkerMessages, NON_CACHEABLE_FUNCTIONS, DOCUMENT_CHANGING_FUNCTIONS, DOCUMENT_REFERENCES, isDocumentReference } from "./constants";
import type { DocumentKernel, VersionRecipe } from "./document-versions";
import { ShapeResolver, ResultSerializer, FunctionPathResolver } from "./shape-resolver";
import type { CommandContext, PostMessage } from "./command-handlers";
import { getCommandHandler } from "./command-handlers";
import { releaseMadeObjects } from "./kernel-objects";
import type { KernelPmiItems } from "./kernel-object-types";

let kernel: BitbybitOcctModule;
let openCascade: OCCTService;
let occHelper: OccHelper;
let cacheHelper: CacheHelper;
let shapeResolver: ShapeResolver;
let resultSerializer: ResultSerializer;
let functionPathResolver: FunctionPathResolver;

const STOP_REQUEST_WORD = 0;
const PROGRESS_WORD_COUNT = 3;
const STEP_WORD_COUNT = 2;
const STEPS_DONE_WORD = 0;
const STEPS_TOTAL_WORD = 1;

let restartKernel: (() => unknown) | undefined;
let kernelGeneration = 0;
let restarting: Promise<void> | undefined;
let lostKernel: string | undefined;
let meshRetention = 0;
let settings: BitbybitSettings = {};
let progressWords: Int32Array | undefined;
let stepWords: Int32Array | undefined;

type Held = { call: DataInput; postMessage: PostMessage };

type ControlledModule = BitbybitOcctModule & { bitbybitControl?: Int32Array };

let held: Held[] | undefined = [];

function progressWordsOf(occ: BitbybitOcctModule): Int32Array | undefined {
    const control = (occ as Partial<BitbybitOcctModule>).ProgressControl;
    if (typeof SharedArrayBuffer === "undefined" || control === undefined) {
        return undefined;
    }
    const kernelWords = control();
    if (kernelWords.buffer instanceof SharedArrayBuffer) {
        return kernelWords;
    }
    const hostWords = new Int32Array(new SharedArrayBuffer(PROGRESS_WORD_COUNT * Int32Array.BYTES_PER_ELEMENT));
    (occ as ControlledModule).bitbybitControl = hostWords;
    return hostWords;
}

function stopRequested(): boolean {
    return progressWords !== undefined && Atomics.load(progressWords, STOP_REQUEST_WORD) !== 0;
}

class CallStopped extends Error { }

const pendingDependencies: Record<string, unknown> = {};

/**
 * The method to call and its inputs.
 */
export type DataAction = {
    /**
     * The dotted path of the method, such as `shapes.solid.createBox`.
     */
    functionName: string;
    /**
     * The method's inputs.
     */
    inputs: Record<string, unknown>;
};

/**
 * Input structure for worker messages.
 */
export type DataInput = {
    /**
     * Action data containing the function to call and its inputs.
     * The inputs are hashed for caching purposes.
     */
    action: DataAction;

    /**
     * Unique identifier used to match responses with their corresponding requests.
     */
    uid: string;

    /**
     * How the call reads a reference to an assembly document (`DocumentReferences`); `latest` when
     * left out, as from a manager that predates it.
     */
    documentReferences?: DocumentReferences | undefined;
};

const tellPlugins = (given: BitbybitSettings): void => {
    const plugins = openCascade.plugins;
    if (plugins !== undefined && "settings" in plugins) {
        plugins["settings"] = given;
    }
};

/**
 * Initializes the OpenCascade worker with the given module and plugins.
 *
 * A WebAssembly trap in the kernel (an out-of-bounds access, a stack overflow) leaves its memory in
 * an unknown state, so the worker answers that call as a `crash` and never runs the crashed kernel
 * again. Pass `restart` to have the worker start over: it is called once per crash and must end by
 * calling `initializationComplete` again with a new module and new plugins, and calls wait until it
 * has. Without it, every later call is refused. Calls that arrive before the first kernel is given
 * wait for it, and are answered in the order they came.
 *
 * @param occ - The BitbybitOcctModule instance
 * @param plugins - Optional plugins to add to the OpenCascade service (e.g., AdvancedOCCT)
 * @param doNotPost - If true, skip posting the initialization message (used for testing)
 * @param restart - Optional: starts a new kernel after a crash, as the worker's own start-up does
 * @returns The CacheHelper instance for testing purposes
 */

export const initializationComplete = (
    occ: BitbybitOcctModule,
    plugins: any,
    doNotPost?: boolean,
    restart?: () => unknown
): CacheHelper => {
    kernel = occ;
    if (restarting === undefined) {
        meshRetention = 0;
        settings = {};
    } else if (meshRetention > 0) {
        occ.SetMeshRetention(meshRetention);
    }
    kernelGeneration++;
    lostKernel = undefined;
    restartKernel = restart;
    cacheHelper = new CacheHelper();
    cacheHelper.useDocumentKernel(documentKernel);

    occHelper = new OccHelper(occ);
    occHelper.base.settings = settings;
    openCascade = new OCCTService(occ, occHelper);

    shapeResolver = new ShapeResolver(cacheHelper);
    resultSerializer = new ResultSerializer(cacheHelper);
    functionPathResolver = new FunctionPathResolver();

    if (plugins) {
        openCascade.plugins = plugins;
        Object.entries(pendingDependencies).forEach(([key, value]) => {
            plugins.dependencies[key] = value;
        });
        tellPlugins(settings);
    }

    progressWords = progressWordsOf(occ);
    stepWords = progressWords === undefined ? undefined : stepWords ?? new Int32Array(new SharedArrayBuffer(STEP_WORD_COUNT * Int32Array.BYTES_PER_ELEMENT));
    const steps = stepWords;
    if (steps !== undefined) {
        setKernelStepSink(({ done, total }) => {
            Atomics.store(steps, STEPS_TOTAL_WORD, total);
            Atomics.store(steps, STEPS_DONE_WORD, done);
        });
    } else {
        setKernelStepSink(doNotPost ? undefined : ({ done, total }) => { postMessage({ steps: { done, total } }); });
    }
    if (!doNotPost && progressWords !== undefined) {
        postMessage({ progressWords, stepWords });
    }
    if (!doNotPost && restarting === undefined) {
        postMessage(WorkerMessages.INITIALIZED);
    }
    const waiting = held ?? [];
    held = undefined;
    waiting.forEach(({ call, postMessage: answer }) => onMessageInput(call, answer));

    return cacheHelper;
};

function createCommandContext(documentReferences: DocumentReferences): CommandContext {
    return {
        documentReferences,
        openCascade,
        meshing: occHelper.meshingService,
        kernel,
        setMeshRetention: (triangles: number) => {
            kernel.SetMeshRetention(triangles);
            meshRetention = triangles;
        },
        setSettings: (given: BitbybitSettings) => {
            settings = given;
            occHelper.base.settings = given;
            tellPlugins(given);
        },
        cacheHelper,
        shapeResolver,
        addPendingDependency: (key: string, value: unknown) => {
            pendingDependencies[key] = value;
        },
    };
}

const unreportableFailure = (functionName: unknown): string => typeof functionName === "string" && functionName !== ""
    ? `OCCT '${functionName}' failed, and the failure could not be reported.`
    : "OCCT computation failed, and the failure could not be reported.";

function readOrTrapped(thrown: unknown): unknown {
    try {
        return readKernelException(kernel, thrown);
    } catch (trap) {
        return trap;
    }
}

function afterCrash(crash: string): string {
    const restart = restartKernel;
    if (restart === undefined) {
        lostKernel = crash;
        return " Every shape made before it is gone; create a new worker to continue, or give initializationComplete a restart function.";
    }
    const generation = kernelGeneration;
    restarting = Promise.resolve()
        .then(restart)
        .then(
            () => {
                if (kernelGeneration === generation) {
                    lostKernel = crash;
                }
            },
            () => {
                lostKernel = crash;
            }
        )
        .finally(() => {
            restarting = undefined;
        });
    return " The kernel is restarting, and every shape made before it is gone.";
}

function postHandedOver(message: Parameters<PostMessage>[0], transfer: ArrayBuffer[], postMessage: PostMessage): void {
    try {
        postMessage(message, { transfer });
    } catch {
        postMessage(message);
    }
}

const WEBASSEMBLY_TRAP = "RuntimeError";

const documentReferencesOf = (given: unknown): DocumentReferences => {
    if (given === undefined) {
        return "latest";
    }
    const known = DOCUMENT_REFERENCES.find(references => references === given);
    if (known === undefined) {
        throw new InputError(`\`documentReferences\` is ${JSON.stringify(given)}; it is ${DOCUMENT_REFERENCES.join(" or ")}, or left out for latest.`, "documentReferences");
    }
    return known;
};

function documentChangedBy(functionName: string, inputs: unknown): DocumentChange | undefined {
    const property = DOCUMENT_CHANGING_FUNCTIONS.get(functionName);
    const document = property !== undefined && isRecord(inputs) ? inputs[property] : undefined;
    return property !== undefined && isDocumentReference(document) ? { property, document } : undefined;
}

function computedBy(functionName: string, resolvedInputs: unknown): unknown {
    const computed = functionPathResolver.callFunction(openCascade, functionName, resolvedInputs);
    if (stopRequested()) {
        releaseMadeObjects(computed, resolvedInputs);
        throw new CallStopped();
    }
    return computed;
}

function changedBy(functionName: string, inputs: Record<string, unknown>, property: string, document: Handle_TDocStd_Document): unknown {
    const others = Object.fromEntries(Object.entries(inputs).filter(([key]) => key !== property));
    return computedBy(functionName, { ...shapeResolver.resolveShapeReferences(others), [property]: document });
}

function underSettings<T>(given: BitbybitSettings, run: () => T): T {
    const before = settings;
    if (JSON.stringify(given) === JSON.stringify(before)) {
        return run();
    }
    occHelper.base.settings = given;
    tellPlugins(given);
    try {
        return run();
    } finally {
        occHelper.base.settings = before;
        tellPlugins(before);
    }
}

function labelsOf(document: Handle_TDocStd_Document): number {
    const pmi = JSON.parse(kernel.DocumentPmiJson(document)) as KernelPmiItems;
    const pmiLabels = pmi.dimensions.length + pmi.tolerances.length + pmi.datums.length;
    return openCascade.assembly.query.getDocumentParts({ document })
        .reduce((labels, part) => labels + 1 + part.instanceCount, pmiLabels);
}

const documentKernel: DocumentKernel = {
    copy: (document: Handle_TDocStd_Document): Handle_TDocStd_Document => kernel.CopyDocument(document),
    replay: (recipe: VersionRecipe, document: Handle_TDocStd_Document): unknown => underSettings(recipe.settings, () => changedBy(recipe.functionName, recipe.inputs, recipe.property, document)),
    weigh: labelsOf,
};

function executeStandardFunction(
    action: DataInput["action"],
    references: DocumentReferences,
    carried: Set<string | number>
): unknown {
    const call = prepareKernelCall("OCCT", occtDtoRegistry, action.functionName, action.inputs, occtDtoRules);
    const inputs = cacheHelper.documents.atVersionsRead(call.inputs as Record<string, unknown>, references);
    const change = documentChangedBy(action.functionName, inputs);

    const res = change === undefined
        ? cacheHelper.cacheOp({ functionName: action.functionName, inputs, settings: settingsCacheKey(settings) }, () => {
            call.reportIssues();
            return computedBy(action.functionName, shapeResolver.resolveShapeReferences(inputs));
        })
        : cacheHelper.changeOp({ functionName: action.functionName, inputs, settings: settingsCacheKey(settings) }, change, references, document => {
            call.reportIssues();
            return changedBy(action.functionName, inputs, change.property, document);
        });

    return resultSerializer.serializeResult(res, carried);
}

/**
 * Main message handler for the OCCT worker.
 * 
 * Processes incoming messages from the main thread, executes the requested
 * OCCT operations, and sends results back.
 * 
 * @param d - The data input containing the action to perform
 * @param postMessage - Function to send messages back to the main thread
 */
export const onMessageInput = (
    d: DataInput,
    postMessage: PostMessage
): void => {
    if (held !== undefined) {
        held.push({ call: d, postMessage });
        return;
    }
    if (restarting !== undefined) {
        void restarting.then(() => onMessageInput(d, postMessage));
        return;
    }
    if (lostKernel !== undefined) {
        postMessage({ uid: d?.uid, result: undefined, error: `OCCT cannot run '${d?.action?.functionName ?? ""}': the kernel crashed earlier and was not restarted (${lostKernel}).`, errorKind: "crash" });
        return;
    }
    postMessage(WorkerMessages.BUSY);
    (kernel as Partial<BitbybitOcctModule> | undefined)?.ProgressBeginCall?.();
    if (stepWords !== undefined) {
        Atomics.store(stepWords, STEPS_DONE_WORD, 0);
        Atomics.store(stepWords, STEPS_TOTAL_WORD, 0);
    }

    let result: unknown;
    let transfer: ArrayBuffer[] | undefined;
    let started = "";
    const carried = new Set<string | number>();
    const calledOn = cacheHelper;
    calledOn.documents.beginCall();

    try {
        if (typeof d.action?.functionName !== "string" || d.action.functionName === "") {
            throw new InputError("An OCCT call must name the method it calls, such as shapes.solid.createBox");
        }
        const { functionName, inputs } = d.action;
        started = functionName;
        const references = documentReferencesOf(d.documentReferences);

        const commandHandler = getCommandHandler(functionName);

        if (commandHandler) {
            const commandResult = commandHandler(inputs, createCommandContext(references));
            result = commandResult.result;
            transfer = commandResult.transfer;
        } else if (!NON_CACHEABLE_FUNCTIONS.has(functionName)) {
            result = executeStandardFunction(d.action, references, carried);
        }

        if (stopRequested()) {
            throw new CallStopped();
        }
        if (transfer !== undefined && transfer.length > 0) {
            postHandedOver({ uid: d.uid, result }, transfer, postMessage);
        } else {
            postMessage({ uid: d.uid, result });
        }
        cacheHelper.answers.count(carried);
        cacheHelper.documents.settleCall();
    } catch (e) {
        if (!(e instanceof Error && e.name === WEBASSEMBLY_TRAP)) {
            calledOn.documents.abandonCall();
        }
        const cancelled = (): void => postMessage({ uid: d.uid, result: undefined, error: `OCCT '${started}' was cancelled before it finished; nothing it made was kept.`, errorKind: "cancelled" });
        if (e instanceof CallStopped) {
            cancelled();
            return;
        }
        try {
            const read = readOrTrapped(e);
            const failure = describeKernelFailure("OCCT", d.action?.functionName ?? "", d.action?.inputs, read);
            if (failure.kind !== "crash" && started !== "" && stopRequested()) {
                cancelled();
                return;
            }
            const next = read instanceof Error && failure.kind === "crash" ? afterCrash(read.message) : "";
            postMessage({
                uid: d.uid,
                result: undefined,
                error: `${failure.message}${next}`,
                errorKind: failure.kind,
                code: failure.code,
                details: failure.details,
                stack: failure.stack,
            });
        } catch {
            postMessage({ uid: d?.uid, result: undefined, error: unreportableFailure(d?.action?.functionName), errorKind: "kernel" });
        }
    }
};
