import { describe, expect, it } from "vitest";
import type * as Inputs from "../../../inputs";
import { surfacePointAt } from "../nurbs/surface-operations";
import { bottleCage, expectNear, gridCage, seamedTube, unitCube, withHeightUvs } from "./__test__/subd-samples";
import { subdUvsAt } from "./address";
import { subdNurbsPatches } from "./patches";

type NurbsSurface = Inputs.Base.NurbsSurface;

const GRID_STEPS = [0, 0.25, 0.5, 0.75, 1];

const gridAddresses = (patches: Inputs.Base.SubdPatches): Inputs.Base.SurfaceAddress[] => patches.quadIds.flatMap((face) => GRID_STEPS.flatMap((u) => GRID_STEPS.map((v) => ({ face, u, v }))));

const gridPoints = (surfaces: readonly NurbsSurface[]): Inputs.Base.Point3[] => surfaces.flatMap((patch) => GRID_STEPS.flatMap((u) => GRID_STEPS.map((v) => surfacePointAt(patch, u, v))));

const projected = (patch: NurbsSurface): NurbsSurface => ({ ...patch, poles: patch.poles.map((row) => row.map(([x, , z]): Inputs.Base.Point3 => [x, z, 0])) });

const uSpanOf = (patch: NurbsSurface): number => {
    const us = patch.poles.flat().map(([u]) => u);
    return Math.max(...us) - Math.min(...us);
};

const withoutUvPatches = (network: Inputs.Base.SubdPatches): Inputs.Base.SubdPatches => {
    const { uvPatches, ...rest } = network;
    expect(uvPatches).toBeDefined();
    return rest;
};

describe("patches of texture coordinates", () => {
    it("should follow the coordinates' limit exactly where every point is regular, with 0 as the third coordinate", () => {
        // Arrange
        const cage = withHeightUvs(gridCage(5));

        // Act
        const network = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        const points = gridPoints(network.uvPatches!);
        const limit = subdUvsAt(cage, gridAddresses(network), 4);
        expectNear(points.flatMap(([u, v]) => [u, v]), limit.flat(), 1e-12);
        expect(points.every(([, , zero]) => zero === 0)).toBe(true);
    });

    it.each(["position", "tangent"] as const)("should give a cage whose coordinates are its x and height the x and height of its own patches, corner quads, creases and smoothed points included, in %s continuity", (continuity) => {
        // Arrange
        const cage = withHeightUvs(bottleCage());

        // Act
        const network = subdNurbsPatches(cage, continuity, undefined);

        // Assert
        expect(network.uvPatches).toHaveLength(network.patches.length);
        network.uvPatches!.forEach((uvPatch, at) => {
            const expected = projected(network.patches[at]!);
            expect({ ...uvPatch, poles: [] }).toStrictEqual({ ...expected, poles: [] });
            expectNear(uvPatch.poles.flat(2), expected.poles.flat(2), 1e-12);
        });
    });

    it("should follow a cube's coordinates at the levels asked for, every point extraordinary", () => {
        // Arrange
        const cage = withHeightUvs(unitCube());

        // Act
        const network = subdNurbsPatches(cage, "tangent", 3);

        // Assert
        network.uvPatches!.forEach((uvPatch, at) => {
            const expected = projected(network.patches[at]!);
            expect(uvPatch.knotsU).toStrictEqual(expected.knotsU);
            expectNear(uvPatch.poles.flat(2), expected.poles.flat(2), 1e-12);
        });
    });

    it("should cut the patches of coordinates along a seam, none spanning it, while the patches of the surface stay whole", () => {
        // Arrange
        const cage = seamedTube(6, 3);
        const { uvs, ...plain } = cage;

        // Act
        const network = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        expect(uvs).toBeDefined();
        expect(withoutUvPatches(network)).toStrictEqual(subdNurbsPatches(plain, "tangent", undefined));
        expect(network.uvPatches).toHaveLength(network.patches.length);
        expect(Math.max(...network.uvPatches!.map(uSpanOf))).toBeLessThan(0.5);
    });

    it("should give no patches of coordinates for a cage without them", () => {
        // Arrange
        const cage = bottleCage();

        // Act
        const network = subdNurbsPatches(cage, "tangent", undefined);

        // Assert
        expect("uvPatches" in network).toBe(false);
    });
});
