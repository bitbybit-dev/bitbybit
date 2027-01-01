import type { ObjectDefinition } from "./cache-helper";
import { CacheHelper } from "./cache-helper";
import { ManifoldService, manifoldDtoRegistry } from "@bitbybit-dev/manifold";
import type { BitbybitSettings, CacheEpoch } from "@bitbybit-dev/base";
import { InputError, callByPath, checkedSettings, describeKernelFailure, isRecord, prepareKernelCall, referencesIn, rehydrateReferences, settingsCacheKey } from "@bitbybit-dev/base";

const CACHE_THRESHOLD = 10000;


let manifold: ManifoldService;
let cacheHelper: CacheHelper;
let settings: BitbybitSettings = {};

type Held = { call: DataInput; postMessage: (message: unknown) => void };

let held: Held[] | undefined = [];

export const initializationComplete = (mnf: any, _plugins?: unknown, doNotPost?: boolean): void => {
    cacheHelper = new CacheHelper();
    manifold = new ManifoldService(mnf);
    settings = {};
    if (!doNotPost) {
        postMessage("manifold-initialised");
    }
    const waiting = held ?? [];
    held = undefined;
    waiting.forEach(({ call, postMessage: answer }) => onMessageInput(call, answer));
};

/**
 * The method to call and its inputs.
 */
export type DataAction = {
    /**
     * The dotted path of the method, such as `manifold.shapes.cube`.
     */
    functionName: string;
    /**
     * The method's inputs.
     */
    inputs: any;
};

export type DataInput = {
    /**
     * Action data is used for caching as a hashed number.
     */
    action: DataAction;
    uid: string;
};

type MaybeReference = { type?: unknown; hash?: unknown };

type HashedManifold = { hash: string | number };

const MANIFOLD_REFERENCE = "manifold-shape";

const WORKER_COMMANDS = new Set([
    "deleteManifoldOrCrossSection", "deleteManifoldsOrCrossSections", "deleteUnsharedManifoldsOrCrossSections",
    "manifoldToMeshPointer", "startedTheRun", "cleanAllCache", "addManifoldPluginDependency", "setSettings",
]);

const manifoldHash = (value: object): string | number | undefined => {
    const candidate = value as MaybeReference;
    return candidate.type === MANIFOLD_REFERENCE && (typeof candidate.hash === "string" || typeof candidate.hash === "number") ? candidate.hash : undefined;
};

const lookupManifold = (hash: string | number): unknown => {
    const cached = cacheHelper.checkCache(hash);
    if (!cached) {
        throw new Error(`Manifold with hash ${hash} not found in cache. The cache may have been cleaned. Please regenerate the manifold.`);
    }
    return cached;
};

type Hashed = { hash: string | number };
type MaybeObjectDefinition = { compound?: unknown; data?: unknown; manifolds?: unknown[] };

const isObjectDefinition = (value: unknown): value is ObjectDefinition<unknown, Hashed> => {
    const candidate = value as MaybeObjectDefinition | null;
    return !!candidate && !!candidate.compound && !!candidate.data && Array.isArray(candidate.manifolds) && candidate.manifolds.length > 0;
};

const serializeResult = (res: unknown): unknown => {
    if (!cacheHelper.isManifoldObject(res)) {
        if (isObjectDefinition(res)) {
            return {
                ...res,
                manifolds: res.manifolds!.map(s => ({ id: s.id, manifold: { hash: s.manifold.hash, type: MANIFOLD_REFERENCE } })),
                compound: { hash: res.compound!.hash, type: MANIFOLD_REFERENCE },
            };
        }
        return res;
    }
    if (Array.isArray(res)) {
        return res.map((r: Hashed) => ({ hash: r.hash, type: MANIFOLD_REFERENCE }));
    }
    return { hash: (res as Hashed).hash, type: MANIFOLD_REFERENCE };
};

