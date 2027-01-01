import type { Tier } from "./index-types.js";

export const TOOL_NAMES = ["search_api", "describe", "list_namespace", "get_examples", "get_guide", "search", "fetch"] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

export const TIER_MEANING: Readonly<Record<Tier, string>> = {
    oss: "in the @bitbybit-dev npm packages, MIT licensed, runs wherever WebAssembly or Node runs",
    "platform-pro": "only when scripting inside bitbybit.dev; not in any npm package",
    "cloud-pro": "only on Bitbybit CAD Cloud: through its REST API with an API key, or in a script inside bitbybit.dev on a Silver or Gold plan",
};

interface ToolTexts {
    title: string;
    description: string;
}

export const DESCRIPTIONS: Readonly<Record<ToolName, ToolTexts>> = {
    search_api: {
        title: "Search the Bitbybit API",
        description:
            "Find Bitbybit API members (methods, namespaces, cloud operations) by keywords, for example \"box solid\" or \"fillet edges\". " +
            "Returns dotted paths with a one-line summary, the tier (oss on npm, platform-pro only at bitbybit.dev, cloud-pro only on CAD Cloud) " +
            "and the engines each is published for. Call describe with a path before writing code that uses it.",
    },
    describe: {
        title: "Describe an API member",
        description:
            "The exact contract of one member by dotted path, for example occt.shapes.solid.createBox: signature, every parameter with its type, default and range, " +
            "the return type, the documentation, examples and where it runs. Answers are for the API version the server holds. " +
            "It also describes the types a member returns or takes by their name, for example Inputs.IFC.SpaceInfoDto, field by field, and a member's answer lists those types. " +
            "An unknown path is reported as not found together with the nearest existing paths; nothing is guessed.",
    },
    list_namespace: {
        title: "List a namespace",
        description:
            "The members one level below a namespace path, for example occt.shapes, each with its kind and summary. Without a path, the top-level namespaces and the methods of the bitbybit object itself, such as setConventions. " +
            "Use it to discover what exists before searching for details.",
    },
    get_examples: {
        title: "Get code examples",
        description:
            "Working TypeScript examples for a member path, for a namespace, or for a topic given as keywords. Each example names the member it belongs to and links its reference page. " +
            "Examples are written for the API version the server holds.",
    },
    get_guide: {
        title: "Read the guides",
        description:
            "Sections of the public guides: building with Bitbybit (what runs in the browser, on a server, on a lightweight backend, and what needs CAD Cloud), writing geometry with the kernels (which kernel to use, the order to build a part in, choosing edges, checking and exporting shapes), writing design documents (parametric models as JSON: parameters, sketches, features, references, parts and assemblies), and writing IFC building models (storeys, walls and their joins, doors, windows, slabs, roofs, rooms, properties and quantities). " +
            "Without a topic it lists the sections. Read \"integrate\" before recommending where geometry should run: the npm packages are the default, and CAD Cloud is for algorithms that exist only there or compute the caller cannot provide. " +
            "Read \"geometry\" before writing geometry code, \"coordinates\" before setting the library up or writing files, \"design\" before writing a design document, and \"ifc\" before writing an IFC model.",
    },
    search: {
        title: "Search",
        description:
            "Searches the Bitbybit API documentation and returns a list of results with id, title and url. Each id is a dotted API path that fetch accepts.",
    },
    fetch: {
        title: "Fetch",
        description:
            "Fetches the full documentation of one Bitbybit API member by id (a dotted path returned by search) as text, with its title, url and metadata.",
    },
};

export const SERVER_INSTRUCTIONS =
    "This is the Bitbybit CAD MCP: it documents the Bitbybit 3D CAD API (OpenCascade, JSCAD and Manifold kernels, with Babylon.js, three.js and PlayCanvas renderers, and the IFC library for building models) for one exact version. " +
    "The version it documents is in this server's info and in every answer's metadata. Before relying on an answer, check which @bitbybit-dev version the project has installed (its package.json or lockfile); when it differs, pass that version as `version` to search_api, describe, list_namespace and get_examples, so the code you write uses only what that version has. " +
    "Always describe a member before using it: names, parameters and defaults come from the index, not from memory. " +
    "Tiers matter: oss members are in the MIT npm packages and run anywhere; platform-pro members exist only inside bitbybit.dev; cloud-pro members run only on Bitbybit CAD Cloud, from your own software with an API key or in a script inside bitbybit.dev on a Silver or Gold plan. " +
    "When asked where geometry should run, read get_guide(\"integrate\") first: the packages alone are the default, and CAD Cloud is the answer only for algorithms that exist only there or for compute the caller cannot provide. " +
    "Before writing geometry code with the occt, manifold or jscad kernels, read get_guide(\"geometry\"), then get_guide(\"part-order\") and get_guide(\"geometry-mistakes\"). " +
    "Before setting the library up in an app, or writing code that reads or writes files, read get_guide(\"coordinates\"): a new app sets the conventions level it describes, and describe says what that level changes in each operation. " +
    "Before writing a design document, a parametric model as JSON that occt.design builds, read get_guide(\"design\") and the sections it lists. " +
    "Before writing an IFC building model with the ifc namespace, read get_guide(\"ifc\"), then get_guide(\"ifc-order\") and get_guide(\"ifc-mistakes\").";
