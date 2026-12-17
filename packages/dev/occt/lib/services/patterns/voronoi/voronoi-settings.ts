import type * as Resolved from "../../../api/resolved-inputs";
import { settingsJson } from "../../base/kernel-settings";
import { affectorEntries } from "../pattern-settings";
import type { PatternAffectors } from "../pattern-types";
import type { BeamsDto } from "./voronoi-types";

export function cells2dSettings(resolved: Resolved.OCCT.VoronoiCells2dDto<unknown>): string {
    return settingsJson({ output: resolved.output, walls: resolved.walls, outsideSeeds: resolved.outsideSeeds, coincidentSeeds: resolved.coincidentSeeds });
}

export function cells3dSettings(resolved: Resolved.OCCT.VoronoiCells3dDto<unknown>): string {
    return settingsJson({ output: resolved.output, walls: resolved.walls, outsideSeeds: resolved.outsideSeeds, coincidentSeeds: resolved.coincidentSeeds });
}

export function delaunay2dSettings(resolved: Resolved.OCCT.VoronoiDelaunay2dDto<unknown>): string {
    return settingsJson({ output: resolved.output, outsideSeeds: resolved.outsideSeeds, coincidentSeeds: resolved.coincidentSeeds });
}

export function perforateSettings(resolved: Resolved.OCCT.VoronoiPerforateDto<unknown>): string {
    return settingsJson({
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
    return settingsJson({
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
    return settingsJson({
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
    return settingsJson({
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
    return settingsJson({ outsideSeeds: resolved.outsideSeeds, coincidentSeeds: resolved.coincidentSeeds });
}

export function fieldSettings(resolved: Resolved.OCCT.VoronoiFieldDto<unknown>, affectors: PatternAffectors): string {
    return settingsJson({ affectors: affectorEntries(affectors), combine: resolved.combine, from: resolved.from, to: resolved.to });
}

export function seedsSettings(resolved: Resolved.OCCT.VoronoiSeedsSharedDto<unknown>, affectors: PatternAffectors): string {
    return settingsJson({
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
