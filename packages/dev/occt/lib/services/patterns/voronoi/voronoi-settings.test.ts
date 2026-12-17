import { describe, it, expect } from "vitest";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import * as Inputs from "../../../api/inputs";
import type * as Resolved from "../../../api/resolved-inputs";
import { beamsSettings, cells2dSettings, cells3dSettings, delaunay2dSettings, foamSettings, frames3dSettings, perforateSettings, seedsSettings } from "./voronoi-settings";

const NO_FACE: unknown = undefined;

describe("voronoi settings as the kernel reads them", () => {

    it("should write the cells in the plane's defaults as the kernel's own defaults", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.VoronoiCells2dDto, { face: NO_FACE, seeds: [] }) as Resolved.OCCT.VoronoiCells2dDto<unknown>;

        // Act
        const settings = cells2dSettings(resolved);

        // Assert
        expect(JSON.parse(settings)).toEqual({ output: "faces", walls: true, outsideSeeds: "refuse", coincidentSeeds: "refuse" });
    });

    it("should write every setting of the cells in space as given", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.VoronoiCells3dDto, { shape: NO_FACE, seeds: [], output: Inputs.OCCT.voronoiCells3dOutputEnum.edges, walls: false, outsideSeeds: Inputs.OCCT.voronoiOutsideSeedsEnum.drop, coincidentSeeds: Inputs.OCCT.voronoiCoincidentSeedsEnum.merge }) as Resolved.OCCT.VoronoiCells3dDto<unknown>;

        // Act
        const settings = cells3dSettings(resolved);

        // Assert
        expect(JSON.parse(settings)).toEqual({ output: "edges", walls: false, outsideSeeds: "drop", coincidentSeeds: "merge" });
    });

    it("should write no walls for the Delaunay joins, which the kernel would refuse", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.VoronoiDelaunay2dDto, { face: NO_FACE, seeds: [], output: Inputs.OCCT.voronoiDelaunayOutputEnum.triangles }) as Resolved.OCCT.VoronoiDelaunay2dDto<unknown>;

        // Act
        const settings = delaunay2dSettings(resolved);

        // Assert
        expect(JSON.parse(settings)).toEqual({ output: "triangles", outsideSeeds: "refuse", coincidentSeeds: "refuse" });
    });

    it("should write the perforation's shrink, sizes and seed handling, and not its factors, which the kernel takes apart", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.VoronoiPerforateDto, { face: NO_FACE, seeds: [], factors: [0.5], shrink: Inputs.OCCT.voronoiShrinkEnum.inset, inset: 2, radius: 3, margin: 4 }) as Resolved.OCCT.VoronoiPerforateDto<unknown>;

        // Act
        const settings = perforateSettings(resolved);

        // Assert
        expect(JSON.parse(settings)).toEqual({ shrink: "inset", scale: 0.8, inset: 2, radius: 3, margin: 4, outsideSeeds: "refuse", coincidentSeeds: "refuse" });
    });

    it("should write the frames' wall, its share and its inset with the windows' shrink, and not the sizes, which the kernel takes apart", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.VoronoiFrames3dDto, { shape: NO_FACE, seeds: [], sizes: [0.5], wall: Inputs.OCCT.voronoiWallEnum.inset, wallInset: 0.3, walls: false }) as Resolved.OCCT.VoronoiFrames3dDto<unknown>;

        // Act
        const settings = frames3dSettings(resolved);

        // Assert
        expect(JSON.parse(settings)).toEqual({ shrink: "scale", scale: 0.8, inset: 0.1, radius: 0, wall: "inset", thickness: 0.1, wallInset: 0.3, walls: false, outsideSeeds: "refuse", coincidentSeeds: "refuse" });
    });

    it("should write the foam's windows with its voids, and leave the skin to the kernel when none is given", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.VoronoiFoamDto, { shape: NO_FACE, seeds: [], windows: Inputs.OCCT.voronoiWindowsEnum.scale, windowScale: 0.4, wallWindows: true }) as Resolved.OCCT.VoronoiFoamDto<unknown>;

        // Act
        const settings = foamSettings(resolved);

        // Assert
        expect(JSON.parse(settings)).toEqual({ shrink: "scale", scale: 0.8, inset: 0.1, windows: "scale", windowScale: 0.4, windowInset: 0.1, wallWindows: true, outsideSeeds: "refuse", coincidentSeeds: "refuse" });
    });

    it("should refuse a size that is not a finite number rather than let the kernel take its default", () => {
        // Arrange
        const perforation = resolveDto(Inputs.OCCT.VoronoiPerforateDto, { face: NO_FACE, seeds: [], scale: Number.NaN }) as Resolved.OCCT.VoronoiPerforateDto<unknown>;
        const beams = resolveDto(Inputs.OCCT.VoronoiBeams2dDto, { face: NO_FACE, seeds: [], radius: Number.POSITIVE_INFINITY }) as Resolved.OCCT.VoronoiBeams2dDto<unknown>;

        // Act
        const perforate = (): string => perforateSettings(perforation);
        const beam = (): string => beamsSettings(beams);

        // Assert
        expect(perforate).toThrow(InputError);
        expect(perforate).toThrow("`scale` is not a finite number.");
        expect(beam).toThrow("`radius` is not a finite number.");
    });

    it("should refuse an affector whose strength is not a finite number, naming its place in the list", () => {
        // Arrange
        const resolved = resolveDto(Inputs.OCCT.VoronoiSeeds2dDto, { face: NO_FACE }) as Resolved.OCCT.VoronoiSeeds2dDto<unknown, unknown>;
        const affector = { shape: undefined, radius: 4, strength: Number.NaN, falloff: Inputs.OCCT.voronoiFalloffEnum.linear, mode: Inputs.OCCT.voronoiAffectorModeEnum.auto };

        // Act
        const act = (): string => seedsSettings(resolved, [affector]);

        // Assert
        expect(act).toThrow("`affectors[0].strength` is not a finite number.");
    });
});
