import { describe, expect, it } from "vitest";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { insideMessage, limitsMessage, loadsMessage, lostMessage, ranMessage } from "./wording";

const loadOf = (joint: string, limit: number | undefined, share: number | undefined, turns = true): Simulation.MotorLoad => ({ joint, turns, most: 1, time: 0, limit, share });

describe("the words for motors at their limits", () => {
    it.each([
        ["says nothing while every motor has strength left", [loadOf("elbow", 150, 0.9), loadOf("base", undefined, undefined)], ""],
        ["names one with what it gives", [loadOf("elbow", 150, 1), loadOf("base", 330, 0.2)], "`elbow` gives all of its 150 Nm."],
        ["names several in one sentence", [loadOf("base", 330, 1), loadOf("rail", 900, 1, false), loadOf("elbow", 150, 1)], "`base` (330 Nm), `rail` (900 N) and `elbow` (150 Nm) give all they can."],
    ])("%s", (_case, loads, said) => {
        expect(limitsMessage(loads)).toBe(said);
    });
});

describe("the words for what starts inside each other", () => {
    it.each([
        ["nothing where nothing does", [], ""],
        ["the one pair", ["`a` and `b`"], "`a` and `b` start inside each other, so they are thrown apart."],
        ["the first pair and that there is one more", ["`a` and `b`", "`b` and `c`"], "`a` and `b`, and 1 more pair, start inside each other, so they are thrown apart."],
        ["the first pair and how many more there are", ["`a` and `b`", "`b` and `c`", "`a` and `c`"], "`a` and `b`, and 2 more pairs, start inside each other, so they are thrown apart."],
    ])("should be %s", (_case, pairs, said) => {
        // Act
        const message = insideMessage(pairs);

        // Assert
        expect(message).toBe(said);
    });
});

describe("the words for a run", () => {
    it("should end with the motor that gave all it can, after how long it ran", () => {
        // Act
        const message = ranMessage({ ok: true, seconds: 2, loads: [loadOf("shoulder", 150, 1), loadOf("elbow", 150, 0.5)], estimated: [], lost: [], inside: [] });

        // Assert
        expect(message).toBe("It ran for 2 s. At its hardest `shoulder` gives all of its 150 Nm.");
    });

    it("should say of a link whose shape did not load that it is left out, and not that it is weighed by it", () => {
        // Act
        const message = ranMessage({ ok: true, seconds: 2, loads: [], estimated: ["arm", "hand"], lost: ["hand"], inside: [] });

        // Assert
        expect(message).toBe("It ran for 2 s. No weight is given for `arm`, so it is weighed by its shape. The shape of `hand` did not load, so it is left out of what touches and what weighs.");
    });
});

describe("the words for shapes that did not load", () => {
    it.each([
        ["nothing where all did", [], ""],
        ["the two links they belong to", ["arm", "hand"], "The shapes of `arm` and `hand` did not load, so they are left out of what touches and what weighs."],
        ["how many there are when they are many", ["a", "b", "c", "d", "e"], "The shapes of 5 links did not load, so they are left out of what touches and what weighs."],
    ])("should be %s", (_case, links, said) => {
        // Act
        const message = lostMessage(links);

        // Assert
        expect(message).toBe(said);
    });
});

describe("the words for what motors are asked for", () => {
    it("should say so where nothing has a motor", () => {
        // Act
        const message = loadsMessage([], [], []);

        // Assert
        expect(message).toBe("Nothing here has a motor.");
    });
});
