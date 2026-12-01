import { describe, it, expect } from "vitest";
import { wasReadFromKernel } from "../../../kernel-exception-reads";
import { inMethodWords, refusalNaming } from "./sheet-refusals";

describe("sheet metal refusals in the API's words", () => {

    it("should name the API method in place of the exception type and the kernel function a refusal starts with, keeping the rest", () => {
        // Act
        const renamed = inMethodWords("Standard_DomainError: SheetHem: an open hem needs a gap greater than 0", "hem");

        // Assert
        expect(renamed).toBe("fabrication.sheetMetal.hem: an open hem needs a gap greater than 0");
    });

    it("should name the method called even when the kernel speaks for another of its functions", () => {
        // Act
        const renamed = inMethodWords("Standard_DomainError: SheetJoin: the legs do not close the corner without overlapping the sheet", "closeCorner");

        // Assert
        expect(renamed).toBe("fabrication.sheetMetal.closeCorner: the legs do not close the corner without overlapping the sheet");
    });

    it("should name the method in a refusal that carries no exception type", () => {
        // Act
        const renamed = inMethodWords("SheetCheck: the shape is null", "check");

        // Assert
        expect(renamed).toBe("fabrication.sheetMetal.check: the shape is null");
    });

    it("should leave a message that does not start with a kernel sheet function as it is", () => {
        // Act
        const results = ["StdFail_NotDone: BRep_API: command not done", "Standard_DomainError: the SheetHem: inside", "gp_Dir: the vector has no length", "Sheetless: nothing"].map(message => inMethodWords(message, "flange"));

        // Assert
        expect(results).toEqual([undefined, undefined, undefined, undefined]);
    });

    it("should give a renamed refusal as an error read from the kernel, and none for a message it leaves", () => {
        // Arrange
        const naming = refusalNaming("plate", {});

        // Act
        const renamed = naming("Standard_NullObject: SheetPlate: the face is null");
        const left = naming("gp_Dir: the vector has no length");

        // Assert
        expect(renamed?.message).toBe("fabrication.sheetMetal.plate: the face is null");
        expect(wasReadFromKernel(renamed)).toBe(true);
        expect(left).toBeUndefined();
    });

    it("should name the range of a setting the kernel refuses as out of range, read from the DTO of the method called", () => {
        // Arrange
        const naming = refusalNaming("plate", { thickness: -1 });

        // Act
        const renamed = naming("Standard_DomainError: SheetPlate: thickness is not a number in its allowed range");

        // Assert
        expect(renamed?.message).toBe("fabrication.sheetMetal.plate: thickness must be above 0");
        expect(wasReadFromKernel(renamed)).toBe(true);
    });
});
