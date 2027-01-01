import { InputError } from "@bitbybit-dev/base";
import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { KernelExceptionReader } from "../../kernel-exception";
import { withKernelRefusals } from "./kernel-refusals";

export const isFilledHandle = (value: unknown): boolean => {
    if (value === null || typeof value !== "object") {
        return false;
    }
    const isNull: unknown = Reflect.get(value, "IsNull");
    return typeof isNull === "function" && !Reflect.apply(isNull, value, []);
};

/** Whether `value` is a kernel shape that holds something. */
export const isShape = (value: unknown): value is TopoDS_Shape => isFilledHandle(value);

const isDeletedHandle = (value: unknown): boolean => {
    if (value === null || typeof value !== "object") {
        return false;
    }
    const isDeleted: unknown = Reflect.get(value, "isDeleted");
    return typeof isDeleted === "function" && Reflect.apply(isDeleted, value, []) === true;
};

/**
 * A shape the caller handed in, refused when it was deleted, or when it is missing or empty, as an
 * operation that failed can leave it.
 */
export function checkedShape(shape: unknown, property = "shape"): TopoDS_Shape {
    if (isDeletedHandle(shape)) {
        throw new InputError(`\`${property}\` was deleted, so nothing of it is left to work on.`, property);
    }
    if (!isShape(shape)) {
        throw new InputError(`\`${property}\` is missing or empty, as an operation that failed can leave it.`, property);
    }
    return shape;
}

export function checkedFace(occ: BitbybitOcctModule, value: unknown): TopoDS_Face {
    const shape = checkedShape(value, "face");
    if (shape.ShapeType() !== occ.TopAbs_ShapeEnum.FACE) {
        throw new InputError("`face` is not a face.", "face");
    }
    return shape;
}

/**
 * A list of shapes the caller handed in, each refused as `checkedShape` refuses one, with the
 * position of the first that was deleted, or is missing or empty.
 */
export function checkedShapes<T extends TopoDS_Shape = TopoDS_Shape>(shapes: unknown, property = "shapes"): T[] {
    if (!Array.isArray(shapes)) {
        throw new InputError(`\`${property}\` is not a list of shapes.`, property);
    }
    const faulty = shapes.findIndex(shape => isDeletedHandle(shape) || !isShape(shape));
    if (faulty !== -1 && isDeletedHandle(shapes[faulty])) {
        throw new InputError(`\`${property}\` holds a deleted shape at position ${faulty}, so nothing of it is left to work on.`, property);
    }
    if (faulty !== -1) {
        throw new InputError(`\`${property}\` holds a missing or empty shape at position ${faulty}, as an operation that failed can leave it.`, property);
    }
    return shapes as T[];
}

/**
 * Runs a kernel call that follows a wire as one curve, turning the kernel's refusal of a wire with no
 * edge that has a curve - an empty wire, or one of degenerate edges only such as the pole of a ball -
 * into an input error naming the property that held the wire.
 * @param occ - The kernel the call runs in, which reads its exception
 * @param property - The property that held the wire
 * @param call - The kernel call
 */
export function withCurveAlongWire<T>(occ: KernelExceptionReader, property: string, call: () => T): T {
    return withKernelRefusals(occ, call, message => message.endsWith("the wire has no edge with a curve")
        ? new InputError(`\`${property}\` has no edge with a curve, only degenerate edges such as the pole of a ball or none at all, so there is no curve to follow along it.`, property)
        : undefined);
}

function pastLast(property: string, index: number, noun: string, last: number | undefined): InputError {
    const counted = last === undefined ? `the shape has no ${noun}` : `its ${noun} are numbered from 0 to ${last}`;
    return new InputError(`\`${property}\` holds ${index}, past the shape's last: ${counted}.`, property);
}

/**
 * Each index of `indexes` once, in order, refused when one is past the last of the shape's `count`
 * faces or edges.
 * @param indexes - The indexes, whole numbers from 0
 * @param property - The property that held them
 * @param noun - What the indexes count, as "faces" or "edges"
 * @param count - How many of them the shape has
 */
export function indexesWithin(indexes: readonly number[], property: string, noun: string, count: number): number[] {
    const past = indexes.find(index => index >= count);
    if (past !== undefined) {
        throw pastLast(property, past, noun, count === 0 ? undefined : count - 1);
    }
    return [...new Set(indexes)];
}

/**
 * Runs a kernel call that reads indexes, turning an index the kernel finds past the last face or
 * edge into an input error naming the list that held it.
 * @param occ - The kernel the call runs in, which reads its exception
 * @param noun - What the indexes count, as "faces" or "edges"
 * @param lists - The lists of indexes the call was given, by the name of their property
 * @param call - The kernel call
 */
export function withIndexesInRange<T>(occ: KernelExceptionReader, noun: string, lists: Record<string, readonly number[]>, call: () => T): T {
    return withKernelRefusals(occ, call, message => {
        const outside = /index (-?\d+) is (?:outside 0 to (\d+)|out of range)/.exec(message);
        if (outside === null) {
            return undefined;
        }
        const index = Number(outside[1]);
        const property = Object.keys(lists).find(name => lists[name]!.includes(index)) ?? Object.keys(lists)[0]!;
        return pastLast(property, index, noun, outside[2] === undefined ? undefined : Number(outside[2]));
    });
}
