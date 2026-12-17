import { describe, it, expect } from "vitest";
import { wasReadFromKernel } from "../../kernel-exception-reads";
import { bindingNamed, bindingsOfFamily, inPathWords, refusalNaming, refusalNamingWithRange } from "./kernel-refusals";

describe("kernel refusals in the API's words", () => {

    it("should rename one kernel function with or without an exception type, and no function whose name only starts the same", () => {
        // Arrange
        const binding = bindingNamed("FaceFromNet");

        // Act
        const renamed = ["Standard_DomainError: FaceFromNet: the poles are not a grid", "FaceFromNet: the net is empty", "FaceFromNets: the net is empty"].map(message => inPathWords(message, binding, "shapes.face.fromNurbsSurface"));

        // Assert
        expect(renamed).toEqual(["shapes.face.fromNurbsSurface: the poles are not a grid", "shapes.face.fromNurbsSurface: the net is empty", undefined]);
    });

    it("should rename every function of a family, and leave the family's bare name and other functions as they are", () => {
        // Arrange
        const bindings = bindingsOfFamily("ReactionDiffusion");

        // Act
        const renamed = ["Standard_DomainError: ReactionDiffusionField: the face must be planar", "ReactionDiffusion: nothing", "Standard_DomainError: VoronoiField: affector 0 is null"].map(message => inPathWords(message, bindings, "patterns.reactionDiffusion.field"));

        // Assert
        expect(renamed).toEqual(["patterns.reactionDiffusion.field: the face must be planar", undefined, undefined]);
    });

    it("should give a renamed refusal reworded as asked and read from the kernel, and none for a message it leaves", () => {
        // Arrange
        const naming = refusalNaming(bindingNamed("ShellFromPatches"), "shapes.shell.fromPatches", message => message.toUpperCase());

        // Act
        const renamed = naming("Standard_DomainError: ShellFromPatches: seam 2 is open");
        const left = naming("gp_Dir: the vector has no length");

        // Assert
        expect(renamed?.message).toBe("SHAPES.SHELL.FROMPATCHES: SEAM 2 IS OPEN");
        expect(wasReadFromKernel(renamed)).toBe(true);
        expect(left).toBeUndefined();
    });

    it("should name the allowed range of a setting the kernel refuses, read from the DTO of the method called", () => {
        // Arrange
        const naming = refusalNamingWithRange(bindingsOfFamily("Voronoi"), "patterns.voronoi.seeds2d", { relax: 101 });

        // Act
        const renamed = naming("Standard_DomainError: VoronoiSeeds2d: relax is not a number in its allowed range");

        // Assert
        expect(renamed?.message).toBe("patterns.voronoi.seeds2d: relax must be from 0 to 100");
        expect(wasReadFromKernel(renamed)).toBe(true);
    });
});
