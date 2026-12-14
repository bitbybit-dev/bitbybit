import * as Inputs from "../../../api/inputs";
import type * as Resolved from "../../../api/resolved-inputs";
import { resolveDto } from "@bitbybit-dev/base";
import { defaultHemLength } from "@bitbybit-dev/base/lib/api/sheet-metal/hem-section";
import type { SettingsObject } from "./sheet-record-types";

const KERNEL_WORDS: Readonly<Record<string, string>> = {
    centered: "centred",
    centerline: "centreline",
};

const kernelWord = (word: string): string => KERNEL_WORDS[word] ?? word;

const given = (value: number | undefined | null): number | undefined => value === undefined || value === null || value === 0 ? undefined : value;

const pointsGiven = (value: Inputs.Base.Point3[] | undefined | null): Inputs.Base.Point3[] | undefined => value ?? undefined;

const isObject = (value: unknown): value is SettingsObject => typeof value === "object" && value !== null && !Array.isArray(value);

const objectAt = (settings: SettingsObject | undefined, key: string): SettingsObject => {
    const value = settings?.[key];
    return isObject(value) ? value : {};
};

export function defined(entries: SettingsObject): SettingsObject {
    return Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined && value !== null));
}

const anyGiven = (entries: SettingsObject): SettingsObject | undefined => {
    const kept = defined(entries);
    return Object.keys(kept).length === 0 ? undefined : kept;
};

function tableRow(row: Inputs.OCCT.SheetMetalBendTableRowDto): SettingsObject {
    const resolved = resolveDto(Inputs.OCCT.SheetMetalBendTableRowDto, row) as Resolved.OCCT.SheetMetalBendTableRowDto;
    return { thickness: resolved.thickness, radius: resolved.radius, angle: resolved.angle, [resolved.gives]: resolved.value };
}

function flangeSegment(segment: Inputs.OCCT.SheetMetalFlangeSegmentDto): SettingsObject {
    const resolved = resolveDto(Inputs.OCCT.SheetMetalFlangeSegmentDto, segment) as Resolved.OCCT.SheetMetalFlangeSegmentDto;
    return defined({ angle: resolved.angle, length: resolved.length, bendRadius: given(resolved.bendRadius) });
}

function sheetSettings(resolved: Resolved.OCCT.SheetMetalStartSharedDto): SettingsObject {
    const rows = resolved.bendTable ?? [];
    return defined({
        bendRadius: given(resolved.bendRadius),
        bend: rows.length > 0 ? { method: "table", rows: rows.map(tableRow) } : { kFactor: resolved.kFactor },
        relief: defined({ type: resolved.relief, width: given(resolved.reliefWidth), depth: given(resolved.reliefDepth) }),
        corner: { relief: defined({ type: resolved.cornerRelief, size: given(resolved.cornerReliefSize) }) },
        minimumFlange: given(resolved.minimumFlange),
        minimumRadius: given(resolved.minimumRadius),
    });
}

interface BendOverrides {
    bendRadius?: number | undefined;
    kFactor?: number | undefined;
}

interface EndCornerOverrides {
    startCornerRelief?: Inputs.OCCT.sheetMetalCornerReliefEnum | undefined;
    startCornerReliefSize?: number | undefined;
    endCornerRelief?: Inputs.OCCT.sheetMetalCornerReliefEnum | undefined;
    endCornerReliefSize?: number | undefined;
}

interface ReliefOverrides {
    relief?: Inputs.OCCT.sheetMetalReliefEnum | undefined;
    reliefWidth?: number | undefined;
    reliefDepth?: number | undefined;
}

function bendOverrides(resolved: BendOverrides): SettingsObject {
    const kFactor = given(resolved.kFactor);
    return defined({ bendRadius: given(resolved.bendRadius), bend: kFactor === undefined ? undefined : { kFactor } });
}

function reliefOverride(resolved: ReliefOverrides, sheet: SettingsObject | undefined): SettingsObject | undefined {
    const own = anyGiven({ type: resolved.relief, width: given(resolved.reliefWidth), depth: given(resolved.reliefDepth) });
    return own === undefined ? undefined : { ...objectAt(sheet, "relief"), ...own };
}

