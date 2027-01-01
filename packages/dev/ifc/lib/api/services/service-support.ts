import { lengthsOf, resolveDto } from "@bitbybit-dev/base";
import type { DtoLength } from "@bitbybit-dev/base";
import { isUnitOfLength, millimetresPerUnitOf, snappedLengthTo } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/lengths";
import { GEOMETRY_TOLERANCE_METRES, METRES_TO_MILLIMETRES } from "../../build/constants";
import { EntityWriter } from "../../build/entity-writer";
import { millimetresPerUnit } from "../../build/project";
import { resolveObject } from "../../build/spatial";
import { ModelSnapshot } from "../../model/snapshot";
import { IfcTransaction } from "../../model/transaction";
import * as Inputs from "../inputs";
import type { InModel, ModelChange } from "./service-types";

export function modelOf(value: unknown): ModelSnapshot {
    if (!(value instanceof ModelSnapshot)) {
        throw new TypeError("Expected an IFC model, as `model.create` or `model.read` return");
    }
    return value;
}

export function editModel(model: unknown, change: ModelChange): ModelSnapshot {
    const base = modelOf(model);
    const tx = new IfcTransaction(base);
    change(tx, new EntityWriter(tx));
    return tx.commit();
}

export function lengthTolerance(model: ModelSnapshot): number {
    return GEOMETRY_TOLERANCE_METRES * METRES_TO_MILLIMETRES / millimetresPerUnit(model);
}

export function millimetresIn(model: ModelSnapshot, millimetres: number): number {
    return millimetres / millimetresPerUnit(model);
}

function sizeInModel(model: ModelSnapshot, value: unknown, unit: unknown, usual: DtoLength["usual"]): unknown {
    if (value === undefined || value === null) {
        return usual === undefined ? undefined : millimetresIn(model, usual.value * millimetresPerUnitOf(usual.unit));
    }
    return typeof value === "number" && Number.isFinite(value) && isUnitOfLength(unit) ? snappedLengthTo(value, unit, millimetresPerUnit(model)) : value;
}

export function sizesInModel<T extends object>(Dto: new () => T, sizes: T, model: ModelSnapshot): T {
    const values = sizes as Readonly<Record<string, unknown>>;
    const inModel = Object.entries(lengthsOf(Dto) ?? {}).map(([name, { unit, usual }]): [string, unknown] => {
        const named = values[unit];
        if (named !== undefined && named !== null) {
            oneOf(named, Inputs.Base.unitOfLengthEnum, unit);
        }
        return [name, sizeInModel(model, values[name], named, usual)];
    });
    return { ...sizes, ...Object.fromEntries(inModel) };
}

export function resolveInModel<T extends InModel>(Dto: new () => T, inputs: T): T {
    const resolved = resolveDto(Dto, inputs);
    return sizesInModel(Dto, resolved, modelOf(resolved.model));
}

export function resolveId(model: ModelSnapshot, idOrGlobalId: string, type: string, what: string): number {
    if (typeof idOrGlobalId !== "string" || idOrGlobalId.length === 0) {
        throw new TypeError(`Expected the ${what}'s GlobalId or id as a text`);
    }
    return resolveObject(model, idOrGlobalId, type, what);
}

export function oneOf<T extends string>(value: unknown, allowed: Readonly<Record<string, T>>, what: string): T {
    const values = Object.values(allowed);
    if (typeof value !== "string" || !values.includes(value as T)) {
        throw new RangeError(`The ${what} '${String(value)}' is not one of ${values.join(", ")}`);
    }
    return value as T;
}
