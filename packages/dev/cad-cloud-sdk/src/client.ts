import { ModelsEndpoint } from "./endpoints/models.js";
import { TasksEndpoint } from "./endpoints/tasks.js";
import { CadEndpoint } from "./endpoints/cad.js";
import { ConvertEndpoint } from "./endpoints/convert.js";
import { FilesEndpoint } from "./endpoints/files.js";
import { validateRequestBody, getEndpointSchema } from "./validation/index.js";
import type { HealthResponse } from "./types/index.js";

const DEFAULT_BASE_URL = "https://api.bitbybit.dev";

export interface BitbybitClientOptions {
    /** Your Bitbybit API key (starts with `bb_`). Give this or `accessToken`, not both. */
    apiKey?: string;
    /**
     * Gives the short-lived access token to send instead of an API key. It is asked before every
     * request, so return the token you hold until it is about to expire, then a fresh one.
     * Used by the editors on bitbybit.dev; in your own app, use `apiKey`.
     */
    accessToken?: () => string | Promise<string>;
    /**
     * Base URL of the Bitbybit API.
     * @default "https://api.bitbybit.dev"
     */
    baseUrl?: string;
    /**
     * Validate request bodies against JSON Schema before sending.
     * Catches parameter errors early with clear messages.
     * @default true
     */
    validate?: boolean;
}

/**
 * Type-safe client for the Bitbybit CAD Cloud API.
 *
 * **Keep an API key on your server**: never put it in frontend code.
 *
 * @example
 * ```ts
 * import { BitbybitClient } from "@bitbybit-dev/cad-cloud-sdk";
 *
 * const client = new BitbybitClient({ apiKey: process.env.BITBYBIT_API_KEY! });
 *
 * // Generate a dragon cup and get a GLB download URL
 * const { downloads } = await client.models.run("dragon-cup", {
 *     params: { height: 10, radiusBottom: 5 },
 *     outputs: { formats: ["gltf"] },
 * });
 * const glb = downloads.find((file) => file.format === "glb");
 * ```
 */
export class BitbybitClient {
    /** Parametric model generation. */
    readonly models: ModelsEndpoint;

    /** Task status, polling, and result retrieval. */
    readonly tasks: TasksEndpoint;

    /** Raw CAD operations (execute, pipeline, compound). */
    readonly cad: CadEndpoint;

    /** STEP → glTF conversion. */
    readonly convert: ConvertEndpoint;

    /** File upload and management. */
    readonly files: FilesEndpoint;

    private readonly baseUrl: string;
    private readonly credential: () => Promise<Record<string, string>>;
    private readonly validate: boolean;

    constructor(opts: BitbybitClientOptions) {
        this.credential = credentialOf(opts);
        this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
        this.validate = opts.validate !== false;

        const fetcher = this.request.bind(this);
        this.models = new ModelsEndpoint(fetcher);
        this.tasks = new TasksEndpoint(fetcher);
        this.cad = new CadEndpoint(fetcher);
        this.convert = new ConvertEndpoint(fetcher);
        this.files = new FilesEndpoint(fetcher);
    }

    /** Check that the API is up, and the release it runs. */
    async health(): Promise<HealthResponse> {
        const res = await fetch(`${this.baseUrl}/health`);
        return res.json() as Promise<HealthResponse>;
    }

    /**
     * Low-level request method used by all endpoints.
     * Can also be used directly for custom / future endpoints.
     * `headers` are sent beside the client's own, which they do not replace.
     */
    async request(method: string, path: string, body?: unknown, headers?: Readonly<Record<string, string>>): Promise<Response> {
        if (this.validate && body != null && method !== "GET") {
            const endpointKey = pathToEndpointKey(path);
            if (endpointKey) {
                const schemaName = getEndpointSchema(endpointKey);
                if (schemaName) {
                    validateRequestBody(schemaName, body);
                }
            }
        }

        const url = `${this.baseUrl}${path}`;
        const own = await this.credential();

        let serializedBody: string | undefined;
        if (body != null) {
            own["Content-Type"] = "application/json";
            serializedBody = JSON.stringify(body);
        }

        const init: RequestInit = { method, headers: { ...without(headers, own), ...own } };
        if (serializedBody !== undefined) {
            init.body = serializedBody;
        }

        const res = await fetch(url, init);

        return res;
    }
}

function without(headers: Readonly<Record<string, string>> | undefined, own: Readonly<Record<string, string>>): Record<string, string> {
    const taken = new Set(Object.keys(own).map((name) => name.toLowerCase()));
    return Object.fromEntries(Object.entries(headers ?? {}).filter(([name]) => !taken.has(name.toLowerCase())));
}

function credentialOf({ apiKey, accessToken }: BitbybitClientOptions): () => Promise<Record<string, string>> {
    if (accessToken !== undefined) {
        if (apiKey !== undefined) {
            throw new Error("BitbybitClient takes an apiKey or an accessToken, not both");
        }
        return async () => {
            const token = await accessToken();
            if (!token) {
                throw new Error("BitbybitClient was given an empty accessToken");
            }
            return { authorization: `Bearer ${token}` };
        };
    }
    if (!apiKey) {
        throw new Error("BitbybitClient requires an apiKey or an accessToken");
    }
    return () => Promise.resolve({ "x-api-key": apiKey });
}

const STATIC_PATH_MAP: Record<string, string> = {
    "/api/v1/cad/execute": "cad.execute",
    "/api/v1/cad/pipeline": "cad.pipeline",
    "/api/v1/cad/compound": "cad.compound",
    "/api/v1/models/definitions": "models.definitions",
    "/api/v1/convert/step-to-gltf": "convert.stepToGltf",
    "/api/v1/convert/step-to-gltf-advanced": "convert.stepToGltfAdvanced",
    "/api/v1/files/upload": "files.upload",
};

const MODEL_PATH_RE = /^\/api\/v1\/models\/([a-z][a-z0-9-]*)$/;
const MODEL_BATCH_PATH_RE = /^\/api\/v1\/models\/([a-z][a-z0-9-]*)\/batch$/;

function pathToEndpointKey(path: string): string | undefined {
    const staticKey = STATIC_PATH_MAP[path];
    if (staticKey) {
        return staticKey;
    }

    const batchMatch = MODEL_BATCH_PATH_RE.exec(path);
    if (batchMatch) {
        return "models.batchSubmit";
    }

    const modelMatch = MODEL_PATH_RE.exec(path);
    if (modelMatch) {
        const slug = modelMatch[1];
        const perModel = `models.submit.${slug}`;
        if (getEndpointSchema(perModel)) {
            return perModel;
        }
        return "models.submit";
    }

    return undefined;
}
