import { describe, expect, it } from "vitest";
import { FOUR_BAR, LAMP, SIX_AXIS_ARM } from "../__test__/mechanisms";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { SimulationService } from "../api/simulation-service";
import { placedPieces } from "../cells/cell-pose";
import { distanceOf, placedPoint } from "../kinematics/geometry";
import type { LinkPlace } from "../kinematics/kinematics-types";
import { givenScene, momentOf } from "./given-scene";
import { physicalScene, placesOf, relativePlace } from "./physical-scene";
import type { PhysicalScene } from "./physics-types";
import { STANDARD_DENSITY } from "./physics.constants";
import { KnownShapes } from "./shape-facts";

const { mechanisms } = new SimulationService();

const sceneOf = (scene: Simulation.Mechanism): PhysicalScene => {
    const shapes = new KnownShapes();
    return physicalScene(givenScene(scene), shape => shapes.of(shape), STANDARD_DENSITY);
};

const standing = (scene: PhysicalScene, values: readonly number[]): LinkPlace[] => placesOf(scene, placedPieces(scene.pieces, momentOf(scene, values)));

describe("the places of a physical scene", () => {
    it.each<[string, Simulation.Mechanism, number[]]>([
        ["a robot arm", SIX_AXIS_ARM, [30, -20, 45, 10, 60, -90]],
        ["a closed linkage", FOUR_BAR, [0, 0, 0]],
        ["every kind of joint", LAMP, [10, 20, 5, 3, 4, 50, 1, 2, 3, 40, 50, 60, 15, 5]],
    ])("should be where a pose of %s puts its links", (_case, mechanism, values) => {
        // Arrange
        const scene = sceneOf(mechanism);
        const [drawn, modelled] = [values, undefined].map(at => mechanisms.pose({ mechanism, ...(at === undefined ? {} : { values: at }) }));
        const linkOf = new Map(mechanism.connectors!.map(({ name, link }) => [name, scene.nodes.findIndex(node => node.name === link)]));

        // Act
        const places = standing(scene, values);

        // Assert
        expect(places).toHaveLength(scene.nodes.length);
        modelled!.connectors.forEach(({ name, frame }, at) => {
            const placed = placedPoint(places[linkOf.get(name)!]!, frame.origin);
            expect(distanceOf(placed, drawn!.connectors[at]!.frame.origin)).toBeLessThan(1e-6);
        });
    });

    it("should be told from the world for what hangs on nothing, and from its holder for what does", () => {
        // Arrange
        const scene = sceneOf(SIX_AXIS_ARM);
        const places = standing(scene, [90, 0, 0, 0, 0, 0]);
        const named = scene.nodes.slice(0, 3).map(({ name }) => name);

        // Act
        const [ground, column, upperArm] = [0, 1, 2].map(at => relativePlace(scene, places, at));

        // Assert
        const turns = [ground, column, upperArm].map(place => place!.turn.map(Math.abs));
        expect(named).toStrictEqual(["mechanism", "column", "upper arm"]);
        expect(ground).toStrictEqual(places[0]);
        expect(turns[1]).toStrictEqual([0, 0, expect.closeTo(Math.SQRT1_2, 9), expect.closeTo(Math.SQRT1_2, 9)]);
        expect(turns[2]).toStrictEqual([expect.closeTo(0, 9), expect.closeTo(0, 9), expect.closeTo(0, 9), expect.closeTo(1, 9)]);
    });
});
