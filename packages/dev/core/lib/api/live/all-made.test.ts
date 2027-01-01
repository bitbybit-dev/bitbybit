import { describe, expect, it } from "vitest";
import { allMade } from "./all-made";

const settled = async (): Promise<void> => {
    await new Promise(resolve => { setTimeout(resolve); });
};

const later = async <T>(made: T): Promise<T> => {
    await settled();
    return made;
};

describe("everything one step makes", () => {
    it("should be there in the order it was asked for", async () => {
        // Arrange
        const make = (keep: (made: unknown) => unknown): unknown[] => [keep(later("slow")), keep("quick")];

        // Act
        const made = await allMade([], undefined, make);

        // Assert
        expect(made).toEqual(["slow", "quick"]);
    });

    it("should be freed when one of it fails, also what comes in later, but nothing the step was given", async () => {
        // Arrange
        const freed: unknown[] = [];
        const make = (keep: (made: unknown) => unknown): unknown[] => [keep("ready"), keep(Promise.reject(new Error("too thin"))), keep(later("slow")), keep(later("given"))];

        // Act
        const made = allMade(["given"], each => { freed.push(each); }, make);

        // Assert
        await expect(made).rejects.toThrow("too thin");
        await settled();
        expect(freed).toEqual(["ready", "slow"]);
    });

    it("should be freed as far as it got when making the next fails at once", async () => {
        // Arrange
        const freed: unknown[] = [];

        // Act
        const made = allMade([], each => { freed.push(each); }, keep => {
            keep("first");
            throw new Error("no second");
        });

        // Assert
        await expect(made).rejects.toThrow("no second");
        await settled();
        expect(freed).toEqual(["first"]);
    });

    it("should be left alone when nothing frees it", async () => {
        // Arrange
        const make = (keep: (made: unknown) => unknown): unknown[] => [keep("ready"), keep(Promise.reject(new Error("too thin")))];

        // Act
        const made = allMade([], undefined, make);

        // Assert
        await expect(made).rejects.toThrow("too thin");
    });
});
