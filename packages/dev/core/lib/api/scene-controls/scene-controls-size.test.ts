import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

const HOME = dirname(fileURLToPath(import.meta.url));
const MOST_BYTES = 108 * 1024;
const HELPERS = "@bitbybit-dev/base/lib/api/services/helpers/";

const runtimeImports = (code: string): string[] => ts.preProcessFile(code).importedFiles.map(({ fileName }) => fileName);

const reached = (entry: string): Map<string, string> => {
    const found = new Map<string, string>();
    const visit = (file: string): void => {
        if (found.has(file)) {
            return;
        }
        const source = readFileSync(join(HOME, `${file}.ts`), "utf8");
        const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: true, verbatimModuleSyntax: true } });
        found.set(file, outputText);
        runtimeImports(outputText).filter((name) => name.startsWith("./")).forEach((name) => { visit(name.slice(2)); });
    };
    visit(entry);
    return found;
};

describe("the scene controls as a file of their own", () => {
    const files = reached("index");

    it("load nothing but themselves and the maths of base, so a page can use them without a kernel", () => {
        // Act
        const foreign = [...files.values()].flatMap(runtimeImports).filter((name) => !name.startsWith("./") && !name.startsWith(HELPERS));

        // Assert
        expect(files.size).toBeGreaterThan(20);
        expect(foreign).toEqual([]);
    });

    it("stay small", () => {
        // Act
        const bytes = gzipSync([...files.values()].join("\n")).length;

        // Assert
        expect(bytes).toBeLessThan(MOST_BYTES);
    });
});
