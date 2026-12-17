import { describe, it, expect } from "vitest";
import { InputError } from "@bitbybit-dev/base";
import { checkedShape, checkedShapes, withIndexesInRange } from "./input-checks";
import type { KernelExceptionReader } from "../../kernel-exception";

const thrownBy = (action: () => unknown): InputError => {
    try {
        action();
    } catch (error) {
        expect(error).toBeInstanceOf(InputError);
        return error as InputError;
    }
    throw new Error("expected an InputError, but nothing was thrown");
};

const rethrown = (thrown: unknown): never => {
    throw thrown;
};

const kernelThrowing = (message: string): KernelExceptionReader => ({
    getExceptionMessage: () => ["Standard_OutOfRange", message],
    decrementExceptionRefcount: () => undefined,
});

describe("input checks", () => {

    describe("checkedShape", () => {
        it.each([
            { value: undefined, reason: "nothing" },
            { value: null, reason: "null" },
            { value: { name: "box" }, reason: "an object that is no shape" },
            { value: { IsNull: () => true }, reason: "an empty shape" },
        ])("should refuse $reason, naming the property", ({ value }) => {
            // Act
            const error = thrownBy(() => checkedShape(value, "tool"));

            // Assert
            expect(error.property).toBe("tool");
        });

        it("should refuse a deleted shape as an input error naming the property, without asking it whether it is empty", () => {
            // Arrange
            const deleted = { isDeleted: (): boolean => true, IsNull: (): boolean => rethrown(new Error("BindingError: TopoDS_Shape instance already deleted")) };

            // Act
            const error = thrownBy(() => checkedShape(deleted, "tool"));

            // Assert
            expect(error.property).toBe("tool");
            expect(error.message).toBe("`tool` was deleted, so nothing of it is left to work on.");
        });

        it("should hand back a shape that is not empty", () => {
            // Arrange
            const shape = { IsNull: () => false };

            // Act
            const checked = checkedShape(shape);

            // Assert
            expect(checked).toBe(shape);
        });
    });

    describe("checkedShapes", () => {
        const shape = { IsNull: (): boolean => false };
        const empty = { IsNull: (): boolean => true };

        it.each([
            { list: [shape, empty], position: 1 },
            { list: [undefined, shape], position: 0 },
            { list: [shape, shape, { name: "box" }], position: 2 },
        ])("should refuse a list with a missing or empty shape at position $position, naming it", ({ list, position }) => {
            // Act
            const error = thrownBy(() => checkedShapes(list, "sections"));

            // Assert
            expect(error.property).toBe("sections");
            expect(error.message).toBe(`\`sections\` holds a missing or empty shape at position ${position}, as an operation that failed can leave it.`);
        });

        it("should refuse a list holding a deleted shape at its position, without asking it whether it is empty", () => {
            // Arrange
            const deleted = { isDeleted: (): boolean => true, IsNull: (): boolean => rethrown(new Error("BindingError: TopoDS_Shape instance already deleted")) };

            // Act
            const error = thrownBy(() => checkedShapes([shape, deleted], "sections"));

            // Assert
            expect(error.property).toBe("sections");
            expect(error.message).toBe("`sections` holds a deleted shape at position 1, so nothing of it is left to work on.");
        });

        it("should refuse shapes that are not a list", () => {
            // Act
            const error = thrownBy(() => checkedShapes(shape));

            // Assert
            expect(error.property).toBe("shapes");
            expect(error.message).toBe("`shapes` is not a list of shapes.");
        });

        it("should hand back the list it was given, an empty one included", () => {
            // Arrange
            const list = [shape, shape];

            // Act
            const checked = checkedShapes(list);
            const none = checkedShapes([]);

            // Assert
            expect(checked).toBe(list);
            expect(none).toEqual([]);
        });
    });

    describe("withIndexesInRange", () => {
        it("should give back what the call gives when nothing is out of range", () => {
            // Act
            const result = withIndexesInRange(kernelThrowing("unused"), "faces", { indexes: [0] }, () => "chosen");

            // Assert
            expect(result).toBe("chosen");
        });

        it("should turn an index the kernel finds past the last face into an input error naming the list that held it", () => {
            // Act
            const error = thrownBy(() => withIndexesInRange(
                kernelThrowing("SelectEdgesBetween: index 9 is outside 0 to 5"), "faces", { indexes: [0, 1], otherIndexes: [9] }, () => rethrown(1)));

            // Assert
            expect(error.property).toBe("otherIndexes");
            expect(error.message).toBe("`otherIndexes` holds 9, past the shape's last: its faces are numbered from 0 to 5.");
        });

        it("should say when the shape has none of what the indexes count", () => {
            // Act
            const error = thrownBy(() => withIndexesInRange(
                kernelThrowing("SelectFacesFacing: index 0 is out of range, since the shape has none"), "faces", { indexes: [0] }, () => rethrown(1)));

            // Assert
            expect(error.message).toContain("the shape has no faces");
        });

        it("should pass on any other failure as the kernel words it", () => {
            // Act
            let thrown: unknown;
            try {
                withIndexesInRange(kernelThrowing("SelectFacesFacing: the direction has no length"), "faces", {}, () => rethrown(1));
            } catch (error) {
                thrown = error;
            }

            // Assert
            expect(thrown).not.toBeInstanceOf(InputError);
            expect((thrown as Error).message).toBe("Standard_OutOfRange: SelectFacesFacing: the direction has no length");
        });
    });
});
