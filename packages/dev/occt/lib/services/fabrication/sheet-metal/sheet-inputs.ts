import type { TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import type { HandedPart } from "./sheet-inputs-types";

const isDeleted = (value: object): boolean => {
    const deleted: unknown = Reflect.get(value, "isDeleted");
    return typeof deleted === "function" && Reflect.apply(deleted, value, []) === true;
};

/**
 * A kernel shape the caller handed in, refused when it is not a shape at all or was deleted. A null
 * shape passes: the kernel refuses it naming the function and the argument.
 */
export function handedShape<T extends TopoDS_Shape>(value: unknown, property: string): T {
    if (typeof value !== "object" || value === null || typeof Reflect.get(value, "IsNull") !== "function") {
        throw new InputError(`\`${property}\` is not a shape.`, property);
    }
    if (isDeleted(value)) {
        throw new InputError(`\`${property}\` was deleted, so nothing of it is left to work on.`, property);
    }
    return value as T;
}

/** A list of kernel shapes the caller handed in, each checked as `handedShape` checks one. */
export function handedShapes<T extends TopoDS_Shape>(values: unknown, property: string): T[] {
    if (!Array.isArray(values)) {
        throw new InputError(`\`${property}\` is not a list of shapes.`, property);
    }
    return values.map((value, index) => handedShape<T>(value, `${property}[${index}]`));
}

/** A sheet metal part the caller handed in: its shape and its record text. */
export function handedPart(value: unknown, property: string): HandedPart {
    if (typeof value !== "object" || value === null) {
        throw new InputError(`\`${property}\` is not a sheet metal part: pass the part a sheet metal operation returned.`, property);
    }
    const record: unknown = Reflect.get(value, "record");
    if (typeof record !== "string") {
        throw new InputError(`\`${property}\` holds no record: pass the part a sheet metal operation returned.`, property);
    }
    return { shape: handedShape(Reflect.get(value, "shape"), `${property}.shape`), record, roles: Reflect.get(value, "roles") };
}