function cornerReliefOverride(type: Inputs.OCCT.sheetMetalCornerReliefEnum | undefined, size: number | undefined, sheet: SettingsObject | undefined): SettingsObject | undefined {
    const own = anyGiven({ type, size: given(size) });
    return own === undefined ? undefined : { ...objectAt(objectAt(sheet, "corner"), "relief"), ...own };
}

function endCornersOf(resolved: EndCornerOverrides, sheet: SettingsObject | undefined): SettingsObject | undefined {
    return anyGiven({
        start: cornerReliefOverride(resolved.startCornerRelief, resolved.startCornerReliefSize, sheet),
        end: cornerReliefOverride(resolved.endCornerRelief, resolved.endCornerReliefSize, sheet),
    });
}

function extentsOf(start: number, end: number): SettingsObject | undefined {
    return start === 0 && end === 0 ? undefined : { start, end };
}

function sideOf(angle: number, offset: number): SettingsObject | undefined {
    return anyGiven({ angle: given(angle), offset: given(offset) });
}

function sidesOf(resolved: Resolved.OCCT.SheetMetalFlangeDto<unknown, unknown, unknown, unknown>): SettingsObject | undefined {
    const from = resolved.taperFrom === Inputs.OCCT.sheetMetalTaperFromEnum.tangent ? undefined : resolved.taperFrom;
    return anyGiven({ start: sideOf(resolved.startSideAngle, resolved.startSideOffset), end: sideOf(resolved.endSideAngle, resolved.endSideOffset), from });
}

const text = (settings: SettingsObject): string => JSON.stringify(settings);

export function plateSettings(resolved: Resolved.OCCT.SheetMetalPlateDto<unknown>): string {
    return text({ thickness: resolved.thickness, side: kernelWord(resolved.side), ...sheetSettings(resolved) });
}

export function contourSettings(resolved: Resolved.OCCT.SheetMetalContourDto<unknown>): string {
    return text({ thickness: resolved.thickness, length: resolved.length, side: kernelWord(resolved.side), symmetric: resolved.symmetric, ...sheetSettings(resolved) });
}

export function loftSettings(resolved: Resolved.OCCT.SheetMetalLoftDto<unknown>): string {
    const perBend = given(resolved.facetsPerBend);
    return text(defined({
        thickness: resolved.thickness,
        side: kernelWord(resolved.side),
        method: resolved.method,
        facets: perBend === undefined ? undefined : { perBend },
        gap: given(resolved.gap),
        filletRadius: given(resolved.filletRadius),
        ...sheetSettings(resolved),
    }));
}

export function sweepSettings(resolved: Resolved.OCCT.SheetMetalSweepDto<unknown>): string {
    return text(defined({ thickness: resolved.thickness, side: kernelWord(resolved.side), gap: given(resolved.gap), ...sheetSettings(resolved) }));
}

export function flangeSettings(resolved: Resolved.OCCT.SheetMetalFlangeDto<unknown, unknown, unknown, unknown>, sheet: SettingsObject | undefined): string {
    const profile = resolved.profile ?? [];
    return text(defined({
        angle: resolved.angle,
        direction: resolved.direction,
        length: resolved.length,
        lengthReference: resolved.lengthReference,
        position: resolved.position,
        extents: extentsOf(resolved.extentStart, resolved.extentEnd),
        sides: sidesOf(resolved),
        profile: profile.length > 0 ? profile.map(flangeSegment) : undefined,
        relief: reliefOverride(resolved, sheet),
        endCorners: endCornersOf(resolved, sheet),
        ...bendOverrides(resolved),
    }));
}

export function flangesSettings(resolved: Resolved.OCCT.SheetMetalFlangesDto<unknown, unknown, unknown>, sheet: SettingsObject | undefined): string {
    const cornerRelief = cornerReliefOverride(resolved.cornerRelief, resolved.cornerReliefSize, sheet);
    return text(defined({
        angle: resolved.angle,
        direction: resolved.direction,
        length: resolved.length,
        lengthReference: resolved.lengthReference,
        position: resolved.position,
        gap: given(resolved.gap),
        corner: cornerRelief === undefined ? undefined : { relief: cornerRelief },
        ...bendOverrides(resolved),
    }));
}

