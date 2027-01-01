import type { BitbybitSettings, KernelFailureDetails, KernelFailureKind } from "@bitbybit-dev/base";
import { AnsweredObjects, KernelCallError, SettingsRelay } from "@bitbybit-dev/base";
import { Subject } from "rxjs";
import type { ManifoldInfo } from "./manifold-info";
import { ManifoldStateEnum } from "./manifold-state.enum";
import type { ManifoldWorkerMock } from "./manifold-worker-mock";

type WorkerResponse = "manifold-initialised" | "busy" | { uid: string, result?: unknown, error?: string, errorKind?: KernelFailureKind, code?: string, details?: KernelFailureDetails, stack?: string };
type WorkerEvent = { data: WorkerResponse };
type PendingCall = { promise?: Promise<unknown>, uid: string, functionName: string, call: number, resolve?: (value: unknown) => void, reject?: (reason?: unknown) => void };

/**
 * This is a manager of Manifold worker. Promisified API allows to deal with the worker in a more natural
 * way and because all those CAD algorithms are quite heavy this does make a lot of sense at this time.
 */
export class ManifoldWorkerManager {

    manifoldWorkerState$: Subject<ManifoldInfo> = new Subject();
    errorCallback!: (err: string) => void;
    private manifoldWorker!: Worker | ManifoldWorkerMock;
    /**
     * The manifolds and cross sections the answers of the worker named, for a caller that lets go of its own once it has
     * replaced them, as a live value does.
     * @beta Its members may change.
     */
    readonly answered = new AnsweredObjects("manifold-shape", ({ epoch, objects }) => this.genericCallToWorkerPromise("deleteUnsharedManifoldsOrCrossSections", { epoch, manifoldsOrCrossSections: objects }));
    private promisesMade: PendingCall[] = [];
    private readonly settingsRelay = new SettingsRelay((settings) => this.genericCallToWorkerPromise("setSettings", settings), (reason) => this.settingsRefused(reason));

    manifoldWorkerAlreadyInitialised(): boolean {
        return this.manifoldWorker ? true : false;
    }

    setManifoldWorker(worker: Worker | ManifoldWorkerMock): void {
        this.manifoldWorker = worker;
        this.answered.reset();
        this.manifoldWorker.onmessage = ({ data }: WorkerEvent) => {
            if (data === "manifold-initialised") {
                this.manifoldWorkerState$.next({
                    state: ManifoldStateEnum.initialised,
                });
            } else if (data === "busy") {
                this.manifoldWorkerState$.next({
                    state: ManifoldStateEnum.computing,
                });
            }
            else {
                const promise = this.promisesMade.find(made => made.uid === data.uid);
                if (data.error !== undefined) {
                    if (this.errorCallback) {
                        try {
                            this.errorCallback(data.error);
                        } catch (cbErr) {
                            console.error("Manifold errorCallback threw:", cbErr);
                        }
                    }
                    if (promise) {
                        promise.reject!(new KernelCallError(data.error, promise.functionName, data.errorKind ?? "kernel", data.stack, data.code, data.details));
                    }
                } else if (promise) {
                    this.answered.received(data.result, promise.call);
                    promise.resolve!(data.result);
                }
                this.promisesMade = this.promisesMade.filter(i => i.uid !== data.uid);

                if (this.promisesMade.length === 0) {
                    this.manifoldWorkerState$.next({
                        state: ManifoldStateEnum.loaded,
                    });
                } else {
                    this.manifoldWorkerState$.next({
                        state: ManifoldStateEnum.computing,
                    });
                }
            }
        };
        this.settingsRelay.workerSet();
    }

    cleanPromisesMade(): void {
        this.promisesMade = [];
    }

    /**
     * The one call across to the worker. `T` is what the worker answers with, and it arrives here by
     * inference from the API method that declares it; a call that declares nothing gets `unknown`
     * and has to say what it expects. Nothing can check the answer - it crossed a postMessage - so
     * the assertion below is where an untyped wire value becomes the caller's declared type, and a
     * wrong `T` is a wrong declaration rather than a cast that failed.
     *
     * Inputs that cannot cross to the worker - a function, an engine material, anything structured
     * clone refuses - reject the call at once with a `KernelCallError` of kind `input`, and the call
     * is not left outstanding.
     */
    genericCallToWorkerPromise<T = unknown>(functionName: string, inputs: unknown): Promise<T> {
        const uid = `call${Math.random()}${Date.now()}`;
        const obj: PendingCall = { uid, functionName, call: this.answered.sent() };
        const prom = new Promise((resolve, reject) => {
            obj.resolve = resolve;
            obj.reject = reject;
        });
        obj.promise = prom;
        this.promisesMade.push(obj);
        try {
            this.manifoldWorker.postMessage({
                action: {
                    functionName, inputs
                },
                uid,
            });
        } catch (error) {
            this.promisesMade = this.promisesMade.filter(i => i.uid !== uid);
            obj.reject!(new KernelCallError(`${functionName}: the inputs could not be sent to the worker${error instanceof Error ? `: ${error.message}` : ""}`, functionName, "input"));
            if (this.promisesMade.length === 0) {
                this.manifoldWorkerState$.next({
                    state: ManifoldStateEnum.loaded,
                });
            }
        }

        return prom as Promise<T>;
    }

    /**
     * Tells the worker a run is starting; await it before the run executes. The worker keeps its cache
     * from one run to the next, and drops all of it here once more than its threshold of 10,000 hashes
     * has been used - the only automatic bound on the kernel memory the cache holds.
     */
    startedTheRun(): Promise<void> {
        return this.genericCallToWorkerPromise("startedTheRun", {});
    }

    /**
     * Drops everything the worker has cached and frees the kernel memory it held. Every reference
     * handed out before stops resolving, so the objects a script still needs have to be made again.
     */
    cleanAllCache(): Promise<void> {
        return this.genericCallToWorkerPromise("cleanAllCache", {});
    }

    /**
     * Tells the worker the settings the calls made from here work by, such as the coordinate
     * system their numbers are in. Exactly the settings given are in force for every call made
     * after this one: the worker keeps them for every call, and keeps results made under
     * different settings apart. A setting left out goes back to the behaviour from before it
     * existed; a name that is no setting, or a value it does not take, rejects the call and changes
     * nothing. The call does not wait for the worker, which takes calls in the order they were made
     * and holds those made before its kernel is ready: given before a worker is set, the settings
     * are kept and sent when it is, and a worker set later, in place of another, is told them too.
     * A worker that refuses them all the same, one built before a setting existed, says so through
     * `errorCallback`, or on the console when none is set.
     * @param settings - The settings to work by; an empty object for none
     * @returns The settings now in force
     */
    setSettings(settings: BitbybitSettings): Promise<BitbybitSettings> {
        return this.settingsRelay.set(settings, this.manifoldWorkerAlreadyInitialised());
    }

    private settingsRefused(reason: unknown): void {
        if (!this.errorCallback) {
            console.error("Manifold refused the settings it was sent:", reason);
        }
    }

}
