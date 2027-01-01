import { describe, expect, it } from "vitest";
import { Simulation } from "../api/inputs/simulation-inputs";
import { SimulationService } from "../api/simulation-service";
import type { ReachReport } from "./mechanism-types";
import { freedomMessage, posesMessage, reachMessage } from "./wording";

const { mechanisms } = new SimulationService();
const HAND = mechanisms.pointTarget({ connector: "hand", point: [0, 0, 0] });
const TOOL = mechanisms.frameTarget({ connector: "tool", frame: { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] } });
const CRANK = mechanisms.valueTarget({ joint: "crank", value: 90, kind: Simulation.jointValueEnum.angle });
const met: Simulation.TargetMiss = { distance: 0, angle: 0, reached: true };
const missedBy = (distance: number, angle = 0): Simulation.TargetMiss => ({ distance, angle, reached: false });
const reportOf = (fields: Partial<ReachReport>): ReachReport => ({ targets: [HAND], misses: [met], isReached: true, isClosed: true, isBalanced: true, isSettled: true, stopped: [], angles: new Set(), size: 100, ...fields });

describe("the sentences of a reach", () => {
    it.each<[string, Partial<ReachReport>, string]>([
        ["nothing asked for", { targets: [], misses: [] }, "Every loop is closed and every limit kept."],
        ["one target, met at a limit", { stopped: ["elbow"] }, "The target is met."],
        ["two targets, both met", { targets: [HAND, TOOL], misses: [met, met] }, "Every target is met."],
        ["a loop that stays open, before anything about targets", { misses: [missedBy(4)], isReached: false, isClosed: false, stopped: ["crank", "rocker"] }, "The loops cannot close from here, with `crank` and `rocker` at their limits."],
        ["the balance alone", { isReached: false, isBalanced: false }, "The middle of the mass does not come above the support from here."],
        ["a miss and the balance together", { misses: [missedBy(4)], isReached: false, isBalanced: false }, "Stopped 4 away from target 1, the connector `hand`. The middle of the mass does not come above the support from here."],
        ["passes that ran out", { misses: [missedBy(4)], isReached: false, isSettled: false }, "Stopped 4 away from target 1, the connector `hand`. The passes ran out; reach again from these values to go on."],
        ["an angle missed by one degree", { targets: [CRANK], misses: [missedBy(1)], isReached: false, angles: new Set([0]) }, "Stopped 1 degree away from target 1, the joint `crank`."],
    ])("should tell %s", (_, fields, said) => {
        // Act & Assert
        expect(reachMessage(reportOf(fields))).toBe(said);
    });

    it("should name every target that was missed, by how much and in which way", () => {
        // Act
        const message = reachMessage(reportOf({
            targets: [HAND, TOOL, CRANK, TOOL], misses: [met, missedBy(12.3456, 7.891), missedBy(3), missedBy(0, 20)], isReached: false, stopped: ["elbow"], angles: new Set([2]),
        }));

        // Assert
        expect(message).toBe("Stopped 12.3 away and 7.89 degrees off from target 2, the connector `tool`, and 3 degrees away from target 3, the joint `crank`, and 20 degrees off from target 4, the connector `tool`, with `elbow` at its limit.");
    });
});

describe("the sentences of a list of poses", () => {
    it.each<[number, boolean, boolean, number, string]>([
        [8, true, false, 0, "8 poses."],
        [1, true, false, 3, "1 pose. 3 more poses would need a joint beyond its limit."],
        [2, false, false, 0, "2 poses found, and there may be more."],
        [0, true, false, 1, "No pose stands the connector there. 1 more pose would need a joint beyond its limit."],
        [0, false, false, 0, "No pose was found that stands the connector there."],
        [0, false, true, 0, "There is no end of poses: the mechanism can keep moving while the connector stands still. `reach` finds one of them."],
    ])("should tell %i poses, complete %s, endless %s, %i beyond a limit", (count, isComplete, isEndless, beyondLimits, said) => {
        // Act & Assert
        expect(posesMessage(count, isComplete, isEndless, beyondLimits)).toBe(said);
    });
});

describe("the sentences of a connector's freedom", () => {
    it.each<[number, number, string]>([
        [0, 0, "The connector stands still: no joint moves it."],
        [1, 1, "The connector moves in 1 way."],
        [6, 0.4, "The connector moves in 6 ways."],
        [6, 0.01, "The connector can hardly move along [0, 0, 1] from here: its joints would have to run very fast."],
        [5, 0, "The connector cannot move along [0, 0, 1] from here, whatever the joints do."],
    ])("should tell %i ways with a margin of %d", (ways, margin, said) => {
        // Act & Assert
        expect(freedomMessage(ways, margin, { move: [0, 0, 2], turn: [0.1, 0, 0] })).toBe(said);
    });

    it("should name a turn when it is a turn that is lost", () => {
        // Act & Assert
        expect(freedomMessage(5, 0, { move: [0.1, 0, 0], turn: [0, -0.6, 0.8] })).toBe("The connector cannot turn about [0, -0.6, 0.8] from here, whatever the joints do.");
    });
});