const hemLengthOf = (resolved: Resolved.OCCT.SheetMetalHemDto<unknown, unknown, unknown>, thickness: number | undefined): number | undefined =>
    thickness === undefined ? undefined : defaultHemLength({ style: `${resolved.style}`, thickness, gap: given(resolved.gap) ?? 0 });

export function hemSettings(resolved: Resolved.OCCT.SheetMetalHemDto<unknown, unknown, unknown>, sheet: SettingsObject | undefined, thickness: number | undefined): string {
    return text(defined({
        style: resolved.style,
        direction: resolved.direction,
        position: resolved.position,
        length: given(resolved.length) ?? (resolved.style === Inputs.OCCT.sheetMetalHemStyleEnum.teardrop ? undefined : hemLengthOf(resolved, thickness)),
        gap: given(resolved.gap),
        radius: given(resolved.radius),
        angle: given(resolved.angle),
        extents: extentsOf(resolved.extentStart, resolved.extentEnd),
        relief: reliefOverride(resolved, sheet),
        endCorners: endCornersOf(resolved, sheet),
        ...bendOverrides({ kFactor: resolved.kFactor }),
    }));
}

export function foldSettings(resolved: Resolved.OCCT.SheetMetalBendDto<unknown, unknown>): string {
    return text(defined({
        angle: resolved.angle,
        direction: resolved.direction,
        position: kernelWord(resolved.position),
        fixed: resolved.fixed,
        offset: given(resolved.offset),
        ...bendOverrides(resolved),
    }));
}

export function lanceSettings(resolved: Resolved.OCCT.SheetMetalLanceDto<unknown, unknown>): string {
    return text(defined({
        angle: resolved.angle,
        direction: resolved.direction,
        position: kernelWord(resolved.position),
        fixed: resolved.fixed,
        depth: resolved.depth,
        kerf: given(resolved.kerf),
        ...bendOverrides(resolved),
    }));
}

export function joinSettings(resolved: Resolved.OCCT.SheetMetalJoinDto<unknown, unknown, unknown>, sheet: SettingsObject | undefined): string {
    return text(defined({ endRadius: given(resolved.endRadius), relief: reliefOverride(resolved, sheet), ...bendOverrides(resolved) }));
}

export function closureSettings(resolved: Resolved.OCCT.SheetMetalCloseCornerDto<unknown, unknown>): string {
    return text(defined({ kind: resolved.kind, gap: resolved.gap }));
}

export function ripSettings(gap: number | undefined): string {
    return text(defined({ gap: given(gap) }));
}

export function cutSettings(resolved: Resolved.OCCT.SheetMetalCutDto<unknown, unknown, unknown>): string {
    return text(defined({ depth: given(resolved.depth) }));
}

export function cornersSettings(resolved: Resolved.OCCT.SheetMetalRoundCornersDto<unknown, unknown>): string {
    const at = pointsGiven(resolved.at);
    return text(defined({ ...(at === undefined ? { kind: resolved.kind } : { at }), style: resolved.style, size: resolved.size }));
}

export function formSettings(resolved: Resolved.OCCT.SheetMetalFormDto<unknown, unknown, unknown>): string {
    const points = resolved.points ?? [];
    return text(defined({
        kind: resolved.kind,
        at: points.length > 0 ? points.map(origin => ({ origin })) : undefined,
        along: resolved.along,
        direction: resolved.direction,
        length: given(resolved.length),
        width: given(resolved.width),
        height: given(resolved.height),
        depth: given(resolved.depth),
        diameter: given(resolved.diameter),
        draft: given(resolved.draft),
        angle: given(resolved.angle),
        kerf: given(resolved.kerf),
        ...bendOverrides(resolved),
    }));
}

export function gussetSettings(resolved: Resolved.OCCT.SheetMetalGussetDto<unknown>): string {
    return text(defined({
        across: resolved.across,
        at: resolved.positions.map(position => ({ position })),
        width: resolved.width,
        depth: resolved.depth,
        ...bendOverrides({ bendRadius: resolved.bendRadius }),
    }));
}
