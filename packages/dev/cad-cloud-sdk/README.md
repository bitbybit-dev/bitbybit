# @bitbybit-dev/cad-cloud-sdk

Type-safe TypeScript SDK for the [Bitbybit CAD Cloud API](https://learn.bitbybit.dev/api/cloud-api). Generate parametric 3D models, run CAD operations, convert STEP files, and manage async tasks - all with full intellisense.

> **Server-side only.** Never expose your API key in frontend code.

## Scaffold a full project

The fastest way to get started is with our CLI - it scaffolds a complete backend + React frontend with this SDK pre-configured:

```bash
npx @bitbybit-dev/create-app my-cloud-project --type cloud
```

Choose from 5 backend templates: Hono + SDK, Hono + REST, Node.js + SDK, Node.js + REST, or .NET + REST. Each includes ready-to-run examples with model generation, batch operations, and [CAD pipelines](https://learn.bitbybit.dev/api/sdk/typescript/pipelines).

## Install

```bash
npm install @bitbybit-dev/cad-cloud-sdk
```

## Quick start

```ts
import { BitbybitClient } from "@bitbybit-dev/cad-cloud-sdk";

const client = new BitbybitClient({
    apiKey: process.env.BITBYBIT_API_KEY!,
});

// Generate a dragon cup - polls automatically, returns all download URLs
const { downloads } = await client.models.run("dragon-cup", {
    params: { height: 10, radiusBottom: 5 },
    outputs: { formats: ["gltf"] },
});

// downloads: [{ format: "glb", downloadUrl, filename }, { format: "metadata", ... }]
const glb = downloads.find(d => d.format === "glb");
console.log("GLB download:", glb?.downloadUrl);
```

## What's included

| Endpoint | What it does |
|----------|-------------|
| `client.models` | Generate parametric 3D models (single + batch) |
| `client.cad` | Execute operations, pipelines, and compound tasks |
| `client.convert` | STEP → glTF conversion (simple + advanced) |
| `client.tasks` | Poll, list, cancel, retry, and download results |
| `client.files` | Upload and manage files for conversion |
| `client.request` | Everything else the API does: stress, vibration, optimisation, milling, lattices, unfolding, nesting, drawings |

All high-level methods (`models.run`, `cad.executeAndPoll`, `convert.stepToGltfAndPoll`) handle polling automatically and return all download URLs (including metadata) in a single `downloads` array.

With `client.request` you name the route; the types of what goes in and comes back are in the package. This finds how a part vibrates:

```ts
import { unwrap, type TaskCreatedResult, type VibrationBody } from "@bitbybit-dev/cad-cloud-sdk";

const body: VibrationBody = { stepFileId, held: [0], youngModulus: 210000, density: 7850 };
const { taskId } = await unwrap<TaskCreatedResult>(await client.request("POST", "/api/v1/cad/pro/analysis/vibration", body));
const { downloads } = await client.tasks.pollAndDownload(taskId);
```

## Error handling

```ts
import { BitbybitApiError } from "@bitbybit-dev/cad-cloud-sdk";

try {
    await client.models.run("dragon-cup", { outputs: { formats: ["gltf"] } });
} catch (err) {
    if (err instanceof BitbybitApiError) {
        console.error(err.code, err.message, err.statusCode);
    }
}
```

## Documentation

Full guides with examples for every endpoint:

- **[SDK Overview](https://learn.bitbybit.dev/api/sdk/typescript/intro)** - setup, polling, error handling, type imports
- **[Models](https://learn.bitbybit.dev/api/sdk/typescript/models)** - parametric model generation and batch runs
- **[CAD Operations](https://learn.bitbybit.dev/api/sdk/typescript/cad-operations)** - execute, pipeline, compound
- **[Conversion](https://learn.bitbybit.dev/api/sdk/typescript/conversion)** - STEP → glTF with simple and advanced options
- **[Tasks](https://learn.bitbybit.dev/api/sdk/typescript/tasks)** - task lifecycle management
- **[Files](https://learn.bitbybit.dev/api/sdk/typescript/files)** - file upload and management
- **[API Reference](https://learn.bitbybit.dev/api/openapi-docs/bitbybit-cad-cloud-api)** - full OpenAPI endpoint reference

## Use It With an AI Agent

Two MCP servers put this API in front of an AI coding agent, and they answer different questions.

The free **[Bitbybit CAD MCP](https://learn.bitbybit.dev/learn/using-ai-with-bitbybit/mcp/bitbybit-mcp)** documents the geometry API: every operation you can name in a pipeline, with its parameters, defaults, return type and examples, for the exact version you use. Connect it while the agent writes SDK calls, so it stops inventing operation names:

```bash
claude mcp add --transport http bitbybit https://mcp.bitbybit.dev/mcp
```

The **[Bitbybit CAD Cloud MCP](https://learn.bitbybit.dev/learn/using-ai-with-bitbybit/mcp/cad-cloud-mcp)** takes your API key and runs the same work this SDK runs - operations, pipelines, models, STEP to glTF conversions - straight from the conversation, returning the results as download links:

```bash
claude mcp add --transport http bitbybit-cloud https://api.bitbybit.dev/mcp --header "X-API-Key: <your key>"
```

Every execution is metered on the key's plan exactly as an SDK call would be, and the key's scopes decide which tools the agent even sees. Cursor, VS Code, claude.ai and ChatGPT connect to both - [every configuration is here](https://learn.bitbybit.dev/learn/using-ai-with-bitbybit/mcp/cad-cloud-mcp), and the [AI section of the documentation](https://learn.bitbybit.dev/learn/using-ai-with-bitbybit/intro) explains when each server is the right one.

## Working examples

- [Node.js + SDK](https://github.com/bitbybit-dev/bitbybit/tree/master/examples/api/nodejs-sdk) - Express server with Three.js frontend
- [Hono + SDK](https://github.com/bitbybit-dev/bitbybit/tree/master/examples/api/hono-sdk) - Cloudflare Workers with Three.js frontend

## Requirements

- Node.js 18+ (or any runtime with native `fetch`)
- A Bitbybit API key - get one at [bitbybit.dev/auth/pick-plan](https://bitbybit.dev/auth/pick-plan)

This package is part of the [Bitbybit monorepo](https://github.com/bitbybit-dev/bitbybit).

## License

MIT
