import { describe, expect, it } from "vitest";
import { blockMesh, poseOf, slider } from "../__test__/collisions";
import { SimulationService } from "../api/simulation-service";
import { othersToMeet, sceneBodies } from "./scene-bodies";

const { collisions } = new SimulationService();
const crate = collisions.obstacle({ name: "crate", mesh: blockMesh() });

describe("the bodies of a scene", () => {
    it("should be told apart by number, past the numbers that are names already", () => {
        // Arrange
        const named = collisions.obstacle({ name: "crate (3)", mesh: blockMesh() });

        // Act
        const { bodies } = sceneBodies([crate, named, crate, crate, named], []);

        // Assert
        expect(bodies.map(({ name }) => name)).toEqual(["crate", "crate (3)", "crate (2)", "crate (4)", "crate (3) (2)"]);
    });

    it("should be named without delay when twenty thousand have one name", () => {
        // Act
        const { bodies } = sceneBodies(Array.from({ length: 20000 }, () => crate), []);

        // Assert
        expect(bodies.at(-1)!.name).toBe("crate (20000)");
    });

    it("should each meet those after it, unless both stand still", () => {
        // Arrange
        const { bodies } = sceneBodies([crate, poseOf(slider("cart")), crate, crate, poseOf(slider("truck"), [3])], []);

        // Act
        const others = othersToMeet(bodies).map(following => following.map(({ name }) => name));

        // Assert
        expect(others).toEqual([["cart", "truck"], ["crate (2)", "crate (3)", "truck"], ["truck"], ["truck"], []]);
    });
});