const deleteUnshared = (inputs: Record<string, unknown>): CacheEpoch => {
    const { manifoldsOrCrossSections, epoch } = inputs;
    if (!Array.isArray(manifoldsOrCrossSections)) {
        throw new InputError("`manifoldsOrCrossSections` is not a list of objects, each with the answers that carried it.", "manifoldsOrCrossSections");
    }
    if (epoch !== undefined && typeof epoch !== "number") {
        throw new InputError("`epoch` is not a number: it is the epoch an earlier answer of deleteUnsharedManifoldsOrCrossSections named.", "epoch");
    }
    if (epoch === cacheHelper.answers.epoch) {
        manifoldsOrCrossSections.filter(isRecord).forEach(object => {
            const hash = manifoldHash(object);
            if (hash !== undefined && cacheHelper.answers.of(hash) === object["answers"]) {
                cacheHelper.cleanCacheForHash(hash);
            }
        });
    }
    return { epoch: cacheHelper.answers.epoch };
};

const unreportableFailure = (functionName: unknown): string => typeof functionName === "string" && functionName !== ""
    ? `Manifold '${functionName}' failed, and the failure could not be reported.`
    : "Manifold computation failed, and the failure could not be reported.";

const executeStandardFunction = (action: DataAction): unknown => {
    const call = prepareKernelCall("Manifold", manifoldDtoRegistry, action.functionName, action.inputs);
    return serializeResult(cacheHelper.cacheOp({ functionName: action.functionName, inputs: call.inputs, settings: settingsCacheKey(settings) }, () => {
        call.reportIssues();
        return callByPath(manifold, action.functionName, rehydrateReferences(call.inputs, manifoldHash, lookupManifold));
    }));
};

export const onMessageInput = (d: DataInput, postMessage: (message: unknown) => void): void => {
    if (held !== undefined) {
        held.push({ call: d, postMessage });
        return;
    }
    postMessage("busy");

    let result;
    try {
        if (typeof d.action?.functionName !== "string" || d.action.functionName === "") {
            throw new InputError("A Manifold call must name the method it calls, such as manifold.shapes.cube");
        }
        if (!WORKER_COMMANDS.has(d.action.functionName)) {
            result = executeStandardFunction(d.action);
        }
        if (d.action.functionName === "setSettings") {
            settings = checkedSettings(d.action.inputs);
            manifold.settings = settings;
            result = { ...settings };
        }
        if (d.action.functionName === "addManifoldPluginDependency") {
            if (manifold && manifold.plugins) {
                Object.keys(d.action.inputs).forEach(c => {
                    manifold.plugins.dependencies[c] = d.action.inputs[c];
                });
            }
        }
        if (d.action.functionName === "manifoldToMeshPointer") {
            const mesh = manifold.manifold.manifoldToMesh({ ...d.action.inputs, manifold: lookupManifold(d.action.inputs.manifold.hash) });
            const hash = cacheHelper.computeHash(d.action);
            cacheHelper.addToCache(hash, mesh);
            result = { hash, type: MANIFOLD_REFERENCE };
        }
        if (d.action.functionName === "deleteManifoldOrCrossSection") {
            cacheHelper.cleanCacheForHash(d.action.inputs.manifoldOrCrossSection.hash);
            result = {};
        }
        if (d.action.functionName === "deleteManifoldsOrCrossSections") {
            d.action.inputs.manifoldsOrCrossSections.forEach((manifold: HashedManifold) => cacheHelper.cleanCacheForHash(manifold.hash));
            result = {};
        }
        if (d.action.functionName === "deleteUnsharedManifoldsOrCrossSections") {
            result = deleteUnshared(d.action.inputs);
        }
        if (d.action.functionName === "startedTheRun") {
            if (cacheHelper && Object.keys(cacheHelper.usedHashes).length > CACHE_THRESHOLD) {
                cacheHelper.cleanAllCache();
            }
            result = {};
        }

        if (d.action.functionName === "cleanAllCache") {
            cacheHelper.cleanAllCache();
            result = {};
        }

        cacheHelper.answers.count(referencesIn(result, MANIFOLD_REFERENCE).map(reference => reference.hash));
        postMessage({
            uid: d.uid,
            result
        });
    } catch (e) {
        try {
            const failure = describeKernelFailure("Manifold", d?.action?.functionName ?? "", d?.action?.inputs, e);
            postMessage({
                uid: d.uid,
                result: undefined,
                error: failure.message,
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