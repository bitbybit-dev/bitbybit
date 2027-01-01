import { isRecord } from "@bitbybit-dev/base";
import { connectorIdsOf } from "./connectors";
import type { DesignLibrary } from "./library";
import { sourceOf } from "./library";

export function idsOf(value: unknown): string[] {
    return Array.isArray(value) ? value.flatMap(item => isRecord(item) && typeof item["id"] === "string" ? [item["id"]] : []) : [];
}

export function partOf(document: Record<string, unknown>, id: unknown): Record<string, unknown> | undefined {
    const parts: unknown[] = Array.isArray(document["parts"]) ? document["parts"] : [];
    const found = parts.find(part => isRecord(part) && part["id"] === id);
    return isRecord(found) ? found : undefined;
}

export function connectorsOf(component: Record<string, unknown>, library: DesignLibrary): string[] | undefined {
    const source = isRecord(component["source"]) ? component["source"] : {};
    const entry = sourceOf(library, source);
    if (entry === undefined) {
        return undefined;
    }
    if (entry.document["kind"] === "assembly") {
        return idsOf(entry.document["connectors"]);
    }
    return Array.isArray(entry.document["parts"]) ? connectorIdsOf(partOf(entry.document, source["part"]), entry.document) : undefined;
}

export function isAssemblySource(component: Record<string, unknown> | undefined, library: DesignLibrary): boolean {
    return sourceOf(library, component?.["source"])?.document["kind"] === "assembly";
}
