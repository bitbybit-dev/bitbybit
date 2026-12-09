import type * as Inputs from "../../../api/inputs";
import type * as Models from "../../../api/models";
import type { RecordPlane, SheetFaceKinds, SheetFaceSides, SheetLookColors } from "./sheet-record-types";
import type { SheetRecord, SheetRecordBend, SheetRecordRegion } from "../../../api/models/sheet-metal/sheet-record";

const VECTOR_LENGTH = 3;

const numbersIn = (value: unknown): number[] => Array.isArray(value) ? value.filter((item): item is number => typeof item === "number") : [];

const facesOf = (value: unknown, keys: readonly string[]): number[] => typeof value === "object" && value !== null ? keys.flatMap(key => numbersIn(Reflect.get(value, key))) : [];

export const BEND_FACE_KEYS = ["inner", "outer", "ends"] as const;
export const BEND_LAYER_KEYS = ["inner", "outer"] as const;
export const LAYER_FACE_KEYS = ["inside", "outside"] as const;

export function bendFacesOf(bend: SheetRecordBend, keys: readonly string[] = BEND_FACE_KEYS): number[] {
    return facesOf(bend.faces, keys);
}

export function regionFacesOf(record: SheetRecord, ids?: readonly string[], keys: readonly string[] = LAYER_FACE_KEYS): number[] {
    return [...record.regions, ...(record.formed ?? [])].filter(region => ids === undefined || ids.includes(region.id)).flatMap(region => facesOf(region.faces, keys));
}

export function insideLayerOf(bend: SheetRecordBend): string {
    return bend.direction === "down" ? "outer" : "inner";
}

export function outsideLayerOf(bend: SheetRecordBend): string {
    return bend.direction === "down" ? "inner" : "outer";
}

const tripleIn = (value: unknown, key: string): Inputs.Base.Vector3 | undefined => {
    const components = typeof value === "object" && value !== null ? numbersIn(Reflect.get(value, key)).filter(Number.isFinite) : [];
    return components.length === VECTOR_LENGTH ? [components[0]!, components[1]!, components[2]!] : undefined;
};

export function axisDirectionOf(bend: SheetRecordBend): Inputs.Base.Vector3 | undefined {
    return tripleIn(bend.axis, "direction");
}

export function axisOriginOf(bend: SheetRecordBend): Inputs.Base.Point3 | undefined {
    return tripleIn(bend.axis, "origin");
}

export function regionPlaneOf(region: SheetRecordRegion): RecordPlane | undefined {
    const origin = tripleIn(region.frame, "origin");
    const normal = tripleIn(region.frame, "normal");
    return origin === undefined || normal === undefined ? undefined : { origin, normal };
}

export function faceKindsOf(record: SheetRecord, faceCount: number): SheetFaceKinds {
    const forms = [...new Set(record.forms.flatMap(form => numbersIn(form.faces)))];
    const taken = new Set(forms);
    const unless = (indexes: number[]): number[] => {
        const kept = [...new Set(indexes)].filter(index => !taken.has(index));
        kept.forEach(index => taken.add(index));
        return kept;
    };
    const bends = unless(record.bends.flatMap(bend => bendFacesOf(bend)));
    const formed = unless((record.formed ?? []).flatMap(region => facesOf(region.faces, LAYER_FACE_KEYS)));
    const regions = unless(record.regions.flatMap(region => facesOf(region.faces, LAYER_FACE_KEYS)));
    const walls = Array.from({ length: faceCount }, (_, index) => index).filter(index => !taken.has(index));
    return { regions: regions.sort((a, b) => a - b), bends: bends.sort((a, b) => a - b), formed: formed.sort((a, b) => a - b), forms: forms.sort((a, b) => a - b), walls };
}

export function faceSidesOf(record: SheetRecord): SheetFaceSides {
    const forms = new Set(record.forms.flatMap(form => numbersIn(form.faces)));
    const layered = [...record.regions, ...(record.formed ?? [])];
    const onSide = (regionKey: string, layerOf: (bend: SheetRecordBend) => string): number[] => [
        ...layered.flatMap(region => facesOf(region.faces, [regionKey])),
        ...record.bends.flatMap(bend => bendFacesOf(bend, [layerOf(bend)])),
    ];
    const inside = [...new Set(onSide("inside", insideLayerOf))].filter(index => !forms.has(index));
    const taken = new Set(inside);
    const outside = [...new Set(onSide("outside", outsideLayerOf))].filter(index => !forms.has(index) && !taken.has(index));
    return { inside: inside.sort((a, b) => a - b), outside: outside.sort((a, b) => a - b) };
}

export function faceBeyond(kinds: SheetFaceKinds, faceCount: number): number | undefined {
    return [...kinds.regions, ...kinds.bends, ...kinds.formed, ...kinds.forms].find(index => !Number.isInteger(index) || index < 0 || index >= faceCount);
}

export function sheetLookOf(kinds: SheetFaceKinds, sides: SheetFaceSides, tangentEdges: readonly number[], colors: SheetLookColors): Models.OCCT.DesignBuiltAppearance {
    const sideGroups = [
        ...(colors.insideColor === undefined ? [] : [{ indexes: [...sides.inside], color: colors.insideColor }]),
        ...(colors.outsideColor === undefined ? [] : [{ indexes: [...sides.outside], color: colors.outsideColor }]),
    ];
    const sided = new Set(sideGroups.flatMap(group => group.indexes));
    const unsided = (indexes: number[]): number[] => indexes.filter(index => !sided.has(index));
    const groups: Models.OCCT.DesignBuiltFaceAppearance[] = [
        { indexes: unsided(kinds.regions), color: colors.regionColor },
        { indexes: unsided(kinds.bends), color: colors.bendColor },
        { indexes: unsided(kinds.formed), color: colors.formedColor },
        { indexes: kinds.forms, color: colors.formColor },
        ...(colors.wallColor === undefined ? [] : [{ indexes: kinds.walls, color: colors.wallColor }]),
        ...sideGroups,
    ];
    return {
        color: colors.regionColor,
        edgeColor: colors.edgeColor,
        faces: groups.filter(group => group.indexes.length > 0),
        edges: tangentEdges.length > 0 ? [{ indexes: [...tangentEdges], color: colors.tangentEdgeColor }] : [],
    };
}
