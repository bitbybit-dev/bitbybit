import * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type * as Resolved from "../../../api/resolved-inputs";
import type { AffectorEntry } from "./voronoi-types";

type BeamsDto = Resolved.OCCT.VoronoiBeams2dDto<unknown> | Resolved.OCCT.VoronoiBeams3dDto<unknown>;

export function cells2dSettings(resolved: Resolved.OCCT.VoronoiCells2dDto<unknown>): string {
    return JSON.stringify({ output: resolved.output, walls: resolved.walls, outsideSeeds: resolved.outsideSeeds, coincidentSeeds: resolved.coincidentSeeds });
}

export function cells3dSettings(resolved: Resolved.OCCT.VoronoiCells3dDto<unknown>): string {
    return JSON.stringify({ output: resolved.output, walls: resolved.walls, outsideSeeds: resolved.outsideSeeds, coincidentSeeds: resolved.coincidentSeeds });
}

export function delaunay2dSettings(resolved: Resolved.OCCT.VoronoiDelaunay2dDto<unknown>): string {
    return JSON.stringify({ output: resolved.output, outsideSeeds: resolved.outsideSeeds, coincidentSeeds: resolved.coincidentSeeds });
}

export function perforateSettings(resolved: Resolved.OCCT.VoronoiPerforateDto<unknown>): string {
    return JSON.stringify({
        shrink: resolved.shrink,
        scale: resolved.scale,
        inset: resolved.inset,
        radius: resolved.radius,
        margin: resolved.margin,
        outsideSeeds: resolved.outsideSeeds,
        coincidentSeeds: resolved.coincidentSeeds,
    });
}

export function frames3dSettings(resolved: Resolved.OCCT.VoronoiFrames3dDto<unknown>): string {
    return JSON.stringify({
        shrink: resolved.shrink,
        scale: resolved.scale,
        inset: resolved.inset,
        radius: resolved.radius,
        wall: resolved.wall,
        thickness: resolved.thickness,
        wallInset: resolved.wallInset,
        walls: resolved.walls,
        outsideSeeds: resolved.outsideSeeds,
        coincidentSeeds: resolved.coincidentSeeds,
    });
}

export function beamsSettings(resolved: BeamsDto): string {
    return JSON.stringify({
        radius: resolved.radius,
        sides: resolved.sides,
        ...(resolved.nodeRadius === undefined ? {} : { nodeRadius: resolved.nodeRadius }),
        build: resolved.build,
        walls: resolved.walls,
        outsideSeeds: resolved.outsideSeeds,
        coincidentSeeds: resolved.coincidentSeeds,
    });
}

export function foamSettings(resolved: Resolved.OCCT.VoronoiFoamDto<unknown>): string {
    return JSON.stringify({
        shrink: resolved.shrink,
        scale: resolved.scale,
        inset: resolved.inset,
        ...(resolved.skin === undefined ? {} : { skin: resolved.skin }),
        windows: resolved.windows,
        windowScale: resolved.windowScale,
        windowInset: resolved.windowInset,
        wallWindows: resolved.wallWindows,
        outsideSeeds: resolved.outsideSeeds,
        coincidentSeeds: resolved.coincidentSeeds,
    });
}

export function compSolidSettings(resolved: Resolved.OCCT.VoronoiCompSolidDto<unknown>): string {
    return JSON.stringify({ outsideSeeds: resolved.outsideSeeds, coincidentSeeds: resolved.coincidentSeeds });
}

export function affectorEntries(affectors: readonly Models.OCCT.VoronoiAffector<unknown>[]): AffectorEntry[] {
    return affectors.map(affector => ({
        falloff: affector.falloff,
        radius: affector.radius,
        strength: affector.strength,
        ...(affector.mode === Inputs.OCCT.voronoiAffectorModeEnum.auto ? {} : { mode: affector.mode }),
    }));
}

export function fieldSettings(resolved: Resolved.OCCT.VoronoiFieldDto<unknown>, affectors: readonly Models.OCCT.VoronoiAffector<unknown>[]): string {
    return JSON.stringify({ affectors: affectorEntries(affectors), combine: resolved.combine, from: resolved.from, to: resolved.to });
}

export function seedsSettings(resolved: Resolved.OCCT.VoronoiSeedsSharedDto<unknown>, affectors: readonly Models.OCCT.VoronoiAffector<unknown>[]): string {
    return JSON.stringify({
        method: resolved.method,
        count: resolved.count,
        spacing: resolved.spacing,
        jitter: resolved.jitter,
        maxSpacing: resolved.maxSpacing,
        ...(resolved.minSpacing === undefined ? {} : { minSpacing: resolved.minSpacing }),
        relax: resolved.relax,
        seed: resolved.seed,
        fieldResolution: resolved.fieldResolution,
        affectors: affectorEntries(affectors),
        combine: resolved.combine,
    });
}
