import { MATERIALS, formatPrice } from "./catalog";
import { clampParams, limitsFor, UNITS, type MaterialId, type PlanterParams } from "./model";
import type { NumericField, NumericKey, PlanterValueInfos, PlanterValues } from "./planter-types";

export const NUMERIC_FIELDS: readonly NumericField[] = [
    { key: "width", label: "Width", unit: UNITS },
    { key: "depth", label: "Depth", unit: UNITS },
    { key: "height", label: "Height", unit: UNITS },
    { key: "wallThickness", label: "Wall thickness", unit: UNITS },
    { key: "cornerRadius", label: "Corner radius", unit: UNITS },
    { key: "drainageHoles", label: "Drainage holes" },
];

export function valueInfos(params: PlanterParams): PlanterValueInfos {
    const limits = limitsFor(params);
    const numbers = NUMERIC_FIELDS.map(({ key, label, unit }): [NumericKey, PlanterValueInfos[string]] => [key, { name: label, value: params[key], unit, ...limits[key] }]);
    const options = Object.entries(MATERIALS).map(([value, { label, colour, pricePerLitre }]) => ({ value, title: label, color: colour, note: `${formatPrice(pricePerLitre)} per litre` }));
    return { ...Object.fromEntries(numbers), material: { name: "Material", value: params.material, options } };
}

export function paramsOf(values: Pick<PlanterValues, "get">): PlanterParams {
    const number = (key: NumericKey): number => Number(values.get(key));
    return {
        width: number("width"),
        depth: number("depth"),
        height: number("height"),
        wallThickness: number("wallThickness"),
        cornerRadius: number("cornerRadius"),
        drainageHoles: number("drainageHoles"),
        material: values.get("material") as MaterialId,
    };
}

export function fitToSize(values: PlanterValues): void {
    const params = paramsOf(values);
    const limits = limitsFor(params);
    const fitted = clampParams(params);
    for (const { key } of NUMERIC_FIELDS) {
        const { max } = limits[key];
        if (values.describe(key)?.max !== max || fitted[key] !== params[key]) values.limit(key, { max, value: fitted[key] });
    }
}
