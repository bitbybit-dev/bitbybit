import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const TEMPLATES = fileURLToPath(new URL("../templates/cloud/backends/", import.meta.url));
const EXAMPLES = fileURLToPath(new URL("../../../../examples/api/", import.meta.url));
const SERVERS = [TEMPLATES, EXAMPLES].flatMap(root => ["hono-rest", "hono-sdk", "nodejs-rest", "nodejs-sdk"].map(name => path.join(root, name, "src/index.ts")));

const storageUrlCheckOf = async (server: string): Promise<(text: string) => boolean> => {
    const source = readFileSync(server, "utf8");
    const from = source.indexOf("const STORAGE_HOST_SUFFIXES");
    const check = source.slice(from, source.indexOf("\n}\n", from) + 2);
    const code = ts.transpile(`${check}\nexport { isStorageUrl };`, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext });
    const { isStorageUrl } = await import(`data:text/javascript,${encodeURIComponent(code)}`) as { isStorageUrl: (text: string) => boolean };
    return isStorageUrl;
};

describe("the result files a server fetches for its page", () => {
    it.each(SERVERS)("should be only those on the storage CAD Cloud writes to, in %s", async server => {
        // Arrange
        const isStorageUrl = await storageUrlCheckOf(server);
        const fetched = ["https://a.r2.cloudflarestorage.com/b", "https://s3.amazonaws.com/b", "https://s3.eu-central-1.amazonaws.com/b", "https://my.files.s3.eu-central-1.amazonaws.com/b", "https://files.s3-eu-west-1.amazonaws.com/b"];
        const refused = ["http://s3.amazonaws.com/b", "https://user:word@s3.amazonaws.com/b", "https://s3.amazonaws.com:8443/b", "https://s3.amazonaws.com.example.com/b", "https://ec2.amazonaws.com/b", "https://files3.amazonaws.com/b", "https://s3.example.com/b", "https://169.254.169.254/b", "not an address"];

        // Act
        const answers = [fetched, refused].map(urls => urls.map(isStorageUrl));

        // Assert
        expect(answers).toEqual([fetched.map(() => true), refused.map(() => false)]);
    });

    it.each(SERVERS)("should be told apart soon whatever the address, in %s", async server => {
        // Arrange
        const isStorageUrl = await storageUrlCheckOf(server);
        const start = performance.now();

        // Act
        const answer = isStorageUrl(`https://s3${"-".repeat(5000)}.amazonaws.com.example.com/`);

        // Assert
        expect(answer).toBe(false);
        expect(performance.now() - start).toBeLessThan(1000);
    });
});
