import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PUBLIC = new Set(["@bitbybit-dev/base", "@bitbybit-dev/base/lib/api/inputs", "@bitbybit-dev/base/lib/api/resolved-inputs"]);
const HERE = new URL("./", import.meta.url);
const filesUnder = (folder: string): string[] => readdirSync(new URL(folder, HERE)).flatMap(name =>
    (statSync(new URL(`${folder}${name}`, HERE)).isDirectory() ? filesUnder(`${folder}${name}/`) : [`${folder}${name}`]));

describe("what this package imports", () => {
    it("should come from its own files and from the services and input types `@bitbybit-dev/base` exports, never from its helpers", () => {
        // Act
        const inside = filesUnder("./")
            .filter(file => file.endsWith(".ts") && !file.endsWith(".test.ts") && !file.startsWith("./__test__/"))
            .flatMap(file => [...readFileSync(new URL(file, HERE), "utf8").matchAll(/from "([^"]+)"/g)].map(([, from]) => ({ file, from: from! })))
            .filter(({ from }) => !from.startsWith(".") && !PUBLIC.has(from));

        // Assert
        expect(inside).toEqual([]);
    });
});
