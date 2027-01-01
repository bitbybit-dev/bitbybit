import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextBase } from "./context";

const CONTENT = "ISO-10303-21;";

interface ReadStandIn {
    result: string | null;
    error: Error | null;
}

const readerThat = ({ result, error }: ReadStandIn): (new () => object) => class {
    result = result;
    error = error;
    onload: ((event: { target: object }) => void) | undefined;
    onerror: ((event: object) => void) | undefined;

    readAsText(): void {
        queueMicrotask(() => {
            if (this.error === null) {
                this.onload?.({ target: this });
            } else {
                this.onerror?.({});
            }
        });
    }
};

describe("ContextBase, reading a file", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("should give the text of the file", async () => {
        // Arrange
        vi.stubGlobal("FileReader", readerThat({ result: CONTENT, error: null }));

        // Act
        const text = await new ContextBase().getFile(new File([CONTENT], "part.step"));

        // Assert
        expect(text).toBe(CONTENT);
    });

    it("should say that the file could not be read, and keep what the browser said", async () => {
        // Arrange
        const denied = new Error("denied");
        vi.stubGlobal("FileReader", readerThat({ result: null, error: denied }));

        // Act
        const reading = new ContextBase().getFile(new File([CONTENT], "part.step"));

        // Assert
        await expect(reading).rejects.toMatchObject({ message: "The file could not be read.", cause: denied });
    });

    it("should say that the file could not be read when nothing came out of it", async () => {
        // Arrange
        vi.stubGlobal("FileReader", readerThat({ result: null, error: null }));

        // Act
        const reading = new ContextBase().getFile(new File([CONTENT], "part.step"));

        // Assert
        await expect(reading).rejects.toThrow("The file could not be read.");
    });

    it("should say that there is no file when none was given", async () => {
        // Act
        const reading = new ContextBase().getFile(null!);

        // Assert
        await expect(reading).rejects.toThrow("There is no file to read.");
    });
});
