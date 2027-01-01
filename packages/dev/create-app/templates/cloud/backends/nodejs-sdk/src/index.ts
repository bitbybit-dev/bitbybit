import express from "express";
import multer from "multer";
import { BitbybitValidationError } from "@bitbybit-dev/cad-cloud-sdk";
import { createDragonCup, createDragonCupBatch, createInvalidCup, getTaskResult, runTranslateUnionFilletPipeline, runMapCylindersPipeline, runMapSpheresPipeline, runChoicePipeline, runFileInputPipeline, uploadFile } from "./bitbybit-client.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const app = express();
app.use(express.json());

app.use("/api", (_req, res, next) => {
    if (!process.env["BITBYBIT_API_KEY"]) {
        res.status(503).json({
            error: "BITBYBIT_API_KEY is not configured.",
            help: "You need a Bitbybit API key to use this service. Create an account on https://bitbybit.dev and purchase an API key plan at https://bitbybit.dev/auth/pick-plan?api-keys=true to get access to managed CAD cloud servers.",
        });
        return;
    }
    next();
});

app.post("/api/generate", async (_req, res) => {
    try {
        const result = await createDragonCup();
        res.json(result);
    } catch (e: unknown) {
        if (e instanceof BitbybitValidationError) {
            res.status(400).json({ error: e.message, validationErrors: e.errors });
            return;
        }
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

app.post("/api/generate-batch", async (_req, res) => {
    try {
        const result = await createDragonCupBatch();
        res.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

app.post("/api/validate-demo", async (_req, res) => {
    try {
        await createInvalidCup();
        res.status(500).json({ error: "Should not reach here" });
    } catch (e: unknown) {
        if (e instanceof BitbybitValidationError) {
            res.status(400).json({
                caught: "BitbybitValidationError",
                message: e.message,
                errors: e.errors,
            });
            return;
        }
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

app.get("/api/task/:id", async (req, res) => {
    try {
        const taskId = req.params.id;
        const result = await getTaskResult(taskId);
        res.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

app.post("/api/pipeline/translate-union-fillet", async (_req, res) => {
    try {
        const result = await runTranslateUnionFilletPipeline();
        res.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

app.post("/api/pipeline/map-cylinders", async (_req, res) => {
    try {
        const result = await runMapCylindersPipeline();
        res.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

app.post("/api/pipeline/map-spheres", async (_req, res) => {
    try {
        const result = await runMapSpheresPipeline();
        res.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

app.post("/api/pipeline/choice", async (_req, res) => {
    try {
        const result = await runChoicePipeline();
        res.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

app.post("/api/pipeline/file-input", upload.single("file"), async (req, res) => {
    try {
        const file = req.file;
        if (!file) { res.status(400).json({ error: "No file uploaded" }); return; }

        const fileId = await uploadFile(file.buffer.buffer as ArrayBuffer, file.originalname);
        const result = await runFileInputPipeline(fileId);
        res.json(result);
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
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

app.get("/api/proxy-download", async (req, res) => {
    const url = req.query["url"];
    if (typeof url !== "string" || !isStorageUrl(url)) { res.status(400).json({ error: NOT_A_RESULT_URL }); return; }

    try {
        const response = await fetch(url, { redirect: "manual" });
        if (!response.ok || !response.body) {
            res.status(502).json({ error: `Upstream error: ${response.status}` });
            return;
        }
        res.setHeader("Content-Type", "application/octet-stream");
        res.setHeader("X-Content-Type-Options", "nosniff");
        const arrayBuffer = await response.arrayBuffer();
        res.send(Buffer.from(arrayBuffer));
    } catch {
        res.status(502).json({ error: "The file could not be fetched" });
    }
});

const PORT = parseInt(process.env["PORT"] ?? "3000", 10);
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
