import { Hono } from "hono";
import { BitbybitValidationError } from "@bitbybit-dev/cad-cloud-sdk";
import type { Env } from "./types";
import { createDragonCup, createDragonCupBatch, createInvalidCup, getTaskResult, runTranslateUnionFilletPipeline, runMapCylindersPipeline, runMapSpheresPipeline, runChoicePipeline, runFileInputPipeline, uploadFile } from "./bitbybit-client";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", async (c, next) => {
    if (!c.env.BITBYBIT_API_KEY) {
        return c.json({
            error: "BITBYBIT_API_KEY is not configured.",
            help: "You need a Bitbybit API key to use this service. Create an account on https://bitbybit.dev and purchase an API key plan at https://bitbybit.dev/auth/pick-plan?api-keys=true to get access to managed CAD cloud servers.",
        }, 503);
    }
    return next();
});

app.post("/api/generate", async (c) => {
    try {
        const result = await createDragonCup(c.env);
        return c.json(result);
    } catch (e: unknown) {
        if (e instanceof BitbybitValidationError) {
            return c.json({ error: e.message, validationErrors: e.errors }, 400);
        }
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

app.post("/api/generate-batch", async (c) => {
    try {
        const result = await createDragonCupBatch(c.env);
        return c.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

app.post("/api/validate-demo", async (c) => {
    try {
        await createInvalidCup(c.env);
        return c.json({ error: "Should not reach here" }, 500);
    } catch (e: unknown) {
        if (e instanceof BitbybitValidationError) {
            return c.json({
                caught: "BitbybitValidationError",
                message: e.message,
                errors: e.errors,
            }, 400);
        }
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

app.get("/api/task/:id", async (c) => {
    try {
        const taskId = c.req.param("id");
        const result = await getTaskResult(c.env, taskId);
        return c.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

app.post("/api/pipeline/translate-union-fillet", async (c) => {
    try {
        const result = await runTranslateUnionFilletPipeline(c.env);
        return c.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

app.post("/api/pipeline/map-cylinders", async (c) => {
    try {
        const result = await runMapCylindersPipeline(c.env);
        return c.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

app.post("/api/pipeline/map-spheres", async (c) => {
    try {
        const result = await runMapSpheresPipeline(c.env);
        return c.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

app.post("/api/pipeline/choice", async (c) => {
    try {
        const result = await runChoicePipeline(c.env);
        return c.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

app.post("/api/pipeline/file-input", async (c) => {
    try {
        const formData = await c.req.formData();
        const file = formData.get("file") as File | null;
        if (!file) return c.json({ error: "No file uploaded" }, 400);

        const buffer = await file.arrayBuffer();
        const fileId = await uploadFile(c.env, buffer, file.name);
        const result = await runFileInputPipeline(c.env, fileId);
        return c.json(result);
    } catch (e: unknown) {
        console.error("file-input error:", e);
        const message = e instanceof Error ? e.message : "Unknown error";
        return c.json({ error: message }, 500);
    }
});

const STORAGE_HOST_SUFFIXES = [".r2.cloudflarestorage.com", ".digitaloceanspaces.com", ".backblazeb2.com", ".wasabisys.com"];
const AMAZON_HOST_SUFFIX = ".amazonaws.com";
const AMAZON_S3_LABEL = /^s3(?:-|$)/;
const NOT_A_RESULT_URL = "url must be the https URL of a CAD Cloud result file";

function isStorageUrl(text: string): boolean {
    let url: URL;
    try {
        url = new URL(text);
    } catch {
        return false;
    }
    const host = url.hostname;
    const amazonS3 = host.endsWith(AMAZON_HOST_SUFFIX) && host.split(".").some((label) => AMAZON_S3_LABEL.test(label));
    const storageHost = amazonS3 || STORAGE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
    return url.protocol === "https:" && url.username === "" && url.password === "" && url.port === "" && storageHost;
}

app.get("/api/proxy-download", async (c) => {
    const url = c.req.query("url");
    if (!url || !isStorageUrl(url)) return c.json({ error: NOT_A_RESULT_URL }, 400);

    const response = await fetch(url, { redirect: "manual" });
    if (!response.ok) return c.json({ error: `Upstream error: ${response.status}` }, 502);

    const buffer = await response.arrayBuffer();

    return new Response(buffer, {
        status: 200,
        headers: {
            "Content-Type": "application/octet-stream",
            "X-Content-Type-Options": "nosniff",
        },
    });
});

export default app;
