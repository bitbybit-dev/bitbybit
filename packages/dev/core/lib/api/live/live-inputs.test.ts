import { SimulationService } from "@bitbybit-dev/simulation";
import { describe, expect, it } from "vitest";
import { LIVE_INPUTS } from "./live-inputs.constants";

describe("the inputs handed on as they are", () => {
    it("should name what each live value of the simulation follows by itself", () => {
        // Arrange
        const members = Object.entries(new SimulationService()).filter(([, member]) => "live" in member).map(([name]) => name);

        // Act
        const followed = Object.fromEntries(members.map(member => [member, LIVE_INPUTS[`bitbybit.simulation.${member}.live`]]));

        // Assert
        expect(followed).toEqual({ motion: ["clock"], cells: ["clock"], collisions: ["poses"], physics: ["clock"] });
    });
});
